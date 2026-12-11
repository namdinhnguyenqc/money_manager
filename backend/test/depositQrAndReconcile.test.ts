import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  extractPaymentCodeFromPayload,
  extractPaymentCodeFromText,
  generateDepositPaymentCode,
  generatePaymentCode,
  isDepositPaymentCode,
} from "../src/utils/paymentCodes.js";
import { buildDepositPayment, depositRemaining, type PaymentAccount } from "../src/utils/paymentAccount.js";
import { applyDepositPayment } from "../src/services/depositPayments.js";

const MOCK_ACCOUNT: PaymentAccount = {
  source: "channel",
  channelId: "ch-1",
  provider: "sepay",
  displayName: "SePay ACB",
  bankId: "ACB",
  accountNo: "252369089",
  accountName: "NGUYEN DINH HA NAM",
  staticQrUrl: null,
};

// Mock supabaseAdmin + notification side effects for full SePay webhook HTTP route tests
const webhookState = {
  deposits: new Map<string, any>(),
  events: new Map<string, any>(),
  channels: [] as any[],
  rpcCalls: [] as any[],
};

vi.mock("../src/lib/supabase.js", () => {
  const makeQuery = (table: string) => {
    const filters: Array<[string, any]> = [];
    const inFilters: Array<[string, any[]]> = [];
    let upsertPayload: any = null;

    const matchRow = (row: any) =>
      filters.every(([k, v]) => String(row?.[k] ?? "") === String(v ?? "")) &&
      inFilters.every(([k, arr]) => arr.map(String).includes(String(row?.[k] ?? "")));

    const getRows = () => {
      if (table === "deposits") return Array.from(webhookState.deposits.values()).filter(matchRow);
      if (table === "sepay_webhook_events") return Array.from(webhookState.events.values()).filter(matchRow);
      if (table === "payment_channels") return webhookState.channels.filter(matchRow);
      if (table === "rooms") return [{ id: "room-101", user_id: "owner-1", name: "P101" }].filter(matchRow);
      if (table === "transactions") {
        return [{ id: "tx-mock-1", amount: 500_000, type: "income", source: "sepay", metadata: { is_deposit: true } }];
      }
      if (table === "system_settings" || table === "invoices") return [];
      return [];
    };

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters.push([col, val]);
        return chain;
      },
      neq: () => chain,
      in: (col: string, vals: any[]) => {
        inFilters.push([col, vals]);
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      upsert: (payload: any) => {
        upsertPayload = payload;
        const row = { id: `ev-${webhookState.events.size + 1}`, ...payload };
        webhookState.events.set(String(payload.sepay_transaction_id), row);
        return chain;
      },
      insert: () => Promise.resolve({ data: null, error: null }),
      maybeSingle: async () => {
        if (upsertPayload) {
          return { data: webhookState.events.get(String(upsertPayload.sepay_transaction_id)), error: null };
        }
        const rows = getRows();
        return { data: rows[0] ?? null, error: null };
      },
      single: async () => {
        if (upsertPayload) {
          return { data: webhookState.events.get(String(upsertPayload.sepay_transaction_id)), error: null };
        }
        const rows = getRows();
        return { data: rows[0] ?? null, error: rows[0] ? null : { message: "Not found" } };
      },
      then: (resolve: any) => resolve({ data: getRows(), error: null }),
    };
    return chain;
  };

  return {
    supabaseAdmin: {
      from: (table: string) => makeQuery(table),
      rpc: async (fnName: string, args: any) => {
        webhookState.rpcCalls.push({ fnName, args });
        const dep = webhookState.deposits.get(String(args.p_deposit_id));
        if (!dep) return { data: { error: "Deposit not found" }, error: null };
        const nextPaid = Number(dep.paid_amount || 0) + Number(args.p_amount || 0);
        const target = Math.max(Number(dep.amount || 0), Number(dep.target_amount || 0));
        dep.paid_amount = Math.min(nextPaid, target);
        dep.status = dep.paid_amount >= Number(dep.amount || 0) ? "active" : "pending";
        return {
          data: {
            ok: true,
            transaction_id: "tx-mock-1",
            allocated_amount: Math.min(Number(args.p_amount || 0), target),
            overpaid_amount: Math.max(0, nextPaid - target),
            status: dep.status,
            next_paid: dep.paid_amount,
            target_amount: target,
            is_fully_funded: dep.paid_amount >= target,
          },
          error: null,
        };
      },
    },
  };
});

vi.mock("../src/services/ownerPaymentNotifications.js", () => ({
  notifyOwnerDepositReceived: vi.fn().mockResolvedValue(undefined),
  notifyOwnerPaymentReceived: vi.fn().mockResolvedValue(undefined),
}));

describe("Deposit QR payment codes, partial/full lifecycle & SePay reconciliation", () => {
  beforeEach(() => {
    webhookState.deposits.clear();
    webhookState.events.clear();
    webhookState.rpcCalls = [];
    webhookState.channels = [
      {
        id: "ch-1",
        user_id: "owner-1",
        provider: "sepay",
        enabled: true,
        is_default: true,
        wallet_id: "wallet-1",
        account_no: "252369089",
        auto_reconcile_enabled: true,
      },
    ];
  });

  it("generates TCDEP codes distinct from TCINV codes and extracts them even from space-stripped IBFT strings", () => {
    const depCode = generateDepositPaymentCode();
    const invCode = generatePaymentCode();

    expect(depCode.startsWith("TCDEP")).toBe(true);
    expect(isDepositPaymentCode(depCode)).toBe(true);
    expect(isDepositPaymentCode(invCode)).toBe(false);

    expect(extractPaymentCodeFromText(`CK coc giu cho phong P101 ${depCode} cam on`)).toBe(depCode);
    // Space-stripped IBFT bank string
    expect(extractPaymentCodeFromText(`MBVCB991827${depCode}NGUYENVANA`)).toBe(depCode);
    expect(extractPaymentCodeFromText(`VCB991827${invCode}NGUYENVANA`)).toBe(invCode);
    expect(
      extractPaymentCodeFromPayload({
        content: `MBVCB.123456. ${depCode.toLowerCase()} .CT tu 0123456789`,
      }),
    ).toBe(depCode);
  });

  it("computes VietQR payable amounts across partial holding, top-up to 1-month full deposit, and forfeiture", () => {
    const stage1 = buildDepositPayment(
      { amount: 500_000, paid_amount: 0, payment_code: "TCDEP1111222233", status: "pending" },
      MOCK_ACCOUNT,
    );
    expect(stage1.amount).toBe(500_000);
    expect(stage1.content).toBe("TCDEP1111222233");
    expect(stage1.qrUrl).toContain("ACB-252369089-compact2.png");
    expect(stage1.qrUrl).toContain("amount=500000");
    expect(stage1.qrUrl).toContain("addInfo=TCDEP1111222233");

    const stage2 = buildDepositPayment(
      { amount: 500_000, paid_amount: 500_000, payment_code: "TCDEP1111222233", status: "active" },
      MOCK_ACCOUNT,
    );
    expect(stage2.amount).toBe(0);
    expect(stage2.qrUrl).toBeNull();

    const stage3Topup = buildDepositPayment(
      { amount: 3_500_000, paid_amount: 500_000, payment_code: "TCDEP1111222233", status: "active" },
      MOCK_ACCOUNT,
    );
    expect(stage3Topup.amount).toBe(3_000_000);
    expect(stage3Topup.qrUrl).toContain("amount=3000000");
    expect(stage3Topup.qrUrl).toContain("addInfo=TCDEP1111222233");

    expect(depositRemaining({ amount: 3_500_000, paid_amount: 500_000, status: "forfeited" })).toBe(0);
    expect(depositRemaining({ amount: 500_000, paid_amount: 0, status: "cancelled" })).toBe(0);
  });

  it("tags reconciled deposit transactions with tiền cọc & metadata.is_deposit=true so cashflow excludes deposits from fees", async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: {
        ok: true,
        transaction_id: "tx-dep-1",
        allocated_amount: 500_000,
        overpaid_amount: 0,
        status: "active",
        next_paid: 500_000,
        target_amount: 3_500_000,
        is_fully_funded: false,
      },
      error: null,
    });

    const mockDb: any = {
      rpc: rpcSpy,
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: "dep-1",
                  user_id: "owner-1",
                  room_id: "room-1",
                  amount: 500_000,
                  target_amount: 3_500_000,
                  paid_amount: 500_000,
                  status: "active",
                },
                error: null,
              }),
            }),
            single: async () => ({
              data: {
                id: "tx-dep-1",
                amount: 500_000,
                type: "income",
                source: "sepay",
                metadata: { is_deposit: true, deposit_id: "dep-1" },
              },
              error: null,
            }),
          }),
        }),
      }),
    };

    const res = await applyDepositPayment(mockDb, {
      deposit: {
        id: "dep-1",
        user_id: "owner-1",
        room_id: "room-1",
        tenant_name: "Nguyễn Văn A",
        amount: 500_000,
        target_amount: 3_500_000,
        paid_amount: 0,
      },
      amount: 500_000,
      walletId: "wallet-1",
      source: "sepay",
      externalRef: "sepay_tx_999",
      roomName: "P101",
    });

    expect(res.error).toBeUndefined();
    expect(res.data?.nextPaid).toBe(500_000);
    expect(res.data?.targetAmount).toBe(3_500_000);
    expect(res.data?.isFullyFunded).toBe(false);

    const [fnName, rpcArgs] = rpcSpy.mock.calls[0];
    expect(fnName).toBe("apply_deposit_payment_atomic");
    expect(rpcArgs.p_description.toLowerCase()).toContain("tiền cọc");
    expect(rpcArgs.p_metadata).toMatchObject({ is_deposit: true, deposit_id: "dep-1" });
    expect(rpcArgs.p_external_ref).toBe("sepay_tx_999");
  });

  it("auto-reconciles partial 500k holding deposit AND 3,000,000đ move-in top-up via POST /webhooks/sepay with idempotency & cross-owner protection", async () => {
    const sepayWebhookRoutes = (await import("../src/routes/sepayWebhook.js")).default;
    const code = "TCDEP8F3A19C02B";
    webhookState.deposits.set("dep-live-1", {
      id: "dep-live-1",
      user_id: "owner-1",
      room_id: "room-101",
      tenant_name: "Hoàng Minh Tuấn",
      deposit_mode: "partial",
      amount: 500_000,
      target_amount: 3_500_000,
      paid_amount: 0,
      payment_code: code,
      payment_channel_id: "ch-1",
      status: "pending",
      type: "reservation",
    });

    // 1. Cross-owner webhook attempt is rejected into unmatched without crediting
    const wrongOwnerRes = await sepayWebhookRoutes.request("http://localhost/?user_id=other-owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "SEPAY_WRONG_1",
        transferType: "in",
        transferAmount: 500_000,
        accountNumber: "252369089",
        content: `CK coc ${code}`,
      }),
    });
    expect(wrongOwnerRes.status).toBe(200);
    expect(webhookState.rpcCalls.length).toBe(0);
    expect(webhookState.events.get("SEPAY_WRONG_1")?.status).toBe("unmatched");

    // 2. Valid SePay webhook #1: tenant pays 500k partial holding deposit
    const res1 = await sepayWebhookRoutes.request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "SEPAY_DEP_1",
        transferType: "in",
        transferAmount: 500_000,
        accountNumber: "252369089",
        content: `MBVCB9988${code}HOANGMINHTUAN`,
      }),
    });
    expect(res1.status).toBe(200);
    expect(webhookState.rpcCalls.length).toBe(1);
    expect(webhookState.deposits.get("dep-live-1")?.paid_amount).toBe(500_000);
    expect(webhookState.deposits.get("dep-live-1")?.status).toBe("active");
    expect(webhookState.events.get("SEPAY_DEP_1")?.status).toBe("paid");
    expect(webhookState.events.get("SEPAY_DEP_1")?.deposit_id).toBe("dep-live-1");

    // 3. Duplicate SePay webhook retry for SEPAY_DEP_1 is ignored idempotently
    const retryRes = await sepayWebhookRoutes.request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "SEPAY_DEP_1",
        transferType: "in",
        transferAmount: 500_000,
        accountNumber: "252369089",
        content: `MBVCB9988${code}HOANGMINHTUAN`,
      }),
    });
    expect(retryRes.status).toBe(200);
    expect(webhookState.rpcCalls.length).toBe(1);

    // 4. Owner activates move-in top-up to full 3.5tr -> SePay webhook #2 pays remaining 3,000,000đ using the same TCDEP code
    webhookState.deposits.get("dep-live-1").amount = 3_500_000;
    const res2 = await sepayWebhookRoutes.request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: "SEPAY_DEP_2",
        transferType: "in",
        transferAmount: 3_000_000,
        accountNumber: "252369089",
        content: `Dong du coc 1 thang ${code}`,
      }),
    });
    expect(res2.status).toBe(200);
    expect(webhookState.rpcCalls.length).toBe(2);
    expect(webhookState.deposits.get("dep-live-1")?.paid_amount).toBe(3_500_000);
    expect(webhookState.events.get("SEPAY_DEP_2")?.status).toBe("paid");
  });
});
