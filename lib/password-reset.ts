// Admin password reset: hashed, single-use, 30-minute tokens.
//  - Only SHA-256(token) is stored; the raw token exists solely in the emailed link.
//  - Issuing a new token invalidates any earlier unused ones for that user.
//  - Redeeming is an atomic "claim" (UPDATE … WHERE usedAt IS NULL AND expiresAt > now), so a token
//    can never be used twice even under concurrent requests.
//  - Callers must always return GENERIC_RESET_RESPONSE so the endpoint never reveals whether an
//    email belongs to a staff account (no user enumeration).
import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { sendEmail, type EmailMessage } from "@/lib/email";

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const RESET_TOKEN_BYTES = 32;
const BCRYPT_ROUNDS = 12;

export const GENERIC_RESET_RESPONSE = {
  ok: true,
  message: "If an account exists for that email, we've sent a password reset link. It expires in 30 minutes.",
} as const;

export const INVALID_TOKEN_MESSAGE = "This reset link is invalid or has expired. Please request a new one.";

export function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(RESET_TOKEN_BYTES).toString("base64url");
  return { token, tokenHash: hashResetToken(token) };
}

export function isTokenUsable(record: { expiresAt: Date; usedAt: Date | null } | null | undefined, now = new Date()): boolean {
  return !!record && record.usedAt === null && record.expiresAt.getTime() > now.getTime();
}

/** Never trust the Host header for links in emails (host-header injection) — use the configured URL. */
export function resetBaseUrl(fallbackOrigin?: string): string {
  const configured = process.env.APP_URL ?? process.env.NEXTAUTH_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") throw new Error("NEXTAUTH_URL (or APP_URL) must be set in production");
  return (fallbackOrigin ?? "http://localhost:3000").replace(/\/$/, "");
}

export function buildResetEmail(args: { to: string; name: string; link: string }): EmailMessage {
  const text =
    `Hi ${args.name},\n\n` +
    `Someone (hopefully you) asked to reset the password for your Aayush Fitness Centre staff account.\n\n` +
    `Reset it here (link valid for 30 minutes, single use):\n${args.link}\n\n` +
    `If you didn't ask for this, you can ignore this email — your password won't change.\n`;
  const html =
    `<p>Hi ${escapeHtml(args.name)},</p>` +
    `<p>Someone (hopefully you) asked to reset the password for your Aayush Fitness Centre staff account.</p>` +
    `<p><a href="${escapeHtml(args.link)}">Reset your password</a> — valid for 30 minutes, single use.</p>` +
    `<p>If you didn't ask for this, you can ignore this email.</p>`;
  return { to: args.to, subject: "Reset your Aayush Fitness staff password", text, html };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export type ResetDeps = {
  db?: PrismaClient;
  send?: (msg: EmailMessage) => Promise<unknown>;
  now?: () => Date;
};

/**
 * Issue a reset token + email if (and only if) the email belongs to an active staff login.
 * Returns whether an email was sent — for tests/logging only; NEVER expose it to the client.
 */
export async function requestPasswordReset(
  input: { email: string; ipHash?: string | null; baseUrl: string },
  deps: ResetDeps = {},
): Promise<{ sent: boolean }> {
  const db = deps.db ?? prisma;
  const send = deps.send ?? sendEmail;
  const now = deps.now?.() ?? new Date();
  const email = input.email.trim().toLowerCase();

  const user = await db.adminUser.findUnique({ where: { email }, include: { staff: true } });
  const eligible = !!user && !user.deletedAt && user.isActive && user.staff.isActive && !user.staff.deletedAt;
  if (!user || !eligible) return { sent: false };

  const { token, tokenHash } = generateResetToken();
  await db.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({ where: { adminUserId: user.id, usedAt: null }, data: { usedAt: now } });
    await tx.passwordResetToken.create({
      data: { adminUserId: user.id, tokenHash, expiresAt: new Date(now.getTime() + RESET_TOKEN_TTL_MS), ipHash: input.ipHash ?? null },
    });
    await writeAudit({ actorId: user.id, action: "auth.password_reset_requested", entityType: "AdminUser", entityId: user.id }, tx);
  });

  const link = `${input.baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    await send(buildResetEmail({ to: user.email, name: user.staff.fullName, link }));
  } catch (err) {
    // Don't surface delivery failures to the client (would leak account existence).
    console.error("[password-reset] email delivery failed", err);
  }
  return { sent: true };
}

/** Redeem a token and set the new password. Throws ApiError(400) for any invalid/expired/used token. */
export async function resetPasswordWithToken(
  input: { token: string; password: string },
  deps: ResetDeps = {},
): Promise<{ adminUserId: string }> {
  const db = deps.db ?? prisma;
  const now = deps.now?.() ?? new Date();
  const tokenHash = hashResetToken(input.token);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  return db.$transaction(async (tx) => {
    // Atomic single-use claim.
    const claim = await tx.passwordResetToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (claim.count !== 1) throw new ApiError(400, INVALID_TOKEN_MESSAGE);

    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { adminUser: { include: { staff: true } } },
    });
    const user = record?.adminUser;
    if (!user || user.deletedAt || !user.isActive || !user.staff.isActive || user.staff.deletedAt) {
      throw new ApiError(400, INVALID_TOKEN_MESSAGE);
    }

    await tx.adminUser.update({
      where: { id: user.id },
      data: { passwordHash, passwordChangedAt: now, failedLoginCount: 0, lockedUntil: null },
    });
    // Burn every other outstanding token for this user.
    await tx.passwordResetToken.updateMany({ where: { adminUserId: user.id, usedAt: null }, data: { usedAt: now } });
    await writeAudit({ actorId: user.id, action: "auth.password_reset", entityType: "AdminUser", entityId: user.id }, tx);
    return { adminUserId: user.id };
  });
}

/** Pad a response to a minimum duration so "account exists" and "doesn't exist" take similar time. */
export async function padResponseTime(startedAt: number, minMs = 400) {
  const elapsed = Date.now() - startedAt;
  if (elapsed < minMs) await new Promise((r) => setTimeout(r, minMs - elapsed));
}
