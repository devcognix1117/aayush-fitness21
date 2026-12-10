import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { staffUpdateSchema } from "@/lib/validators";
import { staffSelect } from "@/lib/staff";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLiveStaff(id: string) {
  const staff = await prisma.staff.findFirst({ where: { id, deletedAt: null }, include: { adminUser: true } });
  if (!staff) throw new ApiError(404, "Staff member not found");
  return staff;
}

/** Refuse changes that would leave the gym without an active super admin. */
async function assertNotLastSuperAdmin(staffId: string) {
  const others = await prisma.staff.count({
    where: { id: { not: staffId }, role: "SUPER_ADMIN", isActive: true, deletedAt: null, adminUser: { is: { isActive: true, deletedAt: null } } },
  });
  if (others === 0) throw new ApiError(422, "At least one active super admin with a login is required");
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("staff:manage");
  const staff = await prisma.staff.findFirst({ where: { id: params.id, deletedAt: null }, select: staffSelect });
  if (!staff) throw new ApiError(404, "Staff member not found");
  return json(staff);
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("staff:manage");
  const { login, ...data } = await parseBody(req, staffUpdateSchema);
  const before = await getLiveStaff(params.id);
  const isSelf = before.adminUser?.id === user.id;

  const losesSuperAdmin =
    before.role === "SUPER_ADMIN" &&
    ((data.role !== undefined && data.role !== "SUPER_ADMIN") || data.isActive === false || login?.isActive === false);
  if (isSelf && losesSuperAdmin) throw new ApiError(422, "You can't demote or deactivate your own account");
  if (isSelf && (data.isActive === false || login?.isActive === false)) throw new ApiError(422, "You can't deactivate your own account");
  if (losesSuperAdmin) await assertNotLastSuperAdmin(before.id);

  const passwordHash = login?.password ? await hashPassword(login.password) : undefined;
  if (login && !before.adminUser && !passwordHash) {
    throw new ApiError(422, "A password is required to create a login", { fieldErrors: { "login.password": ["Required"] } });
  }
  const loginEmail = login?.email ?? (before.adminUser ? undefined : (data.email ?? before.email ?? undefined));
  if (login && !before.adminUser && !loginEmail) throw new ApiError(422, "Login email is required");

  const staff = await prisma.$transaction(async (tx) => {
    const now = new Date();
    if (login) {
      if (before.adminUser) {
        const loginData: Prisma.AdminUserUpdateInput = {};
        if (login.email) loginData.email = login.email;
        if (login.isActive !== undefined) loginData.isActive = login.isActive;
        if (login.unlock) Object.assign(loginData, { failedLoginCount: 0, lockedUntil: null });
        if (passwordHash) Object.assign(loginData, { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null });
        await tx.adminUser.update({ where: { id: before.adminUser.id }, data: loginData });
        if (passwordHash) {
          // Any outstanding reset links are now stale.
          await tx.passwordResetToken.updateMany({ where: { adminUserId: before.adminUser.id, usedAt: null }, data: { usedAt: now } });
        }
      } else {
        await tx.adminUser.create({
          data: { email: loginEmail!, passwordHash: passwordHash!, passwordChangedAt: now, isActive: login.isActive ?? true, staffId: before.id },
        });
      }
    }
    if (data.isActive === false && before.adminUser) {
      await tx.adminUser.update({ where: { id: before.adminUser.id }, data: { isActive: false } });
    }
    const updated = await tx.staff.update({ where: { id: params.id }, data, select: staffSelect });

    const changed = Object.keys(data).filter(
      (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((updated as Record<string, unknown>)[k]),
    );
    await writeAudit(
      {
        actorId: user.id,
        action: "staff.update",
        entityType: "Staff",
        entityId: params.id,
        // Never log password material — only what kind of login change happened.
        metadata: {
          changed,
          ...(data.role && data.role !== before.role ? { roleFrom: before.role, roleTo: data.role } : {}),
          ...(login
            ? { login: { created: !before.adminUser, passwordSet: !!passwordHash, emailChanged: !!login.email, isActive: login.isActive ?? null, unlocked: !!login.unlock } }
            : {}),
        },
        req,
      },
      tx,
    );
    return updated;
  });
  return json(staff);
});

// Archive (soft delete): staff disappears from lists and can no longer log in. History stays intact.
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("staff:manage");
  const before = await getLiveStaff(params.id);
  if (before.adminUser?.id === user.id) throw new ApiError(422, "You can't archive your own account");
  if (before.role === "SUPER_ADMIN") await assertNotLastSuperAdmin(before.id);

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.staff.update({ where: { id: params.id }, data: { deletedAt: now, isActive: false } });
    if (before.adminUser) {
      await tx.adminUser.update({ where: { id: before.adminUser.id }, data: { deletedAt: now, isActive: false } });
      await tx.passwordResetToken.updateMany({ where: { adminUserId: before.adminUser.id, usedAt: null }, data: { usedAt: now } });
    }
    // Unassign open leads / follow-ups so nothing is stuck with a person who left.
    await tx.enquiry.updateMany({ where: { assignedStaffId: params.id }, data: { assignedStaffId: null } });
    await tx.followUp.updateMany({ where: { assignedStaffId: params.id, completedAt: null }, data: { assignedStaffId: null } });
    await writeAudit({ actorId: user.id, action: "staff.delete", entityType: "Staff", entityId: params.id, metadata: { role: before.role }, req }, tx);
  });
  return json({ ok: true });
});
