import Link from "next/link";
import type { PaymentMethod, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDateIST, startOfMonthIST } from "@/lib/dates";
import { PageHeader, StatusBadge, EmptyRow, Pagination, KpiCard } from "@/components/admin/ui";
import { PaymentForm } from "@/components/admin/forms";

export const metadata = { title: "Payments" };
const PAGE_SIZE = 30;
const METHODS: PaymentMethod[] = ["UPI", "CASH", "CARD", "NETBANKING", "RAZORPAY"];

export default async function PaymentsPage({ searchParams }: { searchParams: { method?: string; page?: string } }) {
  const user = await requirePagePermission("payments:read");
  const canWrite = hasPermission(user.role, "payments:write");
  const method = METHODS.includes(searchParams.method as PaymentMethod) ? (searchParams.method as PaymentMethod) : undefined;
  const page = Math.max(1, Number(searchParams.page) || 1);
  const where: Prisma.PaymentWhereInput = method ? { method } : {};
  const monthStart = startOfMonthIST();

  const [payments, total, byMethod] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        member: { select: { id: true, firstName: true, lastName: true, memberCode: true } },
        subscription: { select: { plan: { select: { name: true } } } },
        recordedBy: { select: { staff: { select: { fullName: true } } } },
      },
    }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { status: "SUCCESS", paidAt: { gte: monthStart } },
      _sum: { amountPaise: true },
    }),
  ]);
  const monthTotal = byMethod.reduce((acc, r) => acc + (r._sum.amountPaise ?? 0), 0);

  return (
    <>
      <PageHeader title="Payments" subtitle="Manual collections (UPI / cash / card / net banking). Online payments are disabled until approved." />

      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="This month" value={formatINR(monthTotal)} />
        {byMethod.map((r) => (
          <KpiCard key={r.method} label={r.method} value={formatINR(r._sum.amountPaise ?? 0)} />
        ))}
      </div>

      {canWrite && (
        <details className="card mb-6">
          <summary className="cursor-pointer font-semibold text-brand-orange">+ Record a payment</summary>
          <div className="mt-4"><PaymentForm /></div>
        </details>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/payments" className={`badge px-3 py-1 ${!method ? "bg-brand-orange text-brand-black" : "bg-white/5 text-brand-grey"}`}>All</Link>
        {METHODS.map((m) => (
          <Link key={m} href={`/admin/payments?method=${m}`} className={`badge px-3 py-1 ${method === m ? "bg-brand-orange text-brand-black" : "bg-white/5 text-brand-grey"}`}>{m}</Link>
        ))}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Receipt</th><th>Member</th><th>Plan</th><th>Amount</th><th>Method</th><th>Ref</th><th>Date</th><th>By</th><th>Status</th></tr></thead>
          <tbody>
            {payments.length === 0 && <EmptyRow colSpan={9} text="No payments recorded." />}
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="font-mono text-xs">{p.receiptNo}</td>
                <td><Link href={`/admin/members/${p.member.id}`} className="hover:text-brand-orange">{p.member.firstName} {p.member.lastName}</Link></td>
                <td className="muted">{p.subscription?.plan.name ?? "—"}</td>
                <td className="font-semibold">{formatINR(p.amountPaise)}</td>
                <td className="muted">{p.method}</td>
                <td className="muted text-xs">{p.referenceNo ?? "—"}</td>
                <td className="muted">{formatDateIST(p.paidAt ?? p.createdAt, true)}</td>
                <td className="muted">{p.recordedBy?.staff.fullName ?? "—"}</td>
                <td><StatusBadge status={p.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} baseHref={`/admin/payments${method ? `?method=${method}` : ""}`} />
    </>
  );
}
