"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-fetch";
import { Feedback, dateInputValue, str, strOrNull, useAction } from "@/components/admin/form-kit";

export type MemberOption = { id: string; label: string };
export type TrainerOption = { id: string; fullName: string };

export type ExerciseRow = {
  key: string;
  dayLabel: string;
  name: string;
  sets: string;
  reps: string;
  weightKg: string;
  restSeconds: string;
  tempo: string;
  notes: string;
};

export type WorkoutInitial = {
  id: string;
  title: string;
  goal: string | null;
  isTemplate: boolean;
  startDate: string | null;
  endDate: string | null;
  notes: string | null;
  memberId: string | null;
  trainerId: string | null;
  exercises: Array<{
    dayLabel: string;
    name: string;
    sets: number | null;
    reps: string | null;
    weightKg: number | null;
    restSeconds: number | null;
    tempo: string | null;
    notes: string | null;
  }>;
};

let keySeq = 0;
const newKey = () => `row-${Date.now()}-${keySeq++}`;
const blankRow = (dayLabel = "Day 1"): ExerciseRow => ({ key: newKey(), dayLabel, name: "", sets: "", reps: "", weightKg: "", restSeconds: "", tempo: "", notes: "" });
const toNum = (v: string) => (v.trim() === "" ? null : Number(v));
const toStr = (v: string) => (v.trim() === "" ? null : v.trim());
const istDate = (v: string | undefined) => (v ? new Date(`${v}T00:00:00+05:30`).toISOString() : null);

export function WorkoutPlanForm({ initial, members, trainers }: { initial?: WorkoutInitial; members: MemberOption[]; trainers: TrainerOption[] }) {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  const isEdit = !!initial?.id; // `initial` without id = prefilled create form
  const [isTemplate, setIsTemplate] = useState(initial?.isTemplate ?? false);
  const [rows, setRows] = useState<ExerciseRow[]>(
    initial?.exercises.length
      ? initial.exercises.map((e) => ({
          key: newKey(),
          dayLabel: e.dayLabel,
          name: e.name,
          sets: e.sets?.toString() ?? "",
          reps: e.reps ?? "",
          weightKg: e.weightKg?.toString() ?? "",
          restSeconds: e.restSeconds?.toString() ?? "",
          tempo: e.tempo ?? "",
          notes: e.notes ?? "",
        }))
      : [blankRow()],
  );

  const update = (key: string, field: keyof ExerciseRow, value: string) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const move = (idx: number, dir: -1 | 1) =>
    setRows((rs) => {
      const next = [...rs];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return rs;
      [next[idx], next[j]] = [next[j]!, next[idx]!];
      return next;
    });

  return (
    <form
      className="card space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const exercises = rows
          .filter((r) => r.name.trim())
          .map((r, i) => ({
            dayLabel: r.dayLabel.trim() || "Day 1",
            name: r.name.trim(),
            sets: toNum(r.sets),
            reps: toStr(r.reps),
            weightKg: toNum(r.weightKg),
            restSeconds: toNum(r.restSeconds),
            tempo: toStr(r.tempo),
            notes: toStr(r.notes),
            sortOrder: i,
          }));
        const body = {
          title: str(fd, "title"),
          goal: strOrNull(fd, "goal"),
          isTemplate,
          memberId: isTemplate ? null : (str(fd, "memberId") ?? null),
          trainerId: str(fd, "trainerId") ?? null,
          startDate: istDate(str(fd, "startDate")),
          endDate: istDate(str(fd, "endDate")),
          notes: strOrNull(fd, "notes"),
          exercises,
        };
        let createdId: string | undefined;
        const ok = await run(async () => {
          if (isEdit && initial) await apiFetch(`/api/workouts/${initial.id}`, { method: "PATCH", body });
          else createdId = (await apiFetch<{ id: string }>("/api/workouts", { method: "POST", body })).id;
        }, isEdit ? "Saved" : "Workout plan created");
        if (ok && createdId) router.push(`/admin/workouts/${createdId}`);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><label className="label">Title *</label><input name="title" required minLength={2} defaultValue={initial?.title} className="input" placeholder="Beginner full body — 4 weeks" /></div>
        <div><label className="label">Goal</label><input name="goal" defaultValue={initial?.goal ?? ""} className="input" placeholder="Fat loss, strength…" /></div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isTemplate} onChange={(e) => setIsTemplate(e.target.checked)} /> Template (reusable, not assigned to a member)
      </label>
      <div className="grid gap-3 sm:grid-cols-4">
        {!isTemplate && (
          <div className="sm:col-span-2">
            <label className="label">Member *</label>
            <select name="memberId" required defaultValue={initial?.memberId ?? ""} className="input">
              <option value="" disabled>— Choose member —</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="label">Trainer</label>
          <select name="trainerId" defaultValue={initial?.trainerId ?? ""} className="input">
            <option value="">— None —</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
          </select>
        </div>
        {!isTemplate && (
          <>
            <div><label className="label">Start</label><input name="startDate" type="date" defaultValue={dateInputValue(initial?.startDate)} className="input" /></div>
            <div><label className="label">End</label><input name="endDate" type="date" defaultValue={dateInputValue(initial?.endDate)} className="input" /></div>
          </>
        )}
      </div>
      <div><label className="label">Notes</label><textarea name="notes" rows={2} defaultValue={initial?.notes ?? ""} className="input" /></div>

      <div className="border-t border-white/5 pt-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-semibold">Exercises</h3>
          <button type="button" className="btn-ghost px-3 py-1 text-xs" onClick={() => setRows((rs) => [...rs, blankRow(rs[rs.length - 1]?.dayLabel)])}>+ Add exercise</button>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Day</th><th>Exercise</th><th>Sets</th><th>Reps</th><th>Kg</th><th>Rest (s)</th><th>Tempo</th><th>Notes</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td><input aria-label="Day" value={r.dayLabel} onChange={(e) => update(r.key, "dayLabel", e.target.value)} className="input w-24 py-1 text-xs" /></td>
                  <td><input aria-label="Exercise" value={r.name} onChange={(e) => update(r.key, "name", e.target.value)} className="input min-w-[160px] py-1 text-xs" placeholder="Barbell squat" /></td>
                  <td><input aria-label="Sets" type="number" min={1} max={50} value={r.sets} onChange={(e) => update(r.key, "sets", e.target.value)} className="input w-16 py-1 text-xs" /></td>
                  <td><input aria-label="Reps" value={r.reps} onChange={(e) => update(r.key, "reps", e.target.value)} className="input w-20 py-1 text-xs" placeholder="8-12" /></td>
                  <td><input aria-label="Weight kg" type="number" min={0} step="0.5" value={r.weightKg} onChange={(e) => update(r.key, "weightKg", e.target.value)} className="input w-20 py-1 text-xs" /></td>
                  <td><input aria-label="Rest seconds" type="number" min={0} value={r.restSeconds} onChange={(e) => update(r.key, "restSeconds", e.target.value)} className="input w-20 py-1 text-xs" /></td>
                  <td><input aria-label="Tempo" value={r.tempo} onChange={(e) => update(r.key, "tempo", e.target.value)} className="input w-20 py-1 text-xs" placeholder="3-1-1" /></td>
                  <td><input aria-label="Notes" value={r.notes} onChange={(e) => update(r.key, "notes", e.target.value)} className="input min-w-[120px] py-1 text-xs" /></td>
                  <td className="whitespace-nowrap text-xs">
                    <button type="button" className="px-1 text-brand-grey hover:text-brand-white" onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                    <button type="button" className="px-1 text-brand-grey hover:text-brand-white" onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                    <button type="button" className="px-1 text-red-300 hover:underline" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-brand-grey">Rows without an exercise name are ignored. Order is saved as shown.</p>
      </div>

      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : isEdit ? "Save plan" : "Create plan"}</button>
    </form>
  );
}

export function AssignWorkoutForm({ planId, members }: { planId: string; members: MemberOption[] }) {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        let createdId: string | undefined;
        const ok = await run(async () => {
          createdId = (await apiFetch<{ id: string }>(`/api/workouts/${planId}/assign`, { method: "POST", body: { memberId: str(fd, "memberId") } })).id;
        }, "Copied to member");
        if (ok && createdId) router.push(`/admin/workouts/${createdId}`);
      }}
    >
      <div className="min-w-[240px] flex-1">
        <label className="label">Copy this plan to a member</label>
        <select name="memberId" required defaultValue="" className="input">
          <option value="" disabled>— Choose member —</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>
      <button className="btn-primary" disabled={loading}>Assign copy</button>
      <div className="w-full"><Feedback error={error} message={message} /></div>
    </form>
  );
}
