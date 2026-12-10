/* eslint-disable no-console */
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Prices in PAISE (₹1 = 100 paise). ⚠️ Owner must confirm before publishing online.
const PLANS = [
  {
    slug: "monthly",
    name: "Monthly",
    pricePaise: 1_500_00,
    durationDays: 30,
    sortOrder: 1,
    isPersonalTraining: false,
    description: "Full gym access for 30 days.",
    features: ["Full gym floor access", "Cardio & strength zones", "Locker access", "Free fitness assessment"],
  },
  {
    slug: "quarterly",
    name: "Quarterly",
    pricePaise: 4_000_00,
    durationDays: 90,
    sortOrder: 2,
    isPersonalTraining: false,
    description: "3 months — save ₹500 vs monthly.",
    features: ["Everything in Monthly", "Monthly progress check-in", "Diet guidance session"],
  },
  {
    slug: "half-yearly",
    name: "Half-Yearly",
    pricePaise: 7_500_00,
    durationDays: 180,
    sortOrder: 3,
    isPersonalTraining: false,
    description: "6 months — save ₹1,500 vs monthly.",
    features: ["Everything in Quarterly", "Customised workout plan", "1 membership freeze (up to 15 days)"],
  },
  {
    slug: "annual",
    name: "Annual",
    pricePaise: 13_000_00,
    durationDays: 365,
    sortOrder: 4,
    isPersonalTraining: false,
    description: "12 months — best value, save ₹5,000 vs monthly.",
    features: ["Everything in Half-Yearly", "Quarterly body composition analysis", "2 membership freezes"],
  },
  {
    slug: "personal-training",
    name: "Personal Training",
    pricePaise: 5_000_00,
    durationDays: 30,
    sortOrder: 5,
    isPersonalTraining: true,
    description: "1-on-1 coaching with a certified trainer for 30 days.",
    features: ["Dedicated personal trainer", "Custom workout & diet plan", "Weekly progress tracking", "Flexible session timings"],
  },
];

const TRAINERS = [
  {
    fullName: "Rahul Patil",
    slug: "rahul-patil",
    phone: "9000000001",
    specializations: ["Strength & Conditioning", "Powerlifting"],
    certifications: ["ACE Certified Personal Trainer"],
    experienceYears: 8,
    bio: "Head trainer focused on strength, form and progressive overload.",
    isFeatured: true,
  },
  {
    fullName: "Sneha Kulkarni",
    slug: "sneha-kulkarni",
    phone: "9000000002",
    specializations: ["Weight Loss", "Functional Training", "Women's Fitness"],
    certifications: ["K11 Certified Fitness Trainer"],
    experienceYears: 6,
    bio: "Helps members build sustainable habits for fat loss and mobility.",
    isFeatured: true,
  },
  {
    fullName: "Vikram Desai",
    slug: "vikram-desai",
    phone: "9000000003",
    specializations: ["Bodybuilding", "Sports Nutrition"],
    certifications: ["ISSA Certified Nutritionist"],
    experienceYears: 5,
    bio: "Hypertrophy programming and nutrition coaching.",
    isFeatured: false,
  },
];

async function seedSuperAdmin() {
  const email = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const name = process.env.SEED_SUPER_ADMIN_NAME ?? "Super Admin";
  if (!email || !password) {
    console.warn("⚠️  SEED_SUPER_ADMIN_EMAIL / SEED_SUPER_ADMIN_PASSWORD not set — skipping super admin.");
    return;
  }
  if (password.length < 12) throw new Error("SEED_SUPER_ADMIN_PASSWORD must be at least 12 characters.");

  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`✓ Super admin ${email} already exists (password not changed).`);
    return;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.staff.create({
    data: {
      fullName: name,
      email,
      role: Role.SUPER_ADMIN,
      designation: "Owner",
      adminUser: { create: { email, passwordHash } },
    },
  });
  console.log(`✓ Super admin created: ${email}`);
}

async function main() {
  for (const plan of PLANS) {
    await prisma.membershipPlan.upsert({
      where: { slug: plan.slug },
      update: {}, // never overwrite prices an admin may have changed
      create: plan,
    });
  }
  console.log(`✓ ${PLANS.length} membership plans`);

  for (const t of TRAINERS) {
    const { phone, ...trainer } = t;
    const staff = await prisma.staff.upsert({
      where: { phone },
      update: {},
      create: { fullName: t.fullName, phone, role: Role.TRAINER, designation: "Trainer" },
    });
    await prisma.trainer.upsert({
      where: { slug: t.slug },
      update: {},
      create: { ...trainer, staffId: staff.id },
    });
  }
  console.log(`✓ ${TRAINERS.length} trainers`);

  await seedSuperAdmin();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
