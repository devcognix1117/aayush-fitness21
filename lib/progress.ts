import type { MemberProgress } from "@prisma/client";
import type { ProgressEntry } from "@/components/admin/ProgressHistory";
import { decimalToNumber } from "@/lib/services/workouts";

/** Prisma row (Decimal fields) → plain numbers for rendering. */
export function toProgressEntry(p: MemberProgress & { recordedBy?: { staff: { fullName: string } } | null }): ProgressEntry {
  return {
    id: p.id,
    recordedAt: p.recordedAt,
    weightKg: decimalToNumber(p.weightKg),
    bodyFatPct: decimalToNumber(p.bodyFatPct),
    chestCm: decimalToNumber(p.chestCm),
    waistCm: decimalToNumber(p.waistCm),
    hipsCm: decimalToNumber(p.hipsCm),
    armsCm: decimalToNumber(p.armsCm),
    thighsCm: decimalToNumber(p.thighsCm),
    notes: p.notes,
    recordedByName: p.recordedBy?.staff.fullName ?? null,
  };
}
