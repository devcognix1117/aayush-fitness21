"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, rupeesInputToPaise } from "@/lib/client-fetch";
import { Feedback, str, useAction } from "@/components/admin/form-kit";
import { LEAD_STATUSES, MANUAL_PAYMENT_METHODS, TRIAL_STATUSES, humanize } from "@/lib/constants";

type PlanOption = { id: string; name: string; pricePaise: number; durationDays: number };
type TrainerOption = { id: string; fullName: string };

function PaymentFields({ prefix = "" }: { prefix?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div>
        <label className="label">Payment method</label>
        <select name={`${prefix}method`} className="input" defaultValue="">
          <option value="">— No payment now —</option>
          {MANUAL_PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Amount (₹) — blank = plan price</label>
        <input name={`${prefix}amount`} type="number" min="1" step="1" className="input" />
      </div>
      <div>
        <label className="label">UPI / txn reference</label>
        <input name={`${prefix}referenceNo`} className="input" placeholder="Required unless cash" />
      </div>
    </div>
  );
}

function readPayment(fd: FormData) {
  const method = str(fd, "method");
  if (!method) return undefined;
  const amount = str(fd, "amount");
  return {
    method,
    amountPaise: amount ? rupeesInputToPaise(amount) : undefined,
    referenceNo: str(fd, "referenceNo"),
  };
}

// ───────────────────────── Members ─────────────────────────

export function MemberCreateForm({ plans, trainers }: { plans: PlanOption[]; trainers: TrainerOption[] }) {
  const { run, error, message, loading } = useAction();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button className="btn-primary" onClick={() => setOpen(true)}>
        + Add member
      </button>
    );
  }

  return (
    <form
      className="card w-full space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const ok = await run(
          () =>
            apiFetch("/api/members", {
              method: "POST",
              body: {
                firstName: str(fd, "firstName"),
                lastName: str(fd, "lastName"),
                phone: str(fd, "phone"),
                email: str(fd, "email"),
                gender: str(fd, "gender") ?? "UNDISCLOSED",
                dateOfBirth: str(fd, "dateOfBirth"),
                emergencyContactName: str(fd, "emergencyContactName"),
                emergencyContactPhone: str(fd, "emergencyContactPhone"),
                medicalNotes: str(fd, "medicalNotes"),
                assignedTrainerId: str(fd, "assignedTrainerId"),
                planId: str(fd, "planId"),
                payment: str(fd, "planId") ? readPayment(fd) : undefined,
              },
            }),
          "Member registered",
        );
        if (ok) form.reset();
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">New member</h2>
        <button type="button" className="text-sm text-brand-grey hover:text-brand-white" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">First name *</label><input name="firstName" required className="input" /></div>
        <div><label className="label">Last name</label><input name="lastName" className="input" /></div>
        <div><label className="label">Mobile *</label><input name="phone" required inputMode="tel" className="input" placeholder="98765 43210" /></div>
        <div><label className="label">Email</label><input name="email" type="email" className="input" /></div>
        <div>
          <label className="label">Gender</label>
          <select name="gender" className="input" defaultValue="UNDISCLOSED">
            {["MALE", "FEMALE", "OTHER", "UNDISCLOSED"].map((g) => <option key={g} value={g}>{humanize(g)}</option>)}
          </select>
        </div>
        <div><label className="label">Date of birth</label><input name="dateOfBirth" type="date" className="input" /></div>
        <div><label className="label">Emergency contact</label><input name="emergencyContactName" className="input" /></div>
        <div><label className="label">Emergency phone</label><input name="emergencyContactPhone" inputMode="tel" className="input" /></div>
        <div>
          <label className="label">Trainer</label>
          <select name="assignedTrainerId" className="input" defaultValue="">
            <option value="">— None —</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
          </select>
        </div>
      </div>
      <div><label className="label">Medical notes (private)</label><textarea name="medicalNotes" rows={2} className="input" /></div>
      <div className="border-t border-white/5 pt-4">
        <label className="label">Start a plan now (optional)</label>
        <select name="planId" className="input mb-3 sm:max-w-sm" defaultValue="">
          <option value="">— Register only —</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>{p.name} · ₹{(p.pricePaise / 100).toLocaleString("en-IN")} / {p.durationDays}d</option>
          ))}
        </select>
        <PaymentFields />
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : "Register member"}</button>
    </form>
  );
}

export function RenewForm({ memberId, plans }: { memberId: string; plans: PlanOption[] }) {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        await run(
          () =>
            apiFetch(`/api/members/${memberId}/renew`, {
              method: "POST",
              body: {
                planId: str(fd, "planId"),
                discountPaise: str(fd, "discount") ? rupeesInputToPaise(str(fd, "discount")!) : 0,
                payment: readPayment(fd),
              },
            }),
          "Renewed",
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Plan</label>
          <select name="planId" required className="input">
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name} · ₹{(p.pricePaise / 100).toLocaleString("en-IN")}</option>
            ))}
          </select>
        </div>
        <div><label className="label">Discount (₹)</label><input name="discount" type="number" min="0" className="input" /></div>
      </div>
      <PaymentFields />
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Renewing…" : "Renew membership"}</button>
    </form>
  );
}

export function SuspendControls({ memberId, isSuspended, hasActive }: { memberId: string; isSuspended: boolean; hasActive: boolean }) {
  const { run, error, message, loading } = useAction();
  if (isSuspended) {
    return (
      <div className="space-y-2">
        <button className="btn-ghost" disabled={loading} onClick={() => run(() => apiFetch(`/api/members/${memberId}/suspend`, { method: "POST", body: { action: "resume" } }), "Resumed — end date extended")}>
          Resume membership
        </button>
        <Feedback error={error} message={message} />
      </div>
    );
  }
  if (!hasActive) return null;
  return (
    <div className="space-y-2">
      <button
        className="btn-danger"
        disabled={loading}
        onClick={() => {
          const reason = window.prompt("Reason for suspension (e.g. medical leave, travel)");
          if (reason) run(() => apiFetch(`/api/members/${memberId}/suspend`, { method: "POST", body: { action: "suspend", reason } }), "Suspended");
        }}
      >
        Suspend / freeze
      </button>
      <Feedback error={error} message={message} />
    </div>
  );
}

export function DeleteMemberButton({ memberId }: { memberId: string }) {
  const router = useRouter();
  const { run, error, loading } = useAction();
  return (
    <>
      <button
        className="btn-danger"
        disabled={loading}
        onClick={async () => {
          if (!window.confirm("Archive this member? Active plans will be cancelled. This can be restored by an admin.")) return;
          if (await run(() => apiFetch(`/api/members/${memberId}`, { method: "DELETE" }))) router.push("/admin/members");
        }}
      >
        Archive member
      </button>
      <Feedback error={error} message={null} />
    </>
  );
}

// ───────────────────────── Payments ─────────────────────────

export function PaymentForm({ memberId, subscriptions = [] }: { memberId?: string; subscriptions?: { id: string; label: string }[] }) {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const amount = str(fd, "amount");
        const ok = await run(
          () =>
            apiFetch("/api/payments", {
              method: "POST",
              body: {
                memberId,
                memberCode: memberId ? undefined : str(fd, "memberCode"),
                subscriptionId: str(fd, "subscriptionId"),
                amountPaise: amount ? rupeesInputToPaise(amount) : 0,
                method: str(fd, "method"),
                referenceNo: str(fd, "referenceNo"),
                notes: str(fd, "notes"),
              },
            }),
          "Payment recorded",
        );
        if (ok) form.reset();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {!memberId && (
          <div><label className="label">Member code *</label><input name="memberCode" required className="input" placeholder="AFC-XXXXXX" /></div>
        )}
        {subscriptions.length > 0 && (
          <div>
            <label className="label">For subscription</label>
            <select name="subscriptionId" className="input" defaultValue={subscriptions[0]?.id}>
              <option value="">— General —</option>
              {subscriptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
        )}
        <div><label className="label">Amount (₹) *</label><input name="amount" type="number" min="1" required className="input" /></div>
        <div>
          <label className="label">Method *</label>
          <select name="method" required className="input">
            {MANUAL_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div><label className="label">Reference no.</label><input name="referenceNo" className="input" placeholder="Required unless cash" /></div>
        <div><label className="label">Notes</label><input name="notes" className="input" /></div>
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : "Record payment"}</button>
    </form>
  );
}

// ───────────────────────── Attendance ─────────────────────────

export function CheckInForm({ canOverride }: { canOverride: boolean }) {
  const { run, error, message, loading } = useAction();
  const [lookup, setLookup] = useState("");
  const [needsOverride, setNeedsOverride] = useState(false);

  async function submit(force: boolean) {
    const ok = await run(async () => {
      try {
        await apiFetch("/api/attendance", { method: "POST", body: { lookup, force } });
      } catch (e) {
        if (e instanceof Error && e.message.startsWith("No active membership")) setNeedsOverride(canOverride);
        throw e;
      }
    }, "Checked in ✓");
    if (ok) {
      setLookup("");
      setNeedsOverride(false);
    }
  }

  return (
    <form
      className="card flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <div className="min-w-[240px] flex-1">
        <label className="label">Member code or mobile</label>
        <input value={lookup} onChange={(e) => setLookup(e.target.value)} autoFocus required className="input text-lg" placeholder="AFC-7KQ2MX or 9876543210" />
      </div>
      <button className="btn-primary" disabled={loading}>Check in</button>
      {needsOverride && (
        <button type="button" className="btn-danger" disabled={loading} onClick={() => submit(true)}>
          Override &amp; check in
        </button>
      )}
      <div className="w-full"><Feedback error={error} message={message} /></div>
    </form>
  );
}

export function CheckInButton({ memberId }: { memberId: string }) {
  const { run, error, message, loading } = useAction();
  return (
    <div className="space-y-1">
      <button className="btn-ghost" disabled={loading} onClick={() => run(() => apiFetch("/api/attendance", { method: "POST", body: { memberId } }), "Checked in")}>
        Check in now
      </button>
      <Feedback error={error} message={message} />
    </div>
  );
}

export function CheckOutButton({ attendanceId }: { attendanceId: string }) {
  const { run, error, loading } = useAction();
  return (
    <>
      <button className="text-xs font-semibold text-brand-orange hover:underline disabled:opacity-50" disabled={loading} onClick={() => run(() => apiFetch(`/api/attendance/${attendanceId}`, { method: "PATCH", body: {} }))}>
        Check out
      </button>
      {error && <span className="ml-2 text-xs text-red-400">{error}</span>}
    </>
  );
}

// ───────────────────────── Plans ─────────────────────────

export function PlanForm() {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="card space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const ok = await run(
          () =>
            apiFetch("/api/plans", {
              method: "POST",
              body: {
                name: str(fd, "name"),
                slug: str(fd, "slug"),
                description: str(fd, "description"),
                pricePaise: rupeesInputToPaise(str(fd, "price") ?? "0"),
                durationDays: Number(str(fd, "durationDays") ?? 0),
                features: (str(fd, "features") ?? "").split("\n").map((s) => s.trim()).filter(Boolean),
                isPersonalTraining: fd.get("isPersonalTraining") === "on",
                sortOrder: Number(str(fd, "sortOrder") ?? 0),
              },
            }),
          "Plan created",
        );
        if (ok) form.reset();
      }}
    >
      <h2 className="font-semibold">New plan</h2>
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="label">Name *</label><input name="name" required className="input" /></div>
        <div><label className="label">Slug *</label><input name="slug" required className="input" placeholder="monthly" /></div>
        <div><label className="label">Price (₹) *</label><input name="price" type="number" min="1" required className="input" /></div>
        <div><label className="label">Duration (days) *</label><input name="durationDays" type="number" min="1" required className="input" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Description</label><input name="description" className="input" /></div>
        <div><label className="label">Sort order</label><input name="sortOrder" type="number" min="0" defaultValue={0} className="input" /></div>
      </div>
      <div><label className="label">Features (one per line)</label><textarea name="features" rows={3} className="input" /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPersonalTraining" /> Personal training plan</label>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>Create plan</button>
    </form>
  );
}

export function PlanActiveToggle({ id, isActive }: { id: string; isActive: boolean }) {
  const { run, error, loading } = useAction();
  return (
    <>
      <button className="btn-ghost px-3 py-1 text-xs" disabled={loading} onClick={() => run(() => apiFetch(`/api/plans/${id}`, { method: "PATCH", body: { isActive: !isActive } }))}>
        {isActive ? "Deactivate" : "Activate"}
      </button>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </>
  );
}

// ───────────────────────── Enquiries & trials ─────────────────────────

export function EnquiryStatusSelect({ id, status }: { id: string; status: string }) {
  const { run, error, loading } = useAction();
  return (
    <>
      <select
        className="input py-1 text-xs"
        defaultValue={status}
        disabled={loading}
        onChange={(e) => run(() => apiFetch(`/api/enquiries/${id}`, { method: "PATCH", body: { status: e.target.value } }))}
      >
        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </>
  );
}

export function EnquiryNoteForm({ id }: { id: string }) {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const followUp = str(fd, "followUpAt");
        const ok = await run(
          () =>
            apiFetch(`/api/enquiries/${id}/notes`, {
              method: "POST",
              body: { body: str(fd, "body"), followUpAt: followUp ? new Date(followUp).toISOString() : undefined },
            }),
          "Note added",
        );
        if (ok) form.reset();
      }}
    >
      <textarea name="body" required rows={2} className="input" placeholder="Called, interested in quarterly plan…" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-brand-grey">Follow up</label>
        <input name="followUpAt" type="datetime-local" className="input w-auto py-1 text-xs" />
        <button className="btn-primary px-3 py-1 text-xs" disabled={loading}>Add note</button>
      </div>
      <Feedback error={error} message={message} />
    </form>
  );
}

export function TrialStatusSelect({ id, status }: { id: string; status: string }) {
  const { run, error, loading } = useAction();
  return (
    <>
      <select
        className="input py-1 text-xs"
        defaultValue={status}
        disabled={loading}
        onChange={(e) => run(() => apiFetch(`/api/trials/${id}`, { method: "PATCH", body: { status: e.target.value } }))}
      >
        {TRIAL_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </>
  );
}
