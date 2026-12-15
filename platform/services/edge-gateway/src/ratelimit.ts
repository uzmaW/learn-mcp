export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
}

export interface RateLimiter {
  hit(key: string): Promise<RateLimitResult>;
}

export function rateLimitPerMinute(env: { RATE_LIMIT_PER_MINUTE?: string }): number {
  const configured = Number(env.RATE_LIMIT_PER_MINUTE ?? 120);
  return Number.isFinite(configured) && configured > 0 ? configured : 120;
}

export function createKvRateLimiter(kv: KVNamespace, limit: number): RateLimiter {
  return {
    async hit(key: string): Promise<RateLimitResult> {
      const window = Math.floor(Date.now() / 60_000);
      const storageKey = `rl:${window}:${key}`;
      const current = Number((await kv.get(storageKey)) ?? "0");
      const next = current + 1;
      await kv.put(storageKey, String(next), { expirationTtl: 120 });
      return { allowed: next <= limit, remaining: Math.max(0, limit - next), limit };
    },
  };
}

export function createMemoryRateLimiter(limit: number): RateLimiter {
  const counters = new Map<string, number>();
  return {
    async hit(key: string): Promise<RateLimitResult> {
      const window = Math.floor(Date.now() / 60_000);
      const storageKey = `${window}:${key}`;
      const next = (counters.get(storageKey) ?? 0) + 1;
      counters.set(storageKey, next);
      if (counters.size > 1000) {
        for (const candidate of counters.keys()) {
          if (!candidate.startsWith(String(window))) counters.delete(candidate);
        }
      }
      return { allowed: next <= limit, remaining: Math.max(0, limit - next), limit };
    },
  };
}
