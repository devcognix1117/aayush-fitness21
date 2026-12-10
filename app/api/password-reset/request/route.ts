import { getClientIp, handle, hashIp, json, parseBody } from "@/lib/api";
import { enforceRateLimit, rateLimit, LIMITS } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validators";
import { GENERIC_RESET_RESPONSE, padResponseTime, requestPasswordReset, resetBaseUrl } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

// POST /api/password-reset/request { email }
// Always answers with the same body (no user enumeration). Per-IP limit → 429; the per-email limit
// silently skips sending (a 429 there would reveal that the address is being targeted/exists).
export const POST = handle(
  async (req) => {
    const startedAt = Date.now();
    const ip = getClientIp(req);
    await enforceRateLimit(`pwreset-ip:${ip}`, LIMITS.passwordResetIp, "Too many reset requests. Please try again later.");
    const { email } = await parseBody(req, forgotPasswordSchema);

    const perEmail = await rateLimit(`pwreset-email:${email}`, LIMITS.passwordResetEmail.limit, LIMITS.passwordResetEmail.windowMs);
    if (perEmail.ok) {
      try {
        await requestPasswordReset({ email, ipHash: hashIp(ip), baseUrl: resetBaseUrl(req.nextUrl.origin) });
      } catch (err) {
        console.error("[password-reset] request failed", err);
      }
    }
    await padResponseTime(startedAt);
    return json(GENERIC_RESET_RESPONSE);
  },
  { rateLimit: false }, // limited explicitly above
);
