"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-fetch";

export default function ForgotPasswordForm() {
  const [state, setState] = useState<{ loading: boolean; done: string | null; error: string | null }>({ loading: false, done: null, error: null });

  if (state.done) return <p className="mt-6 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">{state.done}</p>;

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get("email") ?? "");
        setState({ loading: true, done: null, error: null });
        try {
          const res = await apiFetch<{ message: string }>("/api/password-reset/request", { method: "POST", body: { email } });
          setState({ loading: false, done: res.message, error: null });
        } catch (err) {
          setState({ loading: false, done: null, error: err instanceof Error ? err.message : "Something went wrong" });
        }
      }}
    >
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="input" />
      </div>
      {state.error && <p className="text-sm text-red-400">{state.error}</p>}
      <button className="btn-primary w-full" disabled={state.loading}>{state.loading ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}
