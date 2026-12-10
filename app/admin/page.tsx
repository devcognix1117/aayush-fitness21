import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/rbac";
import { getDashboardStats } from "@/lib/stats";
import { formatINR } from "@/lib/money";
import { addDays, endOfDayIST, formatDateIST } from "@/lib/dates";
import { buildWhatsAppLink, renewalReminderMessage } from "@/lib/whatsapp";
import { KpiCard, PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await requirePagePermission("dashboard:read");
  const now = new Date();
  const [stats, expiring, latestEnquiries] = await Promise.all([
    getDashboardStats(),
    prisma.memberSubscription.findMany({
      where: { status: "ACTIVE", endDate: { gte: now, lte: endOfDayIST(addDays(now, 7)) }, member: { deletedAt: null }, renewedTo: { is: null } },
      orderBy: { endDate: "asc" },
      take: 8,
      include: { member: true, plan: { select: { name: true } } },
    }),
    prisma.enquiry.findMany({ where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Today · ${formatDateIST(now)}`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Active members" value={stats.members.active} hint={`${stats.members.newThisMonth} joined this month`} href="/admin/members?status=active" />
        <KpiCard label="Revenue this month" value={formatINR(stats.revenue.thisMonthPaise)} hint={`${formatINR(stats.revenue.todayPaise)} today`} href="/admin/payments" />
        <KpiCard label="Check-ins today" value={stats.attendance.checkInsToday} hint={`${stats.attendance.inGymNow} in the gym now`} href="/admin/attendance" />
        <KpiCard label="Expiring in 7 days" value={stats.renewals.expiringIn7Days} hint="Renewal reminders due" href="#expiring-soon" />
        <KpiCard label="Open leads" value={stats.leads.open} hint={`${stats.leads.thisMonth} new this month`} href="/admin/enquiries" />
        <KpiCard label="Lead conversion" value={`${stats.leads.conversionRatePct}%`} hint={`${stats.leads.convertedThisMonth} converted this month`} />
        <KpiCard label="Upcoming trials" value={stats.trials.upcoming} hint="Free trial sessions booked" href="/admin/trials" />
        <KpiCard label="Total members" value={stats.members.total} hint={`${stats.members.lapsed} lapsed — win-back list`} href="/admin/members?status=expired" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <section id="expiring-soon" className="card">
          <h2 className="mb-3 font-semibold">Expiring soon</h2>
          <table className="table">
            <thead><tr><th>Member</th><th>Plan</th><th>Ends</th><th /></tr></thead>
            <tbody>
              {expiring.length === 0 && <EmptyRow colSpan={4} text="No renewals due this week 🎉" />}
              {expiring.map((s) => (
                <tr key={s.id}>
                  <td><Link className="hover:text-brand-orange" href={`/admin/members/${s.memberId}`}>{s.member.firstName} {s.member.lastName}</Link></td>
                  <td className="muted">{s.plan.name}</td>
                  <td>{formatDateIST(s.endDate)}</td>
                  <td>
                    <a
                      className="text-xs font-semibold text-brand-orange hover:underline"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={buildWhatsAppLink(s.member.phone, renewalReminderMessage({ firstName: s.member.firstName, planName: s.plan.name, endDate: s.endDate }))}
                    >
                      WhatsApp
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2 className="mb-3 font-semibold">Latest enquiries</h2>
          <table className="table">
            <thead><tr><th>Name</th><th>Source</th><th>Status</th><th>When</th></tr></thead>
            <tbody>
              {latestEnquiries.length === 0 && <EmptyRow colSpan={4} />}
              {latestEnquiries.map((e) => (
                <tr key={e.id}>
                  <td>{e.name}<div className="text-xs text-brand-grey">{e.phone}</div></td>
                  <td className="muted">{e.source}</td>
                  <td><StatusBadge status={e.status} /></td>
                  <td className="muted">{formatDateIST(e.createdAt, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
