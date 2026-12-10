import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { workoutAssignSchema } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { effectiveTrainerId, isTrainerScope, workoutScopeWhere } from "@/lib/scope";
import { assertLiveMember, assertLiveTrainer, decimalToNumber, exerciseRows } from "@/lib/services/workouts";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

// POST /api/workouts/:id/assign { memberId } — copies a plan (usually a template) to a member.
export const POST = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("workouts:write");
  const body = await parseBody(req, workoutAssignSchema);
  const scope = await dataScopeFor(user);
  const source = await prisma.workoutPlan.findFirst({
    where: { id: params.id, deletedAt: null, AND: [workoutScopeWhere(scope)] },
    include: { exercises: { orderBy: { sortOrder: "asc" } } },
  });
  if (!source) throw new ApiError(404, "Workout plan not found");

  const plan = await prisma.$transaction(async (tx) => {
    await assertLiveMember(tx, body.memberId, scope);
    const trainerId = isTrainerScope(scope)
      ? effectiveTrainerId(scope, body.trainerId) ?? null
      : body.trainerId !== undefined ? body.trainerId : source.trainerId;
    await assertLiveTrainer(tx, trainerId);
    const created = await tx.workoutPlan.create({
      data: {
        title: source.title,
        goal: source.goal,
        notes: source.notes,
        isTemplate: false,
        memberId: body.memberId,
        trainerId,
        startDate: body.startDate ?? new Date(),
        endDate: body.endDate ?? null,
      },
    });
    if (source.exercises.length) {
      await tx.workoutExercise.createMany({
        data: exerciseRows(
          created.id,
          source.exercises.map((e) => ({ ...e, weightKg: decimalToNumber(e.weightKg) })),
        ),
      });
    }
    await writeAudit(
      { actorId: user.id, action: "workout.assign", entityType: "WorkoutPlan", entityId: created.id, metadata: { fromPlanId: source.id, memberId: body.memberId }, req },
      tx,
    );
    return created;
  });
  return json(plan, 201);
});
