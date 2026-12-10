import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { testimonialPublishError, testimonialUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLive(id: string) {
  const t = await prisma.testimonial.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw new ApiError(404, "Testimonial not found");
  return t;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("content:read");
  return json(await getLive(params.id));
});

// PATCH also handles moderation: { isApproved: true } approves, { isPublished: true } publishes.
// Withdrawing consent or approval automatically unpublishes.
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, testimonialUpdateSchema);
  const before = await getLive(params.id);
  const now = new Date();

  const next = {
    consentGiven: data.consentGiven ?? before.consentGiven,
    isApproved: data.isApproved ?? before.isApproved,
    isPublished: data.isPublished ?? before.isPublished,
  };
  // Only block an explicit publish; implicit loss of consent/approval just unpublishes.
  if (data.isPublished === true) {
    const err = testimonialPublishError(next);
    if (err) throw new ApiError(422, err, { fieldErrors: { isPublished: [err] } });
  }
  if (!next.consentGiven || !next.isApproved) next.isPublished = false;

  const t = await prisma.$transaction(async (tx) => {
    const updated = await tx.testimonial.update({
      where: { id: params.id },
      data: {
        ...data,
        isPublished: next.isPublished,
        ...(data.consentGiven === true && !before.consentGiven ? { consentAt: now } : {}),
        ...(data.consentGiven === false ? { consentAt: null } : {}),
        ...(data.isApproved === true && !before.isApproved ? { approvedAt: now } : {}),
        ...(data.isApproved === false ? { approvedAt: null } : {}),
      },
    });
    const action =
      data.isApproved === true && !before.isApproved
        ? "testimonial.approve"
        : updated.isPublished !== before.isPublished
          ? updated.isPublished
            ? "testimonial.publish"
            : "testimonial.unpublish"
          : "testimonial.update";
    await writeAudit(
      {
        actorId: user.id,
        action,
        entityType: "Testimonial",
        entityId: params.id,
        metadata: { changed: Object.keys(data), consentGiven: updated.consentGiven, isApproved: updated.isApproved, isPublished: updated.isPublished },
        req,
      },
      tx,
    );
    return updated;
  });
  revalidatePublic("testimonials");
  return json(t);
});

export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  await getLive(params.id);
  await prisma.$transaction(async (tx) => {
    await tx.testimonial.update({ where: { id: params.id }, data: { deletedAt: new Date(), isPublished: false } });
    await writeAudit({ actorId: user.id, action: "testimonial.delete", entityType: "Testimonial", entityId: params.id, req }, tx);
  });
  revalidatePublic("testimonials");
  return json({ ok: true });
});
