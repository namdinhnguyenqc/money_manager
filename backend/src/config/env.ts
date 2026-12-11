import "dotenv/config";

const required = (name: string): string => {
  const value = process.env[name];
  if (!value || value.includes("your-") || value.includes("change-in-production")) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(`âŒ FATAL: Missing required env var in production: ${name}`);
    }
    console.warn(`âš ï¸  Warning: Missing or placeholder env var: ${name}. Running in development mode.`);
    return "";
  }
  return value;
};

const optional = (name: string, fallback = ""): string => {
  const value = process.env[name];
  if (!value || value.includes("your-")) {
    return fallback;
  }
  return value;
};

const isProduction = process.env.NODE_ENV === "production";

const productionRequired = (name: string, fallback = ""): string => {
  return isProduction ? required(name) : optional(name, fallback);
};

// Every value that ships in this repo counts as a default, not just "admin" —
// leaving the fallback below in place was enough to keep the built-in
// SUPER_ADMIN login open on a real deployment.
const WEAK_ADMIN_PASSWORDS = new Set(["admin", "admin-prod-please-change", "password", "123456", ""]);

if (isProduction && WEAK_ADMIN_PASSWORDS.has(String(process.env.ADMIN_PASSWORD ?? "").trim())) {
  throw new Error(
    "FATAL: ADMIN_PASSWORD is unset or still a default value. Set a strong one before starting in production.",
  );
}

const jwtSecret = productionRequired("JWT_SECRET", "dev-secret-ONLY-for-local-dev-do-not-use-in-prod");

export const env = {
  API_PORT: Number(process.env.API_PORT || process.env.PORT || 8787),
  SUPABASE_URL: productionRequired("SUPABASE_URL", ""),
  SUPABASE_ANON_KEY: productionRequired("SUPABASE_ANON_KEY", ""),
  SUPABASE_SERVICE_ROLE_KEY: productionRequired("SUPABASE_SERVICE_ROLE_KEY", ""),
  GOOGLE_CLIENT_ID: productionRequired("GOOGLE_CLIENT_ID", ""),
  GOOGLE_CLIENT_IDS: optional("GOOGLE_CLIENT_IDS", ""),
  GOOGLE_CLIENT_SECRET: optional("GOOGLE_CLIENT_SECRET", ""),
  ADMIN_USERNAME: optional("ADMIN_USERNAME", "admin"),
  ADMIN_PASSWORD: optional("ADMIN_PASSWORD", "admin-prod-please-change"),
  JWT_SECRET: jwtSecret,
  ENCRYPTION_KEY: optional("ENCRYPTION_KEY", ""),
  JWT_EXPIRY_SECONDS: Number(process.env.JWT_EXPIRY_SECONDS || 900), // 15 minutes
  REFRESH_TOKEN_EXPIRY_DAYS: Number(process.env.REFRESH_TOKEN_EXPIRY_DAYS || 30),
  SEPAY_WEBHOOK_SECRET: optional("SEPAY_WEBHOOK_SECRET", ""),
  SEPAY_API_KEY: optional("SEPAY_API_KEY", ""),
  SEPAY_PAYMENT_PREFIX: optional("SEPAY_PAYMENT_PREFIX", "TCINV"),
  SEPAY_DEPOSIT_PREFIX: optional("SEPAY_DEPOSIT_PREFIX", "TCDEP"),
  // Fail closed in production by default: reject SePay webhooks when no secret
  // or API key is configured. Can still be overridden explicitly via env var.
  SEPAY_REQUIRE_AUTH:
    process.env.SEPAY_REQUIRE_AUTH !== undefined
      ? process.env.SEPAY_REQUIRE_AUTH.toLowerCase() === "true"
      : isProduction,
  ZALO_APP_ID: optional("ZALO_APP_ID", ""),
  ZALO_APP_SECRET: optional("ZALO_APP_SECRET", ""),
  ZALO_REDIRECT_URI: optional("ZALO_REDIRECT_URI", ""),
  API_BASE_URL: optional("API_BASE_URL", isProduction ? "https://trocare-api.vercel.app" : "http://localhost:8787"),
  WEB_ADMIN_URL: optional("WEB_ADMIN_URL", isProduction ? "https://trocare-production.vercel.app" : "http://localhost:3001"),
  // Public site (web-admin) that serves /tin-tuc — used to trigger on-demand
  // ISR revalidation right after an article is created/updated/deleted.
  SITE_URL: optional("SITE_URL", "https://trocare-production.vercel.app"),
  REVALIDATE_SECRET: optional("REVALIDATE_SECRET", ""),
  // Optional distributed response cache. Upstash exposes Redis over HTTPS,
  // which avoids opening long-lived TCP connections on Render/serverless.
  UPSTASH_REDIS_REST_URL: optional("UPSTASH_REDIS_REST_URL", ""),
  UPSTASH_REDIS_REST_TOKEN: optional("UPSTASH_REDIS_REST_TOKEN", ""),
  VAPID_PUBLIC_KEY: optional("VAPID_PUBLIC_KEY", ""),
  VAPID_PRIVATE_KEY: optional("VAPID_PRIVATE_KEY", ""),
  VAPID_SUBJECT: optional("VAPID_SUBJECT", "mailto:admin@trocare.vn"),
  // CORS: comma-separated list of allowed origins, e.g. "https://admin.yourdomain.com,https://app.yourdomain.com"
  // In production, loopback origins are excluded from trustedOrigins automatically.
  CORS_ORIGINS: Array.from(new Set([
    ...optional(
      "CORS_ORIGINS",
      isProduction
        ? ""
        : "http://localhost:3000,http://localhost:3001,http://localhost:3011,http://localhost:8081,http://localhost:19006",
    )
      .split(",")
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && (!isProduction || !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(s))),
    "https://trocare-production.vercel.app",
    "https://tcareproduction.vercel.app",
  ])),
};
