import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { generateReceiptNo } from "@/lib/ids";
import { paymentCreateSchema, paymentListQuery } from "@/lib/validators";
import { resolveMember } from "@/lib/services/members";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  await requirePermission("payments:read");
  const { memberId, method, status, from, to, page, pageSize } = parseQuery(req, paymentListQuery);
  const where: Prisma.PaymentWhereInput = {};
  if (memberId) where.memberId = memberId;
  if (method) where.method = method;
  if (status) where.status = status;
  if (from || to) where.paidAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };

  const [items, total, sum] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        member: { select: { id: true, memberCode: true, firstName: true, lastName: true } },
        subscription: { select: { plan: { select: { name: true } } } },
        recordedBy: { select: { staff: { select: { fullName: true } } } },
      },
    }),
    prisma.payment.count({ where }),
    prisma.payment.aggregate({ where: { ...where, status: "SUCCESS" }, _sum: { amountPaise: true } }),
  ]);
  return json({ items, total, page, pageSize, totalCollectedPaise: sum._sum.amountPaise ?? 0 });
});

// POST /api/payments — record a manual (offline) payment: UPI / CASH / CARD / NETBANKING
export const POST = handle(async (req) => {
  const user = await requirePermission("payments:write");
  const body = await parseBody(req, paymentCreateSchema);

  const payment = await prisma.$transaction(async (tx) => {
    const member = await resolveMember(tx, { memberId: body.memberId, memberCode: body.memberCode });
    if (body.subscriptionId) {
      const sub = await tx.memberSubscription.findFirst({ where: { id: body.subscriptionId, memberId: member.id } });
      if (!sub) throw new ApiError(422, "Subscription does not belong to this member");
    }
    if (body.referenceNo && body.method !== "CASH") {
      const dup = await tx.payment.findFirst({
        where: { referenceNo: body.referenceNo, method: body.method, status: "SUCCESS" },
      });
      if (dup) throw new ApiError(409, `This reference number is already recorded on receipt ${dup.receiptNo}`);
    }
    const created = await tx.payment.create({
      data: {
        receiptNo: generateReceiptNo(),
        memberId: member.id,
        subscriptionId: body.subscriptionId,
        amountPaise: body.amountPaise,
        method: body.method,
        status: "SUCCESS",
        referenceNo: body.referenceNo,
        paidAt: body.paidAt ?? new Date(),
        notes: body.notes,
        recordedById: user.id,
      },
    });
    await writeAudit(
      {
        actorId: user.id,
        action: "payment.record",
        entityType: "Payment",
        entityId: created.id,
        metadata: { memberId: member.id, amountPaise: created.amountPaise, method: created.method, receiptNo: created.receiptNo },
        req,
      },
      tx,
    );
    return created;
  });

  return json(payment, 201);
});
