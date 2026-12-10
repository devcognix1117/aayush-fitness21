import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { generateReceiptNo } from "@/lib/ids";
import { createRazorpayOrder, isRazorpayEnabled } from "@/lib/razorpay";

export const runtime = "nodejs";

const schema = z.object({ subscriptionId: z.string().min(10).max(40) });

// POST /api/payments/razorpay/order — staff-initiated online payment link for a pending subscription.
// DISABLED until RAZORPAY_ENABLED=true (owner must approve prices & refund terms first).
export const POST = handle(async (req) => {
  if (!isRazorpayEnabled()) throw new ApiError(503, "Online payments are not enabled yet");
  const user = await requirePermission("payments:write");
  const { subscriptionId } = await parseBody(req, schema);

  const sub = await prisma.memberSubscription.findFirst({
    where: { id: subscriptionId, member: { deletedAt: null } },
    include: { plan: true },
  });
  if (!sub) throw new ApiError(404, "Subscription not found");
  // Amount is ALWAYS computed server-side — never trust a client-sent amount.
  const amountPaise = sub.pricePaise - sub.discountPaise;
  const receiptNo = generateReceiptNo();

  const order = await createRazorpayOrder({
    amountPaise,
    receipt: receiptNo,
    notes: { subscriptionId: sub.id, memberId: sub.memberId, plan: sub.plan.slug },
  });

  const payment = await prisma.$transaction(async (tx) => {
    const p = await tx.payment.create({
      data: {
        receiptNo,
        memberId: sub.memberId,
        subscriptionId: sub.id,
        amountPaise,
        method: "RAZORPAY",
        status: "PENDING",
        razorpayOrderId: order.id,
        recordedById: user.id,
      },
    });
    await writeAudit(
      { actorId: user.id, action: "payment.razorpay_order", entityType: "Payment", entityId: p.id, metadata: { orderId: order.id, amountPaise }, req },
      tx,
    );
    return p;
  });

  return json({ orderId: order.id, amount: order.amount, currency: order.currency, keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID, paymentId: payment.id }, 201);
});
