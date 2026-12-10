// Row-level data scoping on top of the RBAC matrix.
// RBAC (lib/permissions.ts) answers "may this role read members at all?"; scope answers
// "which members?". Trainers only ever see the members assigned to them (and those members'
// workout plans and progress), plus the shared library of workout templates.
// Pure functions (types-only Prisma import) so they are unit-testable without a database.
import type { Prisma } from "@prisma/client";
import type { Role } from "@/lib/permissions";

export type DataScope =
  | { kind: "all" }
  /** trainerId null = a TRAINER login with no (live) trainer profile → sees no members. */
  | { kind: "trainer"; trainerId: string | null };

/** Never matches a real cuid; used so an unlinked trainer login sees nothing instead of everything. */
export const NO_TRAINER = "__no_trainer__";

export const ALL_SCOPE: DataScope = { kind: "all" };

export function scopeForRole(role: Role | string, trainerId: string | null): DataScope {
  return role === "TRAINER" ? { kind: "trainer", trainerId } : ALL_SCOPE;
}

export const isTrainerScope = (s: DataScope): s is { kind: "trainer"; trainerId: string | null } => s.kind === "trainer";

const ownTrainerId = (s: { trainerId: string | null }) => s.trainerId ?? NO_TRAINER;

/** Extra `where` for Member queries. Combine with AND (it never touches deletedAt). */
export function memberScopeWhere(scope: DataScope): Prisma.MemberWhereInput {
  return isTrainerScope(scope) ? { assignedTrainerId: ownTrainerId(scope) } : {};
}

/** Workout plans: everything, or (for trainers) templates + plans of their own members. */
export function workoutScopeWhere(scope: DataScope): Prisma.WorkoutPlanWhereInput {
  if (!isTrainerScope(scope)) return {};
  return { OR: [{ isTemplate: true }, { member: { assignedTrainerId: ownTrainerId(scope) } }] };
}

/** Progress entries of members in scope. */
export function progressScopeWhere(scope: DataScope): Prisma.MemberProgressWhereInput {
  return isTrainerScope(scope) ? { member: { assignedTrainerId: ownTrainerId(scope) } } : {};
}

export function canAccessMember(scope: DataScope, member: { assignedTrainerId: string | null } | null | undefined): boolean {
  if (!member) return false;
  if (!isTrainerScope(scope)) return true;
  return !!scope.trainerId && member.assignedTrainerId === scope.trainerId;
}

type PlanLike = { isTemplate: boolean; trainerId: string | null; member?: { assignedTrainerId: string | null } | null };

export function canViewWorkout(scope: DataScope, plan: PlanLike): boolean {
  if (!isTrainerScope(scope)) return true;
  return plan.isTemplate || canAccessMember(scope, plan.member);
}

/** Trainers may edit plans of their own members, and only templates they authored. */
export function canEditWorkout(scope: DataScope, plan: PlanLike): boolean {
  if (!isTrainerScope(scope)) return true;
  if (plan.isTemplate) return !!scope.trainerId && plan.trainerId === scope.trainerId;
  return canAccessMember(scope, plan.member);
}

/**
 * Trainer id to store on a plan a user creates/updates. Trainers always author as themselves;
 * other roles may pick any trainer (undefined = keep / default).
 */
export function effectiveTrainerId(scope: DataScope, requested: string | null | undefined): string | null | undefined {
  return isTrainerScope(scope) ? scope.trainerId : requested;
}
