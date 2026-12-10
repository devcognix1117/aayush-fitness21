import { z } from "zod";

// ───────────── primitives ─────────────

/** Accepts "+91 98765 43210", "09876543210", "9876543210" → "9876543210". */
export const indianPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, "").replace(/^(\+91|91|0)(?=\d{10}$)/, ""))
  .refine((v) => /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit Indian mobile number");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(160)
  .optional()
  .or(z.literal("").transform(() => undefined));

const cuid = z.string().min(10).max(40);
const paise = z.number().int().min(0).max(10_000_000_00); // up to ₹1 crore
const isoDate = z.coerce.date();

export const SubscriptionStatusEnum = z.enum(["ACTIVE", "EXPIRED", "SUSPENDED", "CANCELLED"]);
export const PaymentMethodEnum = z.enum(["UPI", "CASH", "CARD", "NETBANKING", "RAZORPAY"]);
export const ManualPaymentMethodEnum = z.enum(["UPI", "CASH", "CARD", "NETBANKING"]);
export const LeadStatusEnum = z.enum(["NEW", "CONTACTED", "TRIAL_BOOKED", "VISITED", "CONVERTED", "NOT_INTERESTED"]);
export const LeadSourceEnum = z.enum([
  "WEBSITE", "WALK_IN", "PHONE", "WHATSAPP", "INSTAGRAM", "FACEBOOK", "GOOGLE", "REFERRAL", "OTHER",
]);
export const TrialStatusEnum = z.enum(["REQUESTED", "CONFIRMED", "ATTENDED", "NO_SHOW", "CANCELLED"]);
export const GenderEnum = z.enum(["MALE", "FEMALE", "OTHER", "UNDISCLOSED"]);

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ───────────── payments (shared) ─────────────

export const inlinePaymentSchema = z.object({
  method: ManualPaymentMethodEnum,
  /** Defaults to subscription net price if omitted */
  amountPaise: paise.optional(),
  referenceNo: optionalText(100),
  notes: optionalText(500),
});

export const paymentCreateSchema = z
  .object({
    memberId: cuid.optional(),
    memberCode: z.string().trim().toUpperCase().max(20).optional(),
    subscriptionId: cuid.optional(),
    amountPaise: paise.refine((v) => v > 0, "Amount must be greater than 0"),
    method: ManualPaymentMethodEnum, // RAZORPAY payments only come through the webhook
    referenceNo: optionalText(100),
    paidAt: isoDate.optional(),
    notes: optionalText(500),
  })
  .refine((d) => d.memberId || d.memberCode, { message: "memberId or memberCode is required", path: ["memberId"] })
  .refine((d) => d.method === "CASH" || !!d.referenceNo, {
    message: "Reference / transaction number is required for non-cash payments",
    path: ["referenceNo"],
  });

export const paymentListQuery = paginationQuery.extend({
  memberId: cuid.optional(),
  method: PaymentMethodEnum.optional(),
  status: z.enum(["PENDING", "SUCCESS", "FAILED", "REFUNDED"]).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
});

// ───────────── members ─────────────

const memberBase = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: optionalText(60),
  phone: indianPhone,
  email: optionalEmail,
  gender: GenderEnum.default("UNDISCLOSED"),
  dateOfBirth: isoDate.optional(),
  address: optionalText(300),
  emergencyContactName: optionalText(80),
  emergencyContactPhone: indianPhone.optional(),
  medicalNotes: optionalText(1000),
  fitnessGoal: optionalText(300),
  assignedTrainerId: cuid.optional().nullable(),
  joinDate: isoDate.optional(),
});

export const memberCreateSchema = memberBase.extend({
  /** Optional: start a plan immediately on registration */
  planId: cuid.optional(),
  discountPaise: paise.default(0),
  payment: inlinePaymentSchema.optional(),
  /** Link to the enquiry this member converted from */
  enquiryId: cuid.optional(),
});

export const memberUpdateSchema = memberBase.partial();

export const memberListQuery = paginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["active", "expired", "suspended", "all"]).default("all"),
});

export const renewSchema = z.object({
  planId: cuid,
  /** Defaults to the day after the current subscription ends (or today if lapsed) */
  startDate: isoDate.optional(),
  discountPaise: paise.default(0),
  payment: inlinePaymentSchema.optional(),
});

export const suspendSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend"), reason: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal("resume") }),
]);

// ───────────── plans ─────────────

export const planCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens"),
  description: optionalText(500),
  pricePaise: paise.refine((v) => v > 0, "Price must be greater than 0"),
  durationDays: z.number().int().min(1).max(1095),
  features: z.array(z.string().trim().min(1).max(120)).max(20).default([]),
  isPersonalTraining: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export const planUpdateSchema = planCreateSchema.partial();

// ───────────── subscriptions ─────────────

export const subscriptionCreateSchema = z.object({
  memberId: cuid,
  planId: cuid,
  startDate: isoDate.optional(),
  discountPaise: paise.default(0),
  payment: inlinePaymentSchema.optional(),
});

export const subscriptionListQuery = paginationQuery.extend({
  memberId: cuid.optional(),
  status: SubscriptionStatusEnum.optional(),
  expiringInDays: z.coerce.number().int().min(0).max(90).optional(),
});

// ───────────── attendance ─────────────

export const checkInSchema = z
  .object({
    memberId: cuid.optional(),
    /** Member code or phone typed at the front desk */
    lookup: z.string().trim().min(3).max(20).optional(),
    method: z.enum(["MANUAL", "QR", "BIOMETRIC"]).default("MANUAL"),
    /** Managers may override the "no active plan" block */
    force: z.boolean().default(false),
  })
  .refine((d) => d.memberId || d.lookup, { message: "memberId or lookup is required", path: ["lookup"] });

export const attendanceListQuery = paginationQuery.extend({
  date: isoDate.optional(),
  memberId: cuid.optional(),
});

// ───────────── public forms (spam-protected) ─────────────

const spamFields = {
  /** Honeypot: hidden input real users never fill. */
  website: z.string().max(200).optional(),
  /** Client timestamp (ms) when the form was rendered — bots submit instantly. */
  formStartedAt: z.number().int().optional(),
};

export const publicEnquirySchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: indianPhone,
  email: optionalEmail,
  message: optionalText(1000),
  interestedIn: optionalText(80),
  source: LeadSourceEnum.default("WEBSITE"),
  ...spamFields,
});

export const publicTrialSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: indianPhone,
  email: optionalEmail,
  preferredDate: isoDate.refine((d) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const max = new Date(today.getTime() + 60 * 86_400_000);
    return d >= new Date(today.getTime() - 86_400_000) && d <= max;
  }, "Pick a date within the next 60 days"),
  preferredSlot: z.enum(["MORNING_6_9", "MIDDAY_9_12", "AFTERNOON_12_4", "EVENING_4_7", "NIGHT_7_10"]),
  message: optionalText(500),
  ...spamFields,
});

// ───────────── enquiries (admin) ─────────────

export const enquiryAdminCreateSchema = publicEnquirySchema.omit({ website: true, formStartedAt: true }).extend({
  assignedStaffId: cuid.optional(),
});

export const enquiryUpdateSchema = z
  .object({
    status: LeadStatusEnum.optional(),
    assignedStaffId: cuid.nullable().optional(),
    notes: optionalText(2000),
    convertedMemberId: cuid.optional(),
  })
  .refine((d) => Object.keys(d).length > 0, "Nothing to update");

export const enquiryNoteSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  followUpAt: isoDate.optional(),
});

export const enquiryListQuery = paginationQuery.extend({
  status: LeadStatusEnum.optional(),
  source: LeadSourceEnum.optional(),
  q: z.string().trim().max(100).optional(),
});

// ───────────── trials (admin) ─────────────

export const trialUpdateSchema = z
  .object({
    status: TrialStatusEnum.optional(),
    trainerId: cuid.nullable().optional(),
    preferredDate: isoDate.optional(),
    preferredSlot: z.string().trim().max(40).optional(),
    notes: optionalText(1000),
  })
  .refine((d) => Object.keys(d).length > 0, "Nothing to update");

export const trialListQuery = paginationQuery.extend({
  status: TrialStatusEnum.optional(),
  from: isoDate.optional(),
});

// ───────────── shared content helpers ─────────────

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

/** "Hello, World! 2026" → "hello-world-2026" */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
}

/** https URL or a site-relative path ("/images/x.jpg"). Blocks javascript:/data: URLs. */
export const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    if (v.startsWith("/") && !v.startsWith("//")) return true;
    try {
      const u = new URL(v);
      return u.protocol === "https:" || (u.protocol === "http:" && process.env.NODE_ENV !== "production");
    } catch {
      return false;
    }
  }, "Enter an https:// image URL or a /path on this site");

const optionalImageUrl = imageUrl.optional().nullable().or(z.literal("").transform(() => null));
const stringList = (max: number, itemMax = 80) => z.array(z.string().trim().min(1).max(itemMax)).max(max).default([]);
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === "" ? null : v));

export const ContentStatusEnum = z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]);
export const RoleEnum = z.enum(["SUPER_ADMIN", "GYM_MANAGER", "RECEPTION", "TRAINER", "CONTENT_MANAGER"]);

// ───────────── auth: password reset ─────────────

export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128, "Use at most 128 characters")
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), "Include at least one letter and one number");

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(20).max(200),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, { message: "Passwords don't match", path: ["confirmPassword"] });

// ───────────── staff ─────────────

const staffBase = z.object({
  fullName: z.string().trim().min(2).max(80),
  phone: indianPhone.optional().nullable().or(z.literal("").transform(() => null)),
  email: optionalEmail.nullable(),
  role: RoleEnum,
  designation: nullableText(80),
  isActive: z.boolean().default(true),
  joinedAt: isoDate.optional().nullable(),
});

export const staffCreateSchema = staffBase.extend({
  /** Optional admin-panel login. Email defaults to the staff email. */
  login: z
    .object({
      email: z.string().trim().toLowerCase().email().max(160).optional(),
      password: passwordSchema,
    })
    .optional(),
});

export const staffUpdateSchema = staffBase
  .partial()
  .extend({
    login: z
      .object({
        email: z.string().trim().toLowerCase().email().max(160).optional(),
        /** Set a new password (admin-initiated). Required when creating a login for the first time. */
        password: passwordSchema.optional(),
        isActive: z.boolean().optional(),
        /** Clear a lockout after too many failed attempts */
        unlock: z.boolean().optional(),
      })
      .optional(),
  })
  .refine((d) => Object.keys(d).length > 0, "Nothing to update");

export const staffListQuery = paginationQuery.extend({
  q: z.string().trim().max(100).optional(),
  role: RoleEnum.optional(),
  includeInactive: z.enum(["0", "1"]).optional(),
});

// ───────────── trainers ─────────────

const trainerBase = z.object({
  fullName: z.string().trim().min(2).max(80),
  slug: slugSchema.optional(),
  staffId: cuid.nullable().optional(),
  specializations: stringList(10),
  certifications: stringList(10, 120),
  experienceYears: z.number().int().min(0).max(60).default(0),
  bio: nullableText(2000),
  photoUrl: optionalImageUrl,
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
});
export const trainerCreateSchema = trainerBase;
export const trainerUpdateSchema = trainerBase.partial().refine((d) => Object.keys(d).length > 0, "Nothing to update");

// ───────────── blog ─────────────

const blogBase = z.object({
  title: z.string().trim().min(3).max(160),
  slug: slugSchema.optional(),
  excerpt: nullableText(400),
  content: z.string().trim().min(1).max(100_000),
  coverImageUrl: optionalImageUrl,
  status: ContentStatusEnum.default("DRAFT"),
  publishedAt: isoDate.optional().nullable(),
  tags: stringList(15, 40),
  seoTitle: nullableText(70),
  seoDescription: nullableText(170),
});
export const blogCreateSchema = blogBase;
export const blogUpdateSchema = blogBase.partial().refine((d) => Object.keys(d).length > 0, "Nothing to update");
export const blogListQuery = paginationQuery.extend({
  status: ContentStatusEnum.optional(),
  q: z.string().trim().max(100).optional(),
});

// ───────────── gallery ─────────────

const galleryBase = z.object({
  title: nullableText(120),
  imageUrl,
  altText: z.string().trim().min(3, "Alt text is required for accessibility").max(200),
  category: nullableText(60),
  isPublished: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export const galleryCreateSchema = galleryBase;
export const galleryUpdateSchema = galleryBase.partial().refine((d) => Object.keys(d).length > 0, "Nothing to update");

// ───────────── testimonials ─────────────

const testimonialBase = z.object({
  memberId: cuid.nullable().optional(),
  authorName: z.string().trim().min(2).max(80),
  content: z.string().trim().min(10).max(1500),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  photoUrl: optionalImageUrl,
  consentGiven: z.boolean().default(false),
  /** e.g. "Signed form 12 Dec", "WhatsApp message" */
  consentSource: nullableText(200),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export const testimonialCreateSchema = testimonialBase.extend({
  isApproved: z.boolean().default(false),
  isPublished: z.boolean().default(false),
});
export const testimonialUpdateSchema = testimonialBase
  .partial()
  .extend({ isApproved: z.boolean().optional(), isPublished: z.boolean().optional() })
  .refine((d) => Object.keys(d).length > 0, "Nothing to update");

/** Publishing rule shared by API + tests: consent AND approval are both required. */
export function testimonialPublishError(t: { consentGiven: boolean; isApproved: boolean; isPublished: boolean }): string | null {
  if (!t.isPublished) return null;
  if (!t.consentGiven) return "Record the member's consent before publishing";
  if (!t.isApproved) return "Approve the testimonial before publishing";
  return null;
}

// ───────────── workouts ─────────────

export const workoutExerciseSchema = z.object({
  dayLabel: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  sets: z.number().int().min(1).max(50).nullable().optional(),
  reps: nullableText(40),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  restSeconds: z.number().int().min(0).max(3600).nullable().optional(),
  tempo: nullableText(20),
  notes: nullableText(300),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

const workoutBase = z.object({
  title: z.string().trim().min(2).max(120),
  goal: nullableText(200),
  isTemplate: z.boolean().default(false),
  startDate: isoDate.nullable().optional(),
  endDate: isoDate.nullable().optional(),
  notes: nullableText(2000),
  memberId: cuid.nullable().optional(),
  trainerId: cuid.nullable().optional(),
  exercises: z.array(workoutExerciseSchema).max(150).default([]),
});

const workoutDatesOk = (d: { startDate?: Date | null; endDate?: Date | null }) => !d.startDate || !d.endDate || d.endDate >= d.startDate;

export const workoutCreateSchema = workoutBase
  .refine(workoutDatesOk, { message: "End date must be after start date", path: ["endDate"] })
  .refine((d) => d.isTemplate || !!d.memberId, { message: "Assign the plan to a member or mark it as a template", path: ["memberId"] });

export const workoutUpdateSchema = workoutBase
  .partial()
  .extend({ exercises: z.array(workoutExerciseSchema).max(150).optional() })
  .refine(workoutDatesOk, { message: "End date must be after start date", path: ["endDate"] })
  .refine((d) => Object.keys(d).length > 0, "Nothing to update");

export const workoutAssignSchema = z.object({
  memberId: cuid,
  trainerId: cuid.nullable().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
});

export const workoutListQuery = paginationQuery.extend({
  memberId: cuid.optional(),
  trainerId: cuid.optional(),
  template: z.enum(["0", "1"]).optional(),
  q: z.string().trim().max(100).optional(),
});

// ───────────── member progress ─────────────

const measure = (max: number) => z.number().min(0).max(max).nullable().optional();
const progressBase = z.object({
  recordedAt: isoDate.optional(),
  weightKg: measure(400),
  bodyFatPct: measure(80),
  chestCm: measure(300),
  waistCm: measure(300),
  hipsCm: measure(300),
  armsCm: measure(150),
  thighsCm: measure(200),
  photoUrl: optionalImageUrl,
  notes: nullableText(1000),
});
const PROGRESS_FIELDS = ["weightKg", "bodyFatPct", "chestCm", "waistCm", "hipsCm", "armsCm", "thighsCm", "notes"] as const;
const hasAnyMeasure = (d: Record<string, unknown>) => PROGRESS_FIELDS.some((k) => d[k] !== undefined && d[k] !== null && d[k] !== "");

export const progressCreateSchema = progressBase
  .refine(hasAnyMeasure, { message: "Enter at least one measurement or a note", path: ["weightKg"] })
  .refine((d) => !d.recordedAt || d.recordedAt.getTime() <= Date.now() + 5 * 60_000, {
    message: "Date can't be in the future",
    path: ["recordedAt"],
  });
export const progressUpdateSchema = progressBase.partial().refine((d) => Object.keys(d).length > 0, "Nothing to update");
