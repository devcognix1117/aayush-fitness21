import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery } from "@/lib/api";
import { getSessionUser, hasPermission, requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { guardPublicForm } from "@/lib/spam";
import { enquiryAdminCreateSchema, enquiryListQuery, publicEnquirySchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

// GET /api/enquiries?status=&source=&q= (staff)
export const GET = handle(async (req) => {
  await requirePermission("enquiries:read");
  const { status, source, q, page, pageSize } = parseQuery(req, enquiryListQuery);
  const where: Prisma.EnquiryWhereInput = { deletedAt: null };
  if (status) where.status = status;
  if (source) where.source = source;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { email: { contains: q, mode: "insensitive" } }];
  const [items, total] = await Promise.all([
    prisma.enquiry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        assignedStaff: { select: { id: true, fullName: true } },
        enquiryNotes: { orderBy: { createdAt: "desc" }, take: 3, include: { author: { select: { staff: { select: { fullName: true } } } } } },
        followUps: { where: { completedAt: null }, orderBy: { dueAt: "asc" }, take: 1 },
      },
    }),
    prisma.enquiry.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

// POST /api/enquiries
//  - Public website form: rate-limited + honeypot + time-trap, no auth.
//  - Logged-in staff (enquiries:write): walk-in / phone leads, any source, can assign.
export const POST = handle(async (req) => {
  const user = await getSessionUser();

  if (user && hasPermission(user.role, "enquiries:write")) {
    const data = await parseBody(req, enquiryAdminCreateSchema);
    const enquiry = await prisma.$transaction(async (tx) => {
      const e = await tx.enquiry.create({ data });
      await writeAudit({ actorId: user.id, action: "enquiry.create", entityType: "Enquiry", entityId: e.id, metadata: { source: e.source }, req }, tx);
      return e;
    });
    return json(enquiry, 201);
  }

  const body = await parseBody(req, publicEnquirySchema);
  const guard = await guardPublicForm(req, body, "enquiry");
  const okResponse = json({ ok: true, message: "Thanks! Our team will call you shortly." }, 201);
  if (guard.spam) return okResponse;

  // De-duplicate double-submits from the same phone within 10 minutes.
  const recent = await prisma.enquiry.findFirst({
    where: { phone: body.phone, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
  });
  if (recent) return okResponse;

  await prisma.$transaction(async (tx) => {
    const e = await tx.enquiry.create({
      data: {
        name: body.name,
        phone: body.phone,
        email: body.email,
        message: body.message,
        interestedIn: body.interestedIn,
        source: "WEBSITE",
        ipHash: guard.ipHash,
        userAgent: guard.userAgent,
      },
    });
    await writeAudit({ action: "enquiry.create_public", entityType: "Enquiry", entityId: e.id, metadata: { source: "WEBSITE" } }, tx);
  });
  return okResponse;
});
