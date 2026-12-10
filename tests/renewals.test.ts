import { describe, expect, it, vi } from "vitest";
import {
  buildRenewalCandidates,
  daysUntilIST,
  istDayKey,
  parseStages,
  reminderStage,
  renewalDedupeKey,
  runRenewalJob,
} from "@/lib/services/renewals";
import { endOfDayIST, startOfDayIST } from "@/lib/dates";
import { isAuthorizedCron } from "@/lib/cron";

const DAY = 86_400_000;
// "Now" = 10 Dec 2026, 09:00 IST (03:30 UTC — when the Vercel cron fires)
const NOW = new Date(Date.UTC(2026, 11, 10, 3, 30));
/** Plan ending at 23:59:59.999 IST, `d` IST days from NOW */
const endsIn = (d: number) => endOfDayIST(new Date(NOW.getTime() + d * DAY));

describe("pure helpers", () => {
  it("daysUntilIST counts IST calendar days", () => {
    expect(daysUntilIST(endsIn(0), NOW)).toBe(0);
    expect(daysUntilIST(endsIn(7), NOW)).toBe(7);
    expect(daysUntilIST(endsIn(-1), NOW)).toBe(-1);
    // 23:00 IST on the 10th is still "today"
    expect(daysUntilIST(new Date(Date.UTC(2026, 11, 10, 17, 30)), NOW)).toBe(0);
  });

  it("reminderStage: 7/3/1 days ahead and the day after expiry", () => {
    expect(reminderStage(endsIn(7), NOW)).toBe(7);
    expect(reminderStage(endsIn(3), NOW)).toBe(3);
    expect(reminderStage(endsIn(1), NOW)).toBe(1);
    expect(reminderStage(endsIn(-1), NOW)).toBe("expired");
    for (const d of [0, 2, 4, 5, 6, 8, -2]) expect(reminderStage(endsIn(d), NOW)).toBeNull();
    expect(reminderStage(endsIn(14), NOW, [14])).toBe(14);
  });

  it("dedupe key is per member + IST day", () => {
    expect(istDayKey(NOW)).toBe("2026-12-10");
    expect(renewalDedupeKey("m1", NOW)).toBe("renewal:m1:2026-12-10");
    // 20:00 UTC on the 10th is already the 11th in IST
    expect(renewalDedupeKey("m1", new Date(Date.UTC(2026, 11, 10, 20)))).toBe("renewal:m1:2026-12-11");
  });

  it("parseStages", () => {
    expect(parseStages(undefined)).toEqual([7, 3, 1]);
    expect(parseStages("1, 3,7,3")).toEqual([7, 3, 1]);
    expect(parseStages("7")).toEqual([7]);
    expect(parseStages("abc,-1,0")).toEqual([7, 3, 1]);
  });

  it("buildRenewalCandidates merges a member's plans into one message", () => {
    const member = { firstName: "Asha", lastName: "K", phone: "9876543210", deletedAt: null };
    const subs = [
      { id: "s1", memberId: "m1", startDate: new Date(NOW.getTime() - 20 * DAY), endDate: endsIn(7), status: "ACTIVE", member, plan: { name: "Monthly" } },
      { id: "s2", memberId: "m1", startDate: new Date(NOW.getTime() - 20 * DAY), endDate: endsIn(7), status: "ACTIVE", member, plan: { name: "Personal Training" } },
    ];
    const out = buildRenewalCandidates({ subscriptions: subs, activeByMember: new Map(), now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0]!.body).toContain("Monthly + Personal Training");
    expect(out[0]!.link).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(out[0]!.title).toBe("Renewal due in 7d: Asha K");
  });
});

// ───────────── job with an in-memory fake Prisma ─────────────

type Sub = {
  id: string;
  memberId: string;
  status: "ACTIVE" | "EXPIRED" | "SUSPENDED" | "CANCELLED";
  startDate: Date;
  endDate: Date;
  member: { firstName: string; lastName: string | null; phone: string; deletedAt: Date | null };
  plan: { name: string };
};

function makeDb(subs: Sub[]) {
  const notifications = new Map<string, Record<string, unknown>>();
  const db = {
    memberSubscription: {
      count: vi.fn(async ({ where }: { where: { endDate: { lt: Date } } }) => subs.filter((s) => s.status === "ACTIVE" && s.endDate < where.endDate.lt).length),
      updateMany: vi.fn(async ({ where, data }: { where: { endDate: { lt: Date } }; data: { status: Sub["status"] } }) => {
        let count = 0;
        for (const s of subs) if (s.status === "ACTIVE" && s.endDate < where.endDate.lt) (s.status = data.status), count++;
        return { count };
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, any> }) => {
        if (where.status?.in) {
          return subs
            .filter((s) => where.status.in.includes(s.status) && s.endDate >= where.endDate.gte && s.endDate <= where.endDate.lte && !s.member.deletedAt)
            .map((s) => ({ ...s }));
        }
        return subs
          .filter((s) => where.memberId.in.includes(s.memberId) && s.status === where.status && s.endDate >= where.endDate.gte)
          .map(({ id, memberId, startDate, endDate }) => ({ id, memberId, startDate, endDate }));
      }),
    },
    notification: {
      findMany: vi.fn(async ({ where }: { where: { dedupeKey: { in: string[] } } }) =>
        where.dedupeKey.in.filter((k) => notifications.has(k)).map((dedupeKey) => ({ dedupeKey })),
      ),
      createMany: vi.fn(async ({ data }: { data: Array<{ dedupeKey: string }> }) => {
        let count = 0;
        for (const n of data) if (!notifications.has(n.dedupeKey)) notifications.set(n.dedupeKey, n), count++; // skipDuplicates
        return { count };
      }),
    },
    auditLog: { create: vi.fn(async () => ({})) },
  };
  return { db, notifications };
}

const person = (firstName: string, deletedAt: Date | null = null) => ({ firstName, lastName: null, phone: "9876543210", deletedAt });
const started = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY);

function fixture(): Sub[] {
  return [
    { id: "a", memberId: "A", status: "ACTIVE", startDate: started(23), endDate: endsIn(7), member: person("Seven"), plan: { name: "Monthly" } },
    { id: "b", memberId: "B", status: "ACTIVE", startDate: started(27), endDate: endsIn(3), member: person("Three"), plan: { name: "Monthly" } },
    { id: "c", memberId: "C", status: "ACTIVE", startDate: started(29), endDate: endsIn(1), member: person("One"), plan: { name: "Monthly" } },
    { id: "d", memberId: "D", status: "ACTIVE", startDate: started(30), endDate: endsIn(0), member: person("Today"), plan: { name: "Monthly" } },
    { id: "e", memberId: "E", status: "ACTIVE", startDate: started(31), endDate: endsIn(-1), member: person("Yesterday"), plan: { name: "Monthly" } },
    { id: "f", memberId: "F", status: "ACTIVE", startDate: started(35), endDate: endsIn(-5), member: person("LongGone"), plan: { name: "Monthly" } },
    // Already renewed: queued plan starts after g ends
    { id: "g", memberId: "G", status: "ACTIVE", startDate: started(23), endDate: endsIn(7), member: person("Renewed"), plan: { name: "Monthly" } },
    { id: "g2", memberId: "G", status: "ACTIVE", startDate: startOfDayIST(new Date(NOW.getTime() + 8 * DAY)), endDate: endsIn(37), member: person("Renewed"), plan: { name: "Monthly" } },
    { id: "h", memberId: "H", status: "ACTIVE", startDate: started(25), endDate: endsIn(5), member: person("Five"), plan: { name: "Monthly" } },
    { id: "i", memberId: "I", status: "ACTIVE", startDate: started(23), endDate: endsIn(7), member: person("Deleted", new Date()), plan: { name: "Monthly" } },
    // Parallel longer PT plan bought EARLIER must not suppress the gym-plan reminder
    { id: "j", memberId: "J", status: "ACTIVE", startDate: started(27), endDate: endsIn(3), member: person("Parallel"), plan: { name: "Monthly" } },
    { id: "j2", memberId: "J", status: "ACTIVE", startDate: started(60), endDate: endsIn(120), member: person("Parallel"), plan: { name: "Annual" } },
  ];
}

describe("runRenewalJob", () => {
  it("auto-expires lapsed plans and creates one reminder per due member", async () => {
    const subs = fixture();
    const { db, notifications } = makeDb(subs);
    const s = await runRenewalJob(db as never, { now: NOW });

    expect(s.expiredMarked).toBe(2); // e + f
    expect(subs.find((x) => x.id === "e")!.status).toBe("EXPIRED");
    expect(subs.find((x) => x.id === "f")!.status).toBe("EXPIRED");
    expect(db.auditLog.create).toHaveBeenCalledTimes(1);

    const members = s.notifications.map((n) => n.memberId).sort();
    expect(members).toEqual(["A", "B", "C", "E", "J"]);
    expect(s.byStage).toEqual({ "7": 1, "3": 2, "1": 1, expired: 1 });
    expect(s.created).toBe(5);
    expect(notifications.size).toBe(5);
    expect(notifications.get("renewal:E:2026-12-10")).toMatchObject({ type: "RENEWAL_REMINDER", channel: "WHATSAPP", status: "PENDING", memberId: "E", subscriptionId: "e" });
    expect(String(notifications.get("renewal:E:2026-12-10")!.title)).toMatch(/expired/i);
  });

  it("is idempotent for the same member and IST day", async () => {
    const { db, notifications } = makeDb(fixture());
    await runRenewalJob(db as never, { now: NOW });
    const again = await runRenewalJob(db as never, { now: new Date(NOW.getTime() + 2 * 60 * 60 * 1000) }); // 2h later, same IST day
    expect(again.created).toBe(0);
    expect(again.alreadyNotified).toBe(5);
    expect(notifications.size).toBe(5);
  });

  it("dry run writes nothing", async () => {
    const subs = fixture();
    const { db, notifications } = makeDb(subs);
    const log = vi.fn();
    const s = await runRenewalJob(db as never, { now: NOW, dryRun: true, log });
    expect(s.dryRun).toBe(true);
    expect(s.expiredMarked).toBe(2);
    expect(s.created).toBe(0);
    expect(s.notifications).toHaveLength(5);
    expect(db.memberSubscription.updateMany).not.toHaveBeenCalled();
    expect(db.notification.createMany).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.size).toBe(0);
    expect(subs.every((x) => x.status === "ACTIVE")).toBe(true);
    expect(log).toHaveBeenCalled();
  });

  it("does nothing on an empty database", async () => {
    const { db } = makeDb([]);
    const s = await runRenewalJob(db as never, { now: NOW });
    expect(s).toMatchObject({ expiredMarked: 0, candidates: 0, created: 0 });
    expect(db.notification.createMany).not.toHaveBeenCalled();
  });
});

describe("cron auth", () => {
  const secret = "s3cret-value-for-cron-1234";
  it("accepts only the exact bearer secret", () => {
    expect(isAuthorizedCron(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedCron(`bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedCron(`Bearer ${secret}x`, secret)).toBe(false);
    expect(isAuthorizedCron(secret, secret)).toBe(false);
    expect(isAuthorizedCron(null, secret)).toBe(false);
  });
  it("refuses when the secret is missing or too short", () => {
    expect(isAuthorizedCron("Bearer anything", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer short", "short")).toBe(false);
  });
});
