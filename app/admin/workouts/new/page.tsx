import Link from "next/link";
import { requirePagePermission } from "@/lib/rbac";
import { memberOptions, trainerOptions } from "@/lib/admin-options";
import { trainerIdForUser } from "@/lib/staff";
import { PageHeader } from "@/components/admin/ui";
import { WorkoutPlanForm } from "@/components/admin/workout-forms";

export const metadata = { title: "New workout plan" };

export default async function NewWorkoutPage({ searchParams }: { searchParams: { memberId?: string; template?: string } }) {
  const user = await requirePagePermission("workouts:write");
  const [members, trainers, myTrainerId] = await Promise.all([memberOptions(), trainerOptions(), trainerIdForUser(user.id)]);
  const memberId = members.some((m) => m.id === searchParams.memberId) ? searchParams.memberId! : null;
  return (
    <>
      <Link href="/admin/workouts" className="text-sm text-brand-grey hover:text-brand-white">← Workouts</Link>
      <PageHeader title="New workout plan" />
      <WorkoutPlanForm
        key={memberId ?? "new"}
        members={members}
        trainers={trainers}
        initial={
          memberId || searchParams.template === "1" || myTrainerId
            ? {
                id: "",
                title: "",
                goal: null,
                isTemplate: searchParams.template === "1",
                startDate: null,
                endDate: null,
                notes: null,
                memberId,
                trainerId: myTrainerId,
                exercises: [],
              }
            : undefined
        }
      />
    </>
  );
}
