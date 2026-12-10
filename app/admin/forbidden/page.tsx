import Link from "next/link";

export default function Forbidden() {
  return (
    <div className="card mx-auto mt-20 max-w-md text-center">
      <h1 className="text-xl font-bold">You don&apos;t have access to this page</h1>
      <p className="mt-2 text-sm text-brand-grey">Ask the gym manager to update your role if you need it.</p>
      <Link href="/login" className="btn-ghost mt-6">Switch account</Link>
    </div>
  );
}
