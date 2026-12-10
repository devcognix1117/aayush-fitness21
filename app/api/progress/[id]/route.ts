import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { progressUpdateSchema } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { progressScopeWhere, type DataScope } from "@/lib/scope";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getEntry(id: string, scope: DataScope) {
  const e = await prisma.memberProgress.findFirst({ where: { id, AND: [{ member: { deletedAt: null } }, progressScopeWhere(scope)] } });
  if (!e) throw new ApiError(404, "Progress entry not found");
  return e;
}

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("progress:write");
  const data = await parseBody(req, progressUpdateSchema);
  const before = await getEntry(params.id, await dataScopeFor(user));
  const entry = await prisma.$transaction(async (tx) => {
    const updated = await tx.memberProgress.update({ where: { id: params.id }, data });
    await writeAudit(
      { actorId: user.id, action: "progress.update", entityType: "MemberProgress", entityId: params.id, metadata: { memberId: before.memberId, fields: Object.keys(data) }, req },
      tx,
    );
    return updated;
  });
  return json(entry);
});

// Hard delete (entries are corrections of personal data); the audit row keeps who/when.
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("progress:write");
  const before = await getEntry(params.id, await dataScopeFor(user));
  await prisma.$transaction(async (tx) => {
    await tx.memberProgress.delete({ where: { id: params.id } });
    await writeAudit(
      { actorId: user.id, action: "progress.delete", entityType: "MemberProgress", entityId: params.id, metadata: { memberId: before.memberId, recordedAt: before.recordedAt.toISOString() }, req },
      tx,
    );
  });
  return json({ ok: true });
});
