import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { generateMemberCode } from "@/lib/ids";
import { memberCreateSchema, memberListQuery } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { memberScopeWhere } from "@/lib/scope";
import { createSubscriptionWithPayment, currentSubscriptionWhere } from "@/lib/services/subscriptions";

export const dynamic = "force-dynamic";

// GET /api/members?q=&status=active|expired|suspended|all&page=&pageSize=
export const GET = handle(async (req) => {
  const user = await requirePermission("members:read");
  const scope = await dataScopeFor(user);
  const { q, status, page, pageSize } = parseQuery(req, memberListQuery);
  const now = new Date();

  const where: Prisma.MemberWhereInput = { deletedAt: null, ...memberScopeWhere(scope) };
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q.replace(/\D/g, "") || q } },
      { memberCode: { contains: q.toUpperCase() } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }
  if (status === "active") where.subscriptions = { some: currentSubscriptionWhere(now) };
  if (status === "suspended") where.subscriptions = { some: { status: "SUSPENDED" } };
  if (status === "expired") where.subscriptions = { none: { status: { in: ["ACTIVE", "SUSPENDED"] }, endDate: { gte: now } } };

  const [items, total] = await Promise.all([
    prisma.member.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        subscriptions: {
          where: { status: { in: ["ACTIVE", "SUSPENDED"] } },
          orderBy: { endDate: "desc" },
          take: 1,
          include: { plan: { select: { name: true } } },
        },
        assignedTrainer: { select: { id: true, fullName: true } },
      },
    }),
    prisma.member.count({ where }),
  ]);

  return json({ items, total, page, pageSize });
});

// POST /api/members — register member, optionally start a plan + record payment
export const POST = handle(async (req) => {
  const user = await requirePermission("members:write");
  const body = await parseBody(req, memberCreateSchema);
  const { planId, discountPaise, payment, enquiryId, ...memberData } = body;
  if (payment && !planId) throw new ApiError(422, "A plan is required to record a payment at registration");
  if (planId) await requirePermission("subscriptions:write");
  if (payment) await requirePermission("payments:write");

  const result = await prisma.$transaction(async (tx) => {
    const member = await tx.member.create({
      data: { ...memberData, memberCode: generateMemberCode() },
    });
    await writeAudit(
      {
        actorId: user.id,
        action: "member.create",
        entityType: "Member",
        entityId: member.id,
        metadata: { memberCode: member.memberCode, enquiryId: enquiryId ?? null },
        req,
      },
      tx,
    );

    if (enquiryId) {
      await tx.enquiry.update({
        where: { id: enquiryId },
        data: { status: "CONVERTED", convertedMemberId: member.id },
      });
      await writeAudit(
        { actorId: user.id, action: "enquiry.convert", entityType: "Enquiry", entityId: enquiryId, metadata: { memberId: member.id }, req },
        tx,
      );
    }

    let subscription = null;
    if (planId) {
      subscription = await createSubscriptionWithPayment(tx, {
        memberId: member.id,
        planId,
        startDate: memberData.joinDate,
        discountPaise,
        payment,
        actorId: user.id,
        req,
      });
    }
    return { member, ...subscription };
  });

  return json(result, 201);
});
