import { Hono } from "hono";
import { z } from "zod";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";
import type { AppEnv } from "../types.js";
import { parseJson, toId } from "../utils/validation.js";
import { updateWalletBalance } from "../utils/wallet.js";
import { invalidateCache } from "../middleware/cache.js";

const transactionsRoutes = new Hono<AppEnv>();

transactionsRoutes.use("*", requireAuth);

const txType = z.enum(["income", "expense"]);

const createTxSchema = z.object({
  type: txType,
  amount: z.number().positive(),
  description: z.string().optional(),
  categoryId: z.string().nullable().optional(),
  walletId: z.string().min(1),
  invoiceId: z.string().optional(),
  imageUri: z.string().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.string().optional(),
  externalRef: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

const updateTxSchema = z
  .object({
    type: txType.optional(),
    amount: z.number().positive().optional(),
    description: z.string().optional(),
    categoryId: z.string().nullable().optional(),
    walletId: z.string().optional(),
    invoiceId: z.string().nullable().optional(),
    imageUri: z.string().nullable().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    source: z.string().optional(),
    externalRef: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.any()).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, "No fields to update");

transactionsRoutes.get("/", async (c) => {
  const user = c.get("user");
  const walletIdRaw = c.req.query("walletId");
  const limit = Math.min(Number(c.req.query("limit") || 50), 500);
  const offset = Math.max(Number(c.req.query("offset") || 0), 0);

  const db = c.get("supabase");
  // Single embedded query: fetch transactions + wallet + category in one round-trip
  let query = db
    .from("transactions")
    .select("*, wallets(id, name, color), categories(id, name, icon, color)", { count: "exact" })
    .eq("user_id", user.id)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (walletIdRaw) {
    query = query.eq("wallet_id", walletIdRaw);
  }

  const dateFrom = c.req.query("dateFrom");
  const dateTo = c.req.query("dateTo");
  if (dateFrom) query = query.gte("date", dateFrom);
  if (dateTo) query = query.lte("date", dateTo);
  
  const invoiceIdRaw = c.req.query("invoiceId");
  if (invoiceIdRaw) {
    query = query.eq("invoice_id", invoiceIdRaw);
  }

  const contractIdRaw = c.req.query("contractId");
  if (contractIdRaw) {
    query = query.eq("contract_id", contractIdRaw);
  }

  const { data, error, count } = await query;
  if (error) return c.json({ error: error.message }, 500);

  const txRows = data ?? [];
  if (txRows.length === 0) return c.json({ data: [], count: count ?? 0, limit, offset });

  // Map embedded objects back to the original flat response format
  const enriched = txRows.map((row: any) => {
    const wallet = row.wallets;
    const category = row.categories;
    // Remove embedded objects from the spread to keep response clean
    const { wallets: _w, categories: _c, ...rest } = row;
    return {
      ...rest,
      walletId: row.wallet_id,
      categoryId: row.category_id,
      invoiceId: row.invoice_id,
      imageUri: row.image_uri,
      source: row.source || "manual",
      externalRef: row.external_ref,
      metadata: row.metadata || {},
      wallet_name: wallet?.name ?? "",
      wallet_color: wallet?.color ?? null,
      category_name: category?.name ?? null,
      category_icon: category?.icon ?? null,
      category_color: category?.color ?? null,
    };
  });

  return c.json({ data: enriched, count: count ?? 0, limit, offset });
});

transactionsRoutes.post("/", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, createTxSchema);
  if (!parsed.ok) return parsed.response;

  const db = c.get("supabase");

  // Verify ownership of referenced wallet, category, and invoice (app JWT uses service_role)
  const [walletCheck, categoryCheck, invoiceCheck] = await Promise.all([
    db.from("wallets").select("id").eq("id", parsed.data.walletId).eq("user_id", user.id).maybeSingle(),
    parsed.data.categoryId
      ? db.from("categories").select("id").eq("id", parsed.data.categoryId).eq("user_id", user.id).maybeSingle()
      : Promise.resolve({ data: { id: "ok" }, error: null }),
    parsed.data.invoiceId
      ? db.from("invoices").select("id").eq("id", parsed.data.invoiceId).eq("user_id", user.id).maybeSingle()
      : Promise.resolve({ data: { id: "ok" }, error: null }),
  ]);
  if (walletCheck.error || !walletCheck.data) return c.json({ error: "Ví không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  if (parsed.data.categoryId && (categoryCheck.error || !categoryCheck.data)) {
    return c.json({ error: "Danh mục không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  }
  if (parsed.data.invoiceId && (invoiceCheck.error || !invoiceCheck.data)) {
    return c.json({ error: "Hóa đơn không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  }

  const payload = {
    user_id: user.id,
    type: parsed.data.type,
    amount: parsed.data.amount,
    description: parsed.data.description ?? "",
    category_id: parsed.data.categoryId ?? null,
    wallet_id: parsed.data.walletId,
    invoice_id: parsed.data.invoiceId ?? null,
    image_uri: parsed.data.imageUri ?? null,
    date: parsed.data.date,
    source: parsed.data.source || "manual",
    external_ref: parsed.data.externalRef ?? null,
    metadata: parsed.data.metadata || {},
  };

  const { data, error } = await db.from("transactions").insert(payload).select("*").single();
  if (error) return c.json({ error: error.message }, 400);

  // Cập nhật số dư ví
  await updateWalletBalance(db, parsed.data.walletId, parsed.data.amount, parsed.data.type, user.id);
  invalidateCache("/owner/dashboard-init", user.id);
  invalidateCache("/owner/cashflow-summary", user.id);

  const formatted = data ? { ...data, walletId: data.wallet_id, categoryId: data.category_id, invoiceId: data.invoice_id, imageUri: data.image_uri } : data;
  return c.json({ data: formatted }, 201);
});

transactionsRoutes.patch("/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid transaction id" }, 400);

  const parsed = await parseJson(c, updateTxSchema);
  if (!parsed.ok) return parsed.response;

  const db = c.get("supabase");
  const { data: existingTx, error: existingErr } = await db
    .from("transactions")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (existingErr || !existingTx) return c.json({ error: "Transaction not found" }, 404);

  if (parsed.data.walletId !== undefined && String(parsed.data.walletId) !== String(existingTx.wallet_id)) {
    const wCheck = await db.from("wallets").select("id").eq("id", parsed.data.walletId).eq("user_id", user.id).maybeSingle();
    if (wCheck.error || !wCheck.data) return c.json({ error: "Ví không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  }
  if (parsed.data.categoryId) {
    const cCheck = await db.from("categories").select("id").eq("id", parsed.data.categoryId).eq("user_id", user.id).maybeSingle();
    if (cCheck.error || !cCheck.data) return c.json({ error: "Danh mục không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  }
  if (parsed.data.invoiceId) {
    const iCheck = await db.from("invoices").select("id").eq("id", parsed.data.invoiceId).eq("user_id", user.id).maybeSingle();
    if (iCheck.error || !iCheck.data) return c.json({ error: "Hóa đơn không tồn tại hoặc không thuộc quyền sở hữu." }, 404);
  }

  const payload: Record<string, unknown> = {};
  if (parsed.data.type !== undefined) payload.type = parsed.data.type;
  if (parsed.data.amount !== undefined) payload.amount = parsed.data.amount;
  if (parsed.data.description !== undefined) payload.description = parsed.data.description;
  if (parsed.data.categoryId !== undefined) payload.category_id = parsed.data.categoryId;
  if (parsed.data.walletId !== undefined) payload.wallet_id = parsed.data.walletId;
  if (parsed.data.invoiceId !== undefined) payload.invoice_id = parsed.data.invoiceId;
  if (parsed.data.imageUri !== undefined) payload.image_uri = parsed.data.imageUri;
  if (parsed.data.date !== undefined) payload.date = parsed.data.date;
  if (parsed.data.source !== undefined) payload.source = parsed.data.source;
  if (parsed.data.externalRef !== undefined) payload.external_ref = parsed.data.externalRef;
  if (parsed.data.metadata !== undefined) payload.metadata = parsed.data.metadata;
  payload.updated_at = new Date().toISOString();

  const { data, error } = await db
    .from("transactions")
    .update(payload)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error) return c.json({ error: error.message }, 400);

  // Reconcile wallet balance when amount, type, or wallet changed
  const oldAmount = Number(existingTx.amount || 0);
  const newAmount = Number(data.amount || 0);
  const oldType = existingTx.type as "income" | "expense";
  const newType = data.type as "income" | "expense";
  const oldWalletId = existingTx.wallet_id;
  const newWalletId = data.wallet_id;

  if (oldAmount !== newAmount || oldType !== newType || String(oldWalletId) !== String(newWalletId)) {
    if (oldWalletId && oldAmount > 0) {
      await updateWalletBalance(db, oldWalletId, oldAmount, oldType === "income" ? "expense" : "income", user.id);
    }
    if (newWalletId && newAmount > 0) {
      await updateWalletBalance(db, newWalletId, newAmount, newType, user.id);
    }
  }

  invalidateCache("/owner/dashboard-init", user.id);
  invalidateCache("/owner/cashflow-summary", user.id);
  const formatted = data ? { ...data, walletId: data.wallet_id, categoryId: data.category_id, invoiceId: data.invoice_id, imageUri: data.image_uri } : data;
  return c.json({ data: formatted });
});

transactionsRoutes.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid transaction id" }, 400);

  const db = c.get("supabase");

  // 1. Lấy thông tin giao dịch trước khi xóa để hoàn tác số dư ví & hóa đơn
  const { data: tx, error: getErr } = await db
    .from("transactions")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single();

  if (getErr || !tx) return c.json({ error: getErr?.message || "Transaction not found" }, 404);

  // 2. Xóa giao dịch trước
  const { error } = await db
    .from("transactions")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return c.json({ error: error.message }, 400);

  // 3. Cập nhật hóa đơn liên quan: chỉ trừ đúng phần tiền của giao dịch bị xóa
  const linkedInvoiceId = tx.invoice_id || null;
  let linkedInvoice: any = null;
  if (linkedInvoiceId) {
    const invRes = await db
      .from("invoices")
      .select("id,total_amount,paid_amount,transaction_id")
      .eq("id", linkedInvoiceId)
      .eq("user_id", user.id)
      .maybeSingle();
    linkedInvoice = invRes.data;
  } else {
    const invRes = await db
      .from("invoices")
      .select("id,total_amount,paid_amount,transaction_id")
      .eq("transaction_id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    linkedInvoice = invRes.data;
  }

  if (linkedInvoice && tx.type === "income") {
    const total = Number(linkedInvoice.total_amount || 0);
    const nextPaid = Math.max(0, Math.round((Number(linkedInvoice.paid_amount || 0) - Number(tx.amount || 0)) * 100) / 100);
    const nextStatus = nextPaid >= total - 0.5 && total > 0 ? "paid" : nextPaid > 0 ? "partial" : "unpaid";
    const invUpdate: Record<string, unknown> = {
      paid_amount: nextPaid,
      status: nextStatus,
      updated_at: new Date().toISOString(),
    };
    if (String(linkedInvoice.transaction_id ?? "") === String(id)) {
      invUpdate.transaction_id = null;
    }
    await db
      .from("invoices")
      .update(invUpdate)
      .eq("id", linkedInvoice.id)
      .eq("user_id", user.id);
  }

  // 4. Hoàn tác số dư ví
  const reverseType = tx.type === "income" ? "expense" : "income";
  if (tx.wallet_id && Number(tx.amount || 0) > 0) {
    await updateWalletBalance(db, tx.wallet_id, Number(tx.amount), reverseType, user.id);
  }
  invalidateCache("/owner/dashboard-init", user.id);
  invalidateCache("/owner/cashflow-summary", user.id);

  return c.json({ ok: true });
});

export default transactionsRoutes;
