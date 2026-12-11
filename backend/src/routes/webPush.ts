import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import { getVapidPublicKey, saveWebPushSubscription, removeWebPushSubscription } from "../services/webPushService.js";
import type { AppEnv } from "../types.js";

const webPushRoutes = new Hono<AppEnv>();

// GET /push/vapid-key — return public VAPID key (public, no auth needed)
webPushRoutes.get("/vapid-key", (c) => {
  const key = getVapidPublicKey();
  if (!key) return c.json({ error: "Push notifications not configured" }, 503);
  return c.json({ publicKey: key });
});

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^\[?::1\]?$/,
  /^\[?(fc|fd|fe80)/i,
];

const isSafePushEndpoint = (raw: unknown): raw is string => {
  if (typeof raw !== "string" || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes(".")) return false;
    if (PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) return false;
    return true;
  } catch {
    return false;
  }
};

// POST /push/subscribe — save browser PushSubscription (requires auth)
webPushRoutes.post("/subscribe", requireAuth, async (c) => {
  const user = c.get("user");
  const userId = user.id;
  const body = await c.req.json().catch(() => null);

  if (!body?.endpoint || !body?.keys?.p256dh || !body?.keys?.auth) {
    return c.json({ error: "Invalid subscription object" }, 400);
  }
  if (!isSafePushEndpoint(body.endpoint)) {
    return c.json({ error: "Invalid push endpoint URL" }, 400);
  }

  const userAgent = c.req.header("user-agent");
  const result = await saveWebPushSubscription(userId, body, userAgent);
  if (!result.success) return c.json({ error: result.error }, 500);
  return c.json({ success: true });
});

// DELETE /push/subscribe — remove subscription (requires auth)
webPushRoutes.delete("/subscribe", requireAuth, async (c) => {
  const user = c.get("user");
  const userId = user.id;
  const body = await c.req.json().catch(() => null);
  if (!body?.endpoint) return c.json({ error: "endpoint required" }, 400);
  await removeWebPushSubscription(userId, body.endpoint);
  return c.json({ success: true });
});

export { webPushRoutes };
