import { prisma } from "@/lib/prisma";
import { ApiError, handle, json } from "@/lib/api";
import { isAuthorizedCron } from "@/lib/cron";
import { parseStages, runRenewalJob } from "@/lib/services/renewals";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/cron/renewals[?dry=1] — Vercel Cron (vercel.json, 03:30 UTC = 09:00 IST).
// Auth: Authorization: Bearer $CRON_SECRET. Also prunes stale rate-limit rows and old reset tokens.
export const GET = handle(
  async (req) => {
    if (!process.env.CRON_SECRET) throw new ApiError(503, "CRON_SECRET is not configured");
    if (!isAuthorizedCron(req.headers.get("authorization"))) throw new ApiError(401, "Unauthorized");
    const dryRun = ["1", "true"].includes(req.nextUrl.searchParams.get("dry") ?? "");

    const summary = await runRenewalJob(prisma, {
      dryRun,
      stages: parseStages(process.env.RENEWAL_REMINDER_DAYS),
      gymName: process.env.GYM_NAME ?? "Aayush Fitness Centre",
    });

    let housekeeping = { rateLimitRows: 0, resetTokens: 0 };
    if (!dryRun) {
      const now = Date.now();
      const [rl, tokens] = await Promise.all([
        prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(now - 60 * 60 * 1000) } } }),
        prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date(now - 7 * 24 * 60 * 60 * 1000) } } }),
      ]);
      housekeeping = { rateLimitRows: rl.count, resetTokens: tokens.count };
    }
    return json({ ok: true, ...summary, housekeeping });
  },
  { csrf: false, rateLimit: false },
);
