import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { DeleteButton } from "@/components/admin/form-kit";
import { TrainerForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Trainer" };

export default async function TrainerDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("trainers:read");
  const canWrite = hasPermission(user.role, "trainers:write");
  const trainer = await prisma.trainer.findFirst({
    where: { id: params.id, deletedAt: null },
    include: { members: { where: { deletedAt: null }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true, memberCode: true } } },
  });
  if (!trainer) notFound();
  const staffOptions = canWrite
    ? await prisma.staff.findMany({
        where: { deletedAt: null, isActive: true, OR: [{ trainer: { is: null } }, { id: trainer.staffId ?? "" }] },
        orderBy: { fullName: "asc" },
        select: { id: true, fullName: true },
      })
    : [];

  return (
    <>
      <Link href="/admin/trainers" className="text-sm text-brand-grey hover:text-brand-white">← Trainers</Link>
      <PageHeader title={trainer.fullName} subtitle={`/${trainer.slug} · ${trainer.experienceYears} yrs experience`}>
        <StatusBadge status={trainer.isActive ? "ACTIVE" : "INACTIVE"} />
        {canWrite && (
          <DeleteButton url={`/api/trainers/${trainer.id}`} label="Archive trainer" redirectTo="/admin/trainers" confirmText="Archive this trainer? Their members will be unassigned." />
        )}
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {canWrite ? (
            <TrainerForm
              initial={{
                id: trainer.id,
                fullName: trainer.fullName,
                slug: trainer.slug,
                staffId: trainer.staffId,
                specializations: trainer.specializations,
                certifications: trainer.certifications,
                experienceYears: trainer.experienceYears,
                bio: trainer.bio,
                photoUrl: trainer.photoUrl,
                isActive: trainer.isActive,
                isFeatured: trainer.isFeatured,
              }}
              staffOptions={staffOptions}
            />
          ) : (
            <div className="card space-y-2 text-sm">
              <p>{trainer.bio ?? "No bio."}</p>
              <p className="muted">{trainer.specializations.join(" · ")}</p>
              <p className="muted">{trainer.certifications.join(" · ")}</p>
            </div>
          )}
        </div>
        <section className="card overflow-x-auto">
          <h2 className="mb-3 font-semibold">Assigned members ({trainer.members.length})</h2>
          <table className="table">
            <tbody>
              {trainer.members.length === 0 && <EmptyRow colSpan={2} text="No members assigned." />}
              {trainer.members.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/admin/members/${m.id}`} className="hover:text-brand-orange">{m.firstName} {m.lastName}</Link></td>
                  <td className="font-mono text-xs text-brand-grey">{m.memberCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
