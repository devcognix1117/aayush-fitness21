// WhatsApp click-to-chat link builder (wa.me). No API calls — staff click the link and
// send from the gym's WhatsApp. Phase 3: replace with WhatsApp Business Cloud API using
// pre-approved message templates. Alias-free so scripts can import it directly.

/** Normalise a 10-digit Indian mobile (or +91…) to wa.me format "91XXXXXXXXXX". */
export function toWaNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  return digits;
}

export function buildWhatsAppLink(phone: string, message: string): string {
  return `https://wa.me/${toWaNumber(phone)}?text=${encodeURIComponent(message)}`;
}

export function renewalReminderMessage(args: {
  firstName: string;
  planName: string;
  endDate: Date;
  gymName?: string;
}): string {
  const date = args.endDate.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const gym = args.gymName ?? "Aayush Fitness Centre";
  return (
    `Hi ${args.firstName}! 👋 This is a reminder from ${gym}. ` +
    `Your ${args.planName} membership ends on ${date}. ` +
    `Renew at the front desk or reply here to keep your streak going 💪`
  );
}

export function trialConfirmationMessage(args: { name: string; date: Date; slot: string; gymName?: string }) {
  const date = args.date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
  return `Hi ${args.name}, your free trial at ${args.gymName ?? "Aayush Fitness Centre"} is confirmed for ${date} (${args.slot}). See you there!`;
}

export function membershipExpiredMessage(args: { firstName: string; planName: string; endDate: Date; gymName?: string }): string {
  const date = args.endDate.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
  const gym = args.gymName ?? "Aayush Fitness Centre";
  return (
    `Hi ${args.firstName}, your ${args.planName} membership at ${gym} ended on ${date}. ` +
    `We'd love to have you back — renew at the front desk or reply here and we'll set it up 💪`
  );
}
