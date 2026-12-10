"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const initialError = params.get("error");
  const [error, setError] = useState<string | null>(
    initialError === "RateLimited" ? "Too many sign-in attempts. Please wait a few minutes." : initialError ? "Please sign in with a staff account." : null,
  );
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    let res: Awaited<ReturnType<typeof signIn>>;
    try {
      res = await signIn("credentials", {
        email: String(fd.get("email") ?? ""),
        password: String(fd.get("password") ?? ""),
        redirect: false,
      });
    } catch {
      res = undefined;
    }
    setLoading(false);
    if (res?.status === 429 || res?.error === "RateLimited") {
      setError("Too many sign-in attempts. Please wait a few minutes.");
      return;
    }
    if (!res || res.error) {
      setError("Invalid email or password, or the account is temporarily locked.");
      return;
    }
    // Only allow same-site relative redirects (prevents open-redirect).
    const cb = params.get("callbackUrl");
    const safe = cb && cb.startsWith("/") && !cb.startsWith("//") ? cb : "/admin";
    router.replace(safe);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-4">
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="input" />
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className="btn-primary w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</button>
      <Link href="/forgot-password" className="block text-center text-sm text-brand-grey hover:text-brand-white">Forgot password?</Link>
    </form>
  );
}
