/* eslint-disable no-console */
/**
 * Demo data for client demos of Aayush Fitness Centre (Belagavi).
 *
 *   npm run db:seed   # plans, trainers, super admin (required first)
 *   npm run db:demo   # this file
 *
 * - Idempotent: every row this script owns carries a marker (member codes "AFC-DM…", "@example.com"
 *   emails, enquiry userAgent "demo-seed", fixed blog slugs / gallery URLs / template titles). Each run
 *   deletes the previous demo rows and recreates them relative to *today*, so attendance, expiring
 *   plans and "this month" KPIs always look current. Rows it does not own are never touched.
 * - Never runs automatically (not wired to build, postinstall or `prisma db seed`) and refuses to run
 *   when NODE_ENV / VERCEL_ENV is "production".
 * - Demo staff logins get fixed passwords (printed at the end and listed in README → Demo).
 *   Never use them on a real deployment.
 */
import { PrismaClient, Prisma, Role, Gender, PaymentMethod, LeadStatus, LeadSource, TrialStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { addDays, endOfDayIST, startOfDayIST, startOfMonthIST, subscriptionEndDate } from "../lib/dates";
import { generateReceiptNo } from "../lib/ids";

if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
  console.error("✗ Refusing to load demo data in production (NODE_ENV/VERCEL_ENV=production). Use a local or staging database.");
  process.exit(1);
}

const prisma = new PrismaClient();
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const TODAY = startOfDayIST(NOW);

// ───────────────────────── deterministic randomness ─────────────────────────
// Same people / plans / habits on every run; only the dates move with "today".
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261210);
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;
const chance = (p: number) => rand() < p;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = (n: number) => Array.from({ length: n }, () => pick(CODE_ALPHABET.split(""))).join("");

/** IST wall-clock time on a day `daysAgo` before today (0 = today). */
function istAt(daysAgo: number, hour: number, minute = 0): Date {
  return new Date(TODAY.getTime() - daysAgo * DAY + (hour * 60 + minute) * 60_000);
}
const notFuture = (d: Date) => (d > NOW ? new Date(NOW.getTime() - int(10, 40) * 60_000) : d);

// ───────────────────────────── fixed demo content ─────────────────────────────
const DEMO = {
  memberCodePrefix: "AFC-DM",
  emailDomain: "example.com",
  enquiryMarker: "demo-seed",
  consentSource: "Signed consent form at front desk (demo data)",
};

export const DEMO_LOGINS = [
  { role: Role.GYM_MANAGER, fullName: "Prakash Kulkarni", email: "manager@aayushfitness.in", password: "Demo@Manager-2026", phone: "9448012301", designation: "Gym Manager", trainerSlug: null },
  { role: Role.RECEPTION, fullName: "Kavita Naik", email: "reception@aayushfitness.in", password: "Demo@Reception-2026", phone: "9448012302", designation: "Front Desk", trainerSlug: null },
  { role: Role.TRAINER, fullName: "Rahul Patil", email: "rahul@aayushfitness.in", password: "Demo@Trainer-Rahul26", phone: "9000000001", designation: "Head Trainer", trainerSlug: "rahul-patil" },
  { role: Role.TRAINER, fullName: "Sneha Kulkarni", email: "sneha@aayushfitness.in", password: "Demo@Trainer-Sneha26", phone: "9000000002", designation: "Trainer", trainerSlug: "sneha-kulkarni" },
] as const;

const AREAS = ["Tilakwadi", "Shahapur", "Camp", "Sadashiv Nagar", "Hindwadi", "Angol", "Vadgaon", "Khasbag", "Bhagya Nagar", "Mahantesh Nagar", "Ramteerth Nagar", "Hanuman Nagar", "Nehru Nagar", "Shivaji Nagar"];

type M = { first: string; last: string; g: Gender; goal: string; medical?: string };
// 40 members. Index decides status bucket below.
const MEMBERS: M[] = [
  { first: "Arjun", last: "Naik", g: Gender.MALE, goal: "Fat loss — lose 6 kg before March" },
  { first: "Pooja", last: "Joshi", g: Gender.FEMALE, goal: "Lose weight and improve stamina" },
  { first: "Sanket", last: "Kulkarni", g: Gender.MALE, goal: "Build muscle — gain 4 kg lean mass" },
  { first: "Shreya", last: "Patil", g: Gender.FEMALE, goal: "Toning and flexibility", medical: "Mild asthma — keeps inhaler in locker" },
  { first: "Rohit", last: "Desai", g: Gender.MALE, goal: "Strength — first 100 kg squat" },
  { first: "Anjali", last: "Deshpande", g: Gender.FEMALE, goal: "Post-pregnancy fitness", medical: "C-section in 2025 — cleared by doctor, avoid heavy core loading" },
  { first: "Vinayak", last: "Gouda", g: Gender.MALE, goal: "Lose belly fat" },
  { first: "Priya", last: "Shetty", g: Gender.FEMALE, goal: "General fitness" },
  { first: "Mahesh", last: "Angadi", g: Gender.MALE, goal: "Control sugar levels and lose weight", medical: "Type 2 diabetes — check sugar before HIIT" },
  { first: "Akash", last: "Jadhav", g: Gender.MALE, goal: "Bulk up for college cricket season" },
  { first: "Neha", last: "Bhat", g: Gender.FEMALE, goal: "Fat loss" },
  { first: "Prashant", last: "Hiremath", g: Gender.MALE, goal: "Back pain relief and core strength", medical: "Lower back stiffness — no heavy deadlifts yet" },
  { first: "Kavya", last: "Kamath", g: Gender.FEMALE, goal: "Strength training basics" },
  { first: "Siddharth", last: "Pawar", g: Gender.MALE, goal: "Muscle gain" },
  { first: "Rashmi", last: "Kadam", g: Gender.FEMALE, goal: "Weight loss — 5 kg" },
  { first: "Omkar", last: "Chougule", g: Gender.MALE, goal: "Army fitness test preparation" },
  { first: "Divya", last: "Patil", g: Gender.FEMALE, goal: "Stay active, improve posture" },
  { first: "Nikhil", last: "Sawant", g: Gender.MALE, goal: "Powerlifting" },
  { first: "Megha", last: "Kulkarni", g: Gender.FEMALE, goal: "Fat loss and mobility" },
  { first: "Varun", last: "Shinde", g: Gender.MALE, goal: "Lean physique" },
  { first: "Swati", last: "Mane", g: Gender.FEMALE, goal: "General fitness" },
  { first: "Abhishek", last: "Kore", g: Gender.MALE, goal: "Weight gain", medical: "Previous ACL surgery (2022) — avoid deep jumps" },
  { first: "Aishwarya", last: "Naik", g: Gender.FEMALE, goal: "Wedding prep — tone up by April" },
  { first: "Ganesh", last: "Pujari", g: Gender.MALE, goal: "Reduce cholesterol, lose weight" },
  { first: "Tejaswini", last: "Desai", g: Gender.FEMALE, goal: "Strength and stamina" },
  { first: "Harish", last: "Biradar", g: Gender.MALE, goal: "Marathon base fitness" },
  { first: "Sakshi", last: "Lokur", g: Gender.FEMALE, goal: "Fat loss" },
  { first: "Manoj", last: "Kittur", g: Gender.MALE, goal: "Muscle gain" },
  { first: "Pallavi", last: "Halagekar", g: Gender.FEMALE, goal: "Yoga + strength mix" },
  { first: "Santosh", last: "Bagewadi", g: Gender.MALE, goal: "Lose 10 kg", medical: "High BP — on medication" },
  { first: "Bhavana", last: "Joshi", g: Gender.FEMALE, goal: "General fitness" },
  { first: "Yash", last: "Mutalik", g: Gender.MALE, goal: "Football conditioning" },
  { first: "Ritu", last: "Sharma", g: Gender.FEMALE, goal: "Fat loss" },
  { first: "Imran", last: "Shaikh", g: Gender.MALE, goal: "Bodybuilding" },
  { first: "Farah", last: "Mulla", g: Gender.FEMALE, goal: "Stamina and toning" },
  { first: "Joseph", last: "D'Souza", g: Gender.MALE, goal: "Stay fit after 50", medical: "Knee osteoarthritis — low-impact cardio only" },
  { first: "Ankita", last: "Jain", g: Gender.FEMALE, goal: "Weight loss" },
  { first: "Suresh", last: "Patil", g: Gender.MALE, goal: "Strength and mobility" },
  { first: "Sneha", last: "Gokhale", g: Gender.FEMALE, goal: "Fat loss — 4 kg" },
  { first: "Vikas", last: "Huddar", g: Gender.MALE, goal: "Muscle gain" },
];

// Status buckets by index (0-based): new joins this month, expiring ≤7 days, expired, active.
const NEW_THIS_MONTH = new Set([0, 9, 16, 27, 35]); // 5 joined in the current month
const EXPIRING = new Set([3, 8, 14, 21, 30, 38]); // 6 renewals due this week
const EXPIRED = new Set([6, 11, 19, 24, 29, 33, 36, 39]); // 8 lapsed
// Assigned trainers by index: Rahul 12, Sneha 12, Vikram 8, 8 unassigned.
const TRAINER_PATTERN = ["rahul-patil", "sneha-kulkarni", "rahul-patil", "vikram-desai", "sneha-kulkarni", null, "rahul-patil", "sneha-kulkarni", "vikram-desai", null] as const;
const trainerSlugFor = (i: number): string | null => TRAINER_PATTERN[i % TRAINER_PATTERN.length] ?? null;

const GALLERY = [
  { id: "1534438327276-14e5300c3a48", title: "Dumbbell zone — 2.5 kg to 50 kg", alt: "Rows of dumbbells on the gym floor", category: "Facility" },
  { id: "1540497077202-7c8a3999166f", title: "Cardio deck with treadmills and spin bikes", alt: "Bright cardio area with exercise bikes", category: "Facility" },
  { id: "1571902943202-507ec2618e8f", title: "Strength floor and power racks", alt: "Strength training area with benches and racks", category: "Facility" },
  { id: "1517836357463-d25dfeac3438", title: "Deadlift day with Coach Rahul", alt: "Member lifting a loaded barbell", category: "Training" },
  { id: "1541534741688-6078c6bfb5c5", title: "Overhead press technique session", alt: "Woman pressing a barbell overhead in a rack", category: "Training" },
  { id: "1599058917212-d750089bc07e", title: "Battle ropes conditioning", alt: "Athlete training with battle ropes", category: "Training" },
  { id: "1518611012118-696072aa579a", title: "Saturday morning group class", alt: "Group fitness class on mats", category: "Classes & community" },
  { id: "1607962837359-5e7e89f86776", title: "Sunday run club at Hindalga road", alt: "Group of runners training outdoors", category: "Classes & community" },
].map((g, i) => ({ ...g, url: `https://images.unsplash.com/photo-${g.id}?auto=format&fit=crop&w=1200&q=80`, sortOrder: i + 1 }));

const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=80`;

const BLOG = [
  {
    slug: "eating-for-fat-loss-indian-thali",
    title: "Eating for fat loss without giving up your thali",
    excerpt: "You don't need imported superfoods to lose fat. Here's how our members in Belagavi build a plate that works.",
    cover: unsplash("1512621776951-a57141f2eefd"),
    tags: ["nutrition", "fat-loss"],
    daysAgo: 4,
    author: "sneha-kulkarni",
    content: `Most of our members who lose fat and keep it off still eat jowar roti, dal and palya every day. The difference is portion and protein, not exotic food.

## Build the plate in this order
Half the plate vegetables or salad. A quarter protein: dal, paneer, eggs, chicken or fish. A quarter carbs: one or two rotis or a small bowl of rice.

## Protein at every meal
Aim for roughly 1.6 g of protein per kg of body weight. For a 70 kg member that's about 110 g a day. Curd, sprouts, paneer, eggs and whey all count.

## The sweets question
Kunda and karadantu are part of life in Belagavi. Have them, just plan for them: on those days keep dinner light and get your steps in.

Talk to your trainer at the front desk for a free diet guidance session.`,
  },
  {
    slug: "beginners-guide-to-strength-training",
    title: "A beginner's guide to strength training",
    excerpt: "Three lifts, three days a week, and a notebook. That's all you need for your first three months.",
    cover: unsplash("1517963879433-6ad2b056d712"),
    tags: ["strength", "beginners"],
    daysAgo: 17,
    author: "rahul-patil",
    content: `Walking into the strength floor for the first time can feel intimidating. It shouldn't. Every strong member here started with an empty bar.

## Start with three movements
Squat, a push (bench or push-up) and a pull (rows or lat pulldown). Learn them well before adding anything fancy.

## Progress slowly
Add 2.5 kg when you complete all your sets with good form. Small jumps, every week, add up to big numbers by the end of the year.

## Rest is training too
Sleep seven to eight hours and take at least one full rest day. Muscles grow when you recover, not while you lift.

Book a free technique session with any of our trainers.`,
  },
  {
    slug: "staying-consistent-in-belagavi-winters",
    title: "Staying consistent through Belagavi's winter mornings",
    excerpt: "When it's 12°C at 6 am, the blanket wins. Here are five tricks our early-morning batch swears by.",
    cover: unsplash("1544367567-0f2fcb009e0b"),
    tags: ["motivation", "habits"],
    daysAgo: 34,
    author: "manager",
    content: `December and January mornings in Belagavi are beautiful and very cold. Attendance in our 6 am batch usually drops by a third. Here's how to stay in the group that keeps showing up.

## Lay out your kit the night before
Shoes, towel, water bottle and a warm layer by the door. One less decision at 5:30 am.

## Train with a partner
Members who come with a friend are far more likely to show up. Bring a friend for a free trial session.

## Warm up longer
Spend ten minutes on mobility and light cardio before lifting. Cold muscles and heavy weights don't mix.

## Shift, don't skip
If mornings are impossible, move to the evening batch for a few weeks. Consistency beats perfect timing.`,
  },
];
const BLOG_DRAFT = {
  slug: "home-workout-no-equipment",
  title: "20-minute home workout for busy days (no equipment)",
  excerpt: "For days when you can't make it to the gym.",
  cover: unsplash("1594737625785-a6cbdabd333c"),
  tags: ["home-workout"],
  content: `Draft — Sneha to add exercise photos before publishing.

## The circuit
Squats, push-ups, lunges, plank and jumping jacks. 40 seconds each, 20 seconds rest, four rounds.`,
};

const TEMPLATES = [
  {
    title: "Beginner Full Body (3 days/week)",
    goal: "Learn the basic lifts and build a routine",
    trainer: "rahul-patil",
    notes: "Rest 1 day between sessions. Add 2.5 kg when all sets feel easy.",
    exercises: [
      ["Day 1", "Goblet squat", 3, "12", 12, 90],
      ["Day 1", "Dumbbell bench press", 3, "10", 10, 90],
      ["Day 1", "Lat pulldown", 3, "12", 35, 75],
      ["Day 1", "Plank", 3, "40s", null, 45],
      ["Day 2", "Romanian deadlift", 3, "10", 30, 90],
      ["Day 2", "Seated shoulder press", 3, "10", 8, 75],
      ["Day 2", "Seated cable row", 3, "12", 30, 75],
      ["Day 3", "Leg press", 3, "12", 80, 90],
      ["Day 3", "Push-ups", 3, "AMRAP", null, 60],
      ["Day 3", "Treadmill incline walk", 1, "15 min", null, null],
    ],
  },
  {
    title: "Fat Loss Circuit (4 days/week)",
    goal: "Burn fat while keeping muscle",
    trainer: "sneha-kulkarni",
    notes: "Keep rest short. Track steps — target 8,000+ per day.",
    exercises: [
      ["Mon", "Kettlebell swings", 4, "15", 12, 45],
      ["Mon", "Walking lunges", 3, "12 each", 6, 45],
      ["Mon", "Battle ropes", 4, "30s", null, 30],
      ["Tue", "Spin bike intervals", 1, "20 min", null, null],
      ["Thu", "Dumbbell thrusters", 4, "12", 7.5, 45],
      ["Thu", "TRX rows", 3, "12", null, 45],
      ["Thu", "Mountain climbers", 3, "40s", null, 30],
      ["Sat", "Circuit: squat-press-row-plank", 4, "10 each", 8, 60],
    ],
  },
  {
    title: "Push / Pull / Legs — Hypertrophy",
    goal: "Muscle gain for intermediate members",
    trainer: "vikram-desai",
    notes: "Eat in a small surplus. Last set of each exercise close to failure.",
    exercises: [
      ["Push", "Barbell bench press", 4, "8", 50, 120],
      ["Push", "Incline dumbbell press", 3, "10", 18, 90],
      ["Push", "Cable lateral raise", 3, "15", 5, 60],
      ["Pull", "Deadlift", 3, "5", 90, 180],
      ["Pull", "Pull-ups (assisted)", 4, "8", null, 90],
      ["Pull", "Barbell curl", 3, "10", 20, 60],
      ["Legs", "Back squat", 4, "8", 70, 150],
      ["Legs", "Walking lunges", 3, "10 each", 14, 90],
      ["Legs", "Standing calf raise", 4, "15", 40, 60],
    ],
  },
] as const;

const TESTIMONIALS = [
  { idx: 1, author: "Pooja J.", rating: 5, text: "Lost 7 kg in four months with Sneha ma'am's plan. The trainers actually remember your goals and check in every week." },
  { idx: 4, author: "Rohit D.", rating: 5, text: "Best equipped gym in Tilakwadi. Rahul sir fixed my squat form and I finally hit 100 kg. Clean, well-maintained and never too crowded in the evening." },
  { idx: 12, author: "Kavya K.", rating: 5, text: "I was scared of the weights section. Now I deadlift twice a week. Very safe and friendly place for women." },
  { idx: 25, author: "Harish B.", rating: 4, text: "Great cardio deck and the Sunday run club got me ready for my first half marathon. Wish parking was a little easier." },
  { idx: 7, author: "Priya S.", rating: 5, text: "Flexible timings and the front desk sends a WhatsApp before my plan ends. Renewal takes two minutes on UPI." },
];

// ───────────────────────────── helpers ─────────────────────────────
type Plan = { id: string; slug: string; name: string; pricePaise: number; durationDays: number };

function paymentMethod(): { method: PaymentMethod; referenceNo: string | null } {
  const r = rand();
  if (r < 0.55) return { method: PaymentMethod.UPI, referenceNo: `UPI${int(100000, 999999)}${int(100000, 999999)}` };
  if (r < 0.85) return { method: PaymentMethod.CASH, referenceNo: null };
  return { method: PaymentMethod.CARD, referenceNo: `POS-${int(10000, 99999)}` };
}

function phoneFactory(taken: Set<string>) {
  const prefixes = ["98450", "94480", "97403", "99860", "70221", "80950", "63618", "96320", "88616", "77600"];
  return () => {
    for (;;) {
      const p = `${pick(prefixes)}${String(int(0, 99999)).padStart(5, "0")}`;
      if (!taken.has(p)) {
        taken.add(p);
        return p;
      }
    }
  };
}

// ───────────────────────────── main ─────────────────────────────
async function main() {
  const plans: Plan[] = await prisma.membershipPlan.findMany({
    where: { deletedAt: null, isActive: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true, slug: true, name: true, pricePaise: true, durationDays: true },
  });
  const trainers = await prisma.trainer.findMany({ where: { deletedAt: null }, select: { id: true, slug: true, staffId: true, fullName: true } });
  const plan = (slug: string) => plans.find((p) => p.slug === slug);
  const trainerBySlug = (slug: string | null) => (slug ? trainers.find((t) => t.slug === slug) ?? null : null);
  if (!plan("monthly") || !plan("quarterly") || !trainerBySlug("rahul-patil") || !trainerBySlug("sneha-kulkarni")) {
    throw new Error("Base data missing. Run `npm run db:seed` first (plans + trainers), then `npm run db:demo`.");
  }

  // Phones/emails of real (non-demo) members must never collide with demo rows.
  const realPhones = await prisma.member.findMany({
    where: { NOT: { memberCode: { startsWith: DEMO.memberCodePrefix } } },
    select: { phone: true },
  });
  const nextPhone = phoneFactory(new Set(realPhones.map((m) => m.phone)));

  // ── 1. Staff logins (upsert by email; passwords reset to the demo values each run) ──
  const staffIds: Record<string, string> = {};
  const adminIds: Record<string, string> = {};
  for (const s of DEMO_LOGINS) {
    const passwordHash = await bcrypt.hash(s.password, 12);
    const trainer = s.trainerSlug ? trainerBySlug(s.trainerSlug) : null;
    let staffId = trainer?.staffId ?? null;
    if (staffId) {
      await prisma.staff.update({ where: { id: staffId }, data: { email: s.email, role: s.role, designation: s.designation, isActive: true, deletedAt: null } });
    } else {
      const staff = await prisma.staff.upsert({
        where: { email: s.email },
        update: { fullName: s.fullName, role: s.role, designation: s.designation, isActive: true, deletedAt: null },
        create: { fullName: s.fullName, email: s.email, phone: s.phone, role: s.role, designation: s.designation, joinedAt: addDays(TODAY, -400) },
      });
      staffId = staff.id;
    }
    const admin = await prisma.adminUser.upsert({
      where: { email: s.email },
      update: { passwordHash, isActive: true, deletedAt: null, failedLoginCount: 0, lockedUntil: null, staffId },
      create: { email: s.email, passwordHash, staffId },
    });
    staffIds[s.role === Role.TRAINER ? s.trainerSlug! : s.role === Role.GYM_MANAGER ? "manager" : "reception"] = staffId;
    adminIds[s.role === Role.TRAINER ? s.trainerSlug! : s.role === Role.GYM_MANAGER ? "manager" : "reception"] = admin.id;
  }
  const superAdmin = await prisma.adminUser.findFirst({ where: { staff: { role: Role.SUPER_ADMIN }, deletedAt: null }, select: { id: true, email: true } });

  await prisma.$transaction(
    async (tx) => {
      // ── 2. Remove previous demo rows (only rows carrying a demo marker) ──
      const oldMembers = await tx.member.findMany({ where: { memberCode: { startsWith: DEMO.memberCodePrefix } }, select: { id: true } });
      const oldIds = oldMembers.map((m) => m.id);
      await tx.enquiry.deleteMany({ where: { userAgent: DEMO.enquiryMarker } }); // notes + follow-ups cascade
      await tx.trialBooking.deleteMany({ where: { email: { endsWith: `@${DEMO.emailDomain}` }, notes: { contains: "[demo]" } } });
      await tx.testimonial.deleteMany({ where: { OR: [{ consentSource: DEMO.consentSource }, { memberId: { in: oldIds } }] } });
      await tx.notification.deleteMany({ where: { memberId: { in: oldIds } } });
      await tx.payment.deleteMany({ where: { memberId: { in: oldIds } } });
      await tx.attendance.deleteMany({ where: { memberId: { in: oldIds } } });
      await tx.memberSubscription.updateMany({ where: { memberId: { in: oldIds } }, data: { renewedFromId: null } });
      await tx.memberSubscription.deleteMany({ where: { memberId: { in: oldIds } } });
      await tx.member.deleteMany({ where: { id: { in: oldIds } } }); // progress + member workout plans cascade
      await tx.workoutPlan.deleteMany({ where: { isTemplate: true, title: { in: TEMPLATES.map((t) => t.title) } } });
      await tx.blogPost.deleteMany({ where: { slug: { in: [...BLOG.map((b) => b.slug), BLOG_DRAFT.slug] } } });
      await tx.galleryItem.deleteMany({ where: { imageUrl: { in: GALLERY.map((g) => g.url) } } });

      // ── 3. Members, subscriptions, payments ──
      const members: Array<{ id: string; idx: number; firstName: string; lastName: string; phone: string; trainerId: string | null; trainerSlug: string | null; coverage: Array<[Date, Date]>; morning: boolean; habit: number; joinDate: Date }> = [];
      const payments: Prisma.PaymentCreateManyInput[] = [];
      const deskAdmins = [adminIds.reception!, adminIds.reception!, adminIds.manager!];

      for (const [idx, m] of MEMBERS.entries()) {
        const slug = trainerSlugFor(idx);
        const trainer = trainerBySlug(slug);
        const phone = nextPhone();
        let current: { plan: Plan; start: Date; status: "ACTIVE" | "EXPIRED" };
        let joinDaysAgo: number;

        if (EXPIRING.has(idx)) {
          const p = idx % 3 === 0 ? plan("quarterly")! : plan(idx % 2 ? "monthly" : "personal-training") ?? plan("monthly")!;
          const endsInDays = 1 + ([...EXPIRING].indexOf(idx) % 6); // 1..6 days
          current = { plan: p, start: addDays(TODAY, endsInDays - (p.durationDays - 1)), status: "ACTIVE" };
          joinDaysAgo = int(120, 500);
        } else if (EXPIRED.has(idx)) {
          const p = chance(0.7) ? plan("monthly")! : plan("personal-training") ?? plan("monthly")!;
          const endedDaysAgo = int(2, 45);
          current = { plan: p, start: addDays(TODAY, -endedDaysAgo - (p.durationDays - 1)), status: "EXPIRED" };
          joinDaysAgo = int(150, 600);
        } else if (NEW_THIS_MONTH.has(idx)) {
          const dayOfMonth = Math.round((TODAY.getTime() - startOfMonthIST(NOW).getTime()) / DAY);
          const daysAgo = Math.min(dayOfMonth, [...NEW_THIS_MONTH].indexOf(idx) * 2); // spread over this month, incl. today
          const p = pick([plan("monthly")!, plan("quarterly")!, plan("quarterly")!, plan("half-yearly") ?? plan("quarterly")!]);
          current = { plan: p, start: addDays(TODAY, -daysAgo), status: "ACTIVE" };
          joinDaysAgo = daysAgo;
        } else {
          const r = rand();
          const p = r < 0.35 ? plan("monthly")! : r < 0.6 ? plan("quarterly")! : r < 0.75 ? plan("half-yearly") ?? plan("quarterly")! : r < 0.87 ? plan("annual") ?? plan("quarterly")! : plan("personal-training") ?? plan("monthly")!;
          const maxBack = p.durationDays <= 30 ? 21 : Math.min(85, p.durationDays - 9);
          const startAgo = idx % 4 === 0 ? int(0, 9) : int(0, maxBack); // some renewals land this month
          current = { plan: p, start: addDays(TODAY, -startAgo), status: "ACTIVE" };
          joinDaysAgo = int(Math.max(startAgo, 70), 700);
        }

        const joinDate = istAt(joinDaysAgo, int(7, 19), pick([0, 15, 30, 45]));
        const member = await tx.member.create({
          data: {
            memberCode: `${DEMO.memberCodePrefix}${code(4)}`,
            firstName: m.first,
            lastName: m.last,
            phone,
            email: `${m.first}.${m.last}`.toLowerCase().replace(/[^a-z.]/g, "") + `@${DEMO.emailDomain}`,
            gender: m.g,
            dateOfBirth: new Date(Date.UTC(int(1972, 2006), int(0, 11), int(1, 28))),
            address: `${int(1, 480)}, ${pick(["2nd Cross", "4th Main", "Gandhi Road", "Station Road", "College Road", "Club Road", "Khanapur Road"])}, ${pick(AREAS)}, Belagavi 5900${pick(["01", "06", "08", "11", "16"])}`,
            emergencyContactName: `${pick(["Suresh", "Lata", "Ramesh", "Sunita", "Prakash", "Geeta", "Anil", "Vidya"])} ${m.last}`,
            emergencyContactPhone: nextPhone(),
            medicalNotes: m.medical ?? null,
            fitnessGoal: m.goal,
            joinDate,
            createdAt: joinDate,
            assignedTrainerId: trainer?.id ?? null,
          },
        });

        // Optional previous plan (renewal chain), only if it started within the last ~90 days.
        const coverage: Array<[Date, Date]> = [];
        let renewedFromId: string | null = null;
        const prevPlan = plan("monthly")!;
        const prevStart = addDays(current.start, -prevPlan.durationDays);
        if (prevStart.getTime() >= addDays(TODAY, -88).getTime() && joinDaysAgo > (TODAY.getTime() - prevStart.getTime()) / DAY && chance(0.75)) {
          const prevEnd = subscriptionEndDate(prevStart, prevPlan.durationDays);
          const prev = await tx.memberSubscription.create({
            data: { memberId: member.id, planId: prevPlan.id, status: "EXPIRED", startDate: prevStart, endDate: prevEnd, pricePaise: prevPlan.pricePaise, createdById: pick(deskAdmins) },
          });
          renewedFromId = prev.id;
          coverage.push([prevStart, prevEnd]);
          const pm = paymentMethod();
          payments.push({ receiptNo: generateReceiptNo(prevStart), memberId: member.id, subscriptionId: prev.id, amountPaise: prevPlan.pricePaise, ...pm, status: "SUCCESS", paidAt: notFuture(new Date(prevStart.getTime() + int(7, 20) * 3_600_000)), recordedById: pick(deskAdmins) });
        }

        const discount = current.plan.durationDays >= 90 && chance(0.35) ? pick([200_00, 300_00, 500_00]) : 0;
        const end = subscriptionEndDate(current.start, current.plan.durationDays);
        const sub = await tx.memberSubscription.create({
          data: {
            memberId: member.id,
            planId: current.plan.id,
            status: current.status,
            startDate: current.start,
            endDate: end,
            pricePaise: current.plan.pricePaise,
            discountPaise: discount,
            renewedFromId,
            createdById: pick(deskAdmins),
          },
        });
        coverage.push([current.start, end]);
        const pm = paymentMethod();
        payments.push({
          receiptNo: generateReceiptNo(current.start),
          memberId: member.id,
          subscriptionId: sub.id,
          amountPaise: current.plan.pricePaise - discount,
          ...pm,
          status: "SUCCESS",
          paidAt: notFuture(new Date(current.start.getTime() + int(7, 20) * 3_600_000 + int(0, 59) * 60_000)),
          recordedById: pick(deskAdmins),
          notes: discount ? `Festive offer — ₹${discount / 100} off` : null,
        });

        members.push({ id: member.id, idx, firstName: m.first, lastName: m.last, phone, trainerId: trainer?.id ?? null, trainerSlug: slug, coverage, morning: chance(0.62), habit: 0.4 + rand() * 0.4, joinDate });
      }
      await tx.payment.createMany({ data: payments });

      // ── 4. Attendance, last 30 days (only while the member had a live plan; never in the future) ──
      const attendance: Prisma.AttendanceCreateManyInput[] = [];
      for (const m of members) {
        for (let d = 29; d >= 0; d--) {
          const dayStart = addDays(TODAY, -d);
          const covered = m.coverage.some(([s, e]) => s <= endOfDayIST(dayStart) && e >= dayStart) && m.joinDate <= endOfDayIST(dayStart);
          if (!covered) continue;
          const isSunday = new Date(dayStart.getTime() + 330 * 60_000).getUTCDay() === 0;
          const p = isSunday ? m.habit * 0.3 : d === 0 ? Math.min(0.95, m.habit + 0.3) : m.habit;
          if (!chance(p)) continue;
          const checkIn = m.morning ? istAt(d, int(5, 9), int(0, 59)) : istAt(d, int(17, 20), int(0, 59));
          if (checkIn > NOW) continue;
          const out = new Date(checkIn.getTime() + int(50, 105) * 60_000);
          attendance.push({
            memberId: m.id,
            checkInAt: checkIn,
            checkOutAt: out < NOW ? out : null,
            method: chance(0.75) ? "QR" : "MANUAL",
            recordedById: adminIds.reception!,
          });
        }
      }
      await tx.attendance.createMany({ data: attendance });

      // ── 5. Enquiries, notes, follow-ups, trial bookings ──
      const byIdx = (i: number) => members.find((m) => m.idx === i)!;
      const newJoins = [...NEW_THIS_MONTH].map(byIdx);
      const rahul = trainerBySlug("rahul-patil")!;
      const sneha = trainerBySlug("sneha-kulkarni")!;
      const vikram = trainerBySlug("vikram-desai") ?? rahul;
      type Lead = {
        name: string; phone?: string; source: LeadSource; status: LeadStatus; daysAgo: number; hour: number; interested: string; message: string;
        notes?: string[]; followUp?: { inDays: number; done?: string }; convertedMemberId?: string; assignee: "reception" | "manager"; summary?: string;
        trial?: { inDays: number; slot: string; status: TrialStatus; trainerId: string };
      };
      const leads: Lead[] = [
        { name: "Rakesh Bhosale", source: LeadSource.WEBSITE, status: LeadStatus.NEW, daysAgo: 0, hour: 9, interested: "Annual", message: "What is the annual fee? Do you have a morning batch at 6 am?", assignee: "reception", followUp: { inDays: 0 } },
        { name: "Shweta Gokak", source: LeadSource.INSTAGRAM, status: LeadStatus.NEW, daysAgo: 1, hour: 20, interested: "Personal Training", message: "Saw your transformation reel. Looking for a female trainer for weight loss.", assignee: "reception", followUp: { inDays: 1 } },
        { name: "Mohit Agarwal", source: LeadSource.PHONE, status: LeadStatus.CONTACTED, daysAgo: 3, hour: 11, interested: "Quarterly", message: "Called about evening timings.", assignee: "reception", notes: ["Called back. Prefers 7–8 pm batch, works at Udyambag. Sent fee chart on WhatsApp."], followUp: { inDays: 1 }, summary: "Evening batch, price-sensitive" },
        { name: "Lakshmi Rao", source: LeadSource.WHATSAPP, status: LeadStatus.CONTACTED, daysAgo: 5, hour: 16, interested: "Monthly", message: "Hi, is there parking for two-wheelers?", assignee: "manager", notes: ["Replied on WhatsApp with location pin and parking details.", "No reply yet — try a call on Saturday."], followUp: { inDays: -1 } },
        { name: "Aditya Kulkarni", source: LeadSource.GOOGLE, status: LeadStatus.TRIAL_BOOKED, daysAgo: 4, hour: 10, interested: "Half-Yearly", message: "Found you on Google Maps. Want to try before joining.", assignee: "reception", notes: ["Trial booked with Rahul for tomorrow 6 am."], trial: { inDays: 1, slot: "06:00-07:00", status: TrialStatus.CONFIRMED, trainerId: rahul.id } },
        { name: "Zoya Khan", source: LeadSource.WEBSITE, status: LeadStatus.TRIAL_BOOKED, daysAgo: 2, hour: 13, interested: "Personal Training", message: "Free trial request from website.", assignee: "reception", trial: { inDays: 2, slot: "18:00-19:00", status: TrialStatus.REQUESTED, trainerId: sneha.id } },
        { name: "Chetan Malagi", source: LeadSource.WALK_IN, status: LeadStatus.VISITED, daysAgo: 8, hour: 18, interested: "Personal Training", message: "Walk-in, took a tour.", assignee: "manager", notes: ["Attended trial with Vikram — liked the PT programme.", "Discussing with family, will confirm after salary credit."], followUp: { inDays: 2 }, trial: { inDays: -6, slot: "18:00-19:00", status: TrialStatus.ATTENDED, trainerId: vikram.id } },
        { name: `${newJoins[0]!.firstName} ${newJoins[0]!.lastName}`, phone: newJoins[0]!.phone, source: LeadSource.REFERRAL, status: LeadStatus.CONVERTED, daysAgo: Math.min(9, Math.round((NOW.getTime() - newJoins[0]!.joinDate.getTime()) / DAY) + 2), hour: 12, interested: "Quarterly", message: "Referred by Rohit Desai.", assignee: "reception", notes: ["Joined on the quarterly plan. Referral discount noted for Rohit."], followUp: { inDays: -1, done: "Joined — welcome kit given" }, convertedMemberId: newJoins[0]!.id },
        { name: `${newJoins[2]!.firstName} ${newJoins[2]!.lastName}`, phone: newJoins[2]!.phone, source: LeadSource.WALK_IN, status: LeadStatus.CONVERTED, daysAgo: Math.min(9, Math.round((NOW.getTime() - newJoins[2]!.joinDate.getTime()) / DAY) + 1), hour: 17, interested: "Monthly", message: "Walk-in enquiry.", assignee: "reception", notes: ["Paid by UPI and joined the same day."], convertedMemberId: newJoins[2]!.id },
        { name: "Deepak Hosmani", source: LeadSource.FACEBOOK, status: LeadStatus.NOT_INTERESTED, daysAgo: 21, hour: 15, interested: "Monthly", message: "Price for monthly?", assignee: "reception", notes: ["Too far from home (Hindalga). Closed."], followUp: { inDays: -18, done: "Not interested — distance" } },
      ];

      const trialRows: Prisma.TrialBookingCreateManyInput[] = [];
      for (const l of leads) {
        const createdAt = istAt(l.daysAgo, l.hour, int(0, 59));
        const phone = l.phone ?? nextPhone();
        const email = `${l.name.split(" ")[0]!.toLowerCase()}.${l.name.split(" ")[1]!.toLowerCase().replace(/[^a-z]/g, "")}@${DEMO.emailDomain}`;
        const enquiry = await tx.enquiry.create({
          data: {
            name: l.name,
            phone,
            email,
            message: l.message,
            interestedIn: l.interested,
            source: l.source,
            status: l.status,
            notes: l.summary ?? null,
            assignedStaffId: staffIds[l.assignee]!,
            convertedMemberId: l.convertedMemberId ?? null,
            userAgent: DEMO.enquiryMarker,
            createdAt: notFuture(createdAt),
          },
        });
        for (const [n, body] of (l.notes ?? []).entries()) {
          await tx.enquiryNote.create({ data: { enquiryId: enquiry.id, authorId: adminIds[l.assignee]!, body, createdAt: notFuture(new Date(createdAt.getTime() + (n + 1) * 5 * 3_600_000)) } });
        }
        if (l.followUp) {
          await tx.followUp.create({
            data: {
              enquiryId: enquiry.id,
              assignedStaffId: staffIds[l.assignee]!,
              dueAt: istAt(-l.followUp.inDays, 11),
              completedAt: l.followUp.done ? istAt(-l.followUp.inDays, 12) : null,
              outcome: l.followUp.done ?? null,
            },
          });
        }
        if (l.trial) {
          trialRows.push({
            enquiryId: enquiry.id,
            name: l.name,
            phone,
            email,
            preferredDate: new Date(addDays(TODAY, l.trial.inDays).getTime() + 330 * 60_000), // IST calendar date
            preferredSlot: l.trial.slot,
            status: l.trial.status,
            trainerId: l.trial.trainerId,
            notes: "[demo] Booked via enquiry",
          });
        }
      }
      // Two trials without an enquiry (booked from the website trial form).
      trialRows.push(
        { name: "Sagar Kamble", phone: nextPhone(), email: `sagar.kamble@${DEMO.emailDomain}`, preferredDate: new Date(addDays(TODAY, 3).getTime() + 330 * 60_000), preferredSlot: "07:00-08:00", status: TrialStatus.CONFIRMED, trainerId: vikram.id, notes: "[demo] Wants strength training, beginner" },
        { name: "Nisha Pai", phone: nextPhone(), email: `nisha.pai@${DEMO.emailDomain}`, preferredDate: new Date(addDays(TODAY, -3).getTime() + 330 * 60_000), preferredSlot: "17:00-18:00", status: TrialStatus.NO_SHOW, trainerId: sneha.id, notes: "[demo] Did not turn up; WhatsApp sent" },
      );
      await tx.trialBooking.createMany({ data: trialRows });

      // ── 6. Workout templates + copies assigned to members ──
      const templateIds: Record<string, string> = {};
      for (const t of TEMPLATES) {
        const tr = trainerBySlug(t.trainer) ?? rahul;
        const createdAt = istAt(int(90, 200), 15);
        const created = await tx.workoutPlan.create({ data: { title: t.title, goal: t.goal, notes: t.notes, isTemplate: true, trainerId: tr.id, createdAt, updatedAt: istAt(int(20, 60), 16) } });
        templateIds[t.trainer] = created.id;
        await tx.workoutExercise.createMany({
          data: t.exercises.map(([dayLabel, name, sets, reps, weightKg, restSeconds], i) => ({ workoutPlanId: created.id, dayLabel, name, sets, reps, weightKg, restSeconds, sortOrder: i })),
        });
      }
      // Members with a trainer get that trainer's template (8 members), starting 8 weeks ago for progress members.
      const withTrainer = members.filter((m) => m.trainerSlug && !EXPIRED.has(m.idx) && !NEW_THIS_MONTH.has(m.idx));
      const of = (slug: string) => withTrainer.filter((m) => m.trainerSlug === slug);
      const [R, S, V] = [of("rahul-patil"), of("sneha-kulkarni"), of("vikram-desai")];
      // Interleaved so the six progress members (first six) span all three trainers.
      const assigned = [R[0], S[0], R[1], S[1], V[0], R[2], S[2], V[1]].filter((m): m is (typeof withTrainer)[number] => !!m);
      // Template follows the member's goal (templates are shared); the member's own trainer owns the copy.
      const templateFor = (goal: string) =>
        /loss|lose|fat|belly|sugar|cholesterol|weight loss|tone|toning/i.test(goal)
          ? TEMPLATES[1]
          : /muscle|gain|bulk|bodybuilding|lean/i.test(goal)
            ? TEMPLATES[2]
            : TEMPLATES[0];
      for (const [n, m] of assigned.entries()) {
        const t = templateFor(MEMBERS[m.idx]!.goal);
        // First six get progress logs below, so their plan predates the 8-week baseline.
        const start = addDays(TODAY, n < 6 ? -int(50, 63) : -int(10, 35));
        const plan = await tx.workoutPlan.create({
          data: {
            title: `${t.title} — ${m.firstName}`,
            goal: MEMBERS[m.idx]!.goal,
            notes: t.notes,
            isTemplate: false,
            memberId: m.id,
            trainerId: m.trainerId,
            startDate: start,
            endDate: addDays(start, 84),
            createdAt: start,
            updatedAt: notFuture(istAt(int(0, 12), int(7, 20))),
          },
        });
        await tx.workoutExercise.createMany({
          data: t.exercises.map(([dayLabel, name, sets, reps, weightKg, restSeconds], i) => ({ workoutPlanId: plan.id, dayLabel, name, sets, reps, weightKg, restSeconds, sortOrder: i })),
        });
      }

      // ── 7. Progress: 8 weekly check-ins for 6 of the assigned members ──
      const progressMembers = assigned.slice(0, 6);
      for (const m of progressMembers) {
        const gaining = /gain|muscle|bulk|bodybuilding|strength|powerlifting/i.test(MEMBERS[m.idx]!.goal) && !/loss/i.test(MEMBERS[m.idx]!.goal);
        const female = MEMBERS[m.idx]!.g === Gender.FEMALE;
        let weight = gaining ? (female ? 54 : 66) + rand() * 6 : (female ? 68 : 84) + rand() * 10;
        let fat = gaining ? 18 + rand() * 4 : (female ? 32 : 27) + rand() * 4;
        let waist = gaining ? 78 + rand() * 4 : (female ? 88 : 96) + rand() * 6;
        const recordedById = adminIds[m.trainerSlug ?? ""] ?? adminIds.manager!;
        const rows: Prisma.MemberProgressCreateManyInput[] = [];
        for (let w = 7; w >= 0; w--) {
          rows.push({
            memberId: m.id,
            recordedAt: istAt(w * 7, 7, 30),
            weightKg: new Prisma.Decimal(weight.toFixed(1)),
            bodyFatPct: new Prisma.Decimal(fat.toFixed(1)),
            waistCm: new Prisma.Decimal(waist.toFixed(1)),
            chestCm: new Prisma.Decimal((gaining ? 94 : 100) + (7 - w) * (gaining ? 0.4 : -0.3)).toDecimalPlaces(1),
            armsCm: new Prisma.Decimal((gaining ? 31 : 33) + (7 - w) * (gaining ? 0.2 : -0.05)).toDecimalPlaces(1),
            notes: w === 7 ? "Baseline assessment" : w === 0 ? (gaining ? "Strength up across all lifts — increase calories slightly" : "Great consistency, on track for goal") : w === 4 ? "Missed 2 sessions (travel), back on track" : null,
            recordedById,
          });
          const noise = (rand() - 0.5) * 0.4;
          weight += gaining ? 0.35 + noise : -(0.55 + noise);
          fat += gaining ? -0.1 : -0.45;
          waist += gaining ? 0.1 : -0.6;
        }
        await tx.memberProgress.createMany({ data: rows });
      }

      // ── 8. Website content ──
      for (const b of BLOG) {
        const authorId = b.author === "manager" ? staffIds.manager! : staffIds[b.author]!;
        const publishedAt = istAt(b.daysAgo, 9);
        await tx.blogPost.create({
          data: { title: b.title, slug: b.slug, excerpt: b.excerpt, content: b.content, coverImageUrl: b.cover, status: "PUBLISHED", publishedAt, tags: [...b.tags], seoDescription: b.excerpt, authorId, createdAt: addDays(publishedAt, -1), updatedAt: publishedAt },
        });
      }
      await tx.blogPost.create({
        data: { title: BLOG_DRAFT.title, slug: BLOG_DRAFT.slug, excerpt: BLOG_DRAFT.excerpt, content: BLOG_DRAFT.content, coverImageUrl: BLOG_DRAFT.cover, status: "DRAFT", tags: [...BLOG_DRAFT.tags], authorId: staffIds["sneha-kulkarni"]!, createdAt: istAt(3, 18), updatedAt: istAt(1, 21) },
      });
      await tx.galleryItem.createMany({ data: GALLERY.map((g) => ({ title: g.title, imageUrl: g.url, altText: g.alt, category: g.category, isPublished: true, sortOrder: g.sortOrder })) });
      for (const [i, t] of TESTIMONIALS.entries()) {
        const consentAt = istAt(20 + i * 5, 18);
        await tx.testimonial.create({
          data: { memberId: byIdx(t.idx).id, authorName: t.author, content: t.text, rating: t.rating, consentGiven: true, consentAt, consentSource: DEMO.consentSource, isApproved: true, approvedAt: addDays(consentAt, 1), isPublished: true, sortOrder: i + 1 },
        });
      }

      console.log(`✓ ${members.length} members · ${payments.length} payments · ${attendance.length} check-ins (30 days)`);
      console.log(`✓ ${leads.length} enquiries · ${trialRows.length} trial bookings · ${TEMPLATES.length} workout templates (${assigned.length} assigned) · progress for ${progressMembers.length} members`);
      console.log(`✓ ${BLOG.length} published posts + 1 draft · ${GALLERY.length} gallery photos · ${TESTIMONIALS.length} testimonials`);
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  // Public pages cache content for 5 min (unstable_cache); a running server picks the new data up
  // after that or on restart.
  console.log("\nDemo logins (local/staging only — never use these on a real deployment):");
  const rows = [
    ...(superAdmin ? [{ role: "SUPER_ADMIN", email: superAdmin.email, password: process.env.SEED_SUPER_ADMIN_PASSWORD ? `${process.env.SEED_SUPER_ADMIN_PASSWORD}  (from SEED_SUPER_ADMIN_PASSWORD)` : "(see SEED_SUPER_ADMIN_PASSWORD)" }] : []),
    ...DEMO_LOGINS.map((s) => ({ role: `${s.role}${s.role === Role.TRAINER ? ` (${s.fullName})` : ""}`, email: s.email, password: s.password })),
  ];
  for (const r of rows) console.log(`  ${r.role.padEnd(26)} ${r.email.padEnd(30)} ${r.password}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
