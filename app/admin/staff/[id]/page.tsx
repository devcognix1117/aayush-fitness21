import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { staffSelect } from "@/lib/staff";
import { PageHeader, StatusBadge } from "@/components/admin/ui";
import { DeleteButton } from "@/components/admin/form-kit";
import { StaffEditForm, StaffLoginForm } from "@/components/admin/staff-forms";

export const metadata = { title: "Staff member" };

export default async function StaffDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("staff:manage");
  const staff = await prisma.staff.findFirst({ where: { id: params.id, deletedAt: null }, select: staffSelect });
  if (!staff) notFound();
  const isSelf = staff.adminUser?.id === user.id;
  const initial = {
    ...staff,
    joinedAt: staff.joinedAt?.toISOString() ?? null,
    adminUser: staff.adminUser
      ? { id: staff.adminUser.id, email: staff.adminUser.email, isActive: staff.adminUser.isActive, lockedUntil: staff.adminUser.lockedUntil?.toISOString() ?? null }
      : null,
  };

  return (
    <>
      <Link href="/admin/staff" className="text-sm text-brand-grey hover:text-brand-white">← Staff</Link>
      <PageHeader title={staff.fullName} subtitle={`${staff.role.replace(/_/g, " ")} · added ${formatDateIST(staff.createdAt)}${isSelf ? " · this is you" : ""}`}>
        <StatusBadge status={staff.isActive ? "ACTIVE" : "INACTIVE"} />
        {staff.trainer && <Link href={`/admin/trainers/${staff.trainer.id}`} className="btn-ghost">Trainer profile</Link>}
        {!isSelf && (
          <DeleteButton url={`/api/staff/${staff.id}`} label="Archive staff" redirectTo="/admin/staff" confirmText="Archive this staff member? Their login is disabled immediately and their leads are unassigned." />
        )}
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <StaffEditForm initial={initial} isSelf={isSelf} />
        <StaffLoginForm staffId={staff.id} login={initial.adminUser} isSelf={isSelf} />
      </div>
    </>
  );
}
