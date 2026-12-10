import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { enquiryUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("enquiries:read");
  const enquiry = await prisma.enquiry.findFirst({
    where: { id: params.id, deletedAt: null },
    include: {
      assignedStaff: { select: { id: true, fullName: true } },
      enquiryNotes: { orderBy: { createdAt: "desc" }, include: { author: { select: { staff: { select: { fullName: true } } } } } },
      followUps: { orderBy: { dueAt: "asc" } },
      trialBookings: { orderBy: { preferredDate: "desc" } },
    },
  });
  if (!enquiry) throw new ApiError(404, "Enquiry not found");
  return json(enquiry);
});

// PATCH /api/enquiries/:id { status?, assignedStaffId?, notes?, convertedMemberId? }
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("enquiries:write");
  const data = await parseBody(req, enquiryUpdateSchema);
  if (data.assignedStaffId !== undefined) await requirePermission("enquiries:assign");

  const before = await prisma.enquiry.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!before) throw new ApiError(404, "Enquiry not found");

  const enquiry = await prisma.$transaction(async (tx) => {
    const updated = await tx.enquiry.update({ where: { id: params.id }, data });
    if (data.status && data.status !== before.status) {
      await writeAudit(
        { actorId: user.id, action: "enquiry.status_change", entityType: "Enquiry", entityId: params.id, metadata: { from: before.status, to: data.status }, req },
        tx,
      );
      await tx.enquiryNote.create({
        data: { enquiryId: params.id, authorId: user.id, body: `Status changed: ${before.status} → ${data.status}` },
      });
    }
    if (data.assignedStaffId !== undefined && data.assignedStaffId !== before.assignedStaffId) {
      await writeAudit(
        { actorId: user.id, action: "enquiry.assign", entityType: "Enquiry", entityId: params.id, metadata: { from: before.assignedStaffId, to: data.assignedStaffId }, req },
        tx,
      );
      if (data.assignedStaffId) {
        await tx.notification.create({
          data: {
            type: "ENQUIRY_ASSIGNED",
            channel: "IN_APP",
            staffId: data.assignedStaffId,
            title: "New lead assigned",
            body: `${updated.name} (${updated.phone}) has been assigned to you.`,
            link: `/admin/enquiries?q=${updated.phone}`,
          },
        });
      }
    }
    if (data.notes !== undefined || data.convertedMemberId) {
      await writeAudit({ actorId: user.id, action: "enquiry.update", entityType: "Enquiry", entityId: params.id, metadata: { fields: Object.keys(data) }, req }, tx);
    }
    return updated;
  });
  return json(enquiry);
});

export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("enquiries:assign"); // managers+ only
  await prisma.$transaction(async (tx) => {
    await tx.enquiry.update({ where: { id: params.id }, data: { deletedAt: new Date() } });
    await writeAudit({ actorId: user.id, action: "enquiry.delete", entityType: "Enquiry", entityId: params.id, req }, tx);
  });
  return json({ ok: true });
});
