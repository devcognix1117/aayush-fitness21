import type { Prisma, PaymentMethod } from "@prisma/client";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { addDays, startOfDayIST, subscriptionEndDate } from "@/lib/dates";
import { generateReceiptNo } from "@/lib/ids";

type Tx = Prisma.TransactionClient;

export type InlinePayment = {
  method: Exclude<PaymentMethod, "RAZORPAY">;
  amountPaise?: number;
  referenceNo?: string;
  notes?: string;
};

/** "Current" = ACTIVE and today falls inside [startDate, endDate]. */
export const currentSubscriptionWhere = (now = new Date()): Prisma.MemberSubscriptionWhereInput => ({
  status: "ACTIVE",
  startDate: { lte: now },
  endDate: { gte: now },
});

/** Latest-ending ACTIVE subscription (may start in the future if already renewed). */
export async function latestActiveSubscription(tx: Tx, memberId: string) {
  return tx.memberSubscription.findFirst({
    where: { memberId, status: "ACTIVE" },
    orderBy: { endDate: "desc" },
  });
}

export async function createSubscriptionWithPayment(
  tx: Tx,
  args: {
    memberId: string;
    planId: string;
    startDate?: Date;
    discountPaise?: number;
    payment?: InlinePayment;
    actorId: string;
    renewedFromId?: string | null;
    req?: Request;
    auditAction?: string;
  },
) {
  const plan = await tx.membershipPlan.findFirst({
    where: { id: args.planId, isActive: true, deletedAt: null },
  });
  if (!plan) throw new ApiError(422, "Plan not found or inactive");

  const discount = args.discountPaise ?? 0;
  if (discount > plan.pricePaise) throw new ApiError(422, "Discount cannot exceed plan price");
  const netPaise = plan.pricePaise - discount;

  const startDate = startOfDayIST(args.startDate ?? new Date());
  const endDate = subscriptionEndDate(startDate, plan.durationDays);

  const subscription = await tx.memberSubscription.create({
    data: {
      memberId: args.memberId,
      planId: plan.id,
      status: "ACTIVE",
      startDate,
      endDate,
      pricePaise: plan.pricePaise,
      discountPaise: discount,
      renewedFromId: args.renewedFromId ?? null,
      createdById: args.actorId,
    },
    include: { plan: true },
  });

  let payment = null;
  if (args.payment) {
    payment = await tx.payment.create({
      data: {
        receiptNo: generateReceiptNo(),
        memberId: args.memberId,
        subscriptionId: subscription.id,
        amountPaise: args.payment.amountPaise ?? netPaise,
        method: args.payment.method,
        status: "SUCCESS",
        referenceNo: args.payment.referenceNo,
        notes: args.payment.notes,
        paidAt: new Date(),
        recordedById: args.actorId,
      },
    });
    await writeAudit(
      {
        actorId: args.actorId,
        action: "payment.record",
        entityType: "Payment",
        entityId: payment.id,
        metadata: { amountPaise: payment.amountPaise, method: payment.method, subscriptionId: subscription.id },
        req: args.req,
      },
      tx,
    );
  }

  await writeAudit(
    {
      actorId: args.actorId,
      action: args.auditAction ?? "subscription.create",
      entityType: "MemberSubscription",
      entityId: subscription.id,
      metadata: {
        memberId: args.memberId,
        plan: plan.slug,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        netPaise,
        renewedFromId: args.renewedFromId ?? null,
      },
      req: args.req,
    },
    tx,
  );

  return { subscription, payment };
}

/** Renewal start = day after the latest active plan ends, or today if lapsed. */
export async function renewalStartDate(tx: Tx, memberId: string) {
  const latest = await latestActiveSubscription(tx, memberId);
  const now = new Date();
  if (latest && latest.endDate > now) {
    return { startDate: addDays(startOfDayIST(latest.endDate), 1), renewedFromId: latest.id };
  }
  // Fall back to the most recent subscription of any status for the renewal chain.
  const last = await tx.memberSubscription.findFirst({
    where: { memberId, renewedTo: { is: null } },
    orderBy: { endDate: "desc" },
  });
  return { startDate: now, renewedFromId: last?.id ?? null };
}
