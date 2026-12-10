import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { staffSelect } from "@/lib/staff";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { StaffCreateForm } from "@/components/admin/staff-forms";

export const metadata = { title: "Staff" };

export default async function StaffPage({ searchParams }: { searchParams: { q?: string; all?: string } }) {
  await requirePagePermission("staff:manage");
  const q = searchParams.q?.trim();
  const showAll = searchParams.all === "1";
  const where: Prisma.StaffWhereInput = { deletedAt: null, ...(showAll ? {} : { isActive: true }) };
  if (q) where.OR = [{ fullName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }];
  const staff = await prisma.staff.findMany({ where, orderBy: [{ isActive: "desc" }, { role: "asc" }, { fullName: "asc" }], select: staffSelect, take: 200 });
  const now = new Date();

  return (
    <>
      <PageHeader title="Staff" subtitle={`${staff.length} ${showAll ? "staff (incl. inactive)" : "active staff"} · role changes apply at next login`}>
        <StaffCreateForm />
      </PageHeader>
      <form className="mb-4 flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Search name, email or mobile" className="input max-w-sm" />
        <label className="flex items-center gap-2 text-sm text-brand-grey"><input type="checkbox" name="all" value="1" defaultChecked={showAll} /> Include inactive</label>
        <button className="btn-ghost">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>Login</th><th>Last login</th><th>Status</th></tr></thead>
          <tbody>
            {staff.length === 0 && <EmptyRow colSpan={6} />}
            {staff.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/admin/staff/${s.id}`} className="font-medium hover:text-brand-orange">{s.fullName}</Link>
                  {s.designation && <p className="text-xs text-brand-grey">{s.designation}</p>}
                </td>
                <td className="text-xs">{s.role.replace(/_/g, " ")}</td>
                <td className="muted text-xs">{s.email ?? "—"}<br />{s.phone ?? ""}</td>
                <td className="text-xs">
                  {s.adminUser ? (
                    <>
                      {s.adminUser.email}
                      {!s.adminUser.isActive && <span className="ml-1 text-red-300">(disabled)</span>}
                      {s.adminUser.lockedUntil && s.adminUser.lockedUntil > now && <span className="ml-1 text-amber-300">(locked)</span>}
                    </>
                  ) : (
                    <span className="text-brand-grey">No login</span>
                  )}
                </td>
                <td className="muted text-xs">{s.adminUser?.lastLoginAt ? formatDateIST(s.adminUser.lastLoginAt, true) : "—"}</td>
                <td><StatusBadge status={s.isActive ? "ACTIVE" : "INACTIVE"} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
