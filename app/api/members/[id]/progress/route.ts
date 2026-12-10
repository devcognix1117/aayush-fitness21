import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { paginationQuery, progressCreateSchema } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { memberScopeWhere, type DataScope } from "@/lib/scope";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function assertMember(id: string, scope: DataScope) {
  const m = await prisma.member.findFirst({ where: { id, deletedAt: null, ...memberScopeWhere(scope) }, select: { id: true } });
  if (!m) throw new ApiError(404, "Member not found");
}

// GET /api/members/:id/progress — newest first
export const GET = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("progress:read");
  const { page, pageSize } = parseQuery(req, paginationQuery);
  await assertMember(params.id, await dataScopeFor(user));
  const where = { memberId: params.id };
  const [items, total] = await Promise.all([
    prisma.memberProgress.findMany({
      where,
      orderBy: { recordedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { recordedBy: { select: { staff: { select: { fullName: true } } } } },
    }),
    prisma.memberProgress.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

export const POST = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("progress:write");
  const data = await parseBody(req, progressCreateSchema);
  await assertMember(params.id, await dataScopeFor(user));
  const entry = await prisma.$transaction(async (tx) => {
    const created = await tx.memberProgress.create({
      data: { ...data, recordedAt: data.recordedAt ?? new Date(), memberId: params.id, recordedById: user.id },
    });
    // Body measurements are personal data: log which fields were captured, never the values.
    const fields = Object.keys(data).filter((k) => (data as Record<string, unknown>)[k] != null);
    await writeAudit({ actorId: user.id, action: "progress.create", entityType: "MemberProgress", entityId: created.id, metadata: { memberId: params.id, fields }, req }, tx);
    return created;
  });
  return json(entry, 201);
});
