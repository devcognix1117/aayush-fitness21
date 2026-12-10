import Link from "next/link";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata = { title: "Choose a new password", robots: { index: false } };
export const dynamic = "force-dynamic";

export default function ResetPasswordPage({ searchParams }: { searchParams: { token?: string } }) {
  const token = typeof searchParams.token === "string" ? searchParams.token : "";
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-orange">Aayush Fitness</p>
        <h1 className="mt-1 text-xl font-bold">Choose a new password</h1>
        {token ? (
          <ResetPasswordForm token={token} />
        ) : (
          <p className="mt-4 text-sm text-red-300">This reset link is incomplete. Request a new one.</p>
        )}
        <Link href="/forgot-password" className="mt-4 block text-center text-sm text-brand-grey hover:text-brand-white">Request a new link</Link>
      </div>
    </main>
  );
}
