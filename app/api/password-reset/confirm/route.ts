import { getClientIp, handle, json, parseBody } from "@/lib/api";
import { enforceRateLimit, LIMITS } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validators";
import { resetPasswordWithToken } from "@/lib/password-reset";

export const dynamic = "force-dynamic";

// POST /api/password-reset/confirm { token, password, confirmPassword }
export const POST = handle(
  async (req) => {
    await enforceRateLimit(`pwreset-confirm:${getClientIp(req)}`, LIMITS.passwordResetConfirm, "Too many attempts. Please try again later.");
    const { token, password } = await parseBody(req, resetPasswordSchema);
    await resetPasswordWithToken({ token, password });
    return json({ ok: true, message: "Password updated. You can now sign in." });
  },
  { rateLimit: false },
);
