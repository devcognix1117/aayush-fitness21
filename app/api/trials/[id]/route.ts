import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, ApiError } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { trialUpdateSchema } from "@/lib/validators";
import { buildWhatsAppLink, trialConfirmationMessage } from "@/lib/whatsapp";

type Ctx = { params: { id: string } };

const LEAD_STATUS_FOR_TRIAL = { ATTENDED: "VISITED", CONFIRMED: "TRIAL_BOOKED" } as const;

// PATCH /api/trials/:id { status?, trainerId?, preferredDate?, preferredSlot?, notes? }
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("trials:write");
  const data = await parseBody(req, trialUpdateSchema);
  const before = await prisma.trialBooking.findUnique({ where: { id: params.id } });
  if (!before) throw new ApiError(404, "Trial booking not found");

  const trial = await prisma.$transaction(async (tx) => {
    const updated = await tx.trialBooking.update({ where: { id: params.id }, data });
    // Keep the lead pipeline in sync with the trial outcome.
    if (data.status && updated.enquiryId && data.status in LEAD_STATUS_FOR_TRIAL) {
      await tx.enquiry.update({
        where: { id: updated.enquiryId },
        data: { status: LEAD_STATUS_FOR_TRIAL[data.status as keyof typeof LEAD_STATUS_FOR_TRIAL] },
      });
    }
    if (data.status === "CONFIRMED" && before.status !== "CONFIRMED") {
      await tx.notification.create({
        data: {
          type: "TRIAL_CONFIRMATION",
          channel: "WHATSAPP",
          title: "Trial confirmation",
          body: trialConfirmationMessage({ name: updated.name, date: updated.preferredDate, slot: updated.preferredSlot }),
          link: buildWhatsAppLink(
            updated.phone,
            trialConfirmationMessage({ name: updated.name, date: updated.preferredDate, slot: updated.preferredSlot }),
          ),
          dedupeKey: `trial-confirm:${updated.id}`,
        },
      });
    }
    await writeAudit(
      { actorId: user.id, action: "trial.update", entityType: "TrialBooking", entityId: params.id, metadata: { from: before.status, changes: { ...data, preferredDate: data.preferredDate?.toISOString() } }, req },
      tx,
    );
    return updated;
  });
  return json(trial);
});
