import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handle, json, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { paginationQuery } from "@/lib/validators";

export const dynamic = "force-dynamic";

const query = paginationQuery.extend({ memberId: z.string().min(10).max(40).optional() });

// GET /api/progress?memberId= — recent progress entries across members (Progress screen)
export const GET = handle(async (req) => {
  await requirePermission("progress:read");
  const { memberId, page, pageSize } = parseQuery(req, query);
  const where: Prisma.MemberProgressWhereInput = { member: { deletedAt: null } };
  if (memberId) where.memberId = memberId;
  const [items, total] = await Promise.all([
    prisma.memberProgress.findMany({
      where,
      orderBy: { recordedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { member: { select: { id: true, firstName: true, lastName: true, memberCode: true } } },
    }),
    prisma.memberProgress.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});
