// Shared fixed-window rate limiter.
//
// Store selection (first match wins):
//   1. Upstash Redis REST   — when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set
//   2. In-memory            — only when NODE_ENV=test or RATE_LIMIT_STORE=memory (tests / local experiments)
//   3. Postgres             — `RateLimit` table, one atomic INSERT … ON CONFLICT per hit (default)
//
// Keys are hashed with IP_HASH_SALT before they reach any store, so raw IPs / emails are never persisted.
// If the shared store errors, we log and fall back to the per-instance memory store (fail-open but
// still limited) — a Redis/DB blip must never lock every user out of login.
//
// Interface is intentionally tiny: `await rateLimit(key, limit, windowMs)`.

import { createHash } from "crypto";
import { RateLimitError } from "@/lib/api";

export type RateLimitResult = { ok: boolean; remaining: number; retryAfterSec: number };

/** A store increments the counter for `key` and returns the new count + window reset time (ms epoch). */
export interface RateLimitStore {
  readonly name: string;
  hit(key: string, windowMs: number, now: number): Promise<{ count: number; resetAt: number }>;
}

// ───────────── memory (tests / fallback) ─────────────

export class MemoryStore implements RateLimitStore {
  readonly name = "memory";
  private buckets = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = 0;

  async hit(key: string, windowMs: number, now: number) {
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.buckets.set(key, fresh);
      this.sweep(now);
      return { ...fresh };
    }
    bucket.count += 1;
    return { ...bucket };
  }

  reset() {
    this.buckets.clear();
  }

  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    this.buckets.forEach((b, k) => {
      if (b.resetAt <= now) this.buckets.delete(k);
    });
  }
}

// ───────────── Upstash Redis REST ─────────────

// INCR + PEXPIRE-on-first-hit + PTTL in a single atomic Lua call.
const UPSTASH_SCRIPT =
  "local c = redis.call('INCR', KEYS[1]) " +
  "if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end " +
  "local t = redis.call('PTTL', KEYS[1]) " +
  "if t < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) t = tonumber(ARGV[1]) end " +
  "return {c, t}";

export class UpstashStore implements RateLimitStore {
  readonly name = "upstash";
  constructor(
    private url: string,
    private token: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  async hit(key: string, windowMs: number, now: number) {
    const res = await this.fetchImpl(this.url.replace(/\/$/, ""), {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["EVAL", UPSTASH_SCRIPT, "1", `rl:${key}`, String(windowMs)]),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Upstash rate-limit request failed (${res.status})`);
    const data = (await res.json()) as { result?: [number, number]; error?: string };
    if (data.error || !Array.isArray(data.result)) throw new Error(`Upstash error: ${data.error ?? "bad response"}`);
    const [count, ttl] = data.result;
    return { count: Number(count), resetAt: now + Math.max(0, Number(ttl)) };
  }
}

// ───────────── Postgres (RateLimit table) ─────────────

type RawQueryClient = {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  rateLimit: { deleteMany(args: { where: { resetAt: { lt: Date } } }): Promise<{ count: number }> };
};

export class PostgresStore implements RateLimitStore {
  readonly name = "postgres";
  constructor(
    private getDb: () => Promise<RawQueryClient>,
    private pruneProbability = 0.01,
  ) {}

  async hit(key: string, windowMs: number, now: number) {
    const db = await this.getDb();
    const nowDate = new Date(now);
    const resetDate = new Date(now + windowMs);
    // Atomic: a single statement either creates the row, increments it, or starts a new window.
    const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
      INSERT INTO "RateLimit" ("key", "count", "resetAt")
      VALUES (${key}, 1, ${resetDate})
      ON CONFLICT ("key") DO UPDATE SET
        "count"   = CASE WHEN "RateLimit"."resetAt" <= ${nowDate} THEN 1 ELSE "RateLimit"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${nowDate} THEN ${resetDate} ELSE "RateLimit"."resetAt" END
      RETURNING "count", "resetAt"`;
    const row = rows[0];
    if (!row) throw new Error("RateLimit upsert returned no row");
    if (Math.random() < this.pruneProbability) {
      // Opportunistic cleanup; the daily cron also prunes.
      db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(now - 60 * 60 * 1000) } } }).catch(() => undefined);
    }
    return { count: Number(row.count), resetAt: new Date(row.resetAt).getTime() };
  }
}

async function getPrisma(): Promise<RawQueryClient> {
  const { prisma } = await import("@/lib/prisma");
  return prisma as unknown as RawQueryClient;
}

// ───────────── store selection ─────────────

export function selectStore(env: NodeJS.ProcessEnv = process.env): RateLimitStore {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return new UpstashStore(env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN);
  }
  if (env.NODE_ENV === "test" || env.RATE_LIMIT_STORE === "memory") return new MemoryStore();
  return new PostgresStore(getPrisma);
}

let store: RateLimitStore | null = null;
const fallback = new MemoryStore();

function getStore(): RateLimitStore {
  if (!store) store = selectStore();
  return store;
}

/** Tests / advanced callers can swap the backing store. Pass null to re-select from env. */
export function setRateLimitStore(next: RateLimitStore | null) {
  store = next;
}

export function rateLimitStoreName(): string {
  return getStore().name;
}

/** Salted hash so stores never see a raw IP or email address. */
export function hashKey(key: string): string {
  return createHash("sha256")
    .update(`${process.env.IP_HASH_SALT ?? ""}:rl:${key}`)
    .digest("hex");
}

// ───────────── public API ─────────────

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const now = Date.now();
  const hashed = hashKey(key);
  let result: { count: number; resetAt: number };
  try {
    result = await getStore().hit(hashed, windowMs, now);
  } catch (err) {
    console.error(`[rate-limit] ${getStore().name} store failed, using in-memory fallback`, err);
    result = await fallback.hit(hashed, windowMs, now);
  }
  const ok = result.count <= limit;
  return {
    ok,
    remaining: Math.max(0, limit - result.count),
    retryAfterSec: ok ? 0 : Math.max(1, Math.ceil((result.resetAt - now) / 1000)),
  };
}

/** Throws RateLimitError (→ 429 + Retry-After via handle()) when over the limit. */
export async function enforceRateLimit(
  key: string,
  cfg: { limit: number; windowMs: number },
  message?: string,
): Promise<RateLimitResult> {
  const rl = await rateLimit(key, cfg.limit, cfg.windowMs);
  if (!rl.ok) throw new RateLimitError(rl.retryAfterSec, message);
  return rl;
}

export const LIMITS = {
  publicForm: { limit: 5, windowMs: 10 * 60 * 1000 }, // 5 submissions / 10 min / IP
  login: { limit: 10, windowMs: 15 * 60 * 1000 }, // 10 attempts / 15 min / email
  loginIp: { limit: 30, windowMs: 15 * 60 * 1000 }, // 30 attempts / 15 min / IP (credential stuffing)
  passwordResetIp: { limit: 5, windowMs: 15 * 60 * 1000 }, // 5 requests / 15 min / IP
  passwordResetEmail: { limit: 3, windowMs: 60 * 60 * 1000 }, // 3 emails / hour / address
  passwordResetConfirm: { limit: 10, windowMs: 15 * 60 * 1000 }, // 10 token attempts / 15 min / IP
  write: { limit: 120, windowMs: 60 * 1000 }, // 120 mutations / min / IP for authenticated write APIs
} as const;
