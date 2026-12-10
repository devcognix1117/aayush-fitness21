import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

/**
 * Razorpay integration — STUB, DISABLED BY DEFAULT.
 *
 * ⚠️ Do NOT set RAZORPAY_ENABLED=true until the gym owner has approved:
 *   1. Final plan prices shown online (MembershipPlan.pricePaise),
 *   2. Refund / cancellation terms (published on the website),
 *   3. Razorpay KYC + live keys.
 *
 * Uses the REST API directly (no SDK dependency). Amounts are always in paise.
 */

export function isRazorpayEnabled(): boolean {
  return (
    process.env.RAZORPAY_ENABLED === "true" &&
    !!process.env.RAZORPAY_KEY_ID &&
    !!process.env.RAZORPAY_KEY_SECRET
  );
}

export class RazorpayDisabledError extends Error {
  constructor() {
    super("Online payments are not enabled yet");
  }
}

export type RazorpayOrder = {
  id: string;
  entity: "order";
  amount: number;
  currency: "INR";
  receipt: string;
  status: "created" | "attempted" | "paid";
  notes: Record<string, string>;
};

export async function createRazorpayOrder(args: {
  amountPaise: number;
  receipt: string; // max 40 chars — use Payment.receiptNo
  notes?: Record<string, string>;
}): Promise<RazorpayOrder> {
  if (!isRazorpayEnabled()) throw new RazorpayDisabledError();
  if (!Number.isInteger(args.amountPaise) || args.amountPaise < 100) {
    throw new Error("Amount must be an integer number of paise ≥ 100");
  }
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: args.amountPaise,
      currency: "INR",
      receipt: args.receipt.slice(0, 40),
      notes: args.notes ?? {},
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Razorpay order creation failed: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as RazorpayOrder;
}

function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Verify `X-Razorpay-Signature` on webhooks. MUST be computed over the raw body string. */
export function verifyWebhookSignature(rawBody: string, signature: string | null, secret?: string): boolean {
  const key = secret ?? process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!key || !signature) return false;
  const expected = createHmac("sha256", key).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}

/** Verify the checkout handler response (order_id|payment_id signed with key secret). */
export function verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
  const key = process.env.RAZORPAY_KEY_SECRET;
  if (!key) return false;
  const expected = createHmac("sha256", key).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature);
}
