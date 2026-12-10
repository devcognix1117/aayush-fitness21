"use client";

import { apiFetch } from "@/lib/client-fetch";
import { Feedback, num, str, strOrNull, useAction } from "@/components/admin/form-kit";

const FIELDS = [
  { name: "weightKg", label: "Weight (kg)", step: "0.1", max: 400 },
  { name: "bodyFatPct", label: "Body fat %", step: "0.1", max: 80 },
  { name: "chestCm", label: "Chest (cm)", step: "0.1", max: 300 },
  { name: "waistCm", label: "Waist (cm)", step: "0.1", max: 300 },
  { name: "hipsCm", label: "Hips (cm)", step: "0.1", max: 300 },
  { name: "armsCm", label: "Arms (cm)", step: "0.1", max: 150 },
  { name: "thighsCm", label: "Thighs (cm)", step: "0.1", max: 200 },
] as const;

export function ProgressForm({ memberId }: { memberId: string }) {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const recordedAt = str(fd, "recordedAt");
        const body: Record<string, unknown> = {
          recordedAt: recordedAt ? new Date(`${recordedAt}T12:00:00+05:30`).toISOString() : undefined,
          notes: strOrNull(fd, "notes"),
        };
        for (const f of FIELDS) body[f.name] = num(fd, f.name);
        const ok = await run(() => apiFetch(`/api/members/${memberId}/progress`, { method: "POST", body }), "Progress logged");
        if (ok) form.reset();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label">Date (blank = today)</label><input name="recordedAt" type="date" className="input" /></div>
        {FIELDS.map((f) => (
          <div key={f.name}>
            <label className="label">{f.label}</label>
            <input name={f.name} type="number" min={0} max={f.max} step={f.step} inputMode="decimal" className="input" />
          </div>
        ))}
      </div>
      <div><label className="label">Notes</label><textarea name="notes" rows={2} maxLength={1000} className="input" placeholder="Energy, diet adherence, injuries…" /></div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : "Log progress"}</button>
    </form>
  );
}
