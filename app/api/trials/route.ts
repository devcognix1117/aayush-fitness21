import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { guardPublicForm } from "@/lib/spam";
import { publicTrialSchema, trialListQuery } from "@/lib/validators";
import { startOfDayIST } from "@/lib/dates";

export const dynamic = "force-dynamic";


// GET /api/trials?status=&from= (staff)
export const GET = handle(async (req) => {
  await requirePermission("trials:read");
  const { status, from, page, pageSize } = parseQuery(req, trialListQuery);
  const where: Prisma.TrialBookingWhereInput = {};
  if (status) where.status = status;
  if (from) where.preferredDate = { gte: startOfDayIST(from) };
  const [items, total] = await Promise.all([
    prisma.trialBooking.findMany({
      where,
      orderBy: [{ preferredDate: "asc" }, { createdAt: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { trainer: { select: { id: true, fullName: true } }, enquiry: { select: { id: true, status: true } } },
    }),
    prisma.trialBooking.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

// POST /api/trials — PUBLIC free-trial booking. Creates/updates an Enquiry (TRIAL_BOOKED) + TrialBooking.
export const POST = handle(async (req) => {
  const body = await parseBody(req, publicTrialSchema);
  const guard = await guardPublicForm(req, body, "trial");
  const okResponse = json({ ok: true, message: "Trial requested! We'll confirm your slot on WhatsApp." }, 201);
  if (guard.spam) return okResponse;

  const dup = await prisma.trialBooking.findFirst({
    where: { phone: body.phone, status: { in: ["REQUESTED", "CONFIRMED"] }, preferredDate: { gte: startOfDayIST() } },
  });
  if (dup) return okResponse;

  await prisma.$transaction(async (tx) => {
    // Re-use an open enquiry from the same phone if there is one.
    const existing = await tx.enquiry.findFirst({
      where: { phone: body.phone, deletedAt: null, status: { notIn: ["CONVERTED", "NOT_INTERESTED"] } },
      orderBy: { createdAt: "desc" },
    });
    const enquiry = existing
      ? await tx.enquiry.update({ where: { id: existing.id }, data: { status: "TRIAL_BOOKED" } })
      : await tx.enquiry.create({
          data: {
            name: body.name,
            phone: body.phone,
            email: body.email,
            message: body.message,
            interestedIn: "Free trial",
            source: "WEBSITE",
            status: "TRIAL_BOOKED",
            ipHash: guard.ipHash,
            userAgent: guard.userAgent,
          },
        });
    const trial = await tx.trialBooking.create({
      data: {
        enquiryId: enquiry.id,
        name: body.name,
        phone: body.phone,
        email: body.email,
        preferredDate: body.preferredDate,
        preferredSlot: body.preferredSlot,
        notes: body.message,
      },
    });
    await writeAudit({ action: "trial.create_public", entityType: "TrialBooking", entityId: trial.id, metadata: { enquiryId: enquiry.id } }, tx);
  });
  return okResponse;
});
