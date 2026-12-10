import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LIMITS,
  MemoryStore,
  PostgresStore,
  UpstashStore,
  enforceRateLimit,
  hashKey,
  rateLimit,
  selectStore,
  setRateLimitStore,
  type RateLimitStore,
} from "@/lib/rate-limit";
import { ApiError, RateLimitError, errorResponse } from "@/lib/api";

describe("MemoryStore + rateLimit()", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T05:00:00Z"));
    setRateLimitStore(new MemoryStore());
  });
  afterEach(() => {
    vi.useRealTimers();
    setRateLimitStore(null);
  });

  it("allows up to the limit then blocks with Retry-After seconds", async () => {
    for (let i = 0; i < 3; i++) {
      const r = await rateLimit("k", 3, 60_000);
      expect(r.ok).toBe(true);
      expect(r.remaining).toBe(2 - i);
    }
    const blocked = await rateLimit("k", 3, 60_000);
    expect(blocked).toEqual({ ok: false, remaining: 0, retryAfterSec: 60 });
  });

  it("resets after the window", async () => {
    await rateLimit("w", 1, 10_000);
    expect((await rateLimit("w", 1, 10_000)).ok).toBe(false);
    vi.advanceTimersByTime(10_001);
    expect((await rateLimit("w", 1, 10_000)).ok).toBe(true);
  });

  it("retryAfter counts down within the window", async () => {
    await rateLimit("c", 1, 60_000);
    vi.advanceTimersByTime(45_000);
    expect((await rateLimit("c", 1, 60_000)).retryAfterSec).toBe(15);
  });

  it("keeps keys independent", async () => {
    await rateLimit("a", 1, 60_000);
    expect((await rateLimit("a", 1, 60_000)).ok).toBe(false);
    expect((await rateLimit("b", 1, 60_000)).ok).toBe(true);
  });

  it("enforceRateLimit throws RateLimitError → 429 with Retry-After header", async () => {
    await enforceRateLimit("e", { limit: 1, windowMs: 30_000 });
    const err = await enforceRateLimit("e", { limit: 1, windowMs: 30_000 }).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    const res = errorResponse(err);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect(await res.json()).toMatchObject({ error: expect.any(String), details: { retryAfterSec: 30 } });
  });
});

describe("key hashing", () => {
  it("never passes raw keys (IPs / emails) to the store", async () => {
    const seen: string[] = [];
    const spy: RateLimitStore = { name: "spy", hit: async (k, w, now) => (seen.push(k), { count: 1, resetAt: now + w }) };
    setRateLimitStore(spy);
    await rateLimit("login:owner@aayushfitness.in", 5, 1000);
    await rateLimit("enquiry:203.0.113.7", 5, 1000);
    setRateLimitStore(null);
    expect(seen).toHaveLength(2);
    for (const k of seen) {
      expect(k).toMatch(/^[a-f0-9]{64}$/);
      expect(k).not.toContain("owner");
      expect(k).not.toContain("203.0.113.7");
    }
  });

  it("is salted with IP_HASH_SALT", () => {
    const a = hashKey("x");
    const prev = process.env.IP_HASH_SALT;
    process.env.IP_HASH_SALT = "another-salt";
    const b = hashKey("x");
    process.env.IP_HASH_SALT = prev;
    expect(a).not.toBe(b);
  });
});

describe("store failure", () => {
  it("falls back to in-memory limiting instead of failing requests", async () => {
    const broken: RateLimitStore = { name: "broken", hit: async () => Promise.reject(new Error("redis down")) };
    setRateLimitStore(broken);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const key = `fallback-${Math.random()}`;
    expect((await rateLimit(key, 1, 60_000)).ok).toBe(true);
    expect((await rateLimit(key, 1, 60_000)).ok).toBe(false); // still limited
    expect(logged).toHaveBeenCalled();
    setRateLimitStore(null);
  });
});

describe("selectStore()", () => {
  it("prefers Upstash when URL + token are set", () => {
    expect(selectStore({ NODE_ENV: "production", UPSTASH_REDIS_REST_URL: "https://x.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" } as NodeJS.ProcessEnv).name).toBe("upstash");
  });
  it("uses memory only for tests or explicit opt-in", () => {
    expect(selectStore({ NODE_ENV: "test" } as NodeJS.ProcessEnv).name).toBe("memory");
    expect(selectStore({ NODE_ENV: "development", RATE_LIMIT_STORE: "memory" } as NodeJS.ProcessEnv).name).toBe("memory");
  });
  it("defaults to Postgres in dev/prod", () => {
    expect(selectStore({ NODE_ENV: "production" } as NodeJS.ProcessEnv).name).toBe("postgres");
    expect(selectStore({ NODE_ENV: "development", UPSTASH_REDIS_REST_URL: "https://x" } as NodeJS.ProcessEnv).name).toBe("postgres");
  });
});

describe("UpstashStore", () => {
  it("sends one atomic EVAL and maps count + PTTL", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result: [4, 42_000] }), { status: 200 }));
    const store = new UpstashStore("https://eu1.upstash.io/", "tok", fetchMock as unknown as typeof fetch);
    const res = await store.hit("abc", 60_000, 1_000_000);
    expect(res).toEqual({ count: 4, resetAt: 1_042_000 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://eu1.upstash.io");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const body = JSON.parse(String(init.body));
    expect(body[0]).toBe("EVAL");
    expect(body.slice(2)).toEqual(["1", "rl:abc", "60000"]);
  });

  it("throws on HTTP or Redis errors (so rateLimit falls back)", async () => {
    const bad = new UpstashStore("https://x", "t", (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch);
    await expect(bad.hit("k", 1000, 0)).rejects.toThrow(/500/);
    const err = new UpstashStore("https://x", "t", (async () => new Response(JSON.stringify({ error: "WRONGPASS" }))) as unknown as typeof fetch);
    await expect(err.hit("k", 1000, 0)).rejects.toThrow(/WRONGPASS/);
  });
});

describe("PostgresStore", () => {
  it("performs a single atomic INSERT … ON CONFLICT upsert and returns the row", async () => {
    const resetAt = new Date(1_060_000);
    const queryRaw = vi.fn(async () => [{ count: 2, resetAt }]);
    const db = { $queryRaw: queryRaw, rateLimit: { deleteMany: vi.fn(async () => ({ count: 0 })) } };
    const store = new PostgresStore(async () => db as never, 0);
    const res = await store.hit("hashed", 60_000, 1_000_000);
    expect(res).toEqual({ count: 2, resetAt: 1_060_000 });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = queryRaw.mock.calls[0] as unknown as [TemplateStringsArray, ...unknown[]];
    const sql = strings.join("?");
    expect(sql).toMatch(/INSERT INTO "RateLimit"/);
    expect(sql).toMatch(/ON CONFLICT \("key"\) DO UPDATE/);
    expect(sql).toMatch(/RETURNING "count", "resetAt"/);
    expect(values[0]).toBe("hashed");
    expect(db.rateLimit.deleteMany).not.toHaveBeenCalled();
  });

  it("opportunistically prunes expired rows", async () => {
    const db = { $queryRaw: vi.fn(async () => [{ count: 1, resetAt: new Date(2000) }]), rateLimit: { deleteMany: vi.fn(async () => ({ count: 3 })) } };
    const store = new PostgresStore(async () => db as never, 1);
    await store.hit("k", 1000, 1000);
    expect(db.rateLimit.deleteMany).toHaveBeenCalledTimes(1);
  });

  it("throws when the upsert returns nothing", async () => {
    const db = { $queryRaw: vi.fn(async () => []), rateLimit: { deleteMany: vi.fn() } };
    await expect(new PostgresStore(async () => db as never, 0).hit("k", 1000, 0)).rejects.toThrow();
  });
});

describe("LIMITS", () => {
  it("are sane", () => {
    for (const cfg of Object.values(LIMITS)) {
      expect(cfg.limit).toBeGreaterThan(0);
      expect(cfg.windowMs).toBeGreaterThanOrEqual(60_000);
    }
    expect(LIMITS.passwordResetEmail.limit).toBeLessThanOrEqual(LIMITS.passwordResetIp.limit);
  });
});
