import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.js";
import type { CurrentUser } from "../types.js";
import { env } from "../config/env.js";
import { supabaseAdmin } from "../lib/supabase.js";
import { verifyAccessToken } from "../lib/auth.js";
import { isOwnerAutoApproveEnabled, isOwnerRequireProfileFormEnabled } from "../lib/profileStore.js";
import { createHash } from "crypto";
import { isRedisEnabled, redisCommand, redisIncrWithTtl } from "../lib/redis.js";

const extractBearer = (headerValue: string | undefined): string | null => {
  if (!headerValue) return null;
  const [scheme, token] = headerValue.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
};

const decodeJwtPayload = (token: string): Record<string, any> | null => {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return null;
  }
};

const isSupabaseAuthTokenCandidate = (token: string) => {
  const payload = decodeJwtPayload(token);
  const issuer = typeof payload?.iss === "string" ? payload.iss : "";
  return issuer === `${env.SUPABASE_URL}/auth/v1` || issuer.startsWith(`${env.SUPABASE_URL}/auth/v1`);
};

const MAX_RATE_LIMIT_ENTRIES = 5000;
const MAX_TOKEN_CACHE_ENTRIES = 2000;
const MAX_REVOKED_ENTRIES = 5000;
const TOKEN_CACHE_MAX_TTL_MS = 5 * 60 * 1000;

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

const cleanupRateLimitMap = (now: number) => {
  if (rateLimitMap.size < 1000) return;
  for (const [key, record] of rateLimitMap.entries()) {
    if (now > record.resetAt) rateLimitMap.delete(key);
  }
  while (rateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
    const oldestKey = rateLimitMap.keys().next().value;
    if (oldestKey === undefined) break;
    rateLimitMap.delete(oldestKey);
  }
};

export function checkRateLimit(ip: string, endpoint: string, maxRequests = 100, windowMs = 60 * 1000): boolean {
  const key = `${ip}:${endpoint}`;
  const now = Date.now();

  cleanupRateLimitMap(now);

  const record = rateLimitMap.get(key);
  if (!record || now > record.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (record.count >= maxRequests) {
    return false;
  }

  record.count++;
  return true;
}

export const publicAuthRateLimit = (endpoint: string, maxRequests = 20, windowMs = 60 * 1000) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const ip = getClientIp(c);
    if (isRedisEnabled()) {
      const redisCount = await redisIncrWithTtl(`trocare:rl:${endpoint}:${ip}`, Math.ceil(windowMs / 1000));
      if (redisCount !== null) {
        if (redisCount > maxRequests) {
          return c.json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.", code: "RATE_LIMITED" }, 429);
        }
        await next();
        return;
      }
    }
    if (!checkRateLimit(ip, endpoint, maxRequests, windowMs)) {
      return c.json({ error: "Quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.", code: "RATE_LIMITED" }, 429);
    }
    await next();
  });

const tokenCache = new Map<string, { userContext: any; exp: number; isAppToken: boolean; dbUser?: any; preFetchedProfile?: any }>();
const revokedAccessTokens = new Map<string, number>();

const setTokenCache = (
  token: string,
  entry: { userContext: any; exp: number; isAppToken: boolean; dbUser?: any; preFetchedProfile?: any },
  now: number,
) => {
  if (entry.exp <= now) return;
  if (tokenCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
    for (const [k, v] of tokenCache.entries()) {
      if (v.exp <= now) tokenCache.delete(k);
    }
    while (tokenCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
      const oldestKey = tokenCache.keys().next().value;
      if (oldestKey === undefined) break;
      tokenCache.delete(oldestKey);
    }
  }
  tokenCache.set(token, entry);
};

const hashAccessToken = (token: string) => createHash("sha256").update(token).digest("hex");

const cleanupRevokedTokens = (now: number) => {
  if (revokedAccessTokens.size < 1000) return;
  for (const [hash, exp] of revokedAccessTokens.entries()) {
    if (exp <= now) revokedAccessTokens.delete(hash);
  }
  while (revokedAccessTokens.size >= MAX_REVOKED_ENTRIES) {
    const oldestKey = revokedAccessTokens.keys().next().value;
    if (oldestKey === undefined) break;
    revokedAccessTokens.delete(oldestKey);
  }
};

export const revokeAccessToken = (token: string) => {
  const now = Date.now();
  const hash = hashAccessToken(token);
  tokenCache.delete(token);
  revokedAccessTokens.set(hash, now + env.JWT_EXPIRY_SECONDS * 1000);
  cleanupRevokedTokens(now);
  if (isRedisEnabled()) {
    void redisCommand(["SET", `trocare:revoked:${hash}`, "1", "EX", env.JWT_EXPIRY_SECONDS]);
  }
};

export const clearAuthCacheForUser = (userId: string) => {
  for (const [token, cached] of tokenCache.entries()) {
    if (cached.userContext?.id === userId) {
      tokenCache.delete(token);
    }
  }
};

export const clearAuthCacheForRole = (roleId: string) => {
  // Clear cache for all users since we don't store roleId directly in cached context,
  // or clear everything if we want to be safe. Since permissions change is rare, clearing tokenCache is fine.
  tokenCache.clear();
};


const isAccessTokenRevoked = async (token: string, now: number): Promise<boolean> => {
  const hash = hashAccessToken(token);
  const exp = revokedAccessTokens.get(hash);
  if (exp) {
    if (exp <= now) {
      revokedAccessTokens.delete(hash);
    } else {
      return true;
    }
  }
  if (isRedisEnabled()) {
    const remote = await redisCommand<string>(["GET", `trocare:revoked:${hash}`]);
    if (remote === "1") return true;
  }
  return false;
};

const logAuthReject = (c: any, reason: string, details: Record<string, any> = {}) => {
  console.warn(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: "WARN",
    event: "AUTH_REJECT",
    reason,
    requestId: c.get("requestId"),
    method: c.req.method,
    path: c.req.path,
    ...details,
  }));
};

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = extractBearer(c.req.header("Authorization"));
  if (!token) {
    logAuthReject(c, "MISSING_BEARER_TOKEN");
    return c.json({ error: "Missing bearer token" }, 401);
  }

  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Token In-Memory Cache (Performance Optimization)
  // â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const now = Date.now();
  if (await isAccessTokenRevoked(token, now)) {
    tokenCache.delete(token);
    logAuthReject(c, "TOKEN_REVOKED");
    return c.json({ error: "Token has been revoked", code: "TOKEN_REVOKED" }, 401);
  }

  const cachedAuth = tokenCache.get(token);
  if (cachedAuth && cachedAuth.exp > now) {
    c.set("user", cachedAuth.userContext);
    c.set("authDbQueryCount", 0);
    if (cachedAuth.dbUser) {
      c.set("authDbUser", cachedAuth.dbUser);
    }
    if (cachedAuth.preFetchedProfile) {
      c.set("authPreFetchedProfile", cachedAuth.preFetchedProfile);
    }
    // Backend already verified the user & scopes queries by user.id; use service_role
    // consistently so fallback Supabase-Auth tokens match appJwt behavior under strict RLS.
    c.set("supabase", supabaseAdmin);
    return await next();
  }

  const appJwt = await verifyAccessToken(token);
  if (appJwt) {
    if (appJwt.sub === "admin-builtin") {
      const userContext: CurrentUser = {
        id: "admin-builtin",
        email: "admin@moneymanager.local",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        name: "Administrator",
        avatarUrl: null,
        authProvider: "PASSWORD",
        isProfileCompleted: true,
        onboardingStep: "COMPLETE_PROFILE",
      };
      c.set("user", userContext);
      c.set("supabase", supabaseAdmin);
      const tokenExpMs = appJwt.exp ? appJwt.exp * 1000 : now + TOKEN_CACHE_MAX_TTL_MS;
      setTokenCache(token, { userContext, exp: Math.min(now + TOKEN_CACHE_MAX_TTL_MS, tokenExpMs), isAppToken: true }, now);
      return await next();
    }

    const userSelect = "*, user_profiles(*)";

    // Parallel fetch: session check + user data in one round-trip instead of two
    const [sessionRes, userRes] = await Promise.all([
      appJwt.sessionId
        ? supabaseAdmin
            .from("refresh_tokens")
            .select("revoked_at")
            .eq("id", appJwt.sessionId)
            .single()
        : Promise.resolve({ data: { revoked_at: null } }),
      (supabaseAdmin
        .from("users")
        .select(userSelect as any) as any)
        .eq("id", appJwt.sub)
        .single(),
    ]);

    if (appJwt.sessionId) {
      const sessionError = (sessionRes as any).error;
      if (sessionError && sessionError.code !== "PGRST116") {
        console.error("Database error verifying session:", sessionError.message);
        return c.json({ error: "Service temporarily unavailable", code: "SERVICE_UNAVAILABLE" }, 503);
      }
      if (!sessionRes.data || sessionRes.data.revoked_at) {
        logAuthReject(c, "SESSION_REVOKED", { userId: appJwt.sub, sessionId: appJwt.sessionId });
        return c.json({ error: "Session has been revoked", code: "SESSION_REVOKED" }, 401);
      }
    }

    const dbUser = userRes.data;
    const dbError = userRes.error;
    if (dbError && dbError.code !== "PGRST116") {
      console.error("Database error fetching app JWT user:", dbError.message);
      return c.json({ error: "Service temporarily unavailable", code: "SERVICE_UNAVAILABLE" }, 503);
    }

    if (!dbUser) {
      logAuthReject(c, "USER_NOT_FOUND", { userId: appJwt.sub });
      return c.json({ error: "User not found in database", code: "USER_NOT_FOUND" }, 401);
    }

    const status = dbUser?.status || "ACTIVE";
    if (status === "BLOCKED") {
      logAuthReject(c, "ACCOUNT_BLOCKED", { userId: appJwt.sub });
      return c.json({ error: "Account is blocked", code: "ACCOUNT_BLOCKED" }, 403);
    }
    if (status === "REJECTED") {
      logAuthReject(c, "ACCOUNT_REJECTED", { userId: appJwt.sub });
      return c.json({ error: "Account has been rejected", code: "ACCOUNT_REJECTED" }, 403);
    }
    if (status === "DELETED") {
      logAuthReject(c, "ACCOUNT_DELETED", { userId: appJwt.sub });
      return c.json({ error: "Account is deleted", code: "ACCOUNT_DELETED" }, 403);
    }

    const userContext = {
      id: appJwt.sub,
      email: appJwt.email || null,
      role: (dbUser?.role || appJwt.role || "OWNER") as CurrentUser["role"],
      status,
      name: dbUser?.name || appJwt.name || null,
      avatarUrl: dbUser?.avatar || appJwt.avatarUrl || null,
      authProvider: dbUser?.provider || appJwt.provider || "GOOGLE",
      isProfileCompleted: (dbUser as any)?.is_profile_completed ?? appJwt.isProfileCompleted ?? false,
      onboardingStep: (dbUser as any)?.onboarding_step ?? appJwt.onboardingStep ?? "COMPLETE_PROFILE",
    };

    const preFetchedProfile = (dbUser as any)?.user_profiles
      ? (Array.isArray((dbUser as any).user_profiles) ? (dbUser as any).user_profiles[0] : (dbUser as any).user_profiles)
      : null;

    c.set("user", userContext);
    c.set("supabase", supabaseAdmin);
    c.set("authDbUser", dbUser);
    c.set("authPreFetchedProfile", preFetchedProfile);
    c.set("authDbQueryCount", appJwt.sessionId ? 2 : 1);
    const tokenExpMs = appJwt.exp ? appJwt.exp * 1000 : now + TOKEN_CACHE_MAX_TTL_MS;
    setTokenCache(
      token,
      { userContext, exp: Math.min(now + TOKEN_CACHE_MAX_TTL_MS, tokenExpMs), isAppToken: true, dbUser, preFetchedProfile },
      now,
    );

    return await next();
  }

  // ————————————————————————————————————————————————————————
  // Verify Supabase JWT — lấy user từ auth.users
  // ————————————————————————————————————————————————————————
  if (!isSupabaseAuthTokenCandidate(token)) {
    logAuthReject(c, "APP_JWT_INVALID_OR_EXPIRED");
    return c.json({ error: "Invalid or expired token", code: "APP_JWT_INVALID" }, 401);
  }

  const { data: { user: supaUser }, error: authError } = await supabaseAdmin.auth.getUser(token);

  if (authError || !supaUser) {
    console.error("Auth error:", authError?.message);
    logAuthReject(c, "SUPABASE_TOKEN_INVALID_OR_EXPIRED", { message: authError?.message });
    return c.json({ error: "Invalid or expired token" }, 401);
  }

  // Look up user safely by id first, then by verified email without string-interpolated .or().
  let dbUser: any = null;
  let dbError: any = null;
  {
    const byIdRes = await supabaseAdmin
      .from("users")
      .select("*, user_profiles(*)")
      .eq("id", supaUser.id)
      .maybeSingle();
    dbUser = byIdRes.data;
    dbError = byIdRes.error;
    if (!dbUser && !dbError && supaUser.email && supaUser.email_confirmed_at) {
      const byEmailRes = await supabaseAdmin
        .from("users")
        .select("*, user_profiles(*)")
        .eq("email", supaUser.email)
        .maybeSingle();
      dbUser = byEmailRes.data;
      dbError = byEmailRes.error;
    }
  }

  if (dbError && dbError.code !== "PGRST116") {
    console.error("Database error fetching user:", dbError.message);
  }

  // Auto-create user nếu chưa có trong public.users
  if (!dbUser) {
    console.log(`User ${supaUser.id} missing from public.users. Auto-creating...`);
    const requireForm = await isOwnerRequireProfileFormEnabled();
    const autoApprove = await isOwnerAutoApproveEnabled();
    const isProfileCompleted = !requireForm;
    const onboardingStep = isProfileCompleted
      ? (autoApprove ? "DONE" : "PENDING_APPROVAL")
      : "COMPLETE_PROFILE";
    const initialStatus = onboardingStep === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "ACTIVE";
    const insertPayload: any = {
      id: supaUser.id,
      email: supaUser.email,
      role: "OWNER",
      status: initialStatus,
      name: supaUser.user_metadata?.full_name || supaUser.user_metadata?.name || null,
      avatar: supaUser.user_metadata?.avatar_url || null,
      provider: "GOOGLE",
    };

    const { data: newUser, error: createError } = await supabaseAdmin.from("users").insert({
      ...insertPayload,
      is_profile_completed: isProfileCompleted,
      onboarding_step: onboardingStep,
    }).select().single();

    if (createError) {
      console.error("Error auto-creating user with extended columns:", createError.message);
      if (createError.code === "42703") {
        const { data: fallbackUser, error: fallbackError } = await supabaseAdmin.from("users").insert(insertPayload).select().single();
        if (fallbackError || !fallbackUser) {
          console.error("Critical error auto-creating user:", fallbackError?.message);
          return c.json({ error: "[AUTH_MID_001] Lỗi lưu thông tin người dùng" }, 500);
        }
        dbUser = fallbackUser;
      } else {
        return c.json({ error: "[AUTH_MID_002] Lỗi lưu thông tin người dùng" }, 500);
      }
    } else {
      dbUser = newUser;
    }
  } else if (dbUser.id !== supaUser.id) {
    if (!supaUser.email || !supaUser.email_confirmed_at) {
      logAuthReject(c, "EMAIL_NOT_VERIFIED_FOR_LINK", { userId: supaUser.id });
      return c.json({ error: "Email verification required", code: "EMAIL_NOT_VERIFIED" }, 403);
    }
    const { data: updatedUser, error: updateError } = await supabaseAdmin.from("users")
      .update({ id: supaUser.id })
      .eq("id", dbUser.id)
      .eq("email", supaUser.email)
      .select()
      .single();

    if (updateError || !updatedUser) {
      console.error("Failed to link user ID:", updateError?.message);
      return c.json({ error: "Account linking conflict", code: "ACCOUNT_LINK_CONFLICT" }, 409);
    }
    dbUser = updatedUser;
  }

  const role = dbUser?.role || "OWNER";
  const status = dbUser?.status || "ACTIVE";

  if (status === "BLOCKED") {
    logAuthReject(c, "ACCOUNT_BLOCKED", { userId: supaUser.id });
    return c.json({ error: "Account is blocked", code: "ACCOUNT_BLOCKED" }, 403);
  }
  if (status === "REJECTED") {
    logAuthReject(c, "ACCOUNT_REJECTED", { userId: supaUser.id });
    return c.json({ error: "Account has been rejected", code: "ACCOUNT_REJECTED" }, 403);
  }
  if (status === "DELETED") {
    logAuthReject(c, "ACCOUNT_DELETED", { userId: supaUser.id });
    return c.json({ error: "Account is deleted", code: "ACCOUNT_DELETED" }, 403);
  }

  const userContext = {
    id: supaUser.id,
    email: supaUser.email || null,
    role: role as CurrentUser["role"],
    status,
    name: dbUser?.name || supaUser.user_metadata?.full_name || null,
    avatarUrl: dbUser?.avatar || supaUser.user_metadata?.avatar_url || null,
    authProvider: "GOOGLE",
    isProfileCompleted: (dbUser as any)?.is_profile_completed ?? false,
    onboardingStep: (dbUser as any)?.onboarding_step ?? "COMPLETE_PROFILE",
  };

  const preFetchedProfile = dbUser?.user_profiles
    ? (Array.isArray(dbUser.user_profiles) ? dbUser.user_profiles[0] : dbUser.user_profiles)
    : null;

  // Set user info vào context
  c.set("user", userContext);
  c.set("authDbUser", dbUser);
  c.set("authPreFetchedProfile", preFetchedProfile);
  c.set("supabase", supabaseAdmin);

  // Cache up to 5 minutes, never exceeding JWT exp
  const supaPayload = decodeJwtPayload(token);
  const supaExpMs = typeof supaPayload?.exp === "number" ? supaPayload.exp * 1000 : now + TOKEN_CACHE_MAX_TTL_MS;
  setTokenCache(
    token,
    { userContext, exp: Math.min(now + TOKEN_CACHE_MAX_TTL_MS, supaExpMs), isAppToken: false, dbUser, preFetchedProfile },
    now,
  );

  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user || !["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return c.json({ error: "Forbidden: admin access required" }, 403);
  }
  await next();
});

export const requireSuperAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user || user.role !== "SUPER_ADMIN") {
    return c.json({ error: "Super admin access required" }, 403);
  }
  await next();
});

export const requireAdminPermission = (permissionKey: string) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    if (!user || !["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
      return c.json({ error: "Forbidden: admin access required" }, 403);
    }

    if (user.role === "SUPER_ADMIN") {
      await next();
      return;
    }

    const { data: dbUser, error: userError } = await supabaseAdmin
      .from("users")
      .select("role_id")
      .eq("id", user.id)
      .single();

    if (userError || !dbUser?.role_id) {
      return c.json({
        code: "ADMIN_PERMISSION_REQUIRED",
        error: "Admin permission required",
        required_permission: permissionKey,
      }, 403);
    }

    const { data, error } = await supabaseAdmin
      .from("role_permissions")
      .select("permission_key")
      .eq("role_id", dbUser.role_id)
      .eq("permission_key", permissionKey)
      .maybeSingle();

    if (error || !data) {
      return c.json({
        code: "ADMIN_PERMISSION_REQUIRED",
        error: "Admin permission required",
        required_permission: permissionKey,
      }, 403);
    }

    await next();
  });

export const requireOwner = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }
  if (!["OWNER", "ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return c.json({ error: "Forbidden: owner access required", code: "OWNER_REQUIRED" }, 403);
  }
  await next();
});

export const requireTenant = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }
  if (user.role !== "TENANT") {
    return c.json({ error: "Forbidden: tenant access required" }, 403);
  }
  await next();
});

export const requireTenantOrOwner = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return c.json({ error: "Authentication required" }, 401);
  }
  if (!["TENANT", "OWNER", "ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    return c.json({ error: "Forbidden: tenant or owner access required" }, 403);
  }
  await next();
});

export const getClientIp = (c: any): string => {
  return c.req.header("x-forwarded-for")?.split(",")[0]?.trim()
    || c.req.header("x-real-ip")
    || "unknown";
};

export const getDeviceInfo = (c: any): string => {
  const ua = c.req.header("user-agent") || "";
  return ua.substring(0, 255);
};

export type AuthUser = {
  id: string;
  email: string;
  role: "USER" | "OWNER" | "ADMIN" | "SUPER_ADMIN";
  status: string;
};
