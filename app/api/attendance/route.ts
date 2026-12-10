import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery, ApiError } from "@/lib/api";
import { requirePermission, hasPermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { attendanceListQuery, checkInSchema } from "@/lib/validators";
import { resolveMember } from "@/lib/services/members";
import { currentSubscriptionWhere } from "@/lib/services/subscriptions";
import { endOfDayIST, startOfDayIST } from "@/lib/dates";

export const dynamic = "force-dynamic";

// GET /api/attendance?date=2026-12-10&memberId=
export const GET = handle(async (req) => {
  await requirePermission("attendance:read");
  const { date, memberId, page, pageSize } = parseQuery(req, attendanceListQuery);
  const where: Prisma.AttendanceWhereInput = {};
  if (memberId) where.memberId = memberId;
  if (date || !memberId) {
    const d = date ?? new Date();
    where.checkInAt = { gte: startOfDayIST(d), lte: endOfDayIST(d) };
  }
  const [items, total] = await Promise.all([
    prisma.attendance.findMany({
      where,
      orderBy: { checkInAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { member: { select: { id: true, memberCode: true, firstName: true, lastName: true } } },
    }),
    prisma.attendance.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

// POST /api/attendance { memberId? | lookup?, method?, force? } — front-desk check-in
export const POST = handle(async (req) => {
  const user = await requirePermission("attendance:write");
  const body = await parseBody(req, checkInSchema);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const member = await resolveMember(tx, { memberId: body.memberId, lookup: body.lookup });

    const active = await tx.memberSubscription.findFirst({
      where: { memberId: member.id, ...currentSubscriptionWhere(now) },
      include: { plan: { select: { name: true } } },
    });
    if (!active) {
      const canOverride = hasPermission(user.role, "subscriptions:suspend");
      if (!body.force || !canOverride) {
        throw new ApiError(409, "No active membership — renew before check-in", { memberId: member.id, canOverride });
      }
    }

    const open = await tx.attendance.findFirst({
      where: { memberId: member.id, checkOutAt: null, checkInAt: { gte: startOfDayIST(now) } },
    });
    if (open) throw new ApiError(409, "Member is already checked in today", { attendanceId: open.id });

    const attendance = await tx.attendance.create({
      data: { memberId: member.id, method: body.method, checkInAt: now, recordedById: user.id },
    });
    await writeAudit(
      {
        actorId: user.id,
        action: active ? "attendance.check_in" : "attendance.check_in_override",
        entityType: "Attendance",
        entityId: attendance.id,
        metadata: { memberId: member.id, method: body.method },
        req,
      },
      tx,
    );
    return {
      attendance,
      member: { id: member.id, memberCode: member.memberCode, name: `${member.firstName} ${member.lastName ?? ""}`.trim() },
      subscription: active ? { plan: active.plan.name, endDate: active.endDate } : null,
    };
  });

  return json(result, 201);
});
