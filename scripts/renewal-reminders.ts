/* eslint-disable no-console */
/**
 * Renewal reminder job (CLI). Same logic as GET /api/cron/renewals — see lib/services/renewals.ts.
 *  1. Marks lapsed ACTIVE subscriptions EXPIRED.
 *  2. Creates one WHATSAPP Notification per member per IST day for plans ending in 7 / 3 / 1 days
 *     or that ended yesterday, skipping members who already renewed. Idempotent via Notification.dedupeKey.
 *
 *   npm run jobs:renewals                 # live
 *   npm run jobs:renewals -- --dry-run    # preview only (no writes)
 *   RENEWAL_REMINDER_DAYS="7,3,1"         # override stages
 */
import { existsSync } from "fs";
import { PrismaClient } from "@prisma/client";
import { parseStages, runRenewalJob } from "../lib/services/renewals";

// Load .env for local runs (Node ≥ 20.12). In CI/servers, env vars come from the environment.
const loadEnvFile = (process as unknown as { loadEnvFile?: (path?: string) => void }).loadEnvFile;
if (loadEnvFile && existsSync(".env")) loadEnvFile(".env");

const prisma = new PrismaClient();
const DRY_RUN = process.argv.includes("--dry") || process.argv.includes("--dry-run");

async function main() {
  const stages = parseStages(process.env.RENEWAL_REMINDER_DAYS);
  console.log(`Renewal reminders — ${new Date().toISOString()} — stages ${stages.join("/")}d + expired${DRY_RUN ? " (DRY RUN)" : ""}`);
  const summary = await runRenewalJob(prisma, {
    dryRun: DRY_RUN,
    stages,
    gymName: process.env.GYM_NAME ?? "Aayush Fitness Centre",
    log: (m) => console.log(m),
  });
  console.log(JSON.stringify({ ...summary, notifications: summary.notifications.length }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
