import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { uniqueSlug } from "@/lib/slug";
import { paginationQuery, trainerCreateSchema } from "@/lib/validators";
import { z } from "zod";

export const dynamic = "force-dynamic";

const listQuery = paginationQuery.extend({ q: z.string().trim().max(100).optional(), includeInactive: z.enum(["0", "1"]).optional() });

export const GET = handle(async (req) => {
  await requirePermission("trainers:read");
  const { q, includeInactive, page, pageSize } = parseQuery(req, listQuery);
  const where: Prisma.TrainerWhereInput = { deletedAt: null };
  if (includeInactive !== "1") where.isActive = true;
  if (q) where.fullName = { contains: q, mode: "insensitive" };
  const [items, total] = await Promise.all([
    prisma.trainer.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { isFeatured: "desc" }, { fullName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { staff: { select: { id: true, fullName: true } }, _count: { select: { members: { where: { deletedAt: null } } } } },
    }),
    prisma.trainer.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("trainers:write");
  const data = await parseBody(req, trainerCreateSchema);
  const slug = data.slug ?? (await uniqueSlug(data.fullName, async (s) => !!(await prisma.trainer.findUnique({ where: { slug: s }, select: { id: true } }))));
  const trainer = await prisma.$transaction(async (tx) => {
    const created = await tx.trainer.create({ data: { ...data, slug } });
    await writeAudit({ actorId: user.id, action: "trainer.create", entityType: "Trainer", entityId: created.id, metadata: { slug }, req }, tx);
    return created;
  });
  return json(trainer, 201);
});
