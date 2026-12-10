import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { subscriptionCreateSchema, subscriptionListQuery } from "@/lib/validators";
import { createSubscriptionWithPayment } from "@/lib/services/subscriptions";
import { addDays, endOfDayIST } from "@/lib/dates";

export const dynamic = "force-dynamic";

// GET /api/subscriptions?memberId=&status=&expiringInDays=7
export const GET = handle(async (req) => {
  await requirePermission("subscriptions:read");
  const { memberId, status, expiringInDays, page, pageSize } = parseQuery(req, subscriptionListQuery);
  const now = new Date();
  const where: Prisma.MemberSubscriptionWhereInput = { member: { deletedAt: null } };
  if (memberId) where.memberId = memberId;
  if (status) where.status = status;
  if (expiringInDays !== undefined) {
    where.status = "ACTIVE";
    where.endDate = { gte: now, lte: endOfDayIST(addDays(now, expiringInDays)) };
    where.renewedTo = { is: null };
  }
  const [items, total] = await Promise.all([
    prisma.memberSubscription.findMany({
      where,
      orderBy: { endDate: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        plan: { select: { name: true, slug: true } },
        member: { select: { id: true, memberCode: true, firstName: true, lastName: true, phone: true } },
      },
    }),
    prisma.memberSubscription.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

// POST /api/subscriptions — assign a plan to a member (use /members/:id/renew for renewals)
export const POST = handle(async (req) => {
  const user = await requirePermission("subscriptions:write");
  const body = await parseBody(req, subscriptionCreateSchema);
  if (body.payment) await requirePermission("payments:write");
  const result = await prisma.$transaction(async (tx) => {
    const member = await tx.member.findFirst({ where: { id: body.memberId, deletedAt: null } });
    if (!member) throw new ApiError(404, "Member not found");
    if (!body.startDate || body.startDate <= new Date()) {
      const overlapping = await tx.memberSubscription.findFirst({
        where: { memberId: member.id, status: "ACTIVE", endDate: { gte: body.startDate ?? new Date() } },
      });
      if (overlapping) throw new ApiError(409, "Member already has an active plan — use renew instead");
    }
    return createSubscriptionWithPayment(tx, { ...body, actorId: user.id, req });
  });
  return json(result, 201);
});
