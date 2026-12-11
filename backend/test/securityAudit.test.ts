import crypto from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { verifySepayWebhookAuth } from "../src/services/sepayAuth.js";
import { decryptToken, encryptToken } from "../src/utils/crypto.js";
import { env } from "../src/config/env.js";

const mockWallets = [
  { id: "w-owner-b", user_id: "owner-b", name: "Owner B Bank", balance: 50_000_000, active: true },
];
const mockTransactions = [
  { id: "t-1", user_id: "owner-b", wallet_id: "w-owner-b", type: "income", amount: 50_000_000, date: "2026-02-15" },
];

const makeMockDb = () => ({
  from: (table: string) => {
    const filters: Array<{ op: string; col: string; val: any }> = [];
    let updatePayload: any = null;
    let wantsMaybeSingle = false;
    const q: any = {
      select: () => q,
      update: (p: any) => { updatePayload = p; return q; },
      eq: (col: string, val: any) => { filters.push({ op: "eq", col, val }); return q; },
      gte: (col: string, val: any) => { filters.push({ op: "gte", col, val }); return q; },
      lte: (col: string, val: any) => { filters.push({ op: "lte", col, val }); return q; },
      maybeSingle: () => { wantsMaybeSingle = true; return q; },
      then: (resolve: any) => {
        const src = table === "wallets" ? mockWallets : mockTransactions;
        const matched = src.filter((row: any) =>
          filters.every((f) => {
            if (f.op === "eq") return row[f.col] === f.val;
            if (f.op === "gte") return row[f.col] >= f.val;
            if (f.op === "lte") return row[f.col] <= f.val;
            return true;
          }),
        );
        if (updatePayload) {
          for (const r of matched) Object.assign(r, updatePayload);
        }
        if (wantsMaybeSingle) return resolve({ data: matched[0] ?? null, error: null });
        return resolve({ data: matched, error: null });
      },
    };
    return q;
  },
});

vi.mock("../src/middleware/auth.js", () => ({
  requireAuth: async (c: any, next: any) => {
    c.set("user", { id: "owner-a", role: "OWNER", status: "ACTIVE" });
    c.set("supabase", makeMockDb());
    await next();
  },
  getClientIp: () => "10.0.0.99",
  getDeviceInfo: () => "vitest",
  revokeAccessToken: () => {},
  clearAuthCacheForUser: () => {},
  publicAuthRateLimit: () => async (_c: any, next: any) => { await next(); },
}));

describe("Security audit regression checks", () => {
  it("encryptToken uses AES-256-GCM and decryptToken remains backward-compatible with legacy AES-256-CBC", () => {
    const secret = "zalo-refresh-token-123456";
    const gcmCipher = encryptToken(secret);
    expect(gcmCipher.startsWith("gcm:")).toBe(true);
    expect(decryptToken(gcmCipher)).toBe(secret);

    // Construct a legacy AES-256-CBC payload encrypted with JWT_SECRET
    const key = crypto.createHash("sha256").update(env.JWT_SECRET).digest();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
    const legacyHex = cipher.update("legacy-token-xyz", "utf8", "hex") + cipher.final("hex");
    expect(decryptToken(`${iv.toString("hex")}:${legacyHex}`)).toBe("legacy-token-xyz");
  });

  it("rejects stale SePay HMAC timestamps (anti-replay) while accepting fresh timestamps", () => {
    const rawBody = JSON.stringify({ id: "tx-99", transferAmount: 1500000 });
    const nowMs = Date.UTC(2026, 11, 11, 10, 0, 0);
    const freshTs = String(Math.floor(nowMs / 1000));
    const staleTs = String(Math.floor((nowMs - 10 * 60 * 1000) / 1000));

    const freshSig = crypto.createHmac("sha256", "whsec").update(`${freshTs}.${rawBody}`).digest("hex");
    const staleSig = crypto.createHmac("sha256", "whsec").update(`${staleTs}.${rawBody}`).digest("hex");

    expect(
      verifySepayWebhookAuth({
        rawBody,
        signature: freshSig,
        timestamp: freshTs,
        configuredSecret: "whsec",
        requireAuth: true,
        nowMs,
      }),
    ).toBe(true);

    expect(
      verifySepayWebhookAuth({
        rawBody,
        signature: staleSig,
        timestamp: staleTs,
        configuredSecret: "whsec",
        requireAuth: true,
        nowMs,
      }),
    ).toBe(false);
  });

  it("blocks passwordless POST /auth/login for arbitrary emails", async () => {
    const authRoutes = (await import("../src/routes/auth.js")).default;
    const app = new Hono();
    app.route("/auth", authRoutes);

    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "10.0.0.99" },
      body: JSON.stringify({ email: "victim-owner@gmail.com", password: "any-random-password" }),
    });
    expect(res.status).toBe(401);
  });

  it("enforces user_id scoping on PATCH /wallets/:id and GET /wallets/:id/stats (anti-IDOR)", async () => {
    const walletsRoutes = (await import("../src/routes/wallets.js")).default;
    const app = new Hono<any>();
    app.route("/wallets", walletsRoutes);

    const patchRes = await app.request("/wallets/w-owner-b", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Hijacked", active: false }),
    });
    expect(patchRes.status).toBe(404);
    expect(mockWallets[0].name).toBe("Owner B Bank");
    expect(mockWallets[0].active).toBe(true);

    // Also verify February (28 days) does not fail date bounds and blocks cross-owner read
    const statsRes = await app.request("/wallets/w-owner-b/stats?month=2&year=2026");
    expect(statsRes.status).toBe(404);
  });
});
