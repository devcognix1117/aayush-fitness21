import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { renewSchema } from "@/lib/validators";
import { createSubscriptionWithPayment, renewalStartDate } from "@/lib/services/subscriptions";

type Ctx = { params: { id: string } };

// POST /api/members/:id/renew { planId, startDate?, discountPaise?, payment? }
// New subscription starts the day after the current one ends (or today if lapsed),
// so early renewals never lose days.
export const POST = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("subscriptions:write");
  const body = await parseBody(req, renewSchema);
  if (body.payment) await requirePermission("payments:write");

  const result = await prisma.$transaction(async (tx) => {
    const member = await tx.member.findFirst({ where: { id: params.id, deletedAt: null } });
    if (!member) throw new ApiError(404, "Member not found");

    const suspended = await tx.memberSubscription.findFirst({ where: { memberId: member.id, status: "SUSPENDED" } });
    if (suspended) throw new ApiError(409, "Member has a suspended subscription — resume it before renewing");

    const auto = await renewalStartDate(tx, member.id);
    return createSubscriptionWithPayment(tx, {
      memberId: member.id,
      planId: body.planId,
      startDate: body.startDate ?? auto.startDate,
      discountPaise: body.discountPaise,
      payment: body.payment,
      renewedFromId: auto.renewedFromId,
      actorId: user.id,
      req,
      auditAction: "subscription.renew",
    });
  });

  return json(result, 201);
});
