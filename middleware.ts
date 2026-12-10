import { NextResponse } from "next/server";
import { withAuth } from "next-auth/middleware";
import { hasPermission, permissionForAdminPath, defaultAdminPath } from "@/lib/permissions";

/**
 * Protects every /admin route:
 *  1. No session → redirect to /login (handled by withAuth `authorized`).
 *  2. Session but role lacks the page's permission → redirect to the first page they can see.
 * API routes enforce permissions themselves via requirePermission() (defence in depth).
 */
export default withAuth(
  function middleware(req) {
    const { pathname } = req.nextUrl;
    const role = req.nextauth.token?.role;
    if (pathname === "/admin/forbidden") return NextResponse.next();

    const needed = permissionForAdminPath(pathname);
    if (needed && !hasPermission(role, needed)) {
      const fallback = defaultAdminPath(role);
      const target = fallback === pathname || fallback.startsWith("/login") ? "/admin/forbidden" : fallback;
      return NextResponse.redirect(new URL(target, req.url));
    }
    const res = NextResponse.next();
    res.headers.set("Cache-Control", "no-store");
    return res;
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token?.uid && !!token?.role,
    },
    pages: { signIn: "/login" },
  },
);

export const config = {
  matcher: ["/admin/:path*"],
};
