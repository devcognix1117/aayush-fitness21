import { Suspense } from "react";
import LoginForm from "./LoginForm";

export const metadata = { title: "Staff login" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-orange">Aayush Fitness</p>
        <h1 className="mt-1 text-xl font-bold">Staff login</h1>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
