import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { authOptions } from "@/lib/auth";
import { getClientIp } from "@/lib/api";
import { rateLimit, LIMITS } from "@/lib/rate-limit";

const handler = NextAuth(authOptions);

type Ctx = { params: { nextauth: string[] } };

/**
 * Per-IP limit on credential sign-in (credential stuffing guard). The per-email limit + lockout
 * live in lib/auth.ts. Returns 429 + Retry-After in a shape next-auth's client `signIn()` understands
 * (`{ url }` with `?error=RateLimited`), so the login form can show a friendly message.
 */
async function POST(req: NextRequest, ctx: Ctx) {
  if (req.nextUrl.pathname.endsWith("/callback/credentials")) {
    const rl = await rateLimit(`login-ip:${getClientIp(req)}`, LIMITS.loginIp.limit, LIMITS.loginIp.windowMs);
    if (!rl.ok) {
      return Response.json(
        { error: "RateLimited", url: `${req.nextUrl.origin}/login?error=RateLimited` },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
      );
    }
  }
  return handler(req, ctx);
}

export { handler as GET, POST };
