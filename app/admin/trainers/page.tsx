import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { TrainerForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Trainers" };

export default async function TrainersPage() {
  const user = await requirePagePermission("trainers:read");
  const canWrite = hasPermission(user.role, "trainers:write");
  const [trainers, staffOptions] = await Promise.all([
    prisma.trainer.findMany({
      where: { deletedAt: null },
      orderBy: [{ isActive: "desc" }, { isFeatured: "desc" }, { fullName: "asc" }],
      include: { _count: { select: { members: { where: { deletedAt: null } }, workoutPlans: { where: { deletedAt: null } } } }, staff: { select: { fullName: true } } },
    }),
    canWrite
      ? prisma.staff.findMany({ where: { deletedAt: null, isActive: true, trainer: { is: null } }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } })
      : [],
  ]);

  return (
    <>
      <PageHeader title="Trainers" subtitle="Trainer profiles shown on the website and used for member assignment">
        {canWrite && <TrainerForm staffOptions={staffOptions} />}
      </PageHeader>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Trainer</th><th>Specializations</th><th>Experience</th><th>Members</th><th>Plans</th><th>Status</th></tr></thead>
          <tbody>
            {trainers.length === 0 && <EmptyRow colSpan={6} text="No trainers yet." />}
            {trainers.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/admin/trainers/${t.id}`} className="font-medium hover:text-brand-orange">{t.fullName}</Link>
                  {t.isFeatured && <span className="badge ml-2 bg-brand-orange/15 text-brand-orange">Featured</span>}
                  <p className="text-xs text-brand-grey">{t.staff ? `Login: ${t.staff.fullName}` : "No linked staff"}</p>
                </td>
                <td className="muted text-xs">{t.specializations.join(" · ") || "—"}</td>
                <td className="muted">{t.experienceYears} yrs</td>
                <td>{t._count.members}</td>
                <td>{t._count.workoutPlans}</td>
                <td><StatusBadge status={t.isActive ? "ACTIVE" : "INACTIVE"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
