import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { PageHeader, EmptyRow, Pagination } from "@/components/admin/ui";
import { dataScopeFor } from "@/lib/staff";
import { workoutScopeWhere } from "@/lib/scope";

export const metadata = { title: "Workouts" };
const PAGE_SIZE = 25;

export default async function WorkoutsPage({ searchParams }: { searchParams: { q?: string; view?: string; page?: string } }) {
  const user = await requirePagePermission("workouts:read");
  const canWrite = hasPermission(user.role, "workouts:write");
  const q = searchParams.q?.trim();
  const view = searchParams.view === "templates" ? "templates" : searchParams.view === "assigned" ? "assigned" : "all";
  const page = Math.max(1, Number(searchParams.page) || 1);

  const scope = await dataScopeFor(user);
  const where: Prisma.WorkoutPlanWhereInput = { deletedAt: null, AND: [workoutScopeWhere(scope)] };
  if (view === "templates") where.isTemplate = true;
  if (view === "assigned") where.isTemplate = false;
  if (q) {
    where.OR = [
      { title: { contains: q, mode: "insensitive" } },
      { member: { firstName: { contains: q, mode: "insensitive" } } },
      { member: { memberCode: { contains: q.toUpperCase() } } },
    ];
  }
  const [plans, total] = await Promise.all([
    prisma.workoutPlan.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        member: { select: { id: true, firstName: true, lastName: true, memberCode: true } },
        trainer: { select: { fullName: true } },
        _count: { select: { exercises: true } },
      },
    }),
    prisma.workoutPlan.count({ where }),
  ]);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), view }).toString();

  return (
    <>
      <PageHeader title="Workout plans" subtitle={`${total} plans`}>
        {canWrite && <Link href="/admin/workouts/new" className="btn-primary">+ New plan</Link>}
      </PageHeader>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search title, member name or code" className="input max-w-sm" />
        <select name="view" defaultValue={view} className="input w-auto">
          <option value="all">All</option>
          <option value="assigned">Assigned to members</option>
          <option value="templates">Templates</option>
        </select>
        <button className="btn-ghost">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Plan</th><th>Member</th><th>Trainer</th><th>Exercises</th><th>Period</th><th>Updated</th></tr></thead>
          <tbody>
            {plans.length === 0 && <EmptyRow colSpan={6} text="No workout plans yet." />}
            {plans.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/admin/workouts/${p.id}`} className="font-medium hover:text-brand-orange">{p.title}</Link>
                  {p.isTemplate && <span className="badge ml-2 bg-sky-500/15 text-sky-300">Template</span>}
                  {p.goal && <p className="text-xs text-brand-grey">{p.goal}</p>}
                </td>
                <td>{p.member ? <Link href={`/admin/members/${p.member.id}`} className="hover:text-brand-orange">{p.member.firstName} {p.member.lastName} <span className="font-mono text-xs text-brand-grey">{p.member.memberCode}</span></Link> : "—"}</td>
                <td className="muted">{p.trainer?.fullName ?? "—"}</td>
                <td>{p._count.exercises}</td>
                <td className="muted text-xs">{p.startDate ? `${formatDateIST(p.startDate)} → ${formatDateIST(p.endDate)}` : "—"}</td>
                <td className="muted text-xs">{formatDateIST(p.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} baseHref={`/admin/workouts?${qs}`} />
    </>
  );
}
