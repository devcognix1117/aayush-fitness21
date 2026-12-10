"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-fetch";

export default function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="mt-6 space-y-4">
        <p className="rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">Password updated. You can now sign in.</p>
        <button className="btn-primary w-full" onClick={() => router.push("/login")}>Go to login</button>
      </div>
    );
  }

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const password = String(fd.get("password") ?? "");
        const confirmPassword = String(fd.get("confirmPassword") ?? "");
        if (password !== confirmPassword) return setError("Passwords don't match");
        setLoading(true);
        setError(null);
        try {
          await apiFetch("/api/password-reset/confirm", { method: "POST", body: { token, password, confirmPassword } });
          setDone(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Something went wrong");
        } finally {
          setLoading(false);
        }
      }}
    >
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required className="input" />
        <p className="mt-1 text-xs text-brand-grey">At least 12 characters, with a letter and a number.</p>
      </div>
      <div>
        <label className="label" htmlFor="confirmPassword">Confirm password</label>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} required className="input" />
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className="btn-primary w-full" disabled={loading}>{loading ? "Saving…" : "Set new password"}</button>
    </form>
  );
}
