import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { PageHeader, StatusBadge, EmptyRow, Pagination } from "@/components/admin/ui";
import { MemberCreateForm } from "@/components/admin/forms";
import { dataScopeFor } from "@/lib/staff";
import { isTrainerScope, memberScopeWhere } from "@/lib/scope";

export const metadata = { title: "Members" };
const PAGE_SIZE = 25;

export default async function MembersPage({ searchParams }: { searchParams: { q?: string; status?: string; page?: string } }) {
  const user = await requirePagePermission("members:read");
  const q = searchParams.q?.trim();
  const status = searchParams.status ?? "all";
  const page = Math.max(1, Number(searchParams.page) || 1);
  const now = new Date();
  const scope = await dataScopeFor(user);

  const where: Prisma.MemberWhereInput = { deletedAt: null, ...memberScopeWhere(scope) };
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { memberCode: { contains: q.toUpperCase() } },
    ];
  }
  if (status === "active") where.subscriptions = { some: { status: "ACTIVE", startDate: { lte: now }, endDate: { gte: now } } };
  if (status === "expired") where.subscriptions = { none: { status: { in: ["ACTIVE", "SUSPENDED"] }, endDate: { gte: now } } };
  if (status === "suspended") where.subscriptions = { some: { status: "SUSPENDED" } };

  const canWrite = hasPermission(user.role, "members:write");
  const [members, total, plans, trainers] = await Promise.all([
    prisma.member.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        // Latest plan incl. expired ones, so lapsed members show what they had and when it ended.
        subscriptions: { where: { status: { in: ["ACTIVE", "SUSPENDED", "EXPIRED"] } }, orderBy: { endDate: "desc" }, take: 1, include: { plan: { select: { name: true } } } },
        assignedTrainer: { select: { fullName: true } },
      },
    }),
    prisma.member.count({ where }),
    canWrite ? prisma.membershipPlan.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, pricePaise: true, durationDays: true },
        }) : [],
    canWrite ? prisma.trainer.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true, fullName: true } }) : [],
  ]);

  const qs = new URLSearchParams({ ...(q ? { q } : {}), status }).toString();

  return (
    <>
      <PageHeader title={isTrainerScope(scope) ? "My members" : "Members"} subtitle={`${total} members${isTrainerScope(scope) ? " assigned to you" : ""}`}>
        {canWrite && <MemberCreateForm plans={plans} trainers={trainers} />}
      </PageHeader>

      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search name, mobile or member code" className="input max-w-sm" />
        <select name="status" defaultValue={status} className="input w-auto">
          <option value="all">All</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="suspended">Suspended</option>
        </select>
        <button className="btn-ghost">Filter</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Code</th><th>Name</th><th>Mobile</th><th>Plan</th><th>Status</th><th>Ends</th><th>Trainer</th></tr></thead>
          <tbody>
            {members.length === 0 && <EmptyRow colSpan={7} text="No members match." />}
            {members.map((m) => {
              const sub = m.subscriptions[0];
              const live = sub && sub.endDate >= now;
              return (
                <tr key={m.id}>
                  <td className="font-mono text-xs">{m.memberCode}</td>
                  <td><Link href={`/admin/members/${m.id}`} className="font-medium hover:text-brand-orange">{m.firstName} {m.lastName}</Link></td>
                  <td className="muted">{m.phone}</td>
                  <td>{sub?.plan.name ?? "—"}</td>
                  <td><StatusBadge status={live ? sub.status : "EXPIRED"} /></td>
                  <td className="muted">{sub ? formatDateIST(sub.endDate) : "—"}</td>
                  <td className="muted">{m.assignedTrainer?.fullName ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} baseHref={`/admin/members?${qs}`} />
    </>
  );
}
