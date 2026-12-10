import "server-only";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { hasPermission, type Permission, type Role } from "@/lib/permissions";

// Re-export the matrix so callers can `import { ROLE_PERMISSIONS } from "@/lib/rbac"`.
export {
  ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasPermission,
  permissionForAdminPath,
  defaultAdminPath,
  type Permission,
  type Role,
} from "@/lib/permissions";

export type SessionUser = { id: string; email: string; name: string; role: Role };

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session.user.role) return null;
  return {
    id: session.user.id,
    email: session.user.email ?? "",
    name: session.user.name ?? "",
    role: session.user.role,
  };
}

/**
 * For route handlers / server actions. Throws ApiError(401|403) which `handle()` turns
 * into a JSON response. Returns the authenticated user for audit logging.
 */
export async function requirePermission(...permissions: Permission[]): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "Authentication required");
  const missing = permissions.filter((p) => !hasPermission(user.role, p));
  if (missing.length) throw new ApiError(403, `Missing permission: ${missing.join(", ")}`);
  return user;
}

/** For server components (pages). Redirects instead of throwing. */
export async function requirePagePermission(permission: Permission): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!hasPermission(user.role, permission)) redirect("/admin/forbidden");
  return user;
}
