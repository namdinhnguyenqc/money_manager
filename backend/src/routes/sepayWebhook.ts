import { Hono } from "hono";
import { env } from "../config/env.js";
import { supabaseAdmin } from "../lib/supabase.js";
import { applyInvoicePayment } from "../services/invoicePayments.js";
import { applyDepositPayment } from "../services/depositPayments.js";
import { resolveCarryingInvoice } from "../utils/billing.js";
import { invalidateCache } from "../middleware/cache.js";
import { getTenantUserIdByContractId, notifyPaymentSuccess } from "../services/notificationService.js";
import { notifyOwnerDepositReceived, notifyOwnerPaymentReceived } from "../services/ownerPaymentNotifications.js";
import { extractPaymentCodeFromPayload, isDepositPaymentCode } from "../utils/paymentCodes.js";
import { resolveSepayChannel } from "../services/sepayReconcile.js";
import { extractSepayApiKey, verifySepayWebhookAuth } from "../services/sepayAuth.js";
import { sendPaymentReceivedViaZca } from "../services/zcaInvoiceService.js";
import type { AppEnv } from "../types.js";

const sepayWebhookRoutes = new Hono<AppEnv>();

const jsonOk = () =>
  new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const insertEvent = async (payload: Record<string, unknown>) => {
  const { data, error } = await supabaseAdmin
    .from("sepay_webhook_events")
    .upsert(payload, { onConflict: "sepay_transaction_id" })
    .select("*")
    .single();
  return { data, error };
};

sepayWebhookRoutes.post("/", async (c) => {
  const rawBody = await c.req.text();
  const signature = c.req.header("x-sepay-signature");
  const timestamp = c.req.header("x-sepay-timestamp");
  const apiKey = extractSepayApiKey(c.req.header("x-api-key"), c.req.header("authorization"));
  const urlUserId = c.req.query("user_id") || c.req.query("userId");

  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ success: false, error: "Invalid JSON payload" }, 400);
  }

  const paymentCode = extractPaymentCodeFromPayload(payload);
  const transferType = String(payload.transferType || payload.transfer_type || "").toLowerCase();
  const transferAmount = Number(payload.transferAmount ?? payload.transfer_amount ?? payload.amount ?? 0);
  const accountNumber = String(payload.accountNumber || payload.account_number || "").trim();
  let userWebhookSecret: string | null = null;
  let userApiKey: string | null = null;
  let resolvedUserId: string | null = urlUserId || null;

  if (!resolvedUserId && paymentCode) {
    if (isDepositPaymentCode(paymentCode)) {
      const depOwnerRes = await supabaseAdmin
        .from("deposits")
        .select("user_id")
        .eq("payment_code", paymentCode)
        .maybeSingle();
      if (depOwnerRes.data?.user_id) {
        resolvedUserId = String(depOwnerRes.data.user_id);
      }
    } else {
      const invoiceRes = await supabaseAdmin
        .from("invoices")
        .select("user_id")
        .eq("payment_code", paymentCode)
        .maybeSingle();
      if (invoiceRes.data?.user_id) {
        resolvedUserId = String(invoiceRes.data.user_id);
      } else {
        const depOwnerRes = await supabaseAdmin
          .from("deposits")
          .select("user_id")
          .eq("payment_code", paymentCode)
          .maybeSingle();
        if (depOwnerRes.data?.user_id) {
          resolvedUserId = String(depOwnerRes.data.user_id);
        }
      }
    }
  }

  // Resolve owner from configured bank account BEFORE auth verification so a
  // payload omitting paymentCode / user_id cannot bypass the owner's SePay secret.
  if (!resolvedUserId && accountNumber) {
    const normalizedAcc = accountNumber.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
    const channelOwnerRes = await supabaseAdmin
      .from("payment_channels")
      .select("user_id,account_no")
      .eq("provider", "sepay")
      .eq("enabled", true)
      .eq("account_no", accountNumber)
      .limit(1)
      .maybeSingle();

    if (channelOwnerRes.data?.user_id) {
      resolvedUserId = String(channelOwnerRes.data.user_id);
    } else if (normalizedAcc) {
      const allChannelsRes = await supabaseAdmin
        .from("payment_channels")
        .select("user_id,account_no")
        .eq("provider", "sepay")
        .eq("enabled", true);
      const matched = (allChannelsRes.data ?? []).find(
        (ch: any) => String(ch.account_no || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase() === normalizedAcc,
      );
      if (matched?.user_id) {
        resolvedUserId = String(matched.user_id);
      }
    }
  }

  if (resolvedUserId) {
    const settingsRes = await supabaseAdmin
      .from("system_settings")
      .select("*")
      .eq("user_id", resolvedUserId)
      .in("key", ["sepay_webhook_secret", "sepay_api_key"]);

    if (settingsRes.data) {
      const secretSetting = settingsRes.data.find((s) => s.key === "sepay_webhook_secret");
      const apiKeySetting = settingsRes.data.find((s) => s.key === "sepay_api_key");

      if (secretSetting?.value !== undefined && secretSetting?.value !== null) {
        userWebhookSecret = String(secretSetting.value);
      }
      if (apiKeySetting?.value !== undefined && apiKeySetting?.value !== null) {
        userApiKey = String(apiKeySetting.value);
      }
    }
  }

  const authValid = verifySepayWebhookAuth({
    rawBody,
    signature,
    timestamp,
    apiKey,
    configuredSecret: userWebhookSecret || env.SEPAY_WEBHOOK_SECRET,
    configuredApiKey: userApiKey || env.SEPAY_API_KEY,
    requireAuth: env.SEPAY_REQUIRE_AUTH,
  });
  if (!authValid) {
    return c.json({ success: false, error: "Invalid SePay webhook credentials" }, 401);
  }

  const sepayTransactionId = String(payload.id || payload.referenceCode || payload.reference_code || "");
  if (!sepayTransactionId) {
    return c.json({ success: false, error: "Missing SePay transaction id" }, 400);
  }

  const existing = await supabaseAdmin
    .from("sepay_webhook_events")
    .select("id,status")
    .eq("sepay_transaction_id", sepayTransactionId)
    .maybeSingle();
  if (existing.data && ["paid", "partial", "overpaid", "ignored"].includes(existing.data.status)) {
    return jsonOk();
  }

  if (!Number.isFinite(transferAmount) || transferAmount <= 0) {
    await insertEvent({
      user_id: resolvedUserId,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: 0,
      payment_code: paymentCode || null,
      status: "ignored",
      raw_payload: payload,
      error_message: "Invalid transfer amount",
    });
    return jsonOk();
  }

  if (transferType && !["in", "credit"].includes(transferType)) {
    await insertEvent({
      user_id: resolvedUserId,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType,
      transfer_amount: transferAmount,
      payment_code: paymentCode || null,
      status: "ignored",
      raw_payload: payload,
    });
    return jsonOk();
  }

  let invoice: any = null;
  let deposit: any = null;

  if (paymentCode) {
    if (isDepositPaymentCode(paymentCode)) {
      const depRes = await supabaseAdmin
        .from("deposits")
        .select("*")
        .eq("payment_code", paymentCode)
        .maybeSingle();
      deposit = depRes.data ?? null;
    } else {
      const invoiceRes = await supabaseAdmin
        .from("invoices")
        .select("*")
        .eq("payment_code", paymentCode)
        .maybeSingle();
      if (invoiceRes.data) {
        invoice = invoiceRes.data;
      } else {
        const depRes = await supabaseAdmin
          .from("deposits")
          .select("*")
          .eq("payment_code", paymentCode)
          .maybeSingle();
        deposit = depRes.data ?? null;
      }
    }
  }

  // Fallback: If payment code is omitted/unparsed, auto-match by exact transfer amount
  // ONLY when there is a single unambiguous match across unpaid invoices and open deposits.
  if (!invoice && !deposit && resolvedUserId) {
    const [invMatchRes, depMatchRes] = await Promise.all([
      supabaseAdmin
        .from("invoices")
        .select("*")
        .eq("user_id", resolvedUserId)
        .neq("status", "paid"),
      supabaseAdmin
        .from("deposits")
        .select("*")
        .eq("user_id", resolvedUserId)
        .eq("type", "reservation")
        .in("status", ["pending", "active"]),
    ]);

    const exactInvoices = (invMatchRes.data ?? []).filter((inv: any) => {
      const remaining = Number(inv.total_amount || 0) - Number(inv.paid_amount || 0);
      return remaining > 0 && Math.abs(remaining - transferAmount) < 1;
    });

    const exactDeposits = (depMatchRes.data ?? []).filter((dep: any) => {
      const paid = Number(dep.paid_amount || 0);
      const reqRemaining = Math.max(0, Number(dep.amount || 0) - paid);
      const targetRemaining = Math.max(0, Number(dep.target_amount || dep.amount || 0) - paid);
      return (
        (reqRemaining > 0 && Math.abs(reqRemaining - transferAmount) < 1) ||
        (targetRemaining > 0 && Math.abs(targetRemaining - transferAmount) < 1)
      );
    });

    if (exactInvoices.length + exactDeposits.length === 1) {
      if (exactDeposits.length === 1) deposit = exactDeposits[0];
      else invoice = exactInvoices[0];
    }
  }

  // ── DEPOSIT RECONCILIATION BRANCH ─────────────────────────────────────────
  if (deposit) {
    if (urlUserId && String(deposit.user_id) !== String(urlUserId)) {
      await insertEvent({
        user_id: urlUserId,
        sepay_transaction_id: sepayTransactionId,
        gateway: payload.gateway || null,
        account_number: accountNumber || null,
        transfer_type: transferType || null,
        transfer_amount: transferAmount,
        payment_code: paymentCode,
        status: "unmatched",
        raw_payload: payload,
        error_message: "Deposit payment code does not belong to webhook owner",
      });
      return jsonOk();
    }

    const channel = await resolveSepayChannel(supabaseAdmin, { deposit, accountNumber });
    if (!channel) {
      await insertEvent({
        user_id: deposit.user_id,
        deposit_id: deposit.id,
        payment_channel_id: deposit.payment_channel_id || null,
        sepay_transaction_id: sepayTransactionId,
        gateway: payload.gateway || null,
        account_number: accountNumber || null,
        transfer_type: transferType || null,
        transfer_amount: transferAmount,
        payment_code: paymentCode,
        status: "pending_wallet",
        raw_payload: payload,
        error_message: "Payment channel not configured (no wallet or auto-reconcile disabled)",
      });
      return jsonOk();
    }

    const roomRes = await supabaseAdmin
      .from("rooms")
      .select("name")
      .eq("id", deposit.room_id)
      .eq("user_id", deposit.user_id)
      .maybeSingle();

    const depPayRes = await applyDepositPayment(supabaseAdmin, {
      deposit,
      amount: transferAmount,
      walletId: String(channel.wallet_id),
      source: "sepay",
      date: payload.transactionDate || payload.transaction_date,
      externalRef: sepayTransactionId,
      roomName: roomRes.data?.name || null,
      metadata: {
        sepay_transaction_id: sepayTransactionId,
        sepay_reference_code: payload.referenceCode || payload.reference_code || null,
        account_number: accountNumber || null,
        gateway: payload.gateway || null,
        content: payload.content || null,
      },
    });

    if (depPayRes.error || !depPayRes.data) {
      await insertEvent({
        user_id: deposit.user_id,
        deposit_id: deposit.id,
        payment_channel_id: channel.id,
        sepay_transaction_id: sepayTransactionId,
        gateway: payload.gateway || null,
        account_number: accountNumber || null,
        transfer_type: transferType || null,
        transfer_amount: transferAmount,
        payment_code: paymentCode,
        status: "error",
        raw_payload: payload,
        error_message: depPayRes.error || "Failed to apply deposit payment",
      });
      return jsonOk();
    }

    if (!depPayRes.data.idempotent) {
      try {
        await notifyOwnerDepositReceived(
          String(deposit.user_id),
          depPayRes.data.deposit,
          roomRes.data?.name || null,
          transferAmount,
          depPayRes.data.isFullyFunded,
        );
      } catch (notifyErr: any) {
        console.error("Non-blocking error during owner deposit notification:", notifyErr?.message || notifyErr);
      }
    }

    const reqAmount = Number(deposit.amount || 0);
    const eventStatus =
      depPayRes.data.overpaidAmount > 0
        ? "overpaid"
        : depPayRes.data.nextPaid >= reqAmount
        ? "paid"
        : "partial";

    await insertEvent({
      user_id: deposit.user_id,
      deposit_id: deposit.id,
      payment_channel_id: channel.id,
      transaction_id: depPayRes.data.transaction.id,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: transferAmount,
      allocated_amount: depPayRes.data.allocatedAmount,
      overpaid_amount: depPayRes.data.overpaidAmount,
      payment_code: paymentCode,
      status: eventStatus,
      raw_payload: payload,
    });

    invalidateCache("/owner/dashboard-init", String(deposit.user_id));
    invalidateCache("/owner/cashflow-summary", String(deposit.user_id));

    return jsonOk();
  }

  // ── INVOICE RECONCILIATION BRANCH ─────────────────────────────────────────
  if (!invoice) {
    await insertEvent({
      user_id: resolvedUserId,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: transferAmount,
      payment_code: paymentCode || null,
      status: "unmatched",
      raw_payload: payload,
      error_message: paymentCode
        ? "Invoice or deposit not found for payment code"
        : "Missing payment code and no exact amount match",
    });
    return jsonOk();
  }

  // Paying an old bill whose remainder already moved to a later one (e.g. the
  // tenant scanned last month's QR) settles the bill that holds the debt now.
  invoice = await resolveCarryingInvoice(supabaseAdmin, invoice);
  if (urlUserId && invoice.user_id !== urlUserId) {
    await insertEvent({
      user_id: urlUserId,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: transferAmount,
      payment_code: paymentCode,
      status: "unmatched",
      raw_payload: payload,
      error_message: "Payment code does not belong to webhook owner",
    });
    return jsonOk();
  }
  const channel = await resolveSepayChannel(supabaseAdmin, { invoice, accountNumber });

  if (!channel) {
    await insertEvent({
      user_id: invoice.user_id,
      invoice_id: invoice.id,
      payment_channel_id: invoice.payment_channel_id || null,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: transferAmount,
      payment_code: paymentCode,
      status: "pending_wallet",
      raw_payload: payload,
      error_message: "Payment channel not configured (no wallet or auto-reconcile disabled)",
    });
    return jsonOk();
  }

  const roomRes = await supabaseAdmin
    .from("rooms")
    .select("name")
    .eq("id", invoice.room_id)
    .eq("user_id", invoice.user_id)
    .maybeSingle();

  const paymentRes = await applyInvoicePayment(supabaseAdmin, {
    invoice,
    amount: transferAmount,
    walletId: String(channel.wallet_id),
    source: "sepay",
    date: payload.transactionDate || payload.transaction_date,
    externalRef: sepayTransactionId,
    roomName: roomRes.data?.name || null,
    metadata: {
      sepay_transaction_id: sepayTransactionId,
      sepay_reference_code: payload.referenceCode || payload.reference_code || null,
      account_number: accountNumber || null,
      gateway: payload.gateway || null,
      content: payload.content || null,
    },
  });

  if (paymentRes.error || !paymentRes.data) {
    await insertEvent({
      user_id: invoice.user_id,
      invoice_id: invoice.id,
      payment_channel_id: channel.id,
      sepay_transaction_id: sepayTransactionId,
      gateway: payload.gateway || null,
      account_number: accountNumber || null,
      transfer_type: transferType || null,
      transfer_amount: transferAmount,
      payment_code: paymentCode,
      status: "error",
      raw_payload: payload,
      error_message: paymentRes.error || "Failed to apply payment",
    });
    return jsonOk();
  }

  if (!paymentRes.data.idempotent) {
    await notifyOwnerPaymentReceived(
      String(invoice.user_id),
      invoice,
      roomRes.data?.name || null,
      transferAmount,
      paymentRes.data.status,
    );
  }

  // Success path: Trigger FCM notification and create auto expense for tenant
  if (!paymentRes.data.idempotent) {
    try {
      const tenantUserId = await getTenantUserIdByContractId(invoice.contract_id);
      if (tenantUserId) {
        await notifyPaymentSuccess(tenantUserId, invoice, transferAmount);

        let categoryId: string | null = null;
        const { data: cat } = await supabaseAdmin
          .from("tenant_categories")
          .select("id")
          .eq("user_id", tenantUserId)
          .eq("name", "Tiền phòng")
          .eq("type", "expense")
          .maybeSingle();

        if (cat) {
          categoryId = cat.id;
        } else {
          const { data: firstExpense } = await supabaseAdmin
            .from("tenant_categories")
            .select("id")
            .eq("user_id", tenantUserId)
            .eq("type", "expense")
            .limit(1)
            .maybeSingle();
          categoryId = firstExpense?.id || null;
        }

        await supabaseAdmin.from("tenant_transactions").insert({
          user_id: tenantUserId,
          category_id: categoryId,
          type: "expense",
          amount: transferAmount,
          description: `Thanh toán hóa đơn phòng trọ ${invoice.month}/${invoice.year} (Tự động)`,
          date: new Date().toISOString().split("T")[0],
          source: "auto_invoice",
          reference_id: invoice.id,
        });
        console.log(`Auto expense transaction created for Tenant User ${tenantUserId}`);
      }
    } catch (notifyErr: any) {
      console.error("Non-blocking error during tenant FCM notification or auto expense creation:", notifyErr.message);
    }
  }

  const status = paymentRes.data.overpaidAmount > 0 ? "overpaid" : paymentRes.data.status;
  await insertEvent({
    user_id: invoice.user_id,
    invoice_id: invoice.id,
    payment_channel_id: channel.id,
    transaction_id: paymentRes.data.transaction.id,
    sepay_transaction_id: sepayTransactionId,
    gateway: payload.gateway || null,
    account_number: accountNumber || null,
    transfer_type: transferType || null,
    transfer_amount: transferAmount,
    allocated_amount: paymentRes.data.allocatedAmount,
    overpaid_amount: paymentRes.data.overpaidAmount,
    payment_code: paymentCode,
    status,
    raw_payload: payload,
  });

  if (!paymentRes.data.idempotent) {
    try {
      const zalo = await sendPaymentReceivedViaZca({
        ownerId: String(invoice.user_id),
        invoiceId: String(invoice.id),
        externalRef: sepayTransactionId,
        receivedAmount: transferAmount,
        allocatedAmount: paymentRes.data.allocatedAmount,
        overpaidAmount: paymentRes.data.overpaidAmount,
      });
      if (zalo.status === "failed") console.warn("[sepay] Zalo payment receipt failed:", zalo.reason);
    } catch (error: any) {
      console.warn("[sepay] Zalo payment receipt could not be queued:", error?.message || error);
    }
  }

  invalidateCache("/owner/dashboard-init", String(invoice.user_id));
  invalidateCache("/owner/cashflow-summary", String(invoice.user_id));

  return jsonOk();
});

export default sepayWebhookRoutes;
