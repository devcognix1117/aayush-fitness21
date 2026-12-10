import { beforeEach, describe, expect, it, vi } from "vitest";

const getServerSession = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => getServerSession(...args) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { PERMISSIONS, ROLES, ROLE_PERMISSIONS, defaultAdminPath, hasPermission, permissionForAdminPath } from "@/lib/permissions";
import { requirePagePermission, requirePermission } from "@/lib/rbac";
import { ApiError } from "@/lib/api";

describe("permission matrix", () => {
  it("SUPER_ADMIN has every permission", () => {
    for (const p of PERMISSIONS) expect(hasPermission("SUPER_ADMIN", p)).toBe(true);
  });

  it("only SUPER_ADMIN manages staff", () => {
    for (const r of ROLES) expect(hasPermission(r, "staff:manage")).toBe(r === "SUPER_ADMIN");
  });

  it("every role's permissions are known permissions", () => {
    for (const r of ROLES) for (const p of ROLE_PERMISSIONS[r]) expect(PERMISSIONS).toContain(p);
  });

  it("content managers manage website content and trainer profiles, not members", () => {
    expect(hasPermission("CONTENT_MANAGER", "content:write")).toBe(true);
    expect(hasPermission("CONTENT_MANAGER", "trainers:write")).toBe(true);
    expect(hasPermission("CONTENT_MANAGER", "members:read")).toBe(false);
    expect(hasPermission("CONTENT_MANAGER", "progress:read")).toBe(false);
  });

  it("trainers handle workouts + progress but not money or content", () => {
    for (const p of ["workouts:read", "workouts:write", "progress:read", "progress:write"] as const) expect(hasPermission("TRAINER", p)).toBe(true);
    for (const p of ["payments:read", "content:write", "plans:write", "trainers:write"] as const) expect(hasPermission("TRAINER", p)).toBe(false);
  });

  it("reception can't see body measurements or edit content", () => {
    expect(hasPermission("RECEPTION", "progress:read")).toBe(false);
    expect(hasPermission("RECEPTION", "content:write")).toBe(false);
    expect(hasPermission("RECEPTION", "trainers:read")).toBe(true);
  });

  it("deny by default for unknown roles", () => {
    expect(hasPermission("HACKER", "dashboard:read")).toBe(false);
    expect(hasPermission(null, "dashboard:read")).toBe(false);
    expect(hasPermission(undefined, "members:read")).toBe(false);
  });
});

describe("admin route → permission", () => {
  it.each([
    ["/admin", "dashboard:read"],
    ["/admin/staff", "staff:manage"],
    ["/admin/staff/abc", "staff:manage"],
    ["/admin/trainers/abc", "trainers:read"],
    ["/admin/blog/new", "content:read"],
    ["/admin/gallery", "content:read"],
    ["/admin/testimonials", "content:read"],
    ["/admin/workouts/x", "workouts:read"],
    ["/admin/progress", "progress:read"],
    ["/admin/members/1", "members:read"],
  ])("%s needs %s", (path, perm) => {
    expect(permissionForAdminPath(path)).toBe(perm);
  });

  it("doesn't match on bare prefixes", () => {
    expect(permissionForAdminPath("/admin/staffing")).toBe("dashboard:read");
    expect(permissionForAdminPath("/public")).toBeNull();
  });

  it("lands each role on a page it can see", () => {
    expect(defaultAdminPath("SUPER_ADMIN")).toBe("/admin");
    expect(defaultAdminPath("CONTENT_MANAGER")).toBe("/admin/blog");
    expect(defaultAdminPath("TRAINER")).toBe("/admin/progress");
    expect(defaultAdminPath("NOPE")).toBe("/login?error=forbidden");
    for (const r of ROLES) expect(hasPermission(r, permissionForAdminPath(defaultAdminPath(r))!)).toBe(true);
  });
});

describe("requirePermission / requirePagePermission", () => {
  beforeEach(() => getServerSession.mockReset());

  it("401 without a session", async () => {
    getServerSession.mockResolvedValue(null);
    const err = await requirePermission("members:read").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
  });

  it("403 when the role lacks a permission", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "TRAINER", email: "t@x.in", name: "T" } });
    const err = await requirePermission("workouts:write", "staff:manage").catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.message).toContain("staff:manage");
    expect(err.message).not.toContain("workouts:write");
  });

  it("returns the session user when allowed", async () => {
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "GYM_MANAGER", email: "m@x.in", name: "M" } });
    await expect(requirePermission("trainers:write", "progress:read")).resolves.toEqual({ id: "u1", role: "GYM_MANAGER", email: "m@x.in", name: "M" });
  });

  it("pages redirect instead of throwing", async () => {
    getServerSession.mockResolvedValue(null);
    await expect(requirePagePermission("members:read")).rejects.toThrow("REDIRECT:/login");
    getServerSession.mockResolvedValue({ user: { id: "u1", role: "CONTENT_MANAGER" } });
    await expect(requirePagePermission("members:read")).rejects.toThrow("REDIRECT:/admin/forbidden");
    await expect(requirePagePermission("content:write")).resolves.toMatchObject({ id: "u1" });
  });
});
