import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { toProgressEntry } from "@/lib/progress";
import { decimalToNumber } from "@/lib/services/workouts";
import { PageHeader, EmptyRow } from "@/components/admin/ui";
import ProgressHistory from "@/components/admin/ProgressHistory";
import { ProgressForm } from "@/components/admin/progress-forms";
import { dataScopeFor } from "@/lib/staff";
import { memberScopeWhere, progressScopeWhere } from "@/lib/scope";

export const metadata = { title: "Progress" };

export default async function ProgressPage({ searchParams }: { searchParams: { q?: string; memberId?: string } }) {
  const user = await requirePagePermission("progress:read");
  const canWrite = hasPermission(user.role, "progress:write");
  const q = searchParams.q?.trim();
  const scope = await dataScopeFor(user);

  const selected = searchParams.memberId
    ? await prisma.member.findFirst({
        where: { id: searchParams.memberId, deletedAt: null, ...memberScopeWhere(scope) },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          memberCode: true,
          fitnessGoal: true,
          progress: { orderBy: { recordedAt: "desc" }, take: 100, include: { recordedBy: { select: { staff: { select: { fullName: true } } } } } },
        },
      })
    : null;

  const matches = q
    ? await prisma.member.findMany({
        where: {
          deletedAt: null,
          ...memberScopeWhere(scope),
          OR: [
            { firstName: { contains: q, mode: "insensitive" } },
            { lastName: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
            { memberCode: { contains: q.toUpperCase() } },
          ],
        },
        take: 20,
        orderBy: { firstName: "asc" },
        select: { id: true, firstName: true, lastName: true, memberCode: true, phone: true },
      })
    : [];

  const recent = selected
    ? []
    : await prisma.memberProgress.findMany({
        where: { AND: [{ member: { deletedAt: null } }, progressScopeWhere(scope)] },
        orderBy: { recordedAt: "desc" },
        take: 30,
        include: { member: { select: { id: true, firstName: true, lastName: true, memberCode: true } } },
      });

  return (
    <>
      <PageHeader title="Member progress" subtitle="Log weight, body measurements and notes. Body data is personal — only share with the member." />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Find member by name, mobile or code" className="input max-w-sm" />
        <button className="btn-ghost">Search</button>
        {selected && <Link href="/admin/progress" className="btn-ghost">Clear</Link>}
      </form>

      {matches.length > 0 && (
        <div className="card mb-6 overflow-x-auto p-0">
          <table className="table">
            <tbody>
              {matches.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/admin/progress?memberId=${m.id}`} className="font-medium hover:text-brand-orange">{m.firstName} {m.lastName}</Link></td>
                  <td className="font-mono text-xs text-brand-grey">{m.memberCode}</td>
                  <td className="muted">{m.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q && matches.length === 0 && <p className="mb-6 text-sm text-brand-grey">No members match “{q}”.</p>}

      {selected ? (
        <div className="space-y-6">
          <section className="card">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{selected.firstName} {selected.lastName} <span className="font-mono text-xs text-brand-grey">{selected.memberCode}</span></h2>
                {selected.fitnessGoal && <p className="text-sm text-brand-grey">Goal: {selected.fitnessGoal}</p>}
              </div>
              <Link href={`/admin/members/${selected.id}`} className="btn-ghost">Member profile</Link>
            </div>
            {canWrite && <ProgressForm memberId={selected.id} />}
          </section>
          <section className="card">
            <h2 className="mb-3 font-semibold">History</h2>
            <ProgressHistory entries={selected.progress.map(toProgressEntry)} canWrite={canWrite} />
          </section>
        </div>
      ) : (
        <section className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">Recently logged</h2>
          <table className="table">
            <thead><tr><th>Date</th><th>Member</th><th>Weight</th><th>Body fat %</th><th>Waist</th><th>Notes</th></tr></thead>
            <tbody>
              {recent.length === 0 && <EmptyRow colSpan={6} text="Nothing logged yet — search for a member above." />}
              {recent.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{formatDateIST(r.recordedAt)}</td>
                  <td><Link href={`/admin/progress?memberId=${r.member.id}`} className="hover:text-brand-orange">{r.member.firstName} {r.member.lastName}</Link></td>
                  <td>{decimalToNumber(r.weightKg) ?? "—"}</td>
                  <td>{decimalToNumber(r.bodyFatPct) ?? "—"}</td>
                  <td>{decimalToNumber(r.waistCm) ?? "—"}</td>
                  <td className="max-w-xs text-xs text-brand-grey">{r.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
