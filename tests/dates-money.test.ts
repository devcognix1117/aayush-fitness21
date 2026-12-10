import { describe, expect, it } from "vitest";
import { addDays, daysBetween, endOfDayIST, istDateString, startOfDayIST, startOfMonthIST, subscriptionEndDate } from "@/lib/dates";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";
import { rupeesInputToPaise } from "@/lib/client-fetch";

// 2026-12-10 00:00 IST = 2026-12-09 18:30 UTC
const IST_MIDNIGHT = Date.UTC(2026, 11, 9, 18, 30);

describe("IST day boundaries", () => {
  it("startOfDayIST handles late-evening UTC (already next day in IST)", () => {
    expect(startOfDayIST(new Date(Date.UTC(2026, 11, 9, 20, 0))).getTime()).toBe(IST_MIDNIGHT);
    expect(startOfDayIST(new Date(Date.UTC(2026, 11, 9, 18, 29))).getTime()).toBe(IST_MIDNIGHT - 86_400_000);
  });
  it("endOfDayIST is 23:59:59.999 IST", () => {
    expect(endOfDayIST(new Date(IST_MIDNIGHT + 1000)).getTime()).toBe(IST_MIDNIGHT + 86_400_000 - 1);
  });
  it("startOfMonthIST", () => {
    expect(startOfMonthIST(new Date(Date.UTC(2026, 11, 15))).getTime()).toBe(Date.UTC(2026, 11, 1) - 330 * 60_000);
    // 31 Dec 20:00 UTC is already 1 Jan in IST
    expect(startOfMonthIST(new Date(Date.UTC(2026, 11, 31, 20))).getTime()).toBe(Date.UTC(2027, 0, 1) - 330 * 60_000);
  });
  it("istDateString uses the IST calendar day", () => {
    expect(istDateString(new Date(IST_MIDNIGHT))).toBe("2026-12-10");
    expect(istDateString(new Date(IST_MIDNIGHT - 1))).toBe("2026-12-09");
    expect(istDateString(null)).toBe("");
    expect(istDateString("not a date")).toBe("");
  });
});

describe("subscription periods", () => {
  it("30-day plan starting 1 Jan ends 30 Jan 23:59:59.999 IST", () => {
    const start = startOfDayIST(new Date(Date.UTC(2027, 0, 1, 6)));
    const end = subscriptionEndDate(start, 30);
    expect(istDateString(end)).toBe("2027-01-30");
    expect(end.getTime()).toBe(endOfDayIST(addDays(start, 29)).getTime());
  });
  it("1-day plan ends the same IST day", () => {
    const start = new Date(IST_MIDNIGHT);
    expect(istDateString(subscriptionEndDate(start, 1))).toBe("2026-12-10");
  });
  it("daysBetween rounds up partial days", () => {
    expect(daysBetween(new Date(0), new Date(86_400_000))).toBe(1);
    expect(daysBetween(new Date(0), new Date(86_400_000 + 1))).toBe(2);
  });
});

describe("money (paise)", () => {
  it("converts without float drift", () => {
    expect(rupeesToPaise(1500)).toBe(150000);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(paiseToRupees(150050)).toBe(1500.5);
    expect(rupeesInputToPaise("4000")).toBe(400000);
  });
  it("formats INR with Indian grouping", () => {
    expect(formatINR(1300000)).toBe("₹13,000");
    expect(formatINR(1000000000)).toBe("₹1,00,00,000");
    expect(formatINR(150050)).toBe("₹1,500.5");
    expect(formatINR(null)).toBe("₹0");
  });
});
