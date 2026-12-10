import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { staffCreateSchema, staffListQuery } from "@/lib/validators";
import { staffSelect } from "@/lib/staff";

export const dynamic = "force-dynamic";

// GET /api/staff?q=&role=&includeInactive=1
export const GET = handle(async (req) => {
  await requirePermission("staff:manage");
  const { q, role, includeInactive, page, pageSize } = parseQuery(req, staffListQuery);
  const where: Prisma.StaffWhereInput = { deletedAt: null };
  if (includeInactive !== "1") where.isActive = true;
  if (role) where.role = role;
  if (q) where.OR = [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }];
  const [items, total] = await Promise.all([
    prisma.staff.findMany({ where, orderBy: [{ isActive: "desc" }, { fullName: "asc" }], skip: (page - 1) * pageSize, take: pageSize, select: staffSelect }),
    prisma.staff.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

// POST /api/staff — optional `login` creates an admin-panel account in the same transaction.
export const POST = handle(async (req) => {
  const user = await requirePermission("staff:manage");
  const { login, ...data } = await parseBody(req, staffCreateSchema);
  const loginEmail = login ? (login.email ?? data.email ?? undefined) : undefined;
  if (login && !loginEmail) throw new ApiError(422, "Login email is required", { fieldErrors: { "login.email": ["Required"] } });
  const passwordHash = login ? await hashPassword(login.password) : undefined;

  const staff = await prisma.$transaction(async (tx) => {
    const created = await tx.staff.create({
      data: {
        ...data,
        adminUser: login && loginEmail ? { create: { email: loginEmail, passwordHash: passwordHash!, passwordChangedAt: new Date() } } : undefined,
      },
      select: staffSelect,
    });
    await writeAudit(
      { actorId: user.id, action: "staff.create", entityType: "Staff", entityId: created.id, metadata: { role: created.role, hasLogin: !!login }, req },
      tx,
    );
    return created;
  });
  return json(staff, 201);
});
