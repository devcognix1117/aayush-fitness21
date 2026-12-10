import { createHash, timingSafeEqual } from "crypto";

/**
 * Verifies `Authorization: Bearer <CRON_SECRET>` (what Vercel Cron sends) in constant time.
 * Returns false when CRON_SECRET is unset so the route can never run unauthenticated.
 */
export function isAuthorizedCron(authorization: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || secret.length < 16 || !authorization) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  if (!match) return false;
  const a = createHash("sha256").update(match[1]!).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}
