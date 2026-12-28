import { Hono } from "hono";
import crypto from "node:crypto";
import { z } from "zod";
import { supabaseAdmin } from "../lib/supabase.js";
import { fetchWithTimeout } from "../lib/http.js";
import { requireAuth } from "../middleware/auth.js";
import { requireCompletedProfile } from "../middleware/requireCompletedProfile.js";
import {
  saveZaloConnection,
  getZaloConnection,
  deleteZaloConnection,
  syncActiveOATemplates,
  getActiveTemplates,
  sendZBSNotification,
  ZaloNotificationLog
} from "../lib/zaloService.js";
import { encryptToken } from "../utils/crypto.js";
import { verifyAccessToken } from "../lib/auth.js";
import type { AppEnv } from "../types.js";
import { env } from "../config/env.js";
import {
  disconnectZca,
  getInvoicesBulkZcaJob,
  getZcaLoginSession,
  getZcaStatus,
  renderInvoiceImageBuffer,
  sendDepositBillViaZca,
  sendInvoicesBulkViaZca,
  sendInvoiceImageViaZca,
  sendPaymentReminderViaZca,
  startInvoicesBulkZcaJob,
  startZcaQrLogin,
} from "../services/zcaInvoiceService.js";

const zaloRoutes = new Hono<AppEnv>();

// Zalo Developers App OAuth Configuration
const ZALO_APP_ID = process.env.ZALO_APP_ID || "";
const ZALO_APP_SECRET = process.env.ZALO_APP_SECRET || "";

const sendZaloSchema = z.object({
  phoneNumber: z.string().min(9).max(15).optional(),
});

const bulkSendZaloSchema = z.object({
  invoiceIds: z.array(z.string().uuid()).min(1).max(200),
  phonesMap: z.record(z.string(), z.string()).optional(), // invoiceId -> phoneNumber if missing
});

const isMissingZaloNotificationsTableError = (error: any) =>
  ["PGRST205", "42P01"].includes(String(error?.code || "")) ||
  /invoice_zalo_notifications|Could not find the table|schema cache|does not exist/i.test(String(error?.message || ""));

// -------------------------------------------------------------
// 0. ZCA-JS PERSONAL ZALO SESSION (QR LOGIN + SEND IMAGE)
// -------------------------------------------------------------

zaloRoutes.get("/zca/status", requireAuth, async (c) => {
  const user = c.get("user");
  const status = await getZcaStatus(user.id);
  return c.json({ success: true, data: status });
});

zaloRoutes.post("/zca/qr/start", requireAuth, async (c) => {
  const user = c.get("user");
  const data = startZcaQrLogin(user.id);
  return c.json({ success: true, data });
});

zaloRoutes.get("/zca/qr/:sessionId", requireAuth, async (c) => {
  const user = c.get("user");
  const session = getZcaLoginSession(user.id, c.req.param("sessionId"));
  if (!session) {
    return c.json({
      success: true,
      data: {
        status: "not_found",
        error: "Phiên QR đã hết hạn hoặc backend vừa khởi động lại. Tạo QR mới để kết nối Zalo.",
      },
    });
  }
  return c.json({
    success: true,
    data: {
      status: session.status,
      qrImage: session.qrImage,
      scannedName: session.scannedName,
      scannedAvatar: session.scannedAvatar,
      accountName: session.accountName,
      accountAvatar: session.accountAvatar,
      error: session.error,
      expiresAt: session.expiresAt,
    },
  });
});

zaloRoutes.post("/zca/disconnect", requireAuth, async (c) => {
  const user = c.get("user");
  await disconnectZca(user.id);
  return c.json({ success: true, message: "Đã ngắt phiên Zalo cá nhân." });
});

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function signOAuthState(ownerId: string, purpose: "user" | "oa"): string {
  const payload = Buffer.from(
    JSON.stringify({ sub: ownerId, purpose, exp: Date.now() + OAUTH_STATE_TTL_MS }),
    "utf8",
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", env.JWT_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyOAuthState(state: string | undefined, expectedPurpose: "user" | "oa"): string | null {
  if (!state || !state.includes(".")) return null;
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", env.JWT_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (parsed?.purpose !== expectedPurpose) return null;
    if (typeof parsed?.sub !== "string" || !parsed.sub) return null;
    if (typeof parsed?.exp !== "number" || Date.now() > parsed.exp) return null;
    return parsed.sub;
  } catch {
    return null;
  }
}

// Helper: Canonical API Base URL (avoid trusting unvalidated Host headers in production)
function getBaseUrl(c: any): string {
  if (process.env.NODE_ENV === "production" || env.API_BASE_URL) {
    return env.API_BASE_URL.replace(/\/+$/, "");
  }
  const host = c.req.header("host") || "localhost:8787";
  const protocol = host.includes("localhost") || host.includes("127.0.0.1") ? "http" : "https";
  return `${protocol}://${host}`;
}

// -------------------------------------------------------------
// 1. ZALO LOGIN (XÁC THỰC CHỦ TRỌ)
// -------------------------------------------------------------

// GET /zalo/auth/zalo/login - Khởi chạy Zalo Login OAuth
zaloRoutes.get("/auth/zalo/login", async (c) => {
  const baseUrl = getBaseUrl(c);
  const redirectUri = `${baseUrl}/api/auth/zalo/callback`;

  let ownerId: string | null = c.get("user")?.id || null;
  let token = c.req.query("token");
  if (!token) {
    const authHeader = c.req.header("Authorization");
    if (authHeader?.startsWith("Bearer ")) token = authHeader.slice(7).trim();
  }
  if (!ownerId && token) {
    const appJwt = await verifyAccessToken(token);
    if (appJwt) ownerId = appJwt.sub;
  }
  if (!ownerId) {
    return c.json({ error: "Unauthorized. Token is missing or invalid." }, 401);
  }

  const signedState = signOAuthState(ownerId, "user");
  const oauthUrl = `https://oauth.zalo.me/v2.0/auth?app_id=${ZALO_APP_ID}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&state=${encodeURIComponent(signedState)}`;
  return c.redirect(oauthUrl);
});

// GET /zalo/auth/zalo/callback - Tiếp nhận callback từ Zalo OAuth
zaloRoutes.get("/auth/zalo/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");

  if (!code) {
    return c.json({ error: "Authorization code is missing from Zalo callback" }, 400);
  }

  const verifiedOwnerId = verifyOAuthState(state, "user");
  if (!verifiedOwnerId) {
    return c.json({ error: "Invalid or expired OAuth state" }, 403);
  }

  try {
    // Exchange code for Zalo Access Token
    const tokenResponse = await fetchWithTimeout("https://oauth.zalo.me/v2.0/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        secret_key: ZALO_APP_SECRET,
      },
      body: new URLSearchParams({
        app_id: ZALO_APP_ID,
        code: code as string,
        grant_type: "authorization_code",
      }),
    }, 10000);

    const tokenData = await tokenResponse.json();
    if (tokenData.error || !tokenData.access_token) {
      throw new Error(tokenData.error_description || "Failed to fetch Zalo token");
    }

    const accessToken = tokenData.access_token;
    const refreshToken = tokenData.refresh_token || "";
    const expiresIn = Number(tokenData.expires_in || 3600);

    // Retrieve Zalo User Profile
    const profileResponse = await fetchWithTimeout("https://graph.zalo.me/v2.0/me?fields=id,name,picture", {
      headers: { access_token: accessToken },
    }, 10000);
    const profileData = await profileResponse.json();
    if (profileData.error) {
      throw new Error(profileData.message || "Failed to fetch Zalo profile");
    }

    const zaloUserId = profileData.id;
    const name = profileData.name;

    await saveZaloConnection({
      owner_id: verifiedOwnerId,
      connection_type: "USER",
      zalo_user_id: zaloUserId,
      access_token_encrypted: encryptToken(accessToken),
      refresh_token_encrypted: encryptToken(refreshToken),
      access_token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      refresh_token_expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      status: "ACTIVE",
    });

    const clientRedirectUrl = `${env.WEB_ADMIN_URL}/owner/settings?tab=zalo&zalo_login_success=true&name=${encodeURIComponent(name)}&zalo_id=${encodeURIComponent(String(zaloUserId))}`;
    return c.redirect(clientRedirectUrl);

  } catch (err: any) {
    console.error("Zalo Login OAuth exchange failed:", err);
    return c.json({ error: `Đăng nhập Zalo thất bại: ${err.message}` }, 500);
  }
});

// POST /zalo/auth/zalo/disconnect - Hủy liên kết đăng nhập Zalo
zaloRoutes.post("/auth/zalo/disconnect", requireAuth, async (c) => {
  const user = c.get("user");
  await deleteZaloConnection(user.id, "USER");

  // Auditing
  console.info(JSON.stringify({
    audit_event: "ZALO_DISCONNECT_SUCCESS",
    user_id: user.id,
    timestamp: new Date().toISOString(),
  }));

  return c.json({ ok: true, message: "Đã hủy liên kết đăng nhập Zalo." });
});

// -------------------------------------------------------------
// 2. ZALO OFFICIAL ACCOUNT (KẾT NỐI OA & ĐỒNG BỘ TEMPLATES)
// -------------------------------------------------------------

// GET /zalo/integrations/zalo-oa/connect - Khởi chạy liên kết Zalo OA
zaloRoutes.get("/integrations/zalo-oa/connect", async (c) => {
  let userId: string | null = null;

  // Try to get token from query param or Auth header
  let token = c.req.query("token");
  if (!token) {
    const authHeader = c.req.header("Authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7);
    }
  }

  if (token) {
    const appJwt = await verifyAccessToken(token);
    if (appJwt) {
      userId = appJwt.sub;
    }
  }

  // Fallback to checking logged-in user in context if middleware is ever used
  if (!userId) {
    const user = c.get("user");
    if (user) userId = user.id;
  }

  if (!userId) {
    return c.json({ error: "Unauthorized. Token is missing or invalid." }, 401);
  }

  const baseUrl = getBaseUrl(c);
  const redirectUri = `${baseUrl}/api/integrations/zalo-oa/callback`;
  const signedState = signOAuthState(userId, "oa");

  const oauthUrl = `https://oauth.zalo.me/v2.0/oa/auth?app_id=${ZALO_APP_ID}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&state=${encodeURIComponent(signedState)}`;
  return c.redirect(oauthUrl);
});

// GET /zalo/integrations/zalo-oa/callback - Callback nhận mã Token kết nối OA
zaloRoutes.get("/integrations/zalo-oa/callback", async (c) => {
  const code = c.req.query("code");
  const rawState = c.req.query("state");

  if (!code || !rawState) {
    return c.json({ error: "Code or owner state parameters are missing" }, 400);
  }

  const ownerId = verifyOAuthState(rawState, "oa");
  if (!ownerId) {
    return c.json({ error: "Invalid or expired OAuth state" }, 403);
  }

  try {
    // Exchange OA Code for Access & Refresh Tokens
    const tokenResponse = await fetchWithTimeout("https://oauth.zalo.me/v2.0/oa/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        secret_key: ZALO_APP_SECRET,
      },
      body: new URLSearchParams({
        app_id: ZALO_APP_ID,
        code: code as string,
        grant_type: "authorization_code",
      }),
    }, 10000);

    const tokenData = await tokenResponse.json();
    if (tokenData.error || !tokenData.access_token) {
      throw new Error(tokenData.error_description || "Failed to exchange OA Zalo code");
    }

    const accessToken = tokenData.access_token;
    const refreshToken = tokenData.refresh_token || "";
    const expiresIn = Number(tokenData.expires_in || 3600);

    // Fetch OA Profile Information
    const oaResponse = await fetchWithTimeout("https://openapi.zalo.me/v2.0/oa/getoa", {
      headers: { access_token: accessToken },
    }, 10000);
    const oaData = await oaResponse.json();
    if (oaData.error !== 0) {
      throw new Error(oaData.message || "Failed to fetch OA Profile details");
    }

    const oaId = oaData.data?.oa_id;
    const oaName = oaData.data?.name;
    const oaAvatar = oaData.data?.avatar;

    // Encrypt tokens and save OA connection to DB
    await saveZaloConnection({
      owner_id: ownerId,
      connection_type: "OA",
      oa_id: oaId,
      oa_name: oaName,
      oa_avatar: oaAvatar,
      access_token_encrypted: encryptToken(accessToken),
      refresh_token_encrypted: encryptToken(refreshToken),
      access_token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      refresh_token_expires_at: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      status: "ACTIVE",
    });

    // Automatically import/sync templates
    await syncActiveOATemplates(ownerId, oaId);

    // Redirect client back to settings with success parameter
    const clientRedirectUrl = `${env.WEB_ADMIN_URL}/owner/settings?tab=zalo&zalo_oa_success=true&oa_name=${encodeURIComponent(oaName || "")}`;
    return c.redirect(clientRedirectUrl);

  } catch (err: any) {
    console.error("Zalo OA OAuth callback failure:", err);
    return c.json({ error: `Kết nối Zalo OA thất bại: ${err.message}` }, 500);
  }
});

// GET /zalo/integrations/zalo-oa/status - Lấy trạng thái kết nối & danh sách templates & logs
zaloRoutes.get("/integrations/zalo-oa/status", requireAuth, async (c) => {
  const user = c.get("user");
  const db = c.get("supabase");

  const [zaloUserConn, zaloOAConn] = await Promise.all([
    getZaloConnection(user.id, "USER"),
    getZaloConnection(user.id, "OA"),
  ]);

  let templates: any[] = [];
  if (zaloOAConn && zaloOAConn.oa_id) {
    templates = await getActiveTemplates(user.id, zaloOAConn.oa_id);
  }

  // Fetch real Connection / Message Event logs scoped strictly to this owner via inner join
  const { data: dbLogs, error: logsError } = await db
    .from("invoice_zalo_notifications")
    .select("id, invoice_id, phone_number, template_id, send_status, error_message, sent_at, created_at, invoices!inner(payment_code, user_id)")
    .eq("invoices.user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (logsError && !isMissingZaloNotificationsTableError(logsError)) {
    console.warn("[zalo] Could not load invoice Zalo notification logs:", logsError.message);
  }
  const logs = dbLogs || [];

  return c.json({
    connectedUser: zaloUserConn
      ? {
          zaloUserId: zaloUserConn.zalo_user_id,
          status: zaloUserConn.status,
        }
      : null,
    connectedOA: zaloOAConn
      ? {
          oaId: zaloOAConn.oa_id,
          oaName: zaloOAConn.oa_name,
          oaAvatar: zaloOAConn.oa_avatar,
          status: zaloOAConn.status,
          expiresAt: zaloOAConn.access_token_expires_at,
        }
      : null,
    templates,
    logs: logs.map((log: any) => ({
      id: log.id,
      invoiceId: log.invoice_id,
      phone: log.phone_number,
      template: log.template_id,
      status: log.send_status,
      error: log.error_message,
      sentAt: log.sent_at || log.created_at,
      paymentCode: log.invoices?.payment_code || "N/A",
    })),
  });
});

// POST /zalo/integrations/zalo-oa/disconnect - Ngắt kết nối Zalo OA
zaloRoutes.post("/integrations/zalo-oa/disconnect", requireAuth, async (c) => {
  const user = c.get("user");
  await deleteZaloConnection(user.id, "OA");

  return c.json({ ok: true, message: "Đã ngắt kết nối Zalo Official Account thành công." });
});

// -------------------------------------------------------------
// 3. INVOICE MESSAGING (GỬI TIN NHẮN HÓA ĐƠN TRỌ)
// -------------------------------------------------------------

// Helper to construct invoice Zalo template message payload
async function constructInvoicePayload(db: any, invoiceId: string, user: any) {
  // Query invoice, room, contract, tenant details
  const invoice = await db.from("invoices").select("*").eq("id", invoiceId).eq("user_id", user.id).single();
  if (invoice.error || !invoice.data) throw new Error("Invoice not found");

  const inv = invoice.data;

  // Confirming invoice state check: must NOT be draft
  if (inv.status === "draft") {
    throw new Error("Không thể gửi hóa đơn ở trạng thái bản thảo (Draft). Vui lòng chốt hóa đơn trước.");
  }

  const [itemsRes, roomRes, contractRes] = await Promise.all([
    db.from("invoice_items").select("*").eq("invoice_id", invoiceId).eq("user_id", user.id),
    db.from("rooms").select("*").eq("id", inv.room_id).eq("user_id", user.id).maybeSingle(),
    db.from("contracts").select("*").eq("id", inv.contract_id).eq("user_id", user.id).maybeSingle(),
  ]);

  const contract = contractRes.data;
  if (!contract) throw new Error("Contract not found for invoice");

  const tenantRes = await db.from("tenants").select("*").eq("id", contract.tenant_id).eq("user_id", user.id).maybeSingle();
  const tenant = tenantRes.data;
  if (!tenant) throw new Error("Tenant not found for contract");

  const items = itemsRes.data || [];

  // Calculate electric and water service amounts
  const electricItem = items.find((i: any) => i.name.toLowerCase().includes("dien") || i.name.toLowerCase().includes("electric"));
  const waterItem = items.find((i: any) => i.name.toLowerCase().includes("nuoc") || i.name.toLowerCase().includes("water"));
  const otherItems = items.filter((i: any) => i.id !== electricItem?.id && i.id !== waterItem?.id);

  const electricAmount = electricItem ? Number(electricItem.amount || 0) : 0;
  const waterAmount = waterItem ? Number(waterItem.amount || 0) : 0;
  const serviceAmount = otherItems.reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0);

  const billingPeriod = `Tháng ${inv.month}/${inv.year}`;
  const dueDate = inv.due_date || new Date(inv.year, inv.month - 1, 5).toISOString().split("T")[0];

  // Dynamic invoice URL
  const clientUrl = process.env.NEXT_PUBLIC_CLIENT_URL || "http://localhost:3001";
  const invoiceUrl = `${clientUrl}/public/invoices/${invoiceId}/receipt`;

  return {
    invoice: inv,
    tenant,
    payload: {
      customer_name: tenant.name || "Khách thuê",
      room_name: roomRes.data?.name || "N/A",
      billing_period: billingPeriod,
      room_amount: String(inv.room_fee || 0),
      electric_amount: String(electricAmount),
      water_amount: String(waterAmount),
      service_amount: String(serviceAmount),
      total_amount: String(inv.total_amount || 0),
      due_date: dueDate,
      invoice_url: invoiceUrl,
    },
  };
}

// POST /zalo/invoices/:invoiceId/send-zalo - Gửi tin nhắn hóa đơn đơn lẻ
zaloRoutes.get("/invoices/:invoiceId/image", requireAuth, async (c) => {
  const user = c.get("user");
  const invoiceId = c.req.param("invoiceId");
  try {
    const image = await renderInvoiceImageBuffer(user.id, invoiceId);
    return new Response(image, {
      headers: {
        "content-type": "image/png",
        "content-disposition": `inline; filename="hoa-don-${invoiceId}.png"`,
        "cache-control": "no-store",
      },
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || "Không tạo được ảnh hóa đơn." }, 400);
  }
});

zaloRoutes.post("/invoices/:invoiceId/send-zalo", requireAuth, async (c) => {
  const user = c.get("user");
  const invoiceId = c.req.param("invoiceId");
  const parsed = await c.req.json().catch(() => ({}));
  const body = sendZaloSchema.safeParse(parsed);
  if (!body.success) return c.json({ error: "Dữ liệu điện thoại không hợp lệ." }, 400);
  try {
    const result = await sendInvoiceImageViaZca(user.id, invoiceId, body.data.phoneNumber);
    return c.json({
      success: true,
      message: "Đã gửi ảnh hóa đơn PNG qua Zalo.",
      data: result,
    });
  } catch (err: any) {
    console.error("ZCA invoice image sending error:", err);
    return c.json({ success: false, error: err.message || "Gửi ảnh hóa đơn qua Zalo thất bại." }, 400);
  }
});

// POST /zalo/deposits/:depositId/send-zalo - Gửi phiếu đặt cọc kèm ảnh QR qua Zalo
const sendDepositZaloSchema = z.object({
  phoneNumber: z.string().min(9).max(15).optional(),
  imageBase64: z.string().max(10_000_000).optional(),
});

zaloRoutes.post("/deposits/:depositId/send-zalo", requireAuth, async (c) => {
  const user = c.get("user");
  const depositId = c.req.param("depositId");
  const parsed = await c.req.json().catch(() => ({}));
  const body = sendDepositZaloSchema.safeParse(parsed);
  if (!body.success) return c.json({ error: "Dữ liệu gửi Zalo không hợp lệ." }, 400);
  try {
    const result = await sendDepositBillViaZca(user.id, depositId, body.data.phoneNumber, body.data.imageBase64);
    return c.json({
      success: true,
      message: "Đã gửi phiếu đặt cọc qua Zalo.",
      data: result,
    });
  } catch (err: any) {
    console.error("ZCA deposit bill sending error:", err);
    return c.json({ success: false, error: err.message || "Gửi phiếu đặt cọc qua Zalo thất bại." }, 400);
  }
});

// POST /zalo/invoices/:invoiceId/send-reminder-zalo - Gửi tin nhắn nhắc nợ, không đính kèm ảnh hóa đơn.
zaloRoutes.post("/invoices/:invoiceId/send-reminder-zalo", requireAuth, async (c) => {
  const user = c.get("user");
  const invoiceId = c.req.param("invoiceId");
  const parsed = await c.req.json().catch(() => ({}));
  const body = sendZaloSchema.safeParse(parsed);
  if (!body.success) return c.json({ error: "Dữ liệu điện thoại không hợp lệ." }, 400);
  try {
    const result = await sendPaymentReminderViaZca(user.id, invoiceId, body.data.phoneNumber);
    return c.json({ success: true, message: "Đã gửi tin nhắn nhắc nợ qua Zalo.", data: result });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || "Không gửi được nhắc nợ qua Zalo." }, 400);
  }
});

// POST /zalo/invoices/:invoiceId/resend-zalo - Gửi lại hóa đơn Zalo (Retry)
zaloRoutes.post("/invoices/:invoiceId/resend-zalo", requireAuth, async (c) => {
  const user = c.get("user");
  const invoiceId = c.req.param("invoiceId");
  const db = c.get("supabase");

  try {
    const { invoice, tenant, payload } = await constructInvoicePayload(db, invoiceId, user);

    const targetPhone = tenant.phone;
    if (!targetPhone) {
      return c.json({ code: "MISSING_PHONE_NUMBER", message: "Khách thuê chưa cấu hình số điện thoại." }, 400);
    }

    const oaConn = await getZaloConnection(user.id, "OA");
    if (!oaConn || !oaConn.oa_id) {
      return c.json({ error: "Zalo Official Account chưa kết nối." }, 400);
    }

    // Get previous notification log to increment retry count
    const { data: prevLog } = await db
      .from("invoice_zalo_notifications")
      .select("*")
      .eq("invoice_id", invoiceId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const retryCount = prevLog ? (prevLog.retry_count || 0) + 1 : 1;

    const logData: ZaloNotificationLog = {
      invoice_id: invoiceId,
      tenant_id: tenant.id,
      phone_number: targetPhone,
      template_id: "zbs_invoice_v1",
      message_payload: payload,
      send_status: "PENDING",
      retry_count: retryCount,
    };

    const { data: insertedLog, error: logErr } = await db
      .from("invoice_zalo_notifications")
      .insert(logData)
      .select("id")
      .single();
    if (logErr) throw new Error(`Lỗi tạo lịch sử gửi tin: ${logErr.message}`);
    const logId = insertedLog.id;

    const sendResult = await sendZBSNotification(logData, user.id);

    if (sendResult.success) {
      await db
        .from("invoice_zalo_notifications")
        .update({
          send_status: "SENT",
          zalo_message_id: sendResult.msgId,
          sent_at: new Date().toISOString(),
        })
        .eq("id", logId);
      return c.json({ success: true, message: "Đã gửi lại hóa đơn Zalo thành công!" });
    } else {
      await db
        .from("invoice_zalo_notifications")
        .update({
          send_status: "FAILED",
          error_code: sendResult.errCode,
          error_message: sendResult.errMsg,
        })
        .eq("id", logId);
      return c.json({
        success: false,
        error: `Gửi lại Zalo thất bại (${sendResult.errCode}): ${sendResult.errMsg}`,
      }, 400);
    }

  } catch (err: any) {
    return c.json({ error: err.message || "Gửi lại thất bại." }, 500);
  }
});

// POST /zalo/invoices/send-zalo-bulk - Gửi hàng loạt hóa đơn qua Zalo (Hỗ trợ fault-tolerance)
zaloRoutes.post("/invoices/send-zalo-bulk", requireAuth, async (c) => {
  const user = c.get("user");
  const parsed = await c.req.json().catch(() => ({}));
  const body = bulkSendZaloSchema.safeParse(parsed);
  if (!body.success) return c.json({ error: "Danh sách hóa đơn hoặc số điện thoại không hợp lệ." }, 400);

  const { invoiceIds, phonesMap = {} } = body.data;
  if (c.req.query("mode") === "sync") {
    const summary = await sendInvoicesBulkViaZca(user.id, invoiceIds, phonesMap);
    return c.json({ success: true, data: summary });
  }
  const job = startInvoicesBulkZcaJob(user.id, invoiceIds, phonesMap);
  return c.json({ success: true, data: job });
});

zaloRoutes.get("/invoices/send-zalo-bulk/:jobId", requireAuth, async (c) => {
  const user = c.get("user");
  const job = await getInvoicesBulkZcaJob(user.id, c.req.param("jobId"));
  if (!job) return c.json({ success: false, error: "Không tìm thấy tiến trình gửi Zalo hoặc tiến trình đã hết hạn." }, 404);
  return c.json({ success: true, data: job });
});

// GET /zalo/invoices/:invoiceId/zalo-history - Lấy lịch sử gửi tin của hóa đơn cụ thể
zaloRoutes.get("/invoices/:invoiceId/zalo-history", requireAuth, async (c) => {
  const user = c.get("user");
  const invoiceId = c.req.param("invoiceId");
  const db = c.get("supabase");

  const { data: invoice, error: invErr } = await db
    .from("invoices")
    .select("id")
    .eq("id", invoiceId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (invErr || !invoice) {
    return c.json({ error: "Không tìm thấy hóa đơn hoặc không có quyền truy cập." }, 404);
  }

  const { data, error } = await db
    .from("invoice_zalo_notifications")
    .select("*")
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingZaloNotificationsTableError(error)) {
      return c.json({ data: [], warning: "Zalo history table is not available yet." });
    }
    return c.json({ error: error.message }, 500);
  }
  return c.json({ data: data || [] });
});

export default zaloRoutes;
