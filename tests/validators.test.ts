import { describe, expect, it } from "vitest";
import {
  blogCreateSchema,
  forgotPasswordSchema,
  galleryCreateSchema,
  imageUrl,
  indianPhone,
  passwordSchema,
  paymentCreateSchema,
  planCreateSchema,
  progressCreateSchema,
  publicEnquirySchema,
  resetPasswordSchema,
  slugify,
  staffCreateSchema,
  staffUpdateSchema,
  testimonialCreateSchema,
  testimonialPublishError,
  trainerUpdateSchema,
  workoutCreateSchema,
  workoutUpdateSchema,
} from "@/lib/validators";

const CUID = "ckxyz1234567890abcdef";

describe("indianPhone", () => {
  it.each(["9876543210", "+91 98765 43210", "09876543210", "91-98765-43210", "(987) 654-3210"])("normalises %s", (v) => {
    expect(indianPhone.parse(v)).toBe("9876543210");
  });
  it.each(["12345", "5876543210", "98765432101", "abcdefghij"])("rejects %s", (v) => {
    expect(indianPhone.safeParse(v).success).toBe(false);
  });
});

describe("plans & payments (paise)", () => {
  it("requires integer paise > 0", () => {
    const base = { name: "Monthly", slug: "monthly", durationDays: 30 };
    expect(planCreateSchema.safeParse({ ...base, pricePaise: 150000 }).success).toBe(true);
    expect(planCreateSchema.safeParse({ ...base, pricePaise: 1500.5 }).success).toBe(false);
    expect(planCreateSchema.safeParse({ ...base, pricePaise: 0 }).success).toBe(false);
    expect(planCreateSchema.safeParse({ ...base, pricePaise: 100, slug: "Bad Slug" }).success).toBe(false);
  });
  it("needs a reference for non-cash payments", () => {
    expect(paymentCreateSchema.safeParse({ memberCode: "AFC-1", amountPaise: 100, method: "UPI" }).success).toBe(false);
    expect(paymentCreateSchema.safeParse({ memberCode: "AFC-1", amountPaise: 100, method: "UPI", referenceNo: "T1" }).success).toBe(true);
    expect(paymentCreateSchema.safeParse({ memberCode: "AFC-1", amountPaise: 100, method: "CASH" }).success).toBe(true);
    expect(paymentCreateSchema.safeParse({ amountPaise: 100, method: "CASH" }).success).toBe(false);
  });
});

describe("public forms", () => {
  it("accepts a normal enquiry and keeps spam fields", () => {
    const r = publicEnquirySchema.parse({ name: "Asha", phone: "9876543210", email: "", website: "", formStartedAt: 1 });
    expect(r.email).toBeUndefined();
    expect(r.source).toBe("WEBSITE");
  });
});

describe("slugify / imageUrl", () => {
  it("slugifies titles", () => {
    expect(slugify("  5 Tips: Lose Fat — Keep Muscle!  ")).toBe("5-tips-lose-fat-keep-muscle");
    expect(slugify("Café Crème")).toBe("cafe-creme");
    expect(slugify("!!!")).toBe("");
  });
  it("allows https and site paths, blocks script/data URLs", () => {
    expect(imageUrl.safeParse("https://cdn.example.com/a.jpg").success).toBe(true);
    expect(imageUrl.safeParse("/images/a.jpg").success).toBe(true);
    expect(imageUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(imageUrl.safeParse("data:image/png;base64,xx").success).toBe(false);
    expect(imageUrl.safeParse("//evil.com/a.jpg").success).toBe(false);
  });
});

describe("password reset", () => {
  it("password policy", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletterslong").success).toBe(false);
    expect(passwordSchema.safeParse("123456789012").success).toBe(false);
    expect(passwordSchema.safeParse("Strong-pass-2026").success).toBe(true);
  });
  it("confirm must match", () => {
    const token = "x".repeat(43);
    expect(resetPasswordSchema.safeParse({ token, password: "Strong-pass-2026", confirmPassword: "Strong-pass-2027" }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ token, password: "Strong-pass-2026", confirmPassword: "Strong-pass-2026" }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ token: "short", password: "Strong-pass-2026", confirmPassword: "Strong-pass-2026" }).success).toBe(false);
  });
  it("normalises email", () => {
    expect(forgotPasswordSchema.parse({ email: "  Owner@AayushFitness.in " }).email).toBe("owner@aayushfitness.in");
  });
});

describe("staff", () => {
  it("validates role and login password", () => {
    expect(staffCreateSchema.safeParse({ fullName: "Riya", role: "RECEPTION" }).success).toBe(true);
    expect(staffCreateSchema.safeParse({ fullName: "Riya", role: "JANITOR" }).success).toBe(false);
    expect(staffCreateSchema.safeParse({ fullName: "Riya", role: "RECEPTION", login: { password: "weak" } }).success).toBe(false);
    expect(staffCreateSchema.safeParse({ fullName: "Riya", role: "RECEPTION", phone: "", email: "" }).success).toBe(true);
  });
  it("rejects empty updates", () => {
    expect(staffUpdateSchema.safeParse({}).success).toBe(false);
    expect(staffUpdateSchema.safeParse({ role: "TRAINER" }).success).toBe(true);
  });
});

describe("content", () => {
  it("blog defaults to DRAFT and validates slug", () => {
    const r = blogCreateSchema.parse({ title: "Hello world", content: "Body" });
    expect(r.status).toBe("DRAFT");
    expect(r.tags).toEqual([]);
    expect(blogCreateSchema.safeParse({ title: "Hello", content: "x", slug: "Has Spaces" }).success).toBe(false);
  });
  it("gallery needs alt text", () => {
    expect(galleryCreateSchema.safeParse({ imageUrl: "https://x.com/a.jpg", altText: "" }).success).toBe(false);
    expect(galleryCreateSchema.parse({ imageUrl: "https://x.com/a.jpg", altText: "Squat racks" }).isPublished).toBe(true);
  });
  it("partial updates don't re-apply defaults", () => {
    expect(trainerUpdateSchema.parse({ bio: "New" })).toEqual({ bio: "New" });
  });
  it("testimonial rating 1–5 and publish rule", () => {
    expect(testimonialCreateSchema.safeParse({ authorName: "Kiran", content: "Great gym, friendly staff", rating: 6 }).success).toBe(false);
    expect(testimonialPublishError({ consentGiven: false, isApproved: true, isPublished: true })).toMatch(/consent/i);
    expect(testimonialPublishError({ consentGiven: true, isApproved: false, isPublished: true })).toMatch(/approve/i);
    expect(testimonialPublishError({ consentGiven: true, isApproved: true, isPublished: true })).toBeNull();
    expect(testimonialPublishError({ consentGiven: false, isApproved: false, isPublished: false })).toBeNull();
  });
});

describe("workouts", () => {
  const ex = { dayLabel: "Day 1", name: "Squat", sets: 3, reps: "8-10", weightKg: 60 };
  it("requires a member unless it is a template", () => {
    expect(workoutCreateSchema.safeParse({ title: "Plan A", exercises: [ex] }).success).toBe(false);
    expect(workoutCreateSchema.safeParse({ title: "Plan A", isTemplate: true, exercises: [ex] }).success).toBe(true);
    expect(workoutCreateSchema.safeParse({ title: "Plan A", memberId: CUID, exercises: [ex] }).success).toBe(true);
  });
  it("validates dates and exercise fields", () => {
    expect(workoutCreateSchema.safeParse({ title: "Plan", isTemplate: true, startDate: "2026-12-10", endDate: "2026-12-01" }).success).toBe(false);
    expect(workoutCreateSchema.safeParse({ title: "Plan", isTemplate: true, exercises: [{ ...ex, sets: 0 }] }).success).toBe(false);
    expect(workoutUpdateSchema.safeParse({}).success).toBe(false);
    expect(workoutUpdateSchema.safeParse({ exercises: [] }).success).toBe(true);
  });
});

describe("progress", () => {
  it("needs at least one measurement or note", () => {
    expect(progressCreateSchema.safeParse({}).success).toBe(false);
    expect(progressCreateSchema.safeParse({ weightKg: null, notes: "" }).success).toBe(false);
    expect(progressCreateSchema.safeParse({ weightKg: 72.4 }).success).toBe(true);
    expect(progressCreateSchema.safeParse({ notes: "Felt strong" }).success).toBe(true);
  });
  it("bounds values and rejects future dates", () => {
    expect(progressCreateSchema.safeParse({ bodyFatPct: 95 }).success).toBe(false);
    expect(progressCreateSchema.safeParse({ weightKg: -1 }).success).toBe(false);
    expect(progressCreateSchema.safeParse({ weightKg: 70, recordedAt: new Date(Date.now() + 86_400_000) }).success).toBe(false);
  });
});
