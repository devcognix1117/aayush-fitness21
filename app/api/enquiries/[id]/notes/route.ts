import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { enquiryNoteSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };

// POST /api/enquiries/:id/notes { body, followUpAt? }
// Adds a timeline note; optionally schedules a follow-up. Moves NEW leads to CONTACTED.
export const POST = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("enquiries:write");
  const { body, followUpAt } = await parseBody(req, enquiryNoteSchema);

  const result = await prisma.$transaction(async (tx) => {
    const enquiry = await tx.enquiry.findFirst({ where: { id: params.id, deletedAt: null } });
    if (!enquiry) throw new ApiError(404, "Enquiry not found");

    const note = await tx.enquiryNote.create({ data: { enquiryId: enquiry.id, authorId: user.id, body } });

    let followUp = null;
    if (followUpAt) {
      // Close any open follow-up and schedule the next one.
      await tx.followUp.updateMany({
        where: { enquiryId: enquiry.id, completedAt: null },
        data: { completedAt: new Date(), outcome: body.slice(0, 200) },
      });
      followUp = await tx.followUp.create({
        data: { enquiryId: enquiry.id, dueAt: followUpAt, assignedStaffId: enquiry.assignedStaffId },
      });
    }
    if (enquiry.status === "NEW") {
      await tx.enquiry.update({ where: { id: enquiry.id }, data: { status: "CONTACTED" } });
    }
    await writeAudit(
      { actorId: user.id, action: "enquiry.note_add", entityType: "Enquiry", entityId: enquiry.id, metadata: { noteId: note.id, followUpAt: followUpAt?.toISOString() ?? null }, req },
      tx,
    );
    return { note, followUp };
  });

  return json(result, 201);
});
