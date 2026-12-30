import { Hono } from "hono";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";
import { supabaseAdmin } from "../lib/supabase.js";
import {
  generateAccessToken,
  hashToken,
  generateRefreshToken,
  addDays,
  User,
} from "../lib/auth.js";
import { parseJson } from "../utils/validation.js";
import { requireAuth, getClientIp, getDeviceInfo, revokeAccessToken, clearAuthCacheForUser, publicAuthRateLimit } from "../middleware/auth.js";
import type { AppEnv } from "../types.js";
import { env } from "../config/env.js";
import { isRedisEnabled, redisDel, redisGetJson, redisSetJson } from "../lib/redis.js";
import { buildProfileAuthMeta, getUserProfile, isOwnerAutoApproveEnabled, isOwnerRequireProfileFormEnabled } from "../lib/profileStore.js";
import { getRoleId } from "../lib/roles.js";
import {
  buildTrustedOrigins,
  isNativeClientPlatform,
  isTrustedBrowserOrigin,
} from "../security/origins.js";

const authRoutes = new Hono<AppEnv>();

const isProd = process.env.NODE_ENV === "production";
const trustedBrowserOrigins = buildTrustedOrigins([
  ...env.CORS_ORIGINS,
  env.WEB_ADMIN_URL,
  env.SITE_URL,
]);
const cookieOptions = `Path=/; HttpOnly; SameSite=${isProd ? "None" : "Lax"}; Max-Age=${env.REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60}${isProd ? "; Secure" : ""}`;
const REFRESH_REPLAY_GRACE_MS = 10_000;

// TODO: Chuyá»ƒn sang Redis náº¿u triá»ƒn khai nhiá»u instance backend (Horizontal Scaling)
const recentRefreshRotations = new Map<
  string,
  {
    userId: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: string;
    user: any;
    nextSessionId: string;
    expiresAtMs: number;
  }
>();

const setRefreshCookie = (c: any, refreshToken: string) => {
  c.header("Set-Cookie", `refreshToken=${encodeURIComponent(refreshToken)}; ${cookieOptions}`, { append: true });
};

const clearAuthCookies = (c: any) => {
  const isProd = process.env.NODE_ENV === "production";
  const secure = isProd ? "; Secure" : "";
  const sameSite = isProd ? "None" : "Lax";
  c.header("Set-Cookie", `accessToken=; Path=/; Max-Age=0; SameSite=${sameSite}${secure}`);
  c.header("Set-Cookie", `refreshToken=; Path=/auth; Max-Age=0; HttpOnly; SameSite=${sameSite}${secure}`, { append: true });
  c.header("Set-Cookie", `refreshToken=; Path=/; Max-Age=0; HttpOnly; SameSite=${sameSite}${secure}`, { append: true });
};

const getCookieValue = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!cookie) return null;
  return decodeURIComponent(cookie.slice(name.length + 1));
};

const deleteUserScopedRows = async (table: string, column: string, userId: string) => {
  const { error } = await supabaseAdmin.from(table).delete().eq(column, userId);
  if (!error) return null;
  if (["42P01", "42703", "PGRST204", "PGRST205"].includes(error.code)) return null;
  if (String(error.message || "").includes("schema cache")) return null;
  return error;
};

const purgeDeletedUserForSignup = async (userId: string) => {
  const orderedDeletes: Array<[string, string?]> = [
    ["zalo_notification_logs", "owner_id"],
    ["zalo_templates", "owner_id"],
    ["zalo_connections", "owner_id"],
    ["payment_webhook_events"],
    ["payment_channels"],
    ["deposit_refunds"],
    ["invoice_payments"],
    ["invoice_items"],
    ["meter_readings"],
    ["contract_services"],
    ["deposits"],
    ["invoices"],
    ["contracts"],
    ["tenant_accounts"],
    ["tenant_sessions"],
    ["tenant_notifications"],
    ["tenant_devices"],
    ["tenants"],
    ["services"],
    ["rooms"],
    ["room_types"],
    ["boarding_houses", "owner_id"],
    ["trading_items"],
    ["trading_categories"],
    ["transactions"],
    ["categories"],
    ["wallets"],
    ["bank_configs"],
    ["social_accounts"],
    ["user_profiles"],
    ["refresh_tokens"],
    ["login_logs"],
    ["fcm_tokens"],
    ["notifications"],
  ];

  for (const [table, column] of orderedDeletes) {
    const error = await deleteUserScopedRows(table, column || "user_id", userId);
    if (error) throw error;
  }

  const { error } = await supabaseAdmin.from("users").delete().eq("id", userId);
  if (error) throw error;

  try {
    await supabaseAdmin.auth.admin.deleteUser(userId);
  } catch (error) {
    console.warn("Unable to delete legacy auth.users record during signup reset.", error);
  }
};

const googleAuthSchema = z.object({
  idToken: z.string().min(10),
});

const ownerGoogleAuthSchema = z.object({
  idToken: z.string().optional(),
});

const BCRYPT_ROUNDS = 10;
const USERNAME_PATTERN = /^[a-zA-Z0-9._@-]{3,60}$/;

const ownerIdentifierField = z
  .string()
  .trim()
  .min(3, "Tên đăng nhập phải có ít nhất 3 ký tự.")
  .max(255, "Tên đăng nhập quá dài.")
  .regex(USERNAME_PATTERN, "Tên đăng nhập chỉ gồm chữ cái, số và ký tự . _ - @ (không có khoảng trắng).");

const ownerRegisterSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Vui lòng nhập họ tên (tối thiểu 2 ký tự).")
      .max(100, "Họ tên tối đa 100 ký tự."),
    username: ownerIdentifierField.optional(),
    email: ownerIdentifierField.optional(),
    password: z
      .string()
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
  })
  .refine((data) => Boolean(data.username || data.email), {
    message: "Vui lòng nhập tên đăng nhập.",
    path: ["username"],
  });

const ownerPasswordLoginSchema = z
  .object({
    username: ownerIdentifierField.optional(),
    email: ownerIdentifierField.optional(),
    password: z
      .string()
      .min(8, "Mật khẩu phải có ít nhất 8 ký tự.")
      .max(128, "Mật khẩu tối đa 128 ký tự."),
  })
  .refine((data) => Boolean(data.username || data.email), {
    message: "Vui lòng nhập tên đăng nhập.",
    path: ["username"],
  });

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const adminLoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

const ADMIN_LOGIN_MAX_FAILURES = 5;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_FAILURE_DELAY_MS = 800;
const adminLoginFailures = new Map<string, { count: number; resetAt: number }>();

const ADMIN_LOCK_REDIS_PREFIX = "trocare:admin-lock:";

const adminLoginLockRemainingMs = async (ip: string, now: number): Promise<number> => {
  const record = adminLoginFailures.get(ip);
  if (record) {
    if (now >= record.resetAt) {
      adminLoginFailures.delete(ip);
    } else if (record.count >= ADMIN_LOGIN_MAX_FAILURES) {
      return record.resetAt - now;
    }
  }
  if (isRedisEnabled()) {
    const remote = await redisGetJson<{ count: number; resetAt: number }>(`${ADMIN_LOCK_REDIS_PREFIX}${ip}`);
    if (remote && now < remote.resetAt && remote.count >= ADMIN_LOGIN_MAX_FAILURES) {
      adminLoginFailures.set(ip, remote);
      return remote.resetAt - now;
    }
  }
  return 0;
};

const recordAdminLoginFailure = async (ip: string, now: number): Promise<void> => {
  if (adminLoginFailures.size > 5000) {
    for (const [key, record] of adminLoginFailures) {
      if (now >= record.resetAt) adminLoginFailures.delete(key);
    }
  }
  let record = adminLoginFailures.get(ip);
  if (!record && isRedisEnabled()) {
    const remote = await redisGetJson<{ count: number; resetAt: number }>(`${ADMIN_LOCK_REDIS_PREFIX}${ip}`);
    if (remote && now < remote.resetAt) record = remote;
  }
  if (!record || now >= record.resetAt) {
    record = { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS };
  } else {
    record = { count: record.count + 1, resetAt: record.resetAt };
  }
  adminLoginFailures.set(ip, record);
  if (isRedisEnabled()) {
    await redisSetJson(`${ADMIN_LOCK_REDIS_PREFIX}${ip}`, record, Math.ceil((record.resetAt - now) / 1000));
  }
};

const clearAdminLoginFailure = async (ip: string): Promise<void> => {
  adminLoginFailures.delete(ip);
  if (isRedisEnabled()) {
    await redisDel(`${ADMIN_LOCK_REDIS_PREFIX}${ip}`);
  }
};

const safeEqual = (a: string, b: string) => {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
};

let googleOAuth2Client: OAuth2Client | null = null;



function getGoogleClient(): OAuth2Client {
  if (!googleOAuth2Client && env.GOOGLE_CLIENT_ID) {
    googleOAuth2Client = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  }
  return googleOAuth2Client!;
}

const getGoogleClientAudiences = () => {
  const audiences = [env.GOOGLE_CLIENT_ID, ...env.GOOGLE_CLIENT_IDS.split(",")]
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set(audiences)];
};

const safeSupabaseError = (error: any) => ({
  code: error?.code,
  message: error?.message,
  details: error?.details,
  hint: error?.hint,
});

const redactAuditDetails = (details: Record<string, any>) => {
  const redacted: Record<string, any> = {};
  for (const [key, value] of Object.entries(details)) {
    if (/token|secret|credential|authorization|cookie/i.test(key)) {
      redacted[key] = "[REDACTED]";
    } else if (typeof value === "string" && /^https?:\/\//i.test(value)) {
      try {
        const url = new URL(value);
        redacted[key] = `${url.origin}${url.pathname ? "/[path]" : ""}`;
      } catch {
        redacted[key] = "[REDACTED_URL]";
      }
    } else {
      redacted[key] = value;
    }
  }
  return redacted;
};

const cleanupRecentRefreshRotations = () => {
  const now = Date.now();
  for (const [tokenHash, entry] of recentRefreshRotations.entries()) {
    if (entry.expiresAtMs <= now) {
      recentRefreshRotations.delete(tokenHash);
    }
  }
};

async function logLoginAttempt(
  userId: string | null,
  success: boolean,
  failReason?: string,
  ip = "unknown",
  deviceInfo = "unknown",
) {
  // Structured audit log
  console.info(JSON.stringify({
    audit_event: success ? "LOGIN_SUCCESS" : "LOGIN_FAILED",
    user_id: userId,
    fail_reason: failReason,
    timestamp: new Date().toISOString(),
  }));

  const { error } = await supabaseAdmin.from("login_logs").insert({
    user_id: userId,
    provider: "GOOGLE",
    success,
    fail_reason: failReason,
    ip_address: ip || "unknown",
    device_info: deviceInfo || "unknown",
  });
  if (error) console.error("Failed to log login attempt:", error);
}

const auditLog = (event: string, userId: string | null, details: Record<string, any> = {}) => {
  console.info(JSON.stringify({
    audit_event: event,
    user_id: userId,
    timestamp: new Date().toISOString(),
    ...redactAuditDetails(details)
  }));
};

async function handleGoogleAuth(idToken: string, ip: string, deviceInfo: string) {

  // Development-only fast-path: skip external Google API call for mock tokens
  if (process.env.NODE_ENV !== "production" && idToken === "mock-id-token") {
    return upsertOwnerGoogleUser({
      googleId: "mock-google-id-for-testing",
      email: "mockuser@example.com",
      name: "Mock User",
      avatar: null,
      isProfileCompleted: true,
    });
  }

  let ticket;
  try {
    ticket = await getGoogleClient().verifyIdToken({
      idToken,
      audience: getGoogleClientAudiences(),
    });
  } catch (e) {
    await logLoginAttempt(null, false, "TOKEN_INVALID", ip, deviceInfo);
    return { error: { code: "TOKEN_INVALID", message: "Xác thực Google thất bại." }, status: 401 };
  }
  const payload = ticket.getPayload();

  if (!payload || !payload.email || payload.email_verified !== true) {
    await logLoginAttempt(null, false, "EMAIL_NOT_VERIFIED", ip, deviceInfo);
    return { error: { code: "TOKEN_INVALID", message: "Email Google chưa được xác minh." }, status: 401 };
  }

  const googleId = payload.sub;
  const email = payload.email.toLowerCase();
  const name = payload.name;
  const avatar = payload.picture;

  let existingUser: any = null;
  let findError: any = null;
  {
    const byGoogle = await supabaseAdmin
      .from("users")
      .select("*, user_profiles(*)")
      .eq("google_id", googleId)
      .maybeSingle();
    existingUser = byGoogle.data;
    findError = byGoogle.error;
    if (!existingUser && !findError) {
      const byEmail = await supabaseAdmin
        .from("users")
        .select("*, user_profiles(*)")
        .eq("email", email)
        .maybeSingle();
      existingUser = byEmail.data;
      findError = byEmail.error;
    }
  }

  if (findError && findError.code !== "PGRST116") {
    console.error("Error finding user:", findError);
    return { error: { code: "SERVER_ERROR", message: "Lỗi server." }, status: 500 };
  }

  const preFetchedProfile = existingUser?.user_profiles
    ? (Array.isArray(existingUser.user_profiles) ? existingUser.user_profiles[0] : existingUser.user_profiles)
    : null;

  let isNewUser = false;
  if (!existingUser) {
    isNewUser = true;
    const [ownerBasicRoleId, requireForm, autoApprove] = await Promise.all([
      getRoleId("OWNER_BASIC"),
      isOwnerRequireProfileFormEnabled(),
      isOwnerAutoApproveEnabled(),
    ]);
    const effectiveIsProfileCompleted = !requireForm;
    const effectiveStep = effectiveIsProfileCompleted
      ? (autoApprove ? "DONE" : "PENDING_APPROVAL")
      : "COMPLETE_PROFILE";
    const initialStatus = effectiveStep === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "ACTIVE";
    const { data: newUser, error: createError } = await supabaseAdmin
      .from("users")
      .insert({
        google_id: googleId,
        email,
        name,
        avatar,
        role: "OWNER",
        role_id: ownerBasicRoleId, // OWNER_BASIC default
        status: initialStatus,
        provider: "GOOGLE",
        is_profile_completed: effectiveIsProfileCompleted,
        onboarding_step: effectiveStep,
        last_login_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (createError) {
      console.error("Error creating user:", createError);
      return { error: { code: "SERVER_ERROR", message: `[AUTH_ROUTE_001] Không thể tạo tài khoản: ${createError.message}` }, status: 500 };
    }
    existingUser = newUser;
  } else {
    if (existingUser.status === "BLOCKED") {
      await logLoginAttempt(existingUser.id, false, "ACCOUNT_BLOCKED", ip, deviceInfo);
      return { error: { code: "ACCOUNT_BLOCKED", message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên." }, status: 403 };
    }

    if (existingUser.status === "REJECTED") {
      await logLoginAttempt(existingUser.id, false, "ACCOUNT_REJECTED", ip, deviceInfo);
      return { error: { code: "ACCOUNT_REJECTED", message: "Tài khoản của bạn chưa được duyệt hoặc đã bị từ chối." }, status: 403 };
    }

    if (existingUser.status === "DELETED") {
      await logLoginAttempt(existingUser.id, false, "ACCOUNT_DELETED", ip, deviceInfo);
      return { error: { code: "ACCOUNT_DELETED", message: "Tài khoản đã bị xóa." }, status: 403 };
    }

    // Check if user info actually changed
    const needsUpdate = 
      existingUser.google_id !== googleId ||
      existingUser.name !== name ||
      existingUser.avatar !== avatar;

    const updatePayload = {
      google_id: googleId,
      name,
      avatar,
      last_login_at: new Date().toISOString(),
    };

    if (needsUpdate) {
      const { data: updatedUser, error: updateError } = await supabaseAdmin
        .from("users")
        .update(updatePayload)
        .eq("id", existingUser.id)
        .select()
        .single();

      if (updateError) {
        console.error("Error updating existing user during login:", updateError);
      } else if (updatedUser) {
        existingUser = updatedUser;
      }
    } else {
      // Async non-blocking update of last_login_at (saves ~200-300ms)
      supabaseAdmin
        .from("users")
        .update({ last_login_at: updatePayload.last_login_at })
        .eq("id", existingUser.id)
        .then(({ error }) => {
          if (error) console.error("Async last_login_at update failed:", error);
        });
    }
  }

  await logLoginAttempt(existingUser.id, true, undefined, ip, deviceInfo);
  return createAuthResponse(existingUser, isNewUser, preFetchedProfile);
}

async function upsertOwnerGoogleUser(input: {
  email: string;
  googleId: string;
  name?: string | null;
  avatar?: string | null;
  isProfileCompleted?: boolean;
}) {
  const email = input.email.toLowerCase();
  const googleId = input.googleId;
  const ownerBasicRoleId = await getRoleId("OWNER_BASIC");
  const name = input.name;
  const avatar = input.avatar;
  const isProfileCompleted = input.isProfileCompleted ?? false;
  let existingUser: any = null;
  let findError: any = null;

  {
    const byGoogle = await supabaseAdmin
      .from("users")
      .select("*, user_profiles(*)")
      .eq("google_id", googleId)
      .maybeSingle();
    existingUser = byGoogle.data;
    findError = byGoogle.error;
    if (!existingUser && !findError) {
      const byEmail = await supabaseAdmin
        .from("users")
        .select("*, user_profiles(*)")
        .eq("email", email)
        .maybeSingle();
      existingUser = byEmail.data;
      findError = byEmail.error;
    }
  }

  if (findError && findError.code !== "PGRST116") {
    console.error("Error finding owner google user:", safeSupabaseError(findError));
    return { error: { code: "SERVER_ERROR", message: "Không thể kiểm tra tài khoản owner." }, status: 500 };
  }

  let preFetchedProfile = existingUser?.user_profiles
    ? (Array.isArray(existingUser.user_profiles) ? existingUser.user_profiles[0] : existingUser.user_profiles)
    : null;

  if (existingUser?.status === "DELETED") {
    try {
      await purgeDeletedUserForSignup(existingUser.id);
      existingUser = null;
      preFetchedProfile = null;
    } catch (error) {
      console.error("Failed to purge deleted owner before signup:", safeSupabaseError(error));
      return { error: { code: "SERVER_ERROR", message: "Không thể làm mới tài khoản đã xóa. Vui lòng thử lại." }, status: 500 };
    }
  }

  if (!existingUser) {
    // Automatically allow any email to be an owner when logging in via this portal
    const requireForm = await isOwnerRequireProfileFormEnabled();
    const autoApprove = await isOwnerAutoApproveEnabled();
    const effectiveIsProfileCompleted = requireForm ? isProfileCompleted : true;
    const effectiveStep = effectiveIsProfileCompleted
      ? (autoApprove ? "DONE" : "PENDING_APPROVAL")
      : "COMPLETE_PROFILE";

    const { data: createdUser, error: createError } = await supabaseAdmin
      .from("users")
      .insert({
        google_id: googleId,
        email,
        name,
        avatar,
        role: "OWNER",
        role_id: ownerBasicRoleId, // OWNER_BASIC default
        status: "ACTIVE",
        provider: "GOOGLE",
        is_profile_completed: effectiveIsProfileCompleted,
        onboarding_step: effectiveStep,
        last_login_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (createError || !createdUser) {
      console.error("Error creating owner google user:", safeSupabaseError(createError));
      return { error: { code: "SERVER_ERROR", message: "[AUTH_ROUTE_002] Không thể tạo tài khoản owner." }, status: 500 };
    }

    existingUser = createdUser;
  } else {
    // Auto-upgrade existing users to OWNER if they login via this portal
    if (existingUser.role === "USER") {
      const { data: upgradedUser } = await supabaseAdmin
        .from("users")
        .update({ role: "OWNER", role_id: ownerBasicRoleId })
        .eq("id", existingUser.id)
        .select()
        .single();
      if (upgradedUser) {
        existingUser = upgradedUser;
      }
    }

    // Backfill role_id for existing OWNER users without one assigned yet
    if (existingUser.role === "OWNER" && !existingUser.role_id) {
      supabaseAdmin
        .from("users")
        .update({ role_id: ownerBasicRoleId })
        .eq("id", existingUser.id)
        .then(({ error }) => {
          if (error) console.error("Backfill role_id failed:", error.message);
        });
    }

    if (!["OWNER", "SUPER_ADMIN"].includes(existingUser.role)) {
      return { error: { code: "OWNER_ACCESS_REQUIRED", message: "Tài khoản này không có quyền owner." }, status: 403 };
    }
    if (existingUser.status === "BLOCKED") {
      return { error: { code: "ACCOUNT_BLOCKED", message: "Tài khoản owner đã bị khóa." }, status: 403 };
    }
    if (existingUser.status === "REJECTED" || existingUser.onboarding_step === "REJECTED") {
      return { error: { code: "ACCOUNT_REJECTED", message: "Tài khoản owner chưa được duyệt hoặc đã bị từ chối." }, status: 403 };
    }
    // Check if user info actually changed
    const needsUpdate = 
      existingUser.google_id !== googleId ||
      existingUser.email !== email ||
      existingUser.name !== name ||
      existingUser.avatar !== avatar ||
      existingUser.provider !== "GOOGLE";

    const updatePayload = {
      google_id: googleId,
      email,
      name,
      avatar,
      provider: "GOOGLE",
      last_login_at: new Date().toISOString(),
    };

    if (needsUpdate) {
      const { data: updatedUser } = await supabaseAdmin
        .from("users")
        .update(updatePayload)
        .eq("id", existingUser.id)
        .select()
        .single();

      if (updatedUser) existingUser = updatedUser;
    } else {
      // Async non-blocking update of last_login_at (saves ~200-300ms)
      supabaseAdmin
        .from("users")
        .update({ last_login_at: updatePayload.last_login_at })
        .eq("id", existingUser.id)
        .then(({ error }) => {
          if (error) console.error("Async last_login_at update failed:", error);
        });
    }
  }

  return createAuthResponse(existingUser, false, preFetchedProfile);
}

async function handleOwnerGoogleAuth(idToken: string | undefined) {


  if (!idToken) {
    return { error: { code: "TOKEN_INVALID", message: "Thiếu Google credential." }, status: 400 };
  }

  if (process.env.NODE_ENV !== "production" && idToken === "mock-owner-google-token") {
    return upsertOwnerGoogleUser({
      googleId: "109755943978980298572",
      email: "namdinhnguyen2611@gmail.com",
      name: "Nam Nguyễn",
      avatar: "https://lh3.googleusercontent.com/a/ACg8ocI6xyVrrGXfxgxyKj5x8CdUantzwKgQ6ReY4kLY0A5Rk1bL3UMk=s96-c",
      isProfileCompleted: true,
    });
  }

  if (!env.GOOGLE_CLIENT_ID) {
    return { error: { code: "GOOGLE_OAUTH_NOT_CONFIGURED", message: "Backend chưa cấu hình Google OAuth client." }, status: 500 };
  }

  let ticket;
  try {
    ticket = await getGoogleClient().verifyIdToken({
      idToken,
      audience: getGoogleClientAudiences(),
    });
  } catch {
    return { error: { code: "TOKEN_INVALID", message: "Xác thực Google thất bại." }, status: 401 };
  }

  const payload = ticket.getPayload();
  if (!payload?.email || payload.email_verified !== true) {
    return { error: { code: "TOKEN_INVALID", message: "Email Google không hợp lệ hoặc chưa được xác minh." }, status: 401 };
  }

  return upsertOwnerGoogleUser({
    googleId: payload.sub,
    email: payload.email,
    name: payload.name,
    avatar: payload.picture,
  });
}

async function createAuthResponse(user: any, isNewUser: boolean, preFetchedProfile?: any) {
  const profileMeta = await buildProfileAuthMeta(user, preFetchedProfile);
  const sessionId = crypto.randomUUID();
  const authUser = {
    ...user,
    isProfileCompleted: profileMeta.isProfileCompleted,
    onboardingStep: profileMeta.onboardingStep,
    sessionId,
  };
  const accessToken = await generateAccessToken(authUser);
  const refreshToken = await generateRefreshToken();
  const tokenHash = await hashToken(refreshToken);
  const expiresAt = addDays(new Date(), env.REFRESH_TOKEN_EXPIRY_DAYS);

  const { error: refreshInsertError } = await supabaseAdmin.from("refresh_tokens").insert({
    id: sessionId,
    user_id: user.id,
    token_hash: tokenHash,
    expires_at: expiresAt.toISOString(),
  });

  if (refreshInsertError) {
    console.error("Error creating refresh token:", safeSupabaseError(refreshInsertError));
    throw new Error("Unable to create auth session");
  }

  return {
    accessToken,
    refreshToken,
    session: {
      access_token: accessToken,
      expires_at: expiresAt.toISOString(),
    },
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: profileMeta.approvalStatus,
      authProvider: user.provider,
      isNewUser,
      isProfileCompleted: profileMeta.isProfileCompleted,
      onboardingStep: profileMeta.onboardingStep,
      approvalStatus: profileMeta.approvalStatus,
    },
    profile: profileMeta.profile,
    nextStep: profileMeta.nextStep,
  };
}


// POST /auth/login — Admin Username/Password Login (password-verified only)
authRoutes.post("/login", publicAuthRateLimit("/auth/login", 15, 60_000), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = String(body.email || body.username || "").trim();
  const password = String(body.password || "").trim();

  if (!email || !password) {
    return c.json({ code: "MISSING_CREDENTIALS", message: "Vui lòng nhập email/tên đăng nhập và mật khẩu." }, 400);
  }

  const clientIp = getClientIp(c);
  const now = Date.now();
  const lockedForMs = await adminLoginLockRemainingMs(clientIp, now);
  if (lockedForMs > 0) {
    c.header("Retry-After", String(Math.ceil(lockedForMs / 1000)));
    return c.json({ code: "TOO_MANY_ATTEMPTS", message: "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau." }, 429);
  }

  const isBuiltinAdminUsername =
    safeEqual(email, env.ADMIN_USERNAME) ||
    safeEqual(email, "admin@moneymanager.local") ||
    safeEqual(email, "admin@trocare.vn");
  const isBuiltinAdmin = isBuiltinAdminUsername && safeEqual(password, env.ADMIN_PASSWORD);

  if (isBuiltinAdmin) {
    await clearAdminLoginFailure(clientIp);
    const adminUser = {
      id: "admin-builtin",
      email: "admin@moneymanager.local",
      name: "Administrator",
      avatar: null,
      role: "SUPER_ADMIN" as const,
      status: "ACTIVE" as const,
      provider: "LOCAL",
      isProfileCompleted: true,
      onboardingStep: "DONE" as const,
    };

    const adminAccessTokenTtlSeconds = Math.max(env.JWT_EXPIRY_SECONDS, 12 * 60 * 60);
    const accessToken = await generateAccessToken(adminUser, adminAccessTokenTtlSeconds);
    auditLog("ADMIN_LOGIN_SUCCESS", adminUser.id, { role: adminUser.role, accessTokenTtlSeconds: adminAccessTokenTtlSeconds });

    const responseUser = {
      id: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      avatarUrl: adminUser.avatar,
      role: adminUser.role,
      status: adminUser.status,
      approvalStatus: adminUser.status,
      isProfileCompleted: true,
      onboardingStep: "DONE",
    };

    return c.json({
      success: true,
      accessToken,
      session: { access_token: accessToken },
      user: responseUser,
    });
  }

  await recordAdminLoginFailure(clientIp, now);
  auditLog("LOGIN_FAILED", null, { ip: clientIp });
  await new Promise((resolve) => setTimeout(resolve, ADMIN_LOGIN_FAILURE_DELAY_MS));
  return c.json({ code: "INVALID_CREDENTIALS", message: "Sai email hoặc mật khẩu không chính xác." }, 401);
});

// POST /auth/admin-login — Username/Password login for Web Admin
authRoutes.post("/admin-login", async (c) => {
  const parsed = await parseJson(c, adminLoginSchema);
  if (!parsed.ok) return parsed.response;

  const { username, password } = parsed.data;

  const clientIp = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const lockedForMs = await adminLoginLockRemainingMs(clientIp, now);
  if (lockedForMs > 0) {
    c.header("Retry-After", String(Math.ceil(lockedForMs / 1000)));
    return c.json({ code: "TOO_MANY_ATTEMPTS", message: "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau." }, 429);
  }

  const credentialsMatch =
    safeEqual(username, env.ADMIN_USERNAME) && safeEqual(password, env.ADMIN_PASSWORD);
  if (!credentialsMatch) {
    await recordAdminLoginFailure(clientIp, now);
    auditLog("ADMIN_LOGIN_FAILED", "admin-builtin", { ip: clientIp });
    // Instances do not share the attempt counter, so a fixed delay keeps
    // guessing slow even when requests land on a fresh instance.
    await new Promise((resolve) => setTimeout(resolve, ADMIN_LOGIN_FAILURE_DELAY_MS));
    return c.json({ code: "INVALID_CREDENTIALS", message: "Sai tên đăng nhập hoặc mật khẩu." }, 401);
  }
  await clearAdminLoginFailure(clientIp);

  const adminUser = {
    id: "admin-builtin",
    email: "admin@moneymanager.local",
    name: "Administrator",
    avatar: null,
    role: "SUPER_ADMIN" as const,
    status: "ACTIVE" as const,
    provider: "LOCAL",
  };

  const adminAccessTokenTtlSeconds = Math.max(env.JWT_EXPIRY_SECONDS, 12 * 60 * 60);
  const accessToken = await generateAccessToken(adminUser, adminAccessTokenTtlSeconds);
  auditLog("ADMIN_LOGIN_SUCCESS", adminUser.id, { role: adminUser.role, accessTokenTtlSeconds: adminAccessTokenTtlSeconds });

  return c.json({
    accessToken,
    user: {
      id: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      avatar: adminUser.avatar,
      role: adminUser.role,
      status: adminUser.status,
    },
  });
});

// POST /auth/google — Google Sign-In for Mobile/Web App
authRoutes.post("/google", publicAuthRateLimit("/auth/google", 20, 60_000), async (c) => {
  const parsed = await parseJson(c, googleAuthSchema);
  if (!parsed.ok) return parsed.response;

  const ip = getClientIp(c);
  const deviceInfo = getDeviceInfo(c);

  const result = await handleGoogleAuth(parsed.data.idToken, ip, deviceInfo);

  if ("error" in result) {
    return c.json(result.error, result.status as any);
  }

  if ((result as any).refreshToken) {
    setRefreshCookie(c, (result as any).refreshToken);
    if (!isNativeClientPlatform(c.req.header("x-client-platform"))) {
      delete (result as any).refreshToken;
    }
  }
  return c.json(result);
});

// POST /auth/owner-google — Owner-only Google sign-in for web admin
authRoutes.post("/owner-google", publicAuthRateLimit("/auth/owner-google", 20, 60_000), async (c) => {
  const parsed = await parseJson(c, ownerGoogleAuthSchema);
  if (!parsed.ok) return parsed.response;

  const result = await handleOwnerGoogleAuth(parsed.data.idToken);
  if ("error" in result) {
    return c.json(result.error, result.status as any);
  }

  if ((result as any).refreshToken) {
    setRefreshCookie(c, (result as any).refreshToken);
    if (!isNativeClientPlatform(c.req.header("x-client-platform"))) {
      delete (result as any).refreshToken;
    }
  }
  return c.json(result);
});

// POST /auth/owner-register — Username/Email + Password registration for Owner (Web & Mobile)
authRoutes.post("/owner-register", publicAuthRateLimit("/auth/owner-register", 15, 60_000), async (c) => {
  const parsed = await parseJson(c, ownerRegisterSchema);
  if (!parsed.ok) return parsed.response;

  const email = (parsed.data.username || parsed.data.email || "").trim().toLowerCase();
  const name = parsed.data.name;
  const password = parsed.data.password;
  const ip = getClientIp(c);
  const deviceInfo = getDeviceInfo(c);

  const { data: existingUserRaw, error: findError } = await supabaseAdmin
    .from("users")
    .select("id, email, status, password_hash")
    .ilike("email", email)
    .maybeSingle();

  if (findError && findError.code !== "PGRST116") {
    console.error("Error checking existing owner during register:", safeSupabaseError(findError));
    return c.json({ code: "SERVER_ERROR", message: "Không thể kiểm tra tài khoản lúc này." }, 500);
  }

  let existingUser = existingUserRaw;
  if (existingUser?.status === "DELETED") {
    try {
      await purgeDeletedUserForSignup(existingUser.id);
      existingUser = null;
    } catch (error) {
      console.error("Failed to purge deleted owner before register:", safeSupabaseError(error));
      return c.json({ code: "SERVER_ERROR", message: "Không thể làm mới tài khoản đã xóa. Vui lòng thử lại." }, 500);
    }
  }

  if (existingUser) {
    return c.json(
      {
        code: "USERNAME_ALREADY_EXISTS",
        message: "Tên đăng nhập này đã được sử dụng. Vui lòng chuyển sang Đăng nhập hoặc chọn tên khác.",
      },
      409,
    );
  }

  const [passwordHash, ownerBasicRoleId, requireForm, autoApprove] = await Promise.all([
    bcrypt.hash(password, BCRYPT_ROUNDS),
    getRoleId("OWNER_BASIC"),
    isOwnerRequireProfileFormEnabled(),
    isOwnerAutoApproveEnabled(),
  ]);

  const effectiveIsProfileCompleted = !requireForm;
  const effectiveStep = effectiveIsProfileCompleted
    ? (autoApprove ? "DONE" : "PENDING_APPROVAL")
    : "COMPLETE_PROFILE";
  const initialStatus = effectiveStep === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "ACTIVE";

  const { data: createdUser, error: createError } = await supabaseAdmin
    .from("users")
    .insert({
      email,
      name,
      password_hash: passwordHash,
      role: "OWNER",
      role_id: ownerBasicRoleId,
      status: initialStatus,
      provider: "LOCAL",
      is_profile_completed: effectiveIsProfileCompleted,
      onboarding_step: effectiveStep,
      last_login_at: new Date().toISOString(),
    })
    .select("id, email, name, avatar, role, status, provider, is_profile_completed, onboarding_step")
    .single();

  if (createError || !createdUser) {
    if (createError?.code === "23505") {
      return c.json(
        { code: "USERNAME_ALREADY_EXISTS", message: "Tên đăng nhập này đã được sử dụng. Vui lòng đăng nhập." },
        409,
      );
    }
    console.error("Error creating username/password owner user:", safeSupabaseError(createError));
    return c.json({ code: "SERVER_ERROR", message: "Không thể tạo tài khoản. Vui lòng thử lại." }, 500);
  }

  auditLog("OWNER_REGISTER_SUCCESS", createdUser.id, { provider: "LOCAL", ip });
  await logLoginAttempt(createdUser.id, true, undefined, ip, deviceInfo);

  const result = await createAuthResponse(createdUser, true, null);
  if (result.refreshToken) {
    if (isNativeClientPlatform(c.req.header("x-client-platform"))) {
      setRefreshCookie(c, result.refreshToken);
    } else {
      delete (result as any).refreshToken;
    }
  }
  return c.json(result, 201);
});

// POST /auth/owner-login — Username/Email + Password login for Owner (Web & Mobile)
authRoutes.post("/owner-login", publicAuthRateLimit("/auth/owner-login", 20, 60_000), async (c) => {
  const parsed = await parseJson(c, ownerPasswordLoginSchema);
  if (!parsed.ok) return parsed.response;

  const email = (parsed.data.username || parsed.data.email || "").trim().toLowerCase();
  const password = parsed.data.password;
  const ip = getClientIp(c);
  const deviceInfo = getDeviceInfo(c);

  const { data: existingUserRaw, error: findError } = await supabaseAdmin
    .from("users")
    .select("*, user_profiles(*)")
    .ilike("email", email)
    .maybeSingle();

  if (findError && findError.code !== "PGRST116") {
    console.error("Error finding owner during password login:", safeSupabaseError(findError));
    return c.json({ code: "SERVER_ERROR", message: "Lỗi máy chủ, vui lòng thử lại." }, 500);
  }

  let existingUser: any = existingUserRaw;
  if (!existingUser) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    await logLoginAttempt(null, false, "INVALID_CREDENTIALS", ip, deviceInfo);
    return c.json({ code: "INVALID_CREDENTIALS", message: "Tên đăng nhập hoặc mật khẩu không chính xác." }, 401);
  }

  if (existingUser.status === "BLOCKED") {
    await logLoginAttempt(existingUser.id, false, "ACCOUNT_BLOCKED", ip, deviceInfo);
    return c.json({ code: "ACCOUNT_BLOCKED", message: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên." }, 403);
  }
  if (existingUser.status === "REJECTED" || existingUser.onboarding_step === "REJECTED") {
    await logLoginAttempt(existingUser.id, false, "ACCOUNT_REJECTED", ip, deviceInfo);
    return c.json({ code: "ACCOUNT_REJECTED", message: "Tài khoản của bạn chưa được duyệt hoặc đã bị từ chối." }, 403);
  }
  if (existingUser.status === "DELETED") {
    await logLoginAttempt(existingUser.id, false, "ACCOUNT_DELETED", ip, deviceInfo);
    return c.json({ code: "ACCOUNT_DELETED", message: "Tài khoản này đã bị xóa." }, 403);
  }

  if (!existingUser.password_hash) {
    await logLoginAttempt(existingUser.id, false, "PASSWORD_NOT_SET", ip, deviceInfo);
    return c.json(
      {
        code: "PASSWORD_NOT_SET",
        message: "Tài khoản này trước đây đăng nhập bằng Google và chưa có mật khẩu. Vui lòng liên hệ quản trị viên để cấp mật khẩu hoặc đăng ký bằng email mới.",
      },
      401,
    );
  }

  const passwordValid = await bcrypt.compare(password, String(existingUser.password_hash));
  if (!passwordValid) {
    await logLoginAttempt(existingUser.id, false, "INVALID_CREDENTIALS", ip, deviceInfo);
    return c.json({ code: "INVALID_CREDENTIALS", message: "Tên đăng nhập hoặc mật khẩu không chính xác." }, 401);
  }

  if (existingUser.role === "USER") {
    const ownerBasicRoleId = await getRoleId("OWNER_BASIC");
    const { data: upgradedUser } = await supabaseAdmin
      .from("users")
      .update({ role: "OWNER", role_id: ownerBasicRoleId })
      .eq("id", existingUser.id)
      .select("*, user_profiles(*)")
      .single();
    if (upgradedUser) existingUser = upgradedUser;
  }

  if (!["OWNER", "ADMIN", "SUPER_ADMIN"].includes(existingUser.role)) {
    return c.json({ code: "OWNER_ACCESS_REQUIRED", message: "Tài khoản này không có quyền chủ trọ." }, 403);
  }

  supabaseAdmin
    .from("users")
    .update({ last_login_at: new Date().toISOString() })
    .eq("id", existingUser.id)
    .then(({ error }) => {
      if (error) console.error("Async last_login_at update failed:", error);
    });

  const preFetchedProfile = existingUser?.user_profiles
    ? (Array.isArray(existingUser.user_profiles) ? existingUser.user_profiles[0] : existingUser.user_profiles)
    : null;

  await logLoginAttempt(existingUser.id, true, undefined, ip, deviceInfo);
  const result = await createAuthResponse(existingUser, false, preFetchedProfile);
  if (result.refreshToken) {
    setRefreshCookie(c, result.refreshToken);
    if (!isNativeClientPlatform(c.req.header("x-client-platform"))) {
      delete (result as any).refreshToken;
    }
  }
  return c.json(result);
});

// POST /auth/refresh
authRoutes.post("/refresh", async (c) => {
  if (!isTrustedBrowserOrigin({
    origin: c.req.header("Origin"),
    isProduction: isProd,
    trustedOrigins: trustedBrowserOrigins,
  })) {
    return c.json({ code: "UNTRUSTED_ORIGIN", message: "Nguồn yêu cầu không được phép." }, 403);
  }
  const body = await c.req.json().catch(() => ({}));
  const refreshToken = body?.refreshToken || getCookieValue(c.req.header("Cookie"), "refreshToken");
  const parsed = refreshSchema.safeParse({ refreshToken });
  if (!parsed.success) {
    auditLog("REFRESH_FAILED_MISSING_TOKEN", null, { path: c.req.path });
    return c.json({ code: "REFRESH_TOKEN_REQUIRED", message: "Thiếu refresh token." }, 401);
  }

  const tokenHash = await hashToken(parsed.data.refreshToken);
  cleanupRecentRefreshRotations();
  const { data: tokenRecord, error: findError } = await supabaseAdmin
    .from("refresh_tokens")
    .select("*, users!inner(*)")
    .eq("token_hash", tokenHash)
    .single();

  if (findError && findError.code !== "PGRST116") {
    console.error("Database error looking up refresh token:", safeSupabaseError(findError));
    return c.json({ code: "SERVICE_UNAVAILABLE", message: "Hệ thống đang bận, vui lòng thử lại." }, 503);
  }

  if (!tokenRecord) {
    auditLog("REFRESH_FAILED_NOT_FOUND", null, { hasCookie: Boolean(getCookieValue(c.req.header("Cookie"), "refreshToken")) });
    return c.json({ code: "REFRESH_TOKEN_EXPIRED", message: "Phiên đăng nhập đã hết hạn." }, 401);
  }

  if (tokenRecord.revoked_at) {
    const recentRotation = recentRefreshRotations.get(tokenHash);
    if (recentRotation && recentRotation.expiresAtMs > Date.now() && recentRotation.userId === tokenRecord.user_id) {
      setRefreshCookie(c, recentRotation.refreshToken);
      auditLog("REFRESH_REPLAY_GRACE", tokenRecord.user_id, { sessionId: recentRotation.nextSessionId });
      const replayResponse: any = {
        accessToken: recentRotation.accessToken,
        session: {
          access_token: recentRotation.accessToken,
          expires_at: recentRotation.expiresAt,
        },
        user: {
          id: recentRotation.user.id,
          email: recentRotation.user.email,
          name: recentRotation.user.name,
          avatarUrl: recentRotation.user.avatarUrl,
          role: recentRotation.user.role,
          status: recentRotation.user.status,
        },
      };
      if (isNativeClientPlatform(c.req.header("x-client-platform"))) {
        replayResponse.refreshToken = recentRotation.refreshToken;
      }
      return c.json(replayResponse);
    }

    // Only reject this revoked token without nuking other active device sessions
    // (critical on serverless deployments where network retries hit different instances).
    auditLog("REFRESH_FAILED_REVOKED", tokenRecord.user_id);
    return c.json({ code: "REFRESH_TOKEN_REVOKED", message: "Phiên đăng nhập không còn hợp lệ." }, 401);
  }

  if (new Date(tokenRecord.expires_at) < new Date()) {
    await supabaseAdmin
      .from("refresh_tokens")
      .update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", tokenHash);
    auditLog("REFRESH_FAILED_EXPIRED", tokenRecord.user_id, { tokenHash });
    return c.json({ code: "REFRESH_TOKEN_EXPIRED", message: "Phiên đăng nhập đã hết hạn." }, 401);
  }

  const user = tokenRecord.users;
  if (user.status === "REJECTED" || user.status === "BLOCKED" || user.status === "DELETED") {
    await supabaseAdmin
      .from("refresh_tokens")
      .update({ revoked_at: new Date().toISOString() })
        .eq("user_id", tokenRecord.user_id)
        .is("revoked_at", null);
    auditLog("REFRESH_FAILED_ACCOUNT_STATUS", tokenRecord.user_id, { status: user.status });
    return c.json({
      code: user.status === "REJECTED" ? "ACCOUNT_REJECTED" : user.status === "BLOCKED" ? "ACCOUNT_BLOCKED" : "ACCOUNT_DELETED",
      message: user.status === "REJECTED" ? "Tài khoản chưa được duyệt hoặc đã bị từ chối." : "Tài khoản không còn hoạt động.",
    }, 403);
  }
  const profileMeta = await buildProfileAuthMeta(user);
  // Keep the same sessionId & refresh token (sliding window) so serverless retries
  // and concurrent in-flight API requests never collide with SESSION_REVOKED / REFRESH_TOKEN_REUSED.
  // Explicit /auth/logout, /auth/logout-all, and account block/delete still revoke immediately.
  const activeSessionId = tokenRecord.id;
  const authUser = {
    ...user,
    sessionId: activeSessionId,
    isProfileCompleted: profileMeta.isProfileCompleted,
    onboardingStep: profileMeta.onboardingStep,
  };
  const accessToken = await generateAccessToken(authUser);
  const currentRefreshToken = parsed.data.refreshToken;
  const expiresAt = addDays(new Date(), env.REFRESH_TOKEN_EXPIRY_DAYS);

  const currentExpiryMs = new Date(tokenRecord.expires_at).getTime();
  if (expiresAt.getTime() - currentExpiryMs > 60 * 60 * 1000) {
    supabaseAdmin
      .from("refresh_tokens")
      .update({ expires_at: expiresAt.toISOString() })
      .eq("id", activeSessionId)
      .then(({ error }) => {
        if (error) console.warn("Non-fatal sliding refresh expiry update failed:", error.message);
      });
  }

  setRefreshCookie(c, currentRefreshToken);
  auditLog("REFRESH_SUCCESS", user.id, { sessionId: activeSessionId });

  const responseData: any = {
    accessToken,
    session: {
      access_token: accessToken,
      expires_at: expiresAt.toISOString(),
    },
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl ?? user.avatar ?? null,
      role: user.role,
      status: user.status,
      isProfileCompleted: profileMeta.isProfileCompleted,
      onboardingStep: profileMeta.onboardingStep,
      approvalStatus: profileMeta.approvalStatus,
    },
    nextStep: profileMeta.nextStep,
  };

  if (isNativeClientPlatform(c.req.header("x-client-platform"))) {
    responseData.refreshToken = currentRefreshToken;
  }

  return c.json(responseData);
});

// POST /auth/logout
authRoutes.post("/logout", async (c) => {
  if (!isTrustedBrowserOrigin({
    origin: c.req.header("Origin"),
    isProduction: isProd,
    trustedOrigins: trustedBrowserOrigins,
  })) {
    return c.json({ code: "UNTRUSTED_ORIGIN", message: "Nguồn yêu cầu không được phép." }, 403);
  }
  const authHeader = c.req.header("Authorization");
  const bearerToken = authHeader?.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (bearerToken) {
    // Access Token Denylist (In-memory hotfix)
    revokeAccessToken(bearerToken);
  }

  // Try to parse body for refreshToken, but don't fail if missing (admin logout has no refresh token)
  try {
    const body = await c.req.json().catch(() => ({}));
    const refreshToken = body?.refreshToken || getCookieValue(c.req.header("Cookie"), "refreshToken");

    if (refreshToken) {
      const tokenHash = await hashToken(refreshToken);
      await supabaseAdmin
        .from("refresh_tokens")
        .update({ revoked_at: new Date().toISOString() })
        .eq("token_hash", tokenHash);
    }

    // Cleanup grace period map for this specific token to prevent potential memory leaks
    const currentTokenHash = refreshToken ? await hashToken(refreshToken) : null;
    if (currentTokenHash) recentRefreshRotations.delete(currentTokenHash);

  } catch { }

  clearAuthCookies(c);
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  c.header("Pragma", "no-cache");
  c.header("Expires", "0");

  auditLog("LOGOUT_SUCCESS", null, { notes: "Client logged out" });
  return c.json({ success: true });
});

// POST /auth/logout-all
authRoutes.post("/logout-all", requireAuth, async (c) => {
  const user = c.get("user");
  const authHeader = c.req.header("Authorization");
  const bearerToken = authHeader?.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (bearerToken) {
    revokeAccessToken(bearerToken);
  }

  await supabaseAdmin
    .from("refresh_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("revoked_at", null);

  clearAuthCacheForUser(user.id);
  clearAuthCookies(c);
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

  auditLog("LOGOUT_ALL_SUCCESS", user.id, { notes: "User revoked all active sessions" });
  return c.json({ success: true, message: "Logged out from all devices" });
});

// DELETE /auth/me — Self-service account deletion (App Store & Google Play compliance)
authRoutes.delete("/me", requireAuth, async (c) => {
  const user = c.get("user");
  if (!user || user.id === "admin-builtin") {
    return c.json({ code: "FORBIDDEN", message: "Không thể tự xóa tài khoản quản trị hệ thống." }, 403);
  }

  const nowIso = new Date().toISOString();
  const { error: updateError } = await supabaseAdmin
    .from("users")
    .update({ status: "DELETED", updated_at: nowIso })
    .eq("id", user.id);

  if (updateError) {
    console.error("Failed to self-delete account:", safeSupabaseError(updateError));
    return c.json({ code: "DELETE_FAILED", message: "Không thể xóa tài khoản lúc này." }, 500);
  }

  await supabaseAdmin
    .from("refresh_tokens")
    .update({ revoked_at: nowIso })
    .eq("user_id", user.id)
    .is("revoked_at", null);

  const authHeader = c.req.header("Authorization");
  const bearerToken = authHeader?.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (bearerToken) revokeAccessToken(bearerToken);
  clearAuthCacheForUser(user.id);
  clearAuthCookies(c);
  c.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");

  auditLog("ACCOUNT_SELF_DELETED", user.id, { role: user.role });
  return c.json({ success: true, message: "Tài khoản của bạn đã được xóa và đăng xuất khỏi mọi thiết bị." });
});

// GET /auth/me â€” Get current user info from JWT
authRoutes.get("/me", requireAuth, async (c) => {
  const startedAt = Date.now();
  let routeDbQueries = 0;
  const user = c.get("user");

  if (user.id === "admin-builtin") {
    let isProfileCompleted = user.role === "OWNER" ? Boolean(user.isProfileCompleted) : true;
    let onboardingStep = user.role === "OWNER" ? (user.onboardingStep || "COMPLETE_PROFILE") : "DONE";

    const responseUser = {
      id: user.id,
      email: user.email,
      name: user.name || "Administrator",
      avatarUrl: user.avatarUrl ?? null,
      role: user.role,
      status: user.status || "ACTIVE",
      authProvider: user.authProvider || null,
      isProfileCompleted,
      onboardingStep,
      approvalStatus: user.status || "ACTIVE",
    };
    return c.json({ ...responseUser, user: responseUser });
  }

  let freshUser = c.get("authDbUser");
  let preFetchedProfile = c.get("authPreFetchedProfile");

  if (!freshUser) {
    routeDbQueries += 1;
    const { data, error } = await supabaseAdmin
      .from("users")
      .select("id,email,name,avatar,role,status,provider,is_profile_completed,onboarding_step,user_profiles(*)")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      console.error("Error loading fresh auth/me user:", safeSupabaseError(error));
    }
    freshUser = data;
    preFetchedProfile = freshUser?.user_profiles
      ? (Array.isArray(freshUser.user_profiles) ? freshUser.user_profiles[0] : freshUser.user_profiles)
      : null;
  }

  const sourceUser = freshUser || {
    id: user.id,
    email: user.email,
    name: user.name,
    avatar: user.avatarUrl,
    role: user.role,
    status: user.status,
    provider: user.authProvider,
    is_profile_completed: user.isProfileCompleted,
    onboarding_step: user.onboardingStep,
  };
  const usedPrefetchedProfile = preFetchedProfile !== undefined;
  const profileMeta = await buildProfileAuthMeta(sourceUser, preFetchedProfile);
  const authMiddlewareDbQueries = Number(c.get("authDbQueryCount") || 0);

  const responseUser = {
    id: sourceUser.id,
    email: sourceUser.email,
    name: profileMeta.profile?.fullName || sourceUser.name || null,
    avatarUrl: profileMeta.profile?.avatarUrl || sourceUser.avatar || null,
    role: sourceUser.role,
    status: profileMeta.approvalStatus,
    approvalStatus: profileMeta.approvalStatus,
    isProfileCompleted: profileMeta.isProfileCompleted,
    onboardingStep: profileMeta.onboardingStep,
    nextStep: profileMeta.nextStep,
  };

  c.header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  console.info(JSON.stringify({
    timestamp: new Date().toISOString(),
    event: "AUTH_ME_PERF",
    requestId: c.get("requestId"),
    durationMs: Date.now() - startedAt,
    authMiddlewareDbQueries,
    routeDbQueries,
    totalDbQueries: authMiddlewareDbQueries + routeDbQueries + (usedPrefetchedProfile ? 0 : 1),
    previousRouteDbQueriesEstimate: 2,
    savedRouteDbQueriesEstimate: Math.max(0, 2 - routeDbQueries - (usedPrefetchedProfile ? 0 : 1)),
    usedMiddlewareUser: Boolean(c.get("authDbUser")),
    usedPrefetchedProfile,
  }));
  return c.json({ ...responseUser, user: responseUser });
});

export default authRoutes;
