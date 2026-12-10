import { handle, json } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { getDashboardStats } from "@/lib/stats";

export const dynamic = "force-dynamic";

// GET /api/dashboard/stats — KPIs for the admin dashboard (all money in paise)
export const GET = handle(async () => {
  await requirePermission("dashboard:read");
  return json(await getDashboardStats());
});
