import { formatDateIST } from "@/lib/dates";
import { EmptyRow } from "@/components/admin/ui";
import { DeleteButton } from "@/components/admin/form-kit";

export type ProgressEntry = {
  id: string;
  recordedAt: Date;
  weightKg: number | null;
  bodyFatPct: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  armsCm: number | null;
  thighsCm: number | null;
  notes: string | null;
  recordedByName?: string | null;
};

const fmt = (v: number | null) => (v === null ? "—" : v.toString());

/** Change vs the previous (older) entry, e.g. "−1.5". */
function delta(curr: number | null, prev: number | null | undefined) {
  if (curr === null || prev === null || prev === undefined) return null;
  const d = Math.round((curr - prev) * 10) / 10;
  if (d === 0) return null;
  return <span className={`ml-1 text-xs ${d < 0 ? "text-emerald-300" : "text-amber-300"}`}>{d > 0 ? `+${d}` : `−${Math.abs(d)}`}</span>;
}

/** Server component: newest-first progress table with deltas vs the previous entry. */
export default function ProgressHistory({ entries, canWrite }: { entries: ProgressEntry[]; canWrite: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr><th>Date</th><th>Weight</th><th>Body fat %</th><th>Chest</th><th>Waist</th><th>Hips</th><th>Arms</th><th>Thighs</th><th>Notes</th>{canWrite && <th />}</tr>
        </thead>
        <tbody>
          {entries.length === 0 && <EmptyRow colSpan={canWrite ? 10 : 9} text="No progress logged yet." />}
          {entries.map((e, i) => {
            const prev = entries[i + 1];
            return (
              <tr key={e.id}>
                <td className="whitespace-nowrap">{formatDateIST(e.recordedAt)}{e.recordedByName && <p className="text-xs text-brand-grey">{e.recordedByName}</p>}</td>
                <td className="whitespace-nowrap">{fmt(e.weightKg)}{delta(e.weightKg, prev?.weightKg)}</td>
                <td className="whitespace-nowrap">{fmt(e.bodyFatPct)}{delta(e.bodyFatPct, prev?.bodyFatPct)}</td>
                <td className="whitespace-nowrap">{fmt(e.chestCm)}</td>
                <td className="whitespace-nowrap">{fmt(e.waistCm)}{delta(e.waistCm, prev?.waistCm)}</td>
                <td className="whitespace-nowrap">{fmt(e.hipsCm)}</td>
                <td className="whitespace-nowrap">{fmt(e.armsCm)}</td>
                <td className="whitespace-nowrap">{fmt(e.thighsCm)}</td>
                <td className="max-w-xs text-xs text-brand-grey">{e.notes ?? ""}</td>
                {canWrite && <td><DeleteButton small url={`/api/progress/${e.id}`} confirmText="Delete this progress entry?" /></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
