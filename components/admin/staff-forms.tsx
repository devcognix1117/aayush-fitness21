"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-fetch";
import { ROLES } from "@/lib/permissions";
import { humanize } from "@/lib/constants";
import { Feedback, bool, dateInputValue, str, strOrNull, useAction } from "@/components/admin/form-kit";

export type StaffInitial = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  role: string;
  designation: string | null;
  isActive: boolean;
  joinedAt: string | null;
  adminUser: { id: string; email: string; isActive: boolean; lockedUntil: string | null } | null;
};

export function StaffCreateForm() {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  const [open, setOpen] = useState(false);
  const [withLogin, setWithLogin] = useState(true);
  if (!open) return <button className="btn-primary" onClick={() => setOpen(true)}>+ Add staff</button>;
  return (
    <form
      className="card w-full space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const joinedAt = str(fd, "joinedAt");
        let createdId: string | undefined;
        const ok = await run(async () => {
          const res = await apiFetch<{ id: string }>("/api/staff", {
            method: "POST",
            body: {
              fullName: str(fd, "fullName"),
              phone: str(fd, "phone") ?? null,
              email: str(fd, "email"),
              role: str(fd, "role"),
              designation: strOrNull(fd, "designation"),
              joinedAt: joinedAt ? new Date(`${joinedAt}T00:00:00+05:30`).toISOString() : null,
              login: withLogin ? { email: str(fd, "loginEmail"), password: str(fd, "password") ?? "" } : undefined,
            },
          });
          createdId = res.id;
        }, "Staff member added");
        if (ok && createdId) router.push(`/admin/staff/${createdId}`);
      }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">New staff member</h2>
        <button type="button" className="text-sm text-brand-grey hover:text-brand-white" onClick={() => setOpen(false)}>Close</button>
      </div>
      <StaffFields />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={withLogin} onChange={(e) => setWithLogin(e.target.checked)} /> Create admin-panel login
      </label>
      {withLogin && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">Login email (blank = staff email)</label><input name="loginEmail" type="email" className="input" /></div>
          <div><label className="label">Initial password * (12+ chars, letter + number)</label><input name="password" type="password" minLength={12} required autoComplete="new-password" className="input" /></div>
        </div>
      )}
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : "Add staff member"}</button>
    </form>
  );
}

function StaffFields({ initial }: { initial?: StaffInitial }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div><label className="label">Full name *</label><input name="fullName" required defaultValue={initial?.fullName} className="input" /></div>
      <div><label className="label">Mobile</label><input name="phone" inputMode="tel" defaultValue={initial?.phone ?? ""} className="input" /></div>
      <div><label className="label">Email</label><input name="email" type="email" defaultValue={initial?.email ?? ""} className="input" /></div>
      <div>
        <label className="label">Role *</label>
        <select name="role" required defaultValue={initial?.role ?? "RECEPTION"} className="input">
          {ROLES.map((r) => <option key={r} value={r}>{humanize(r)}</option>)}
        </select>
      </div>
      <div><label className="label">Designation</label><input name="designation" defaultValue={initial?.designation ?? ""} className="input" placeholder="Front desk, Head trainer…" /></div>
      <div><label className="label">Joined on</label><input name="joinedAt" type="date" defaultValue={dateInputValue(initial?.joinedAt)} className="input" /></div>
    </div>
  );
}

export function StaffEditForm({ initial, isSelf }: { initial: StaffInitial; isSelf: boolean }) {
  const { run, error, message, loading } = useAction();
  return (
    <form
      className="card space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const joinedAt = str(fd, "joinedAt");
        await run(
          () =>
            apiFetch(`/api/staff/${initial.id}`, {
              method: "PATCH",
              body: {
                fullName: str(fd, "fullName"),
                phone: str(fd, "phone") ?? null,
                email: str(fd, "email") ?? null,
                role: str(fd, "role"),
                designation: strOrNull(fd, "designation"),
                joinedAt: joinedAt ? new Date(`${joinedAt}T00:00:00+05:30`).toISOString() : null,
                isActive: isSelf ? undefined : bool(fd, "isActive"),
              },
            }),
          "Saved. Role changes apply at the user's next login.",
        );
      }}
    >
      <h2 className="font-semibold">Profile &amp; role</h2>
      <StaffFields initial={initial} />
      {!isSelf && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isActive" defaultChecked={initial.isActive} /> Active</label>
      )}
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function StaffLoginForm({ staffId, login, isSelf }: { staffId: string; login: StaffInitial["adminUser"]; isSelf: boolean }) {
  const { run, error, message, loading } = useAction();
  const locked = !!login?.lockedUntil && new Date(login.lockedUntil) > new Date();
  return (
    <form
      className="card space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const password = str(fd, "password");
        const ok = await run(
          () =>
            apiFetch(`/api/staff/${staffId}`, {
              method: "PATCH",
              body: {
                login: {
                  email: str(fd, "loginEmail"),
                  password,
                  isActive: isSelf ? undefined : bool(fd, "loginActive"),
                  unlock: bool(fd, "unlock") || undefined,
                },
              },
            }),
          login ? "Login updated" : "Login created",
        );
        if (ok) form.reset();
      }}
    >
      <h2 className="font-semibold">Admin-panel login</h2>
      {login ? (
        <p className="text-sm text-brand-grey">
          Signs in as <span className="text-brand-white">{login.email}</span> · {login.isActive ? "enabled" : "disabled"}
          {locked && <span className="ml-2 text-amber-300">· locked after failed attempts</span>}
        </p>
      ) : (
        <p className="text-sm text-brand-grey">No login yet. Set an email and password to give this person access.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">{login ? "Change login email" : "Login email (blank = staff email)"}</label><input name="loginEmail" type="email" className="input" /></div>
        <div>
          <label className="label">{login ? "Set new password" : "Password *"} (12+ chars, letter + number)</label>
          <input name="password" type="password" minLength={12} required={!login} autoComplete="new-password" className="input" />
        </div>
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        {!isSelf && <label className="flex items-center gap-2"><input type="checkbox" name="loginActive" defaultChecked={login?.isActive ?? true} /> Login enabled</label>}
        {locked && <label className="flex items-center gap-2"><input type="checkbox" name="unlock" /> Clear lockout</label>}
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : login ? "Update login" : "Create login"}</button>
    </form>
  );
}
