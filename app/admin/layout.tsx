import { redirect } from "next/navigation";
import { getSessionUser, hasPermission } from "@/lib/rbac";
import Sidebar, { type NavItem } from "@/components/admin/Sidebar";

export const dynamic = "force-dynamic";

const NAV: Array<NavItem & { permission: Parameters<typeof hasPermission>[1] }> = [
  { href: "/admin", label: "Dashboard", permission: "dashboard:read" },
  { href: "/admin/members", label: "Members", permission: "members:read" },
  { href: "/admin/attendance", label: "Attendance", permission: "attendance:read" },
  { href: "/admin/payments", label: "Payments", permission: "payments:read" },
  { href: "/admin/enquiries", label: "Enquiries", permission: "enquiries:read" },
  { href: "/admin/trials", label: "Trials", permission: "trials:read" },
  { href: "/admin/plans", label: "Plans", permission: "plans:read" },
  { href: "/admin/workouts", label: "Workouts", permission: "workouts:read" },
  { href: "/admin/progress", label: "Progress", permission: "progress:read" },
  { href: "/admin/trainers", label: "Trainers", permission: "trainers:read" },
  { href: "/admin/blog", label: "Blog", permission: "content:read" },
  { href: "/admin/gallery", label: "Gallery", permission: "content:read" },
  { href: "/admin/testimonials", label: "Testimonials", permission: "content:read" },
  { href: "/admin/staff", label: "Staff", permission: "staff:manage" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const items = NAV.filter((n) => hasPermission(user.role, n.permission)).map(({ href, label }) => ({ href, label }));

  return (
    <div className="flex min-h-screen">
      <Sidebar items={items} userName={user.name} role={user.role} />
      <main className="flex-1 overflow-x-auto px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
