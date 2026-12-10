import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { dataScopeFor, trainerIdForUser } from "@/lib/staff";
import { effectiveTrainerId, isTrainerScope, workoutScopeWhere } from "@/lib/scope";
import { workoutCreateSchema, workoutListQuery } from "@/lib/validators";
import { assertLiveMember, assertLiveTrainer, exerciseRows } from "@/lib/services/workouts";

export const dynamic = "force-dynamic";

// GET /api/workouts?memberId=&trainerId=&template=1&q=
export const GET = handle(async (req) => {
  const user = await requirePermission("workouts:read");
  const scope = await dataScopeFor(user);
  const { memberId, trainerId, template, q, page, pageSize } = parseQuery(req, workoutListQuery);
  const where: Prisma.WorkoutPlanWhereInput = { deletedAt: null, AND: [workoutScopeWhere(scope)] };
  if (memberId) where.memberId = memberId;
  if (trainerId) where.trainerId = trainerId;
  if (template) where.isTemplate = template === "1";
  if (q) where.title = { contains: q, mode: "insensitive" };
  const [items, total] = await Promise.all([
    prisma.workoutPlan.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        member: { select: { id: true, firstName: true, lastName: true, memberCode: true } },
        trainer: { select: { id: true, fullName: true } },
        _count: { select: { exercises: true } },
      },
    }),
    prisma.workoutPlan.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("workouts:write");
  const { exercises, ...data } = await parseBody(req, workoutCreateSchema);
  const scope = await dataScopeFor(user);
  // Trainers always author as themselves; other roles default to their own trainer profile (if any).
  const trainerId = isTrainerScope(scope)
    ? effectiveTrainerId(scope, data.trainerId) ?? null
    : data.trainerId !== undefined ? data.trainerId : await trainerIdForUser(user.id);

  const plan = await prisma.$transaction(async (tx) => {
    if (!data.isTemplate) await assertLiveMember(tx, data.memberId, scope);
    await assertLiveTrainer(tx, trainerId);
    const created = await tx.workoutPlan.create({ data: { ...data, memberId: data.isTemplate ? null : data.memberId, trainerId } });
    if (exercises.length) await tx.workoutExercise.createMany({ data: exerciseRows(created.id, exercises) });
    await writeAudit(
      {
        actorId: user.id,
        action: "workout.create",
        entityType: "WorkoutPlan",
        entityId: created.id,
        metadata: { memberId: created.memberId, isTemplate: created.isTemplate, exercises: exercises.length },
        req,
      },
      tx,
    );
    return created;
  });
  return json(plan, 201);
});
