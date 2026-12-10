import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { trainerUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLiveTrainer(id: string) {
  const t = await prisma.trainer.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw new ApiError(404, "Trainer not found");
  return t;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("trainers:read");
  const t = await prisma.trainer.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { staff: { select: { id: true, fullName: true } }, members: { where: { deletedAt: null }, select: { id: true, firstName: true, lastName: true, memberCode: true } } },
  });
  if (!t) throw new ApiError(404, "Trainer not found");
  return json(t);
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("trainers:write");
  const data = await parseBody(req, trainerUpdateSchema);
  const before = await getLiveTrainer(params.id);
  const trainer = await prisma.$transaction(async (tx) => {
    const updated = await tx.trainer.update({ where: { id: params.id }, data });
    const changed = Object.keys(data).filter(
      (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((updated as Record<string, unknown>)[k]),
    );
    await writeAudit({ actorId: user.id, action: "trainer.update", entityType: "Trainer", entityId: params.id, metadata: { changed }, req }, tx);
    return updated;
  });
  return json(trainer);
});

// Archive: hidden everywhere, members are unassigned so they can be given a new trainer.
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("trainers:write");
  await getLiveTrainer(params.id);
  await prisma.$transaction(async (tx) => {
    await tx.trainer.update({ where: { id: params.id }, data: { deletedAt: new Date(), isActive: false, isFeatured: false } });
    const unassigned = await tx.member.updateMany({ where: { assignedTrainerId: params.id }, data: { assignedTrainerId: null } });
    await writeAudit(
      { actorId: user.id, action: "trainer.delete", entityType: "Trainer", entityId: params.id, metadata: { unassignedMembers: unassigned.count }, req },
      tx,
    );
  });
  return json({ ok: true });
});
