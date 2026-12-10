import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handle, json, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { paginationQuery } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { progressScopeWhere } from "@/lib/scope";

export const dynamic = "force-dynamic";

const query = paginationQuery.extend({ memberId: z.string().min(10).max(40).optional() });

// GET /api/progress?memberId= — recent progress entries across members (Progress screen)
export const GET = handle(async (req) => {
  const user = await requirePermission("progress:read");
  const scope = await dataScopeFor(user);
  const { memberId, page, pageSize } = parseQuery(req, query);
  const where: Prisma.MemberProgressWhereInput = { AND: [{ member: { deletedAt: null } }, progressScopeWhere(scope)] };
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
