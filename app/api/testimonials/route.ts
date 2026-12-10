import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { testimonialCreateSchema, testimonialPublishError } from "@/lib/validators";

export const dynamic = "force-dynamic";

export const GET = handle(async (req) => {
  await requirePermission("content:read");
  const filter = req.nextUrl.searchParams.get("filter"); // pending | published | all
  const items = await prisma.testimonial.findMany({
    where: {
      deletedAt: null,
      ...(filter === "pending" ? { isApproved: false } : filter === "published" ? { isPublished: true } : {}),
    },
    orderBy: [{ isPublished: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
    include: { member: { select: { id: true, firstName: true, lastName: true, memberCode: true } } },
  });
  return json({ items, total: items.length });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, testimonialCreateSchema);
  const publishError = testimonialPublishError(data);
  if (publishError) throw new ApiError(422, publishError, { fieldErrors: { isPublished: [publishError] } });
  const now = new Date();
  const t = await prisma.$transaction(async (tx) => {
    const created = await tx.testimonial.create({
      data: { ...data, consentAt: data.consentGiven ? now : null, approvedAt: data.isApproved ? now : null },
    });
    await writeAudit(
      {
        actorId: user.id,
        action: "testimonial.create",
        entityType: "Testimonial",
        entityId: created.id,
        metadata: { consentGiven: created.consentGiven, isApproved: created.isApproved, isPublished: created.isPublished },
        req,
      },
      tx,
    );
    return created;
  });
  revalidatePublic("testimonials");
  return json(t, 201);
});
