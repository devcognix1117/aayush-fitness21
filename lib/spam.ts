import { getClientIp, hashIp } from "@/lib/api";
import { enforceRateLimit, LIMITS } from "@/lib/rate-limit";

const MIN_FILL_MS = 3000; // humans take > 3s to fill a form

/**
 * Public-form protection: IP rate limit (429), honeypot + time-trap.
 * Returns `{ spam: true }` for bot-looking submissions so the caller can respond
 * with a fake 200 (don't teach bots what tripped them).
 */
export async function guardPublicForm(
  req: Request,
  body: { website?: string; formStartedAt?: number },
  bucket: string,
): Promise<{ spam: boolean; ipHash: string; userAgent: string | null }> {
  const ip = getClientIp(req);
  // Throws RateLimitError → 429 + Retry-After
  await enforceRateLimit(`${bucket}:${ip}`, LIMITS.publicForm, "Too many submissions. Please try again later.");

  const honeypotFilled = !!body.website && body.website.trim().length > 0;
  const tooFast = typeof body.formStartedAt === "number" && Date.now() - body.formStartedAt < MIN_FILL_MS;
  return {
    spam: honeypotFilled || tooFast,
    ipHash: hashIp(ip),
    userAgent: req.headers.get("user-agent")?.slice(0, 255) ?? null,
  };
}
