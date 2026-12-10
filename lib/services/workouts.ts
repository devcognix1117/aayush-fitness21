import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";
import { ALL_SCOPE, memberScopeWhere, type DataScope } from "@/lib/scope";

type Tx = Prisma.TransactionClient;

export type ExerciseInput = {
  dayLabel: string;
  name: string;
  sets?: number | null;
  reps?: string | null;
  weightKg?: number | null;
  restSeconds?: number | null;
  tempo?: string | null;
  notes?: string | null;
  sortOrder?: number;
};

/** Normalise exercise rows for createMany: stable sortOrder in input order when not given. */
export function exerciseRows(workoutPlanId: string, exercises: ExerciseInput[]): Prisma.WorkoutExerciseCreateManyInput[] {
  return exercises.map((e, i) => ({
    workoutPlanId,
    dayLabel: e.dayLabel,
    name: e.name,
    sets: e.sets ?? null,
    reps: e.reps ?? null,
    weightKg: e.weightKg ?? null,
    restSeconds: e.restSeconds ?? null,
    tempo: e.tempo ?? null,
    notes: e.notes ?? null,
    sortOrder: e.sortOrder ?? i,
  }));
}

/** Member must exist, be live and (for trainers) be assigned to the acting trainer. */
export async function assertLiveMember(tx: Tx, memberId: string | null | undefined, scope: DataScope = ALL_SCOPE) {
  if (!memberId) return;
  const m = await tx.member.findFirst({ where: { id: memberId, deletedAt: null, ...memberScopeWhere(scope) }, select: { id: true } });
  if (!m) throw new ApiError(422, "Member not found");
}

export async function assertLiveTrainer(tx: Tx, trainerId: string | null | undefined) {
  if (!trainerId) return;
  const t = await tx.trainer.findFirst({ where: { id: trainerId, deletedAt: null }, select: { id: true } });
  if (!t) throw new ApiError(422, "Trainer not found");
}

/** Prisma Decimal → number for client components / JSON consumers. */
export const decimalToNumber = (d: { toNumber(): number } | number | null | undefined): number | null =>
  d === null || d === undefined ? null : typeof d === "number" ? d : d.toNumber();
