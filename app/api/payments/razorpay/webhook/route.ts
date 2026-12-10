import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { isRazorpayEnabled, verifyWebhookSignature } from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RazorpayWebhook = {
  event: string;
  payload: { payment?: { entity: { id: string; order_id: string; amount: number; status: string; method?: string } } };
};

// POST /api/payments/razorpay/webhook — configure in Razorpay dashboard with RAZORPAY_WEBHOOK_SECRET.
// Server-to-server: no CSRF origin check, authenticity comes from the HMAC signature.
export const POST = handle(
  async (req) => {
    if (!isRazorpayEnabled()) throw new ApiError(503, "Online payments are not enabled");
    const raw = await req.text();
    if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature"))) {
      throw new ApiError(400, "Invalid signature");
    }
    const evt = JSON.parse(raw) as RazorpayWebhook;
    const entity = evt.payload.payment?.entity;
    if (!entity) return json({ ok: true, ignored: evt.event });

    const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: entity.order_id } });
    if (!payment) return json({ ok: true, ignored: "unknown order" });

    // Idempotent: Razorpay retries webhooks.
    if (evt.event === "payment.captured" && payment.status !== "SUCCESS") {
      if (entity.amount !== payment.amountPaise) {
        await writeAudit({ action: "payment.amount_mismatch", entityType: "Payment", entityId: payment.id, metadata: { expected: payment.amountPaise, got: entity.amount } });
        throw new ApiError(422, "Amount mismatch");
      }
      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: "SUCCESS", razorpayPaymentId: entity.id, paidAt: new Date() },
        });
        await writeAudit({ action: "payment.razorpay_captured", entityType: "Payment", entityId: payment.id, metadata: { razorpayPaymentId: entity.id } }, tx);
      });
    } else if (evt.event === "payment.failed" && payment.status === "PENDING") {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED", razorpayPaymentId: entity.id } });
      await writeAudit({ action: "payment.razorpay_failed", entityType: "Payment", entityId: payment.id });
    }
    return json({ ok: true });
  },
  { csrf: false, rateLimit: false },
);
