/** Simple in-memory TTL cache. Enough for 3–5 users; no Redis required. */

type Entry = { value: string; expiresAt?: number };

const memory = new Map<string, Entry>();

export async function connectCache(): Promise<void> {
  console.log("[cache] using in-memory cache (Redis disabled for small launch)");
}

export async function cacheGet(key: string): Promise<string | null> {
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expiresAt && Date.now() > hit.expiresAt) {
    memory.delete(key);
    return null;
  }
  return hit.value;
}

export async function cacheSet(
  key: string,
  value: string,
  ttlSeconds = 30
): Promise<void> {
  memory.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}
