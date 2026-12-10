import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Never return password hashes. */
export const staffSelect = {
  id: true,
  fullName: true,
  phone: true,
  email: true,
  role: true,
  designation: true,
  isActive: true,
  joinedAt: true,
  createdAt: true,
  updatedAt: true,
  adminUser: { select: { id: true, email: true, isActive: true, lastLoginAt: true, lockedUntil: true } },
  trainer: { select: { id: true, slug: true } },
} satisfies Prisma.StaffSelect;


/** Staff profile id for a logged-in admin user (AdminUser.id → Staff.id). */
export async function staffIdForUser(adminUserId: string): Promise<string | null> {
  const u = await prisma.adminUser.findUnique({ where: { id: adminUserId }, select: { staffId: true } });
  return u?.staffId ?? null;
}

/** Trainer profile linked to a logged-in admin user, if any. */
export async function trainerIdForUser(adminUserId: string): Promise<string | null> {
  const u = await prisma.adminUser.findUnique({
    where: { id: adminUserId },
    select: { staff: { select: { trainer: { select: { id: true, deletedAt: true } } } } },
  });
  const t = u?.staff.trainer;
  return t && !t.deletedAt ? t.id : null;
}
