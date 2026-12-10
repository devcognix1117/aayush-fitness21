import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatINR } from "@/lib/money";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { PlanActiveToggle, PlanForm } from "@/components/admin/forms";

export const metadata = { title: "Plans" };

export default async function PlansPage() {
  const user = await requirePagePermission("plans:read");
  const canWrite = hasPermission(user.role, "plans:write");
  const plans = await prisma.membershipPlan.findMany({
    where: { deletedAt: null },
    orderBy: [{ sortOrder: "asc" }, { pricePaise: "asc" }],
    include: { _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } } },
  });

  return (
    <>
      <PageHeader title="Membership plans" subtitle="Price changes apply to new subscriptions only. Owner approval required before changing public prices." />
      <div className="card mb-6 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Plan</th><th>Price</th><th>Duration</th><th>Per month</th><th>Active subs</th><th>Status</th>{canWrite && <th />}</tr></thead>
          <tbody>
            {plans.length === 0 && <EmptyRow colSpan={7} text="No plans yet — run the seed." />}
            {plans.map((p) => (
              <tr key={p.id}>
                <td>
                  <p className="font-medium">{p.name}{p.isPersonalTraining && <span className="badge ml-2 bg-brand-orange/15 text-brand-orange">PT</span>}</p>
                  <p className="text-xs text-brand-grey">{p.features.join(" · ")}</p>
                </td>
                <td className="font-semibold">{formatINR(p.pricePaise)}</td>
                <td className="muted">{p.durationDays} days</td>
                <td className="muted">{formatINR(Math.round((p.pricePaise / p.durationDays) * 30))}</td>
                <td>{p._count.subscriptions}</td>
                <td><StatusBadge status={p.isActive ? "ACTIVE" : "EXPIRED"} /></td>
                {canWrite && <td><PlanActiveToggle id={p.id} isActive={p.isActive} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canWrite && <PlanForm />}
    </>
  );
}
