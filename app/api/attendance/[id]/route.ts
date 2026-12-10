import { prisma } from "@/lib/prisma";
import { handle, json, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";

type Ctx = { params: { id: string } };

// PATCH /api/attendance/:id — check out
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("attendance:write");
  const row = await prisma.attendance.findUnique({ where: { id: params.id } });
  if (!row) throw new ApiError(404, "Attendance record not found");
  if (row.checkOutAt) throw new ApiError(409, "Already checked out");
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.attendance.update({ where: { id: params.id }, data: { checkOutAt: new Date() } });
    await writeAudit({ actorId: user.id, action: "attendance.check_out", entityType: "Attendance", entityId: params.id, req }, tx);
    return u;
  });
  return json(updated);
});
