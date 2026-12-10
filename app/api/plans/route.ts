import { prisma } from "@/lib/prisma";
import { handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { planCreateSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

// GET /api/plans          → public: active plans for the website pricing table
// GET /api/plans?all=1    → admin: includes inactive plans (plans:read)
export const GET = handle(async (req) => {
  const all = req.nextUrl.searchParams.get("all") === "1";
  if (all) await requirePermission("plans:read");
  const plans = await prisma.membershipPlan.findMany({
    where: all ? { deletedAt: null } : { deletedAt: null, isActive: true },
    orderBy: [{ sortOrder: "asc" }, { pricePaise: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      pricePaise: true,
      durationDays: true,
      features: true,
      isPersonalTraining: true,
      isActive: true,
      sortOrder: true,
    },
  });
  return json({ items: plans });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("plans:write");
  const data = await parseBody(req, planCreateSchema);
  const plan = await prisma.$transaction(async (tx) => {
    const created = await tx.membershipPlan.create({ data });
    await writeAudit(
      { actorId: user.id, action: "plan.create", entityType: "MembershipPlan", entityId: created.id, metadata: { ...data }, req },
      tx,
    );
    return created;
  });
  revalidatePublic("plans");
  return json(plan, 201);
});
