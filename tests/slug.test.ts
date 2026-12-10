import { describe, expect, it } from "vitest";
import { uniqueSlug } from "@/lib/slug";
import { exerciseRows, decimalToNumber } from "@/lib/services/workouts";

describe("uniqueSlug", () => {
  it("returns the base when free and suffixes on collision", async () => {
    const taken = new Set(["summer-shred", "summer-shred-2"]);
    expect(await uniqueSlug("Fresh Post", async (s) => taken.has(s))).toBe("fresh-post");
    expect(await uniqueSlug("Summer Shred", async (s) => taken.has(s))).toBe("summer-shred-3");
    expect(await uniqueSlug("!!!", async () => false)).toBe("item");
  });
});

describe("workout helpers", () => {
  it("exerciseRows keeps input order as sortOrder and nulls blanks", () => {
    const rows = exerciseRows("p1", [{ dayLabel: "Day 1", name: "Squat" }, { dayLabel: "Day 1", name: "Bench", sets: 3, sortOrder: 9 }]);
    expect(rows[0]).toMatchObject({ workoutPlanId: "p1", name: "Squat", sets: null, sortOrder: 0 });
    expect(rows[1]).toMatchObject({ name: "Bench", sets: 3, sortOrder: 9 });
  });
  it("decimalToNumber", () => {
    expect(decimalToNumber(null)).toBeNull();
    expect(decimalToNumber(4.5)).toBe(4.5);
    expect(decimalToNumber({ toNumber: () => 72.25 })).toBe(72.25);
  });
});
