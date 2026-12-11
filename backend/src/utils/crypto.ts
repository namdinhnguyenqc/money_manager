import crypto from "crypto";
import { env } from "../config/env.js";

// Prefer a dedicated ENCRYPTION_KEY decoupled from JWT_SECRET; fall back to
// JWT_SECRET so legacy ciphertexts encrypted before key separation remain readable.
const FALLBACK_SECRET = env.JWT_SECRET || "dev-secret-ONLY-for-local-dev-do-not-use-in-prod";
const PRIMARY_SECRET = env.ENCRYPTION_KEY || FALLBACK_SECRET;
const PRIMARY_KEY = crypto.createHash("sha256").update(PRIMARY_SECRET).digest(); // 32 bytes
const LEGACY_KEY = crypto.createHash("sha256").update(FALLBACK_SECRET).digest(); // 32 bytes
const GCM_IV_LENGTH = 12;

/**
 * Encrypts cleartext using authenticated AES-256-GCM: `gcm:<ivHex>:<authTagHex>:<ciphertextHex>`.
 */
export function encryptToken(token: string): string {
  if (!token) return "";
  const iv = crypto.randomBytes(GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", PRIMARY_KEY, iv);
  let encrypted = cipher.update(token, "utf8", "hex");
  encrypted += cipher.final("hex");
  const authTag = cipher.getAuthTag().toString("hex");
  return `gcm:${iv.toString("hex")}:${authTag}:${encrypted}`;
}

const decryptWithKey = (encryptedText: string, key: Buffer): string | null => {
  if (encryptedText.startsWith("gcm:")) {
    const [, ivHex, tagHex, ciphertextHex] = encryptedText.split(":");
    if (!ivHex || !tagHex || ciphertextHex === undefined) return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    let decrypted = decipher.update(Buffer.from(ciphertextHex, "hex"), undefined, "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  }

  // Backward-compatible legacy AES-256-CBC format: `<ivHex>:<ciphertextHex>`
  const parts = encryptedText.split(":");
  const ivHex = parts.shift();
  const encryptedHex = parts.join(":");
  if (!ivHex || !encryptedHex) return null;

  const iv = Buffer.from(ivHex, "hex");
  const encrypted = Buffer.from(encryptedHex, "hex");
  const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
  let decrypted = decipher.update(encrypted, undefined, "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
};

/**
 * Decrypts both AES-256-GCM (`gcm:...`) and legacy AES-256-CBC ciphertexts.
 */
export function decryptToken(encryptedText: string): string {
  if (!encryptedText) return "";
  try {
    const primary = decryptWithKey(encryptedText, PRIMARY_KEY);
    if (primary !== null) return primary;
  } catch {
    // Try legacy key if ENCRYPTION_KEY was rotated separately from JWT_SECRET
    if (!PRIMARY_KEY.equals(LEGACY_KEY)) {
      try {
        const legacy = decryptWithKey(encryptedText, LEGACY_KEY);
        if (legacy !== null) return legacy;
      } catch (err) {
        console.error("Token decryption failed:", err);
        return "";
      }
    }
    return "";
  }
  return "";
}
