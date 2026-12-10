import Link from "next/link";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-orange">Aayush Fitness</p>
        <h1 className="mt-1 text-xl font-bold">Reset your password</h1>
        <p className="mt-2 text-sm text-brand-grey">Enter your staff email. If it has an account, we&apos;ll email a link that works for 30 minutes.</p>
        <ForgotPasswordForm />
        <Link href="/login" className="mt-4 block text-center text-sm text-brand-grey hover:text-brand-white">← Back to login</Link>
      </div>
    </main>
  );
}
