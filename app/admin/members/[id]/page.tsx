import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { formatDateIST, daysBetween } from "@/lib/dates";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { CheckInButton, DeleteMemberButton, PaymentForm, RenewForm, SuspendControls } from "@/components/admin/forms";
import ProgressHistory from "@/components/admin/ProgressHistory";
import { ProgressForm } from "@/components/admin/progress-forms";
import { toProgressEntry } from "@/lib/progress";
import { dataScopeFor } from "@/lib/staff";
import { memberScopeWhere } from "@/lib/scope";

export const metadata = { title: "Member" };

export default async function MemberDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("members:read");
  const scope = await dataScopeFor(user);
  // Trainers only see members assigned to them; anyone else's id is a 404.
  const member = await prisma.member.findFirst({
    where: { id: params.id, deletedAt: null, ...memberScopeWhere(scope) },
    include: {
      assignedTrainer: { select: { fullName: true } },
      subscriptions: { orderBy: { startDate: "desc" }, include: { plan: { select: { name: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 20 },
      attendance: { orderBy: { checkInAt: "desc" }, take: 15 },
    },
  });
  if (!member) notFound();

  const now = new Date();
  const current = member.subscriptions.find((s) => s.status === "ACTIVE" && s.startDate <= now && s.endDate >= now);
  const suspended = member.subscriptions.find((s) => s.status === "SUSPENDED");
  const queued = member.subscriptions.filter((s) => s.status === "ACTIVE" && s.startDate > now);

  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(user.role, p);
  const [progress, workouts] = await Promise.all([
    can("progress:read")
      ? prisma.memberProgress.findMany({
          where: { memberId: member.id },
          orderBy: { recordedAt: "desc" },
          take: 50,
          include: { recordedBy: { select: { staff: { select: { fullName: true } } } } },
        })
      : [],
    can("workouts:read")
      ? prisma.workoutPlan.findMany({
          where: { memberId: member.id, deletedAt: null },
          orderBy: { updatedAt: "desc" },
          include: { trainer: { select: { fullName: true } }, _count: { select: { exercises: true } } },
        })
      : [],
  ]);
  const plans = can("subscriptions:write")
    ? await prisma.membershipPlan.findMany({
        where: { isActive: true, deletedAt: null },
        orderBy: { sortOrder: "asc" },
        select: { id: true, name: true, pricePaise: true, durationDays: true },
      })
    : [];

  return (
    <>
      <Link href="/admin/members" className="text-sm text-brand-grey hover:text-brand-white">← Members</Link>
      <PageHeader title={`${member.firstName} ${member.lastName ?? ""}`.trim()} subtitle={`${member.memberCode} · joined ${formatDateIST(member.joinDate)}`}>
        <a className="btn-ghost" target="_blank" rel="noopener noreferrer" href={buildWhatsAppLink(member.phone, `Hi ${member.firstName}, `)}>WhatsApp</a>
        {can("attendance:write") && <CheckInButton memberId={member.id} />}
        {can("members:delete") && <DeleteMemberButton memberId={member.id} />}
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-2 text-sm">
          <h2 className="mb-2 font-semibold">Profile</h2>
          <p><span className="muted">Mobile:</span> {member.phone}</p>
          <p><span className="muted">Email:</span> {member.email ?? "—"}</p>
          <p><span className="muted">Gender:</span> {member.gender}</p>
          <p><span className="muted">DOB:</span> {formatDateIST(member.dateOfBirth)}</p>
          <p><span className="muted">Trainer:</span> {member.assignedTrainer?.fullName ?? "—"}</p>
          <p><span className="muted">Emergency:</span> {member.emergencyContactName ?? "—"} {member.emergencyContactPhone ?? ""}</p>
          {member.medicalNotes && (
            <p className="rounded-xl bg-amber-500/10 p-3 text-amber-200"><span className="font-semibold">Medical:</span> {member.medicalNotes}</p>
          )}
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Membership</h2>
          {current ? (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <StatusBadge status="ACTIVE" />
              <span className="font-medium">{current.plan.name}</span>
              <span className="muted text-sm">
                until {formatDateIST(current.endDate)} · {daysBetween(now, current.endDate)} days left
              </span>
            </div>
          ) : suspended ? (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <StatusBadge status="SUSPENDED" />
              <span className="text-sm">{suspended.plan.name} — {suspended.suspensionReason}</span>
            </div>
          ) : (
            <p className="mb-4 text-sm text-red-300">No active membership.</p>
          )}
          {queued.length > 0 && (
            <p className="mb-4 text-sm text-brand-grey">
              Renewal queued: {queued.map((q) => `${q.plan.name} from ${formatDateIST(q.startDate)}`).join(", ")}
            </p>
          )}
          <div className="flex flex-wrap gap-6">
            {can("subscriptions:suspend") && <SuspendControls memberId={member.id} isSuspended={!!suspended} hasActive={!!current} />}
          </div>
          {can("subscriptions:write") && plans.length > 0 && !suspended && (
            <details className="mt-4 rounded-xl border border-white/5 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-brand-orange">Renew / add plan</summary>
              <div className="mt-4"><RenewForm memberId={member.id} plans={plans} /></div>
            </details>
          )}
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">Subscription history</h2>
          <table className="table">
            <thead><tr><th>Plan</th><th>Period</th><th>Net</th><th>Status</th></tr></thead>
            <tbody>
              {member.subscriptions.length === 0 && <EmptyRow colSpan={4} />}
              {member.subscriptions.map((s) => (
                <tr key={s.id}>
                  <td>{s.plan.name}</td>
                  <td className="muted">{formatDateIST(s.startDate)} → {formatDateIST(s.endDate)}</td>
                  <td>{formatINR(s.pricePaise - s.discountPaise)}</td>
                  <td><StatusBadge status={s.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">Payments</h2>
          <table className="table">
            <thead><tr><th>Receipt</th><th>Amount</th><th>Method</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              {member.payments.length === 0 && <EmptyRow colSpan={5} />}
              {member.payments.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap font-mono text-xs">{p.receiptNo}</td>
                  <td>{formatINR(p.amountPaise)}</td>
                  <td className="muted">{p.method}</td>
                  <td className="muted">{formatDateIST(p.paidAt ?? p.createdAt)}</td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {can("payments:write") && (
            <details className="mt-4 rounded-xl border border-white/5 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-brand-orange">Record payment</summary>
              <div className="mt-4">
                <PaymentForm
                  memberId={member.id}
                  subscriptions={member.subscriptions.slice(0, 5).map((s) => ({ id: s.id, label: `${s.plan.name} (${formatDateIST(s.startDate)})` }))}
                />
              </div>
            </details>
          )}
        </section>

        {can("workouts:read") && (
          <section className="card overflow-x-auto lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Workout plans</h2>
              {can("workouts:write") && <Link href={`/admin/workouts/new?memberId=${member.id}`} className="btn-ghost px-3 py-1 text-xs">+ New plan</Link>}
            </div>
            <table className="table">
              <thead><tr><th>Plan</th><th>Trainer</th><th>Exercises</th><th>Period</th></tr></thead>
              <tbody>
                {workouts.length === 0 && <EmptyRow colSpan={4} text="No workout plan assigned." />}
                {workouts.map((w) => (
                  <tr key={w.id}>
                    <td><Link href={`/admin/workouts/${w.id}`} className="font-medium hover:text-brand-orange">{w.title}</Link></td>
                    <td className="muted">{w.trainer?.fullName ?? "—"}</td>
                    <td>{w._count.exercises}</td>
                    <td className="muted text-xs">{w.startDate ? `${formatDateIST(w.startDate)} → ${formatDateIST(w.endDate)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {can("progress:read") && (
          <section className="card lg:col-span-2">
            <h2 className="mb-3 font-semibold">Progress</h2>
            <ProgressHistory entries={progress.map(toProgressEntry)} canWrite={can("progress:write")} />
            {can("progress:write") && (
              <details className="mt-4 rounded-xl border border-white/5 p-4">
                <summary className="cursor-pointer text-sm font-semibold text-brand-orange">Log progress</summary>
                <div className="mt-4"><ProgressForm memberId={member.id} /></div>
              </details>
            )}
          </section>
        )}

        <section className="card overflow-x-auto lg:col-span-2">
          <h2 className="mb-3 font-semibold">Recent attendance</h2>
          <table className="table">
            <thead><tr><th>Check-in</th><th>Check-out</th><th>Method</th></tr></thead>
            <tbody>
              {member.attendance.length === 0 && <EmptyRow colSpan={3} />}
              {member.attendance.map((a) => (
                <tr key={a.id}>
                  <td>{formatDateIST(a.checkInAt, true)}</td>
                  <td className="muted">{a.checkOutAt ? formatDateIST(a.checkOutAt, true) : "—"}</td>
                  <td className="muted">{a.method}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
