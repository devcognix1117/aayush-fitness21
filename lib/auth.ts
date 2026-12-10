import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit, LIMITS } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";
import type { Role } from "@/lib/permissions";

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(200),
});

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 }, // 12h staff sessions
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Staff login",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        if (!(await rateLimit(`login:${email}`, LIMITS.login.limit, LIMITS.login.windowMs)).ok) return null;

        const user = await prisma.adminUser.findUnique({
          where: { email },
          include: { staff: true },
        });
        // Constant-ish time: still run bcrypt on unknown users.
        if (!user || user.deletedAt || !user.isActive || !user.staff.isActive || user.staff.deletedAt) {
          await bcrypt.compare(password, "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.6sQp0bWZ0h9o8x7p3m3Y9yQe1vXy");
          return null;
        }
        if (user.lockedUntil && user.lockedUntil > new Date()) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
          const failed = user.failedLoginCount + 1;
          await prisma.adminUser.update({
            where: { id: user.id },
            data: {
              failedLoginCount: failed >= MAX_FAILED ? 0 : failed,
              lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
            },
          });
          await writeAudit({ actorId: user.id, action: "auth.login_failed", entityType: "AdminUser", entityId: user.id });
          return null;
        }

        await prisma.adminUser.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
        });
        await writeAudit({ actorId: user.id, action: "auth.login", entityType: "AdminUser", entityId: user.id });

        return { id: user.id, email: user.email, name: user.staff.fullName, role: user.staff.role as Role };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.role = user.role;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.uid && token.role) {
        session.user.id = token.uid;
        session.user.role = token.role;
      }
      return session;
    },
  },
};

export const BCRYPT_ROUNDS = 12;
export const hashPassword = (plain: string) => bcrypt.hash(plain, BCRYPT_ROUNDS);
