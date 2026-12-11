import { Hono } from "hono";
import { z } from "zod";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";
import { parseJson, toId } from "../utils/validation.js";
import type { AppEnv } from "../types.js";

const walletsRoutes = new Hono<AppEnv>();

walletsRoutes.use("*", requireAuth);

const walletTypeEnum = z.enum(["personal", "rental", "trading"]);

const createWalletSchema = z.object({
  name: z.string().min(1),
  type: walletTypeEnum,
  icon: z.string().optional(),
  color: z.string().optional(),
});

const updateWalletSchema = z
  .object({
    name: z.string().min(1).optional(),
    type: walletTypeEnum.optional(),
    icon: z.string().optional(),
    color: z.string().optional(),
    active: z.boolean().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, "No fields to update");

const walletStyleByType = {
  personal: { icon: "wallet", color: "#2563eb" },
  rental: { icon: "home", color: "#10b981" },
  trading: { icon: "box", color: "#f59e0b" },
} as const;

walletsRoutes.get("/", async (c) => {
  const user = c.get("user");
  const db = c.get("supabase");
  const activeOnly = c.req.query("activeOnly") !== "0";

  let query = db.from("wallets").select("*").eq("user_id", user.id);
  if (activeOnly) query = query.eq("active", true);

  let { data, error } = await query;
  if (error) return c.json({ error: error.message }, 500);

  if (!data || data.length === 0) {
    const defaultWallets = [
      { user_id: user.id, name: "Ví cá nhân", type: "personal", icon: "wallet", color: "#8b5cf6", active: true },
      { user_id: user.id, name: "Chuyển khoản", type: "personal", icon: "card", color: "#2563eb", active: true },
      { user_id: user.id, name: "Tiền mặt", type: "personal", icon: "cash", color: "#10b981", active: true },
    ];
    const insertRes = await db.from("wallets").insert(defaultWallets).select("*");
    if (!insertRes.error && insertRes.data) {
      data = insertRes.data;
    }
  }

  const orderMap: Record<string, number> = { personal: 1, rental: 2, trading: 3 };
  const sorted = (data ?? []).sort((a, b) => {
    const o = (orderMap[a.type] ?? 99) - (orderMap[b.type] ?? 99);
    return o !== 0 ? o : String(a.name).localeCompare(String(b.name));
  });

  return c.json({ data: sorted });
});

walletsRoutes.post("/", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, createWalletSchema);
  if (!parsed.ok) return parsed.response;

  const style = walletStyleByType[parsed.data.type];
  const db = c.get("supabase");
  const { data, error } = await db.from("wallets").insert({
    user_id: user.id,
    name: parsed.data.name.trim(),
    type: parsed.data.type,
    icon: parsed.data.icon ?? style.icon,
    color: parsed.data.color ?? style.color,
    active: true,
  }).select("*").single();

  if (error) return c.json({ error: error.message }, 400);
  return c.json({ data }, 201);
});

walletsRoutes.patch("/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid wallet id" }, 400);

  const parsed = await parseJson(c, updateWalletSchema);
  if (!parsed.ok) return parsed.response;

  const updatePayload: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) updatePayload.name = parsed.data.name.trim();
  if (parsed.data.type !== undefined) {
    updatePayload.type = parsed.data.type;
    const style = walletStyleByType[parsed.data.type];
    updatePayload.icon = parsed.data.icon ?? style.icon;
    updatePayload.color = parsed.data.color ?? style.color;
  } else {
    if (parsed.data.icon !== undefined) updatePayload.icon = parsed.data.icon;
    if (parsed.data.color !== undefined) updatePayload.color = parsed.data.color;
  }
  if (parsed.data.active !== undefined) updatePayload.active = parsed.data.active;

  const db = c.get("supabase");
  const { data, error } = await db
    .from("wallets")
    .update(updatePayload)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 400);
  if (!data) return c.json({ error: "Wallet not found" }, 404);
  return c.json({ data });
});

walletsRoutes.get("/:id/stats", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid wallet id" }, 400);

  const monthRaw = c.req.query("month");
  const yearRaw = c.req.query("year");
  const monthNum = monthRaw ? Number(monthRaw) : NaN;
  const yearNum = yearRaw ? Number(yearRaw) : NaN;
  const hasPeriod =
    Number.isInteger(monthNum) &&
    monthNum >= 1 &&
    monthNum <= 12 &&
    Number.isInteger(yearNum) &&
    yearNum >= 2000 &&
    yearNum <= 2100;

  const db = c.get("supabase");
  const walletCheck = await db.from("wallets").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (walletCheck.error || !walletCheck.data) return c.json({ error: "Wallet not found" }, 404);

  let incomeQuery = db.from("transactions").select("amount").eq("user_id", user.id).eq("wallet_id", id).eq("type", "income");
  let expenseQuery = db.from("transactions").select("amount").eq("user_id", user.id).eq("wallet_id", id).eq("type", "expense");

  if (hasPeriod) {
    const prefix = `${yearNum}-${String(monthNum).padStart(2, "0")}`;
    const lastDay = String(new Date(yearNum, monthNum, 0).getDate()).padStart(2, "0");
    incomeQuery = incomeQuery.gte("date", `${prefix}-01`).lte("date", `${prefix}-${lastDay}`);
    expenseQuery = expenseQuery.gte("date", `${prefix}-01`).lte("date", `${prefix}-${lastDay}`);
  }

  const [incomeRes, expenseRes] = await Promise.all([incomeQuery, expenseQuery]);
  if (incomeRes.error) return c.json({ error: incomeRes.error.message }, 500);
  if (expenseRes.error) return c.json({ error: expenseRes.error.message }, 500);

  const income = (incomeRes.data ?? []).reduce((s, x) => s + Number(x.amount || 0), 0);
  const expense = (expenseRes.data ?? []).reduce((s, x) => s + Number(x.amount || 0), 0);

  return c.json({ data: { income, expense, balance: income - expense } });
});

walletsRoutes.delete("/:id", async (c) => {
  const user = c.get("user");
  const id = toId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid wallet id" }, 400);

  const db = c.get("supabase");

  const walletCheck = await db.from("wallets").select("id").eq("id", id).eq("user_id", user.id).single();
  if (walletCheck.error || !walletCheck.data) return c.json({ error: "Wallet not found" }, 404);

  const txCheck = await db
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("wallet_id", id);
  if (txCheck.count && txCheck.count > 0) return c.json({ error: "Cannot delete wallet with existing transactions" }, 400);

  const { error } = await db.from("wallets").delete().eq("id", id).eq("user_id", user.id);
  if (error) return c.json({ error: error.message }, 400);
  return c.json({ ok: true });
});

export default walletsRoutes;
