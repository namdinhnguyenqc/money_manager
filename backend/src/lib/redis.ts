import { env } from "../config/env.js";
import { fetchWithTimeout } from "./http.js";

const REDIS_TIMEOUT_MS = 350;

export const isRedisEnabled = (): boolean =>
  Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);

export async function redisCommand<T>(command: Array<string | number>): Promise<T | null> {
  if (!isRedisEnabled()) return null;
  try {
    const response = await fetchWithTimeout(
      env.UPSTASH_REDIS_REST_URL,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
      },
      REDIS_TIMEOUT_MS,
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as { result?: T };
    return payload.result ?? null;
  } catch {
    // Redis is a distributed enhancement; transient outages must never take down the API.
    return null;
  }
}

export async function redisGetJson<T>(key: string): Promise<T | null> {
  const raw = await redisCommand<string>(["GET", key]);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function redisSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  if (!isRedisEnabled()) return;
  await redisCommand(["SET", key, JSON.stringify(value), "EX", Math.max(1, Math.ceil(ttlSeconds))]);
}

export async function redisDel(key: string): Promise<void> {
  if (!isRedisEnabled()) return;
  await redisCommand(["DEL", key]);
}

/**
 * Distributed fixed-window counter backed by Redis INCR + EXPIRE.
 * Returns null if Redis is unavailable so callers can fall back to in-memory tracking.
 */
export async function redisIncrWithTtl(key: string, ttlSeconds: number): Promise<number | null> {
  const count = await redisCommand<number>(["INCR", key]);
  if (typeof count !== "number") return null;
  if (count === 1) {
    await redisCommand(["EXPIRE", key, Math.max(1, Math.ceil(ttlSeconds))]);
  }
  return count;
}
