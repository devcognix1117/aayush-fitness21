import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { memberUpdateSchema } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { memberScopeWhere } from "@/lib/scope";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLiveMember(id: string) {
  const member = await prisma.member.findFirst({ where: { id, deletedAt: null } });
  if (!member) throw new ApiError(404, "Member not found");
  return member;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  const user = await requirePermission("members:read");
  const scope = await dataScopeFor(user);
  // Out-of-scope members answer 404 (not 403) so trainers cannot probe other members' ids.
  const member = await prisma.member.findFirst({
    where: { id: params.id, deletedAt: null, ...memberScopeWhere(scope) },
    include: {
      assignedTrainer: { select: { id: true, fullName: true } },
      subscriptions: { orderBy: { startDate: "desc" }, include: { plan: true } },
      payments: { orderBy: { createdAt: "desc" }, take: 50 },
      attendance: { orderBy: { checkInAt: "desc" }, take: 30 },
      progress: { orderBy: { recordedAt: "desc" }, take: 10 },
    },
  });
  if (!member) throw new ApiError(404, "Member not found");
  return json(member);
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("members:write");
  const data = await parseBody(req, memberUpdateSchema);
  const before = await getLiveMember(params.id);

  const member = await prisma.$transaction(async (tx) => {
    const updated = await tx.member.update({ where: { id: params.id }, data });
    const changed = Object.keys(data).filter(
      (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((updated as Record<string, unknown>)[k]),
    );
    await writeAudit(
      // Never log medical notes contents — only which fields changed.
      { actorId: user.id, action: "member.update", entityType: "Member", entityId: params.id, metadata: { changed }, req },
      tx,
    );
    return updated;
  });
  return json(member);
});

// Soft delete. Active subscriptions are cancelled so they stop counting in KPIs.
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("members:delete");
  await getLiveMember(params.id);
  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.member.update({ where: { id: params.id }, data: { deletedAt: now } });
    const cancelled = await tx.memberSubscription.updateMany({
      where: { memberId: params.id, status: { in: ["ACTIVE", "SUSPENDED"] } },
      data: { status: "CANCELLED", cancelledAt: now },
    });
    await writeAudit(
      { actorId: user.id, action: "member.delete", entityType: "Member", entityId: params.id, metadata: { cancelledSubscriptions: cancelled.count }, req },
      tx,
    );
  });
  return json({ ok: true });
});
