import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { createHash } from "crypto";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
    /** Extra response headers, e.g. Retry-After on 429 */
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

/** 429 with a Retry-After header (seconds). */
export class RateLimitError extends ApiError {
  constructor(public retryAfterSec: number, message = "Too many requests. Please try again later.") {
    super(429, message, { retryAfterSec }, { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSec))) });
  }
}

export function json<T>(data: T, status = 200, headers?: Record<string, string>) {
  return NextResponse.json(data, { status, headers });
}

/** Parse + validate a JSON body. Throws 400/422 ApiError on failure. */
export async function parseBody<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Invalid JSON body");
  }
  const result = schema.safeParse(raw);
  if (!result.success) throw new ApiError(422, "Validation failed", result.error.flatten());
  return result.data;
}

/** Parse + validate URL search params. */
export function parseQuery<S extends z.ZodTypeAny>(req: NextRequest, schema: S): z.infer<S> {
  const params = Object.fromEntries(req.nextUrl.searchParams.entries());
  const result = schema.safeParse(params);
  if (!result.success) throw new ApiError(422, "Invalid query parameters", result.error.flatten());
  return result.data;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function hashIp(ip: string): string {
  return createHash("sha256")
    .update(`${process.env.IP_HASH_SALT ?? ""}:${ip}`)
    .digest("hex");
}

/**
 * Defence-in-depth CSRF check for cookie-authenticated mutating requests.
 * NextAuth session cookies are SameSite=Lax; we additionally require the Origin
 * header (sent by all modern browsers on POST/PATCH/DELETE) to match our host.
 */
export function assertSameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) throw new ApiError(403, "Missing Origin header");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const allowed = new Set(
    (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  if (process.env.NEXTAUTH_URL) allowed.add(new URL(process.env.NEXTAUTH_URL).origin);
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError(403, "Bad Origin header");
  }
  if (originHost !== host && !allowed.has(origin)) throw new ApiError(403, "Cross-origin request blocked");
}

type HandlerOptions = {
  csrf?: boolean;
  /**
   * Per-IP limit applied to mutating requests (POST/PATCH/PUT/DELETE). Defaults to LIMITS.write.
   * Pass `false` for machine endpoints (webhooks) or a custom { limit, windowMs, bucket }.
   */
  rateLimit?: false | { limit: number; windowMs: number; bucket?: string };
};

/**
 * Wrap a route handler: CSRF origin check on mutations + uniform error JSON.
 * Usage: export const POST = handle(async (req, { params }) => { ... });
 */
export function handle<C = { params: Record<string, string> }>(
  fn: (req: NextRequest, ctx: C) => Promise<Response>,
  opts: HandlerOptions = { csrf: true },
) {
  return async (req: NextRequest, ctx: C): Promise<Response> => {
    try {
      if (opts.csrf !== false) assertSameOrigin(req);
      if (opts.rateLimit !== false && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        // Lazy import keeps lib/api.ts free of a hard cycle with lib/rate-limit.ts
        const { enforceRateLimit, LIMITS } = await import("@/lib/rate-limit");
        const cfg = opts.rateLimit ?? LIMITS.write;
        await enforceRateLimit(`${"bucket" in cfg && cfg.bucket ? cfg.bucket : "write"}:${getClientIp(req)}`, cfg);
      }
      return await fn(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ApiError) {
    return json({ error: err.message, details: err.details ?? undefined }, err.status, err.headers);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return json({ error: "A record with this value already exists", details: err.meta?.target }, 409);
    }
    if (err.code === "P2025") return json({ error: "Record not found" }, 404);
    if (err.code === "P2003") return json({ error: "Related record not found" }, 422);
  }
  console.error("[api] unhandled error", err);
  return json({ error: "Internal server error" }, 500);
}
