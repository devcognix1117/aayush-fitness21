// Date helpers that respect the gym's local timezone (IST, UTC+05:30, no DST)
// regardless of the server's timezone (Vercel/AWS run in UTC).
// Kept free of path aliases so scripts/ and prisma/seed.ts can import it directly.

export const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** 00:00 IST of the given instant's IST calendar day, as a UTC Date. */
export function startOfDayIST(date: Date = new Date()): Date {
  const shifted = date.getTime() + IST_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - IST_OFFSET_MS);
}

/** 23:59:59.999 IST of the given instant's IST calendar day. */
export function endOfDayIST(date: Date = new Date()): Date {
  return new Date(startOfDayIST(date).getTime() + DAY_MS - 1);
}

/** 1st of the month 00:00 IST. */
export function startOfMonthIST(date: Date = new Date()): Date {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const firstUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1);
  return new Date(firstUtc - IST_OFFSET_MS);
}

/**
 * Subscription end for a plan: start + durationDays, ending at 23:59:59 IST of the
 * last included day. e.g. 30-day plan starting 1 Jan ends 30 Jan 23:59 IST.
 */
export function subscriptionEndDate(start: Date, durationDays: number): Date {
  return endOfDayIST(addDays(start, durationDays - 1));
}

export function daysBetween(a: Date, b: Date): number {
  return Math.ceil((b.getTime() - a.getTime()) / DAY_MS);
}

export function formatDateIST(date: Date | string | null | undefined, withTime = false): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** IST calendar date as "YYYY-MM-DD" (for date inputs, day keys). Independent of server/browser timezone. */
export function istDateString(date: Date | string | null | undefined): string {
  if (!date) return "";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "";
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  return `${ist.getUTCFullYear()}-${mm}-${dd}`;
}
