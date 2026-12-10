import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { workoutUpdateSchema } from "@/lib/validators";
import { dataScopeFor } from "@/lib/staff";
import { canEditWorkout, effectiveTrainerId, workoutScopeWhere, type DataScope } from "@/lib/scope";
import { assertLiveMember, assertLiveTrainer, exerciseRows } from "@/lib/services/workouts";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

/** Live plan visible in `scope`, which the user may also edit (403 for e.g. another trainer's template). */
async function getEditablePlan(id: string, scope: DataScope) {
  const plan = await prisma.workoutPlan.findFirst({
    where: { id, deletedAt: null, AND: [workoutScopeWhere(scope)] },
    include: { member: { select: { assignedTrainerId: true } } },
  });
  if (!plan) throw new ApiError(404, "Workout plan not found");
  if (!canEditWorkout(scope, plan)) throw new ApiError(403, "You can only edit templates you created");
  return plan;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  const user = await requirePermission("workouts:read");
  const scope = await dataScopeFor(user);
  const plan = await prisma.workoutPlan.findFirst({
    where: { id: params.id, deletedAt: null, AND: [workoutScopeWhere(scope)] },
    include: {
      exercises: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      member: { select: { id: true, firstName: true, lastName: true, memberCode: true } },
      trainer: { select: { id: true, fullName: true } },
    },
  });
  if (!plan) throw new ApiError(404, "Workout plan not found");
  return json(plan);
});

// PATCH: plan fields and/or `exercises` (full replacement of the exercise list, in one transaction).
export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("workouts:write");
  const { exercises, ...data } = await parseBody(req, workoutUpdateSchema);
  const scope = await dataScopeFor(user);
  const before = await getEditablePlan(params.id, scope);
  // Trainers cannot hand a plan to another trainer.
  if (data.trainerId !== undefined) data.trainerId = effectiveTrainerId(scope, data.trainerId) ?? null;

  const isTemplate = data.isTemplate ?? before.isTemplate;
  const memberId = isTemplate ? null : data.memberId !== undefined ? data.memberId : before.memberId;
  if (!isTemplate && !memberId) {
    throw new ApiError(422, "Assign the plan to a member or mark it as a template", { fieldErrors: { memberId: ["Required"] } });
  }
  const startDate = data.startDate !== undefined ? data.startDate : before.startDate;
  const endDate = data.endDate !== undefined ? data.endDate : before.endDate;
  if (startDate && endDate && endDate < startDate) throw new ApiError(422, "End date must be after start date");

  const plan = await prisma.$transaction(async (tx) => {
    await assertLiveMember(tx, memberId, scope);
    await assertLiveTrainer(tx, data.trainerId);
    const updated = await tx.workoutPlan.update({ where: { id: params.id }, data: { ...data, memberId } });
    if (exercises) {
      await tx.workoutExercise.deleteMany({ where: { workoutPlanId: params.id } });
      if (exercises.length) await tx.workoutExercise.createMany({ data: exerciseRows(params.id, exercises) });
    }
    await writeAudit(
      {
        actorId: user.id,
        action: memberId !== before.memberId ? "workout.assign" : "workout.update",
        entityType: "WorkoutPlan",
        entityId: params.id,
        metadata: { changed: Object.keys(data), exercises: exercises?.length ?? null, memberFrom: before.memberId, memberTo: memberId },
        req,
      },
      tx,
    );
    return updated;
  });
  return json(plan);
});

export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("workouts:write");
  await getEditablePlan(params.id, await dataScopeFor(user));
  await prisma.$transaction(async (tx) => {
    await tx.workoutPlan.update({ where: { id: params.id }, data: { deletedAt: new Date() } });
    await writeAudit({ actorId: user.id, action: "workout.delete", entityType: "WorkoutPlan", entityId: params.id, req }, tx);
  });
  return json({ ok: true });
});
