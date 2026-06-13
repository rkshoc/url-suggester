import { Redis } from "@upstash/redis";

// Lazily construct a single Upstash Redis client. Returns null when the env
// vars are missing or the client can't be created, so callers can transparently
// fall back to a direct fetch. `undefined` = "not yet resolved".
let cached: Redis | null | undefined;

export function getRedis(): Redis | null {
  if (cached !== undefined) return cached;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    cached = null;
    return cached;
  }

  try {
    cached = new Redis({ url, token });
  } catch {
    cached = null;
  }
  return cached;
}
