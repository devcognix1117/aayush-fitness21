import { createHash } from "crypto";
import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  GENERIC_RESET_RESPONSE,
  RESET_TOKEN_TTL_MS,
  buildResetEmail,
  generateResetToken,
  hashResetToken,
  isTokenUsable,
  requestPasswordReset,
  resetPasswordWithToken,
} from "@/lib/password-reset";
import { ApiError } from "@/lib/api";

type Token = { id: string; adminUserId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null; ipHash: string | null };
type User = {
  id: string;
  email: string;
  passwordHash: string;
  isActive: boolean;
  deletedAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  passwordChangedAt: Date | null;
  staff: { fullName: string; isActive: boolean; deletedAt: Date | null };
};

function matches(t: Token, where: Record<string, any>, ) {
  if (where.adminUserId && t.adminUserId !== where.adminUserId) return false;
  if (where.tokenHash && t.tokenHash !== where.tokenHash) return false;
  if ("usedAt" in where && where.usedAt === null && t.usedAt !== null) return false;
  if (where.expiresAt?.gt && !(t.expiresAt > where.expiresAt.gt)) return false;
  return true;
}

function makeDb(users: User[]) {
  const tokens: Token[] = [];
  const audits: Array<{ action: string }> = [];
  const db: any = {
    adminUser: {
      findUnique: vi.fn(async ({ where }: any) => users.find((u) => u.email === where.email) ?? null),
      update: vi.fn(async ({ where, data }: any) => Object.assign(users.find((u) => u.id === where.id)!, data)),
    },
    passwordResetToken: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const t of tokens) if (matches(t, where)) Object.assign(t, data), count++;
        return { count };
      }),
      create: vi.fn(async ({ data }: any) => {
        const t = { id: `t${tokens.length}`, usedAt: null, ipHash: null, ...data };
        tokens.push(t);
        return t;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const t = tokens.find((x) => x.tokenHash === where.tokenHash);
        return t ? { ...t, adminUser: users.find((u) => u.id === t.adminUserId) } : null;
      }),
    },
    auditLog: { create: vi.fn(async ({ data }: any) => audits.push(data)) },
  };
  db.$transaction = vi.fn(async (fn: (tx: unknown) => unknown) => fn(db));
  return { db, tokens, audits };
}

const user = (over: Partial<User> = {}): User => ({
  id: "u1",
  email: "owner@aayushfitness.in",
  passwordHash: "old",
  isActive: true,
  deletedAt: null,
  failedLoginCount: 3,
  lockedUntil: new Date(Date.now() + 60_000),
  passwordChangedAt: null,
  staff: { fullName: "Aayush", isActive: true, deletedAt: null },
  ...over,
});

const NOW = new Date("2026-12-10T05:00:00Z");
const BASE = "https://aayushfitness.in";

describe("token primitives", () => {
  it("generates 256-bit url-safe tokens and stores only their SHA-256", () => {
    const a = generateResetToken();
    const b = generateResetToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.tokenHash).toBe(createHash("sha256").update(a.token).digest("hex"));
    expect(a.tokenHash).not.toContain(a.token);
    expect(hashResetToken(a.token)).toBe(a.tokenHash);
  });

  it("isTokenUsable: unused and not expired", () => {
    const exp = new Date(NOW.getTime() + 1000);
    expect(isTokenUsable({ expiresAt: exp, usedAt: null }, NOW)).toBe(true);
    expect(isTokenUsable({ expiresAt: exp, usedAt: NOW }, NOW)).toBe(false);
    expect(isTokenUsable({ expiresAt: NOW, usedAt: null }, NOW)).toBe(false);
    expect(isTokenUsable(null, NOW)).toBe(false);
  });

  it("TTL is 30 minutes", () => expect(RESET_TOKEN_TTL_MS).toBe(30 * 60 * 1000));

  it("email contains the link and escapes HTML", () => {
    const m = buildResetEmail({ to: "a@b.in", name: "<script>", link: `${BASE}/reset-password?token=abc` });
    expect(m.text).toContain(`${BASE}/reset-password?token=abc`);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
  });
});

describe("requestPasswordReset", () => {
  let send: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    send = vi.fn(async () => ({}));
  });

  it("does nothing for unknown emails", async () => {
    const { db, tokens } = makeDb([user()]);
    expect(await requestPasswordReset({ email: "nobody@x.in", baseUrl: BASE }, { db, send, now: () => NOW })).toEqual({ sent: false });
    expect(tokens).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["disabled login", user({ isActive: false })],
    ["archived login", user({ deletedAt: NOW })],
    ["inactive staff", user({ staff: { fullName: "x", isActive: false, deletedAt: null } })],
  ])("does nothing for %s", async (_label, u) => {
    const { db, tokens } = makeDb([u]);
    expect((await requestPasswordReset({ email: u.email, baseUrl: BASE }, { db, send, now: () => NOW })).sent).toBe(false);
    expect(tokens).toHaveLength(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("creates a hashed 30-min token, invalidates older ones and emails the raw token", async () => {
    const { db, tokens, audits } = makeDb([user()]);
    await requestPasswordReset({ email: "Owner@AayushFitness.in", ipHash: "iph", baseUrl: BASE }, { db, send, now: () => NOW });
    await requestPasswordReset({ email: "owner@aayushfitness.in", baseUrl: BASE }, { db, send, now: () => NOW });

    expect(tokens).toHaveLength(2);
    expect(tokens[0]!.usedAt).toEqual(NOW); // first one burned by the second request
    expect(tokens[1]!.usedAt).toBeNull();
    expect(tokens[1]!.expiresAt.getTime()).toBe(NOW.getTime() + RESET_TOKEN_TTL_MS);
    expect(tokens[0]!.ipHash).toBe("iph");

    const msg = send.mock.calls[1]![0] as { to: string; text: string };
    expect(msg.to).toBe("owner@aayushfitness.in");
    const raw = /token=([A-Za-z0-9_%-]+)/.exec(msg.text)![1]!;
    expect(hashResetToken(decodeURIComponent(raw))).toBe(tokens[1]!.tokenHash);
    expect(msg.text).toContain(`${BASE}/reset-password?token=`);
    expect(audits.map((a) => a.action)).toEqual(["auth.password_reset_requested", "auth.password_reset_requested"]);
  });

  it("swallows email delivery errors (no account-existence leak)", async () => {
    const { db } = makeDb([user()]);
    const failing = vi.fn(async () => Promise.reject(new Error("smtp down")));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(requestPasswordReset({ email: "owner@aayushfitness.in", baseUrl: BASE }, { db, send: failing, now: () => NOW })).resolves.toEqual({ sent: true });
  });
});

describe("resetPasswordWithToken", () => {
  async function issue(db: any, send = vi.fn(async (_msg: { text: string }) => ({}))) {
    await requestPasswordReset({ email: "owner@aayushfitness.in", baseUrl: BASE }, { db, send, now: () => NOW });
    const text = send.mock.calls[0]![0].text;
    return decodeURIComponent(/token=([^\s]+)/.exec(text)![1]!);
  }

  it("sets the new password, clears lockout and is single-use", async () => {
    const u = user();
    const { db, tokens, audits } = makeDb([u]);
    const token = await issue(db);
    const later = () => new Date(NOW.getTime() + 10 * 60_000);

    await expect(resetPasswordWithToken({ token, password: "New-password-2026" }, { db, now: later })).resolves.toEqual({ adminUserId: "u1" });
    expect(await bcrypt.compare("New-password-2026", u.passwordHash)).toBe(true);
    expect(u.failedLoginCount).toBe(0);
    expect(u.lockedUntil).toBeNull();
    expect(u.passwordChangedAt).toEqual(later());
    expect(tokens[0]!.usedAt).toEqual(later());
    expect(audits.at(-1)!.action).toBe("auth.password_reset");

    const second = await resetPasswordWithToken({ token, password: "Another-pass-2026" }, { db, now: later }).catch((e) => e);
    expect(second).toBeInstanceOf(ApiError);
    expect(second.status).toBe(400);
    expect(await bcrypt.compare("New-password-2026", u.passwordHash)).toBe(true); // unchanged
  });

  it("rejects expired tokens", async () => {
    const { db } = makeDb([user()]);
    const token = await issue(db);
    const after = () => new Date(NOW.getTime() + RESET_TOKEN_TTL_MS + 1);
    const err = await resetPasswordWithToken({ token, password: "New-password-2026" }, { db, now: after }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
  });

  it("rejects unknown tokens with the same message", async () => {
    const { db } = makeDb([user()]);
    const err = await resetPasswordWithToken({ token: "x".repeat(43), password: "New-password-2026" }, { db, now: () => NOW }).catch((e) => e);
    expect(err.status).toBe(400);
    expect(err.message).toMatch(/invalid or has expired/);
  });

  it("rejects tokens of users disabled after the request", async () => {
    const u = user();
    const { db } = makeDb([u]);
    const token = await issue(db);
    u.isActive = false;
    const err = await resetPasswordWithToken({ token, password: "New-password-2026" }, { db, now: () => NOW }).catch((e) => e);
    expect(err.status).toBe(400);
  });
});

describe("generic response", () => {
  it("never mentions whether the account exists", () => {
    expect(GENERIC_RESET_RESPONSE.message).toMatch(/^If an account exists/);
  });
});
