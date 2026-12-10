import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { suspendSchema } from "@/lib/validators";
import { addDays, daysBetween } from "@/lib/dates";

type Ctx = { params: { id: string } };

// POST /api/members/:id/suspend { action: "suspend", reason } | { action: "resume" }
// Suspension freezes the current plan; on resume, endDate is extended by the days frozen.
export const POST = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("subscriptions:suspend");
  const body = await parseBody(req, suspendSchema);
  const now = new Date();

  const subscription = await prisma.$transaction(async (tx) => {
    const member = await tx.member.findFirst({ where: { id: params.id, deletedAt: null } });
    if (!member) throw new ApiError(404, "Member not found");

    if (body.action === "suspend") {
      const current = await tx.memberSubscription.findFirst({
        where: { memberId: member.id, status: "ACTIVE", endDate: { gte: now } },
        orderBy: { startDate: "asc" },
      });
      if (!current) throw new ApiError(409, "No active subscription to suspend");
      const updated = await tx.memberSubscription.update({
        where: { id: current.id },
        data: { status: "SUSPENDED", suspendedAt: now, suspensionReason: body.reason },
      });
      await writeAudit(
        { actorId: user.id, action: "subscription.suspend", entityType: "MemberSubscription", entityId: current.id, metadata: { reason: body.reason }, req },
        tx,
      );
      return updated;
    }

    const suspended = await tx.memberSubscription.findFirst({
      where: { memberId: member.id, status: "SUSPENDED" },
      orderBy: { suspendedAt: "desc" },
    });
    if (!suspended || !suspended.suspendedAt) throw new ApiError(409, "No suspended subscription to resume");
    const frozenDays = Math.max(0, daysBetween(suspended.suspendedAt, now));
    const updated = await tx.memberSubscription.update({
      where: { id: suspended.id },
      data: {
        status: "ACTIVE",
        endDate: addDays(suspended.endDate, frozenDays),
        suspendedAt: null,
        suspensionReason: null,
      },
    });
    // Push any already-queued renewals forward by the same amount.
    const queued = await tx.memberSubscription.findMany({
      where: { memberId: member.id, status: "ACTIVE", startDate: { gt: suspended.startDate }, id: { not: suspended.id } },
    });
    for (const q of queued) {
      await tx.memberSubscription.update({
        where: { id: q.id },
        data: { startDate: addDays(q.startDate, frozenDays), endDate: addDays(q.endDate, frozenDays) },
      });
    }
    await writeAudit(
      {
        actorId: user.id,
        action: "subscription.resume",
        entityType: "MemberSubscription",
        entityId: suspended.id,
        metadata: { frozenDays, newEndDate: updated.endDate.toISOString(), shiftedRenewals: queued.length },
        req,
      },
      tx,
    );
    return updated;
  });

  return json(subscription);
});
