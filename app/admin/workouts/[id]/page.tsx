import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { memberOptions, trainerOptions } from "@/lib/admin-options";
import { decimalToNumber } from "@/lib/services/workouts";
import { PageHeader, EmptyRow } from "@/components/admin/ui";
import { DeleteButton } from "@/components/admin/form-kit";
import { AssignWorkoutForm, WorkoutPlanForm } from "@/components/admin/workout-forms";
import { dataScopeFor } from "@/lib/staff";
import { canEditWorkout, isTrainerScope, workoutScopeWhere } from "@/lib/scope";

export const metadata = { title: "Workout plan" };

export default async function WorkoutDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("workouts:read");
  const scope = await dataScopeFor(user);
  const plan = await prisma.workoutPlan.findFirst({
    where: { id: params.id, deletedAt: null, AND: [workoutScopeWhere(scope)] },
    include: {
      exercises: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      member: { select: { id: true, firstName: true, lastName: true, memberCode: true, assignedTrainerId: true } },
      trainer: { select: { fullName: true } },
    },
  });
  if (!plan) notFound();
  const canAssign = hasPermission(user.role, "workouts:write");
  const canWrite = canAssign && canEditWorkout(scope, plan);
  const [members, allTrainers] = canAssign ? await Promise.all([memberOptions(scope), trainerOptions()]) : [[], []];
  // Trainers author as themselves, so only offer their own profile in the picker.
  const trainers = isTrainerScope(scope) ? allTrainers.filter((t) => t.id === scope.trainerId) : allTrainers;
  const exercises = plan.exercises.map((e) => ({
    dayLabel: e.dayLabel,
    name: e.name,
    sets: e.sets,
    reps: e.reps,
    weightKg: decimalToNumber(e.weightKg),
    restSeconds: e.restSeconds,
    tempo: e.tempo,
    notes: e.notes,
  }));

  return (
    <>
      <Link href="/admin/workouts" className="text-sm text-brand-grey hover:text-brand-white">← Workouts</Link>
      <PageHeader
        title={plan.title}
        subtitle={
          plan.isTemplate
            ? "Template"
            : `For ${plan.member ? `${plan.member.firstName} ${plan.member.lastName ?? ""}`.trim() : "—"}${plan.trainer ? ` · ${plan.trainer.fullName}` : ""}${plan.startDate ? ` · ${formatDateIST(plan.startDate)} → ${formatDateIST(plan.endDate)}` : ""}`
        }
      >
        {plan.member && <Link href={`/admin/members/${plan.member.id}`} className="btn-ghost">Member profile</Link>}
        {canWrite && <DeleteButton url={`/api/workouts/${plan.id}`} redirectTo="/admin/workouts" confirmText="Delete this workout plan?" />}
      </PageHeader>

      {canAssign && (
        <section className="card mb-6">
          <AssignWorkoutForm planId={plan.id} members={members} />
        </section>
      )}

      {canWrite ? (
        <WorkoutPlanForm
          members={members}
          trainers={trainers}
          initial={{
            id: plan.id,
            title: plan.title,
            goal: plan.goal,
            isTemplate: plan.isTemplate,
            startDate: plan.startDate?.toISOString() ?? null,
            endDate: plan.endDate?.toISOString() ?? null,
            notes: plan.notes,
            memberId: plan.memberId,
            trainerId: plan.trainerId,
            exercises,
          }}
        />
      ) : (
        <section className="card overflow-x-auto">
          {plan.notes && <p className="mb-3 text-sm text-brand-grey">{plan.notes}</p>}
          <table className="table">
            <thead><tr><th>Day</th><th>Exercise</th><th>Sets</th><th>Reps</th><th>Kg</th><th>Rest</th><th>Notes</th></tr></thead>
            <tbody>
              {exercises.length === 0 && <EmptyRow colSpan={7} />}
              {exercises.map((e, i) => (
                <tr key={i}>
                  <td>{e.dayLabel}</td><td>{e.name}</td><td>{e.sets ?? "—"}</td><td>{e.reps ?? "—"}</td><td>{e.weightKg ?? "—"}</td><td>{e.restSeconds ? `${e.restSeconds}s` : "—"}</td><td className="muted text-xs">{e.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
