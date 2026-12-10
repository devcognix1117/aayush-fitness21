import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { endOfDayIST, formatDateIST, startOfDayIST } from "@/lib/dates";
import { PageHeader, EmptyRow } from "@/components/admin/ui";
import { CheckInForm, CheckOutButton } from "@/components/admin/forms";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: { date?: string } }) {
  const user = await requirePagePermission("attendance:read");
  const canWrite = hasPermission(user.role, "attendance:write");
  const day = searchParams.date ? new Date(`${searchParams.date}T12:00:00+05:30`) : new Date();
  const valid = !Number.isNaN(day.getTime());
  const d = valid ? day : new Date();

  const rows = await prisma.attendance.findMany({
    where: { checkInAt: { gte: startOfDayIST(d), lte: endOfDayIST(d) } },
    orderBy: { checkInAt: "desc" },
    include: { member: { select: { id: true, memberCode: true, firstName: true, lastName: true } } },
  });
  const inside = rows.filter((r) => !r.checkOutAt).length;

  return (
    <>
      <PageHeader title="Attendance" subtitle={`${formatDateIST(d)} · ${rows.length} check-ins · ${inside} currently inside`}>
        <form className="flex gap-2">
          <input type="date" name="date" defaultValue={searchParams.date} className="input w-auto" />
          <button className="btn-ghost">Go</button>
        </form>
      </PageHeader>

      {canWrite && (
        <div className="mb-6">
          <CheckInForm canOverride={hasPermission(user.role, "subscriptions:suspend")} />
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Time in</th><th>Member</th><th>Code</th><th>Time out</th><th>Method</th></tr></thead>
          <tbody>
            {rows.length === 0 && <EmptyRow colSpan={5} text="No check-ins for this day." />}
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.checkInAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</td>
                <td><Link href={`/admin/members/${r.member.id}`} className="hover:text-brand-orange">{r.member.firstName} {r.member.lastName}</Link></td>
                <td className="font-mono text-xs">{r.member.memberCode}</td>
                <td>
                  {r.checkOutAt
                    ? r.checkOutAt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })
                    : canWrite ? <CheckOutButton attendanceId={r.id} /> : <span className="muted">Inside</span>}
                </td>
                <td className="muted">{r.method}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
