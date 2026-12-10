// Daily renewal job — shared by scripts/renewal-reminders.ts (CLI) and GET /api/cron/renewals (Vercel Cron).
// Alias-free imports so the CLI script can import it directly.
//
//  1. Auto-expire: ACTIVE subscriptions whose endDate has passed → EXPIRED (one audit row with the count).
//  2. Reminders: for each member whose plan ends in 7, 3 or 1 IST calendar days — or ended yesterday
//     ("expired") — and who has NOT already renewed, create one WHATSAPP Notification (status PENDING) with
//     a pre-filled wa.me link for the front desk.
//  3. Idempotent per member and IST day: Notification.dedupeKey = "renewal:<memberId>:<YYYY-MM-DD>",
//     inserted with skipDuplicates, so re-running the job (or a retried cron) never double-notifies.
import type { PrismaClient, Prisma } from "@prisma/client";
import { addDays, endOfDayIST, istDateString, startOfDayIST } from "../dates";
import { buildWhatsAppLink, membershipExpiredMessage, renewalReminderMessage } from "../whatsapp";

export const DEFAULT_REMINDER_STAGES = [7, 3, 1] as const;
export type ReminderStage = number | "expired";

const DAY_MS = 24 * 60 * 60 * 1000;

/** IST calendar date "YYYY-MM-DD" of an instant. */
export function istDayKey(date: Date): string {
  return istDateString(date);
}

/** Whole IST calendar days from `now`'s day to `endDate`'s day (0 = ends today, -1 = ended yesterday). */
export function daysUntilIST(endDate: Date, now: Date): number {
  return Math.round((startOfDayIST(endDate).getTime() - startOfDayIST(now).getTime()) / DAY_MS);
}

/** Which reminder (if any) a subscription ending at `endDate` is due for today. */
export function reminderStage(endDate: Date, now: Date, stages: readonly number[] = DEFAULT_REMINDER_STAGES): ReminderStage | null {
  const d = daysUntilIST(endDate, now);
  if (d === -1) return "expired";
  return stages.includes(d) ? d : null;
}

export function renewalDedupeKey(memberId: string, now: Date): string {
  return `renewal:${memberId}:${istDayKey(now)}`;
}

/** "7,3,1" → [7,3,1]; invalid / empty → defaults. Positive integers only, de-duplicated, descending. */
export function parseStages(raw: string | undefined | null): number[] {
  if (!raw) return [...DEFAULT_REMINDER_STAGES];
  const nums = Array.from(new Set(raw.split(",").map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0 && n <= 60)));
  return nums.length ? nums.sort((a, b) => b - a) : [...DEFAULT_REMINDER_STAGES];
}

type SubWithMember = {
  id: string;
  memberId: string;
  startDate: Date;
  endDate: Date;
  status: string;
  member: { firstName: string; lastName: string | null; phone: string; deletedAt: Date | null };
  plan: { name: string };
};

export type RenewalCandidate = {
  memberId: string;
  subscriptionId: string;
  stage: ReminderStage;
  title: string;
  body: string;
  link: string;
  dedupeKey: string;
};

/**
 * Pure selection step (unit-tested): picks due subscriptions, drops members who already renewed
 * (have another ACTIVE plan ending later), and merges multiple plans per member into one message.
 */
export function buildRenewalCandidates(args: {
  subscriptions: SubWithMember[];
  /** ACTIVE subscriptions (not yet ended) per member, used to detect renewals. */
  activeByMember: Map<string, Array<{ id?: string; startDate: Date; endDate: Date }>>;
  now: Date;
  stages?: readonly number[];
  gymName?: string;
}): RenewalCandidate[] {
  const { now, gymName } = args;
  const stages = args.stages ?? DEFAULT_REMINDER_STAGES;
  const byMember = new Map<string, Array<SubWithMember & { stage: ReminderStage }>>();

  for (const s of args.subscriptions) {
    if (s.member.deletedAt) continue;
    const stage = reminderStage(s.endDate, now, stages);
    if (stage === null) continue;
    // Renewed = another ACTIVE plan that started after this one and runs past its end
    // (a queued renewal, or a fresh plan bought since). A parallel plan bought earlier — e.g. PT
    // alongside a gym plan — doesn't count, so the gym plan still gets its reminder.
    const renewed = args.activeByMember
      .get(s.memberId)
      ?.some((a) => a.id !== s.id && a.startDate.getTime() > s.startDate.getTime() && a.endDate.getTime() > s.endDate.getTime());
    if (renewed) continue;
    const list = byMember.get(s.memberId) ?? [];
    list.push({ ...s, stage });
    byMember.set(s.memberId, list);
  }

  const out: RenewalCandidate[] = [];
  byMember.forEach((subs, memberId) => {
    subs.sort((a, b) => a.endDate.getTime() - b.endDate.getTime());
    const first = subs[0]!;
    const planName = Array.from(new Set(subs.map((s) => s.plan.name))).join(" + ");
    const fullName = `${first.member.firstName} ${first.member.lastName ?? ""}`.trim();
    const body =
      first.stage === "expired"
        ? membershipExpiredMessage({ firstName: first.member.firstName, planName, endDate: first.endDate, gymName })
        : renewalReminderMessage({ firstName: first.member.firstName, planName, endDate: first.endDate, gymName });
    out.push({
      memberId,
      subscriptionId: first.id,
      stage: first.stage,
      title: first.stage === "expired" ? `Membership expired: ${fullName}` : `Renewal due in ${first.stage}d: ${fullName}`,
      body,
      // Placeholder delivery: staff click this link to send from the gym WhatsApp.
      // Phase 3: send via WhatsApp Business Cloud API template and set status=SENT.
      link: buildWhatsAppLink(first.member.phone, body),
      dedupeKey: renewalDedupeKey(memberId, now),
    });
  });
  return out;
}

export type RenewalJobOptions = {
  now?: Date;
  dryRun?: boolean;
  stages?: readonly number[];
  gymName?: string;
  log?: (msg: string) => void;
};

export type RenewalJobSummary = {
  ranAt: string;
  istDay: string;
  dryRun: boolean;
  stages: number[];
  expiredMarked: number;
  candidates: number;
  created: number;
  alreadyNotified: number;
  byStage: Record<string, number>;
  notifications: Array<Pick<RenewalCandidate, "memberId" | "stage" | "title" | "link" | "dedupeKey">>;
};

type Db = Pick<PrismaClient, "memberSubscription" | "notification" | "auditLog">;

export async function runRenewalJob(db: Db, opts: RenewalJobOptions = {}): Promise<RenewalJobSummary> {
  const now = opts.now ?? new Date();
  const dryRun = !!opts.dryRun;
  const stages = [...(opts.stages ?? DEFAULT_REMINDER_STAGES)];
  const log = opts.log ?? (() => undefined);

  // 1. Auto-expire lapsed plans.
  const lapsedWhere: Prisma.MemberSubscriptionWhereInput = { status: "ACTIVE", endDate: { lt: now } };
  let expiredMarked: number;
  if (dryRun) {
    expiredMarked = await db.memberSubscription.count({ where: lapsedWhere });
    log(`[dry] would mark ${expiredMarked} subscriptions EXPIRED`);
  } else {
    const res = await db.memberSubscription.updateMany({ where: lapsedWhere, data: { status: "EXPIRED" } });
    expiredMarked = res.count;
    if (res.count) {
      await db.auditLog.create({
        data: { action: "subscription.auto_expire", entityType: "MemberSubscription", metadata: { count: res.count, istDay: istDayKey(now) } },
      });
    }
    log(`✓ marked ${expiredMarked} subscriptions EXPIRED`);
  }

  // 2. Candidates: ended yesterday (IST) … ends in max(stages) days.
  const windowStart = startOfDayIST(addDays(now, -1));
  const windowEnd = endOfDayIST(addDays(now, Math.max(...stages, 1)));
  const subscriptions = await db.memberSubscription.findMany({
    where: { status: { in: ["ACTIVE", "EXPIRED"] }, endDate: { gte: windowStart, lte: windowEnd }, member: { deletedAt: null } },
    include: { member: { select: { firstName: true, lastName: true, phone: true, deletedAt: true } }, plan: { select: { name: true } } },
  });

  const memberIds = Array.from(new Set(subscriptions.map((s) => s.memberId)));
  const active = memberIds.length
    ? await db.memberSubscription.findMany({
        where: { memberId: { in: memberIds }, status: "ACTIVE", endDate: { gte: now } },
        select: { id: true, memberId: true, startDate: true, endDate: true },
      })
    : [];
  const activeByMember = new Map<string, Array<{ id: string; startDate: Date; endDate: Date }>>();
  for (const a of active) activeByMember.set(a.memberId, [...(activeByMember.get(a.memberId) ?? []), a]);

  const candidates = buildRenewalCandidates({ subscriptions, activeByMember, now, stages, gymName: opts.gymName });

  // 3. Idempotent insert.
  const keys = candidates.map((c) => c.dedupeKey);
  const existing = keys.length ? await db.notification.findMany({ where: { dedupeKey: { in: keys } }, select: { dedupeKey: true } }) : [];
  const existingSet = new Set(existing.map((e) => e.dedupeKey));
  const fresh = candidates.filter((c) => !existingSet.has(c.dedupeKey));

  let created = 0;
  if (dryRun) {
    fresh.forEach((c) => log(`[dry] ${c.title} → ${c.link}`));
  } else if (fresh.length) {
    const res = await db.notification.createMany({
      data: fresh.map((c) => ({
        type: "RENEWAL_REMINDER" as const,
        channel: "WHATSAPP" as const,
        status: "PENDING" as const,
        title: c.title,
        body: c.body,
        link: c.link,
        dedupeKey: c.dedupeKey,
        scheduledFor: now,
        memberId: c.memberId,
        subscriptionId: c.subscriptionId,
      })),
      skipDuplicates: true,
    });
    created = res.count;
  }

  const byStage: Record<string, number> = {};
  for (const c of fresh) byStage[String(c.stage)] = (byStage[String(c.stage)] ?? 0) + 1;
  log(`Found ${candidates.length} members due (${existingSet.size} already notified today); ${dryRun ? "would create" : "created"} ${dryRun ? fresh.length : created}.`);

  return {
    ranAt: now.toISOString(),
    istDay: istDayKey(now),
    dryRun,
    stages,
    expiredMarked,
    candidates: candidates.length,
    created,
    alreadyNotified: candidates.length - fresh.length,
    byStage,
    notifications: fresh.map(({ memberId, stage, title, link, dedupeKey }) => ({ memberId, stage, title, link, dedupeKey })),
  };
}
