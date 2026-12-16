import { Hono } from "hono";
import { z } from "zod";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";
import { parseJson } from "../utils/validation.js";
import type { AppEnv } from "../types.js";
import { env } from "../config/env.js";
import { supabaseAdmin } from "../lib/supabase.js";

const bankConfigRoutes = new Hono<AppEnv>();

bankConfigRoutes.use("*", requireAuth);

const upsertBankConfigSchema = z.object({
  bank_id: z.string().min(1),
  account_no: z.string().min(1),
  account_name: z.string().min(1),
  qr_uri: z.string().nullable().optional(),
  user_avatar: z.string().nullable().optional(),
});

bankConfigRoutes.get("/", async (c) => {
  const user = c.get("user");
  const db = c.get("supabase");
  const { data, error } = await db
    .from("bank_config")
    .select("*")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (error) return c.json({ error: error.message }, 500);
  
  if (!data) return c.json({ data: null });
  
  return c.json({ 
    data: {
      id: data.id,
      bank_id: data.bank_name,
      account_no: data.account_number,
      account_name: data.account_name,
      qr_uri: data.qr_template,
    } 
  });
});

bankConfigRoutes.put("/", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, upsertBankConfigSchema);
  if (!parsed.ok) return parsed.response;

  const db = c.get("supabase");
  const existing = await db
    .from("bank_config")
    .select("id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (existing.error) return c.json({ error: existing.error.message }, 500);

  const payload = {
    bank_name: parsed.data.bank_id,
    account_number: parsed.data.account_no,
    account_name: parsed.data.account_name,
    qr_template: parsed.data.qr_uri ?? null,
    updated_at: new Date().toISOString(),
  };

  if (existing.data?.id) {
    const updateRes = await db
      .from("bank_config")
      .update(payload)
      .eq("user_id", user.id)
      .eq("id", existing.data.id)
      .select("*")
      .single();
    if (updateRes.error) return c.json({ error: updateRes.error.message }, 400);
    return c.json({ data: {
      id: updateRes.data.id,
      bank_id: updateRes.data.bank_name,
      account_no: updateRes.data.account_number,
      account_name: updateRes.data.account_name,
      qr_uri: updateRes.data.qr_template,
    } });
  }

  const insertRes = await db
    .from("bank_config")
    .insert({
      user_id: user.id,
      ...payload,
    })
    .select("*")
    .single();
  if (insertRes.error) return c.json({ error: insertRes.error.message }, 400);
  return c.json({ data: {
    id: insertRes.data.id,
    bank_id: insertRes.data.bank_name,
    account_no: insertRes.data.account_number,
    account_name: insertRes.data.account_name,
    qr_uri: insertRes.data.qr_template,
  } }, 201);
});

// ── Static payment QR image (Settings → Thanh toán tĩnh) ──────────────────────
const STATIC_QR_BUCKET = "payment-qr";
const STATIC_QR_MIME: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp" };
const STATIC_QR_MAX_BYTES = 2 * 1024 * 1024;
const staticQrSchema = z.object({ fileUrl: z.string().min(1).max(4_000_000) });

async function uploadStaticQr(path: string, buffer: Buffer, contentType: string) {
  const put = () => supabaseAdmin.storage.from(STATIC_QR_BUCKET).upload(path, buffer, { contentType, upsert: true } as any);
  let res = await put();
  if (res.error && /bucket not found|not found/i.test(res.error.message)) {
    await supabaseAdmin.storage.createBucket(STATIC_QR_BUCKET, {
      public: true,
      fileSizeLimit: STATIC_QR_MAX_BYTES,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
    });
    res = await put();
  }
  return res.error;
}

/** Uploads the owner's own bank QR image and saves it as the static payment QR. */
bankConfigRoutes.post("/static-qr", async (c) => {
  const user = c.get("user");
  const parsed = await parseJson(c, staticQrSchema);
  if (!parsed.ok) return parsed.response;

  const match = parsed.data.fileUrl.match(/^data:([^;]+);base64,(.+)$/);
  const mime = match?.[1].toLowerCase().trim() ?? "";
  const ext = STATIC_QR_MIME[mime];
  if (!match || !ext) return c.json({ error: "Chỉ nhận ảnh PNG, JPG hoặc WebP." }, 400);
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > STATIC_QR_MAX_BYTES) {
    return c.json({ error: "Ảnh QR phải nhỏ hơn 2MB." }, 400);
  }

  const path = `${user.id}/${Date.now()}.${ext}`;
  const uploadErr = await uploadStaticQr(path, buffer, mime === "image/jpg" ? "image/jpeg" : mime);
  if (uploadErr) {
    console.error("[bank-config] static QR upload failed:", uploadErr.message);
    return c.json({ error: "Không tải được ảnh QR lên. Vui lòng thử lại." }, 500);
  }
  const { data: { publicUrl } } = supabaseAdmin.storage.from(STATIC_QR_BUCKET).getPublicUrl(path);

  const { error } = await c.get("supabase").from("system_settings").upsert(
    { user_id: user.id, key: "static_qr_image_url", value: publicUrl, type: "string", category: "payment" },
    { onConflict: "user_id, category, key" },
  );
  if (error) return c.json({ error: "Đã tải ảnh nhưng chưa lưu được cài đặt. Vui lòng thử lại." }, 500);
  return c.json({ data: { url: publicUrl } });
});

export default bankConfigRoutes;
