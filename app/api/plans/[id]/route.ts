import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { planUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("plans:read");
  const plan = await prisma.membershipPlan.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!plan) throw new ApiError(404, "Plan not found");
  return json(plan);
});

// Price changes only affect NEW subscriptions — existing ones keep their price snapshot.
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("plans:write");
  const data = await parseBody(req, planUpdateSchema);
  const before = await prisma.membershipPlan.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!before) throw new ApiError(404, "Plan not found");
  const plan = await prisma.$transaction(async (tx) => {
    const updated = await tx.membershipPlan.update({ where: { id: params.id }, data });
    await writeAudit(
      {
        actorId: user.id,
        action: "plan.update",
        entityType: "MembershipPlan",
        entityId: params.id,
        metadata: { before: { pricePaise: before.pricePaise, durationDays: before.durationDays, isActive: before.isActive }, changes: { ...data } },
        req,
      },
      tx,
    );
    return updated;
  });
  revalidatePublic("plans");
  return json(plan);
});

// Soft delete: plan disappears from sale, history stays intact.
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("plans:write");
  const plan = await prisma.membershipPlan.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!plan) throw new ApiError(404, "Plan not found");
  await prisma.$transaction(async (tx) => {
    await tx.membershipPlan.update({ where: { id: params.id }, data: { deletedAt: new Date(), isActive: false } });
    await writeAudit({ actorId: user.id, action: "plan.delete", entityType: "MembershipPlan", entityId: params.id, req }, tx);
  });
  revalidatePublic("plans");
  return json({ ok: true });
});
