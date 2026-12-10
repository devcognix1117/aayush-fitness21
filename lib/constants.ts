export const GYM_NAME = "Aayush Fitness Centre";

export const TRIAL_SLOTS = [
  { value: "MORNING_6_9", label: "6–9 AM" },
  { value: "MIDDAY_9_12", label: "9 AM–12 PM" },
  { value: "AFTERNOON_12_4", label: "12–4 PM" },
  { value: "EVENING_4_7", label: "4–7 PM" },
  { value: "NIGHT_7_10", label: "7–10 PM" },
] as const;

export const slotLabel = (v: string) => TRIAL_SLOTS.find((s) => s.value === v)?.label ?? v;

export const LEAD_STATUSES = ["NEW", "CONTACTED", "TRIAL_BOOKED", "VISITED", "CONVERTED", "NOT_INTERESTED"] as const;
export const TRIAL_STATUSES = ["REQUESTED", "CONFIRMED", "ATTENDED", "NO_SHOW", "CANCELLED"] as const;
export const MANUAL_PAYMENT_METHODS = ["UPI", "CASH", "CARD", "NETBANKING"] as const;

export const humanize = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
