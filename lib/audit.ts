import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getClientIp } from "@/lib/api";

type Db = PrismaClient | Prisma.TransactionClient;

export type AuditInput = {
  actorId?: string | null;
  action: string; // "<entity>.<verb>", e.g. "member.create"
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
  req?: Request;
};

/** Append an audit row. Pass `db` (a transaction client) to make it atomic with the change. */
export async function writeAudit(input: AuditInput, db: Db = prisma) {
  await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata,
      ipAddress: input.req ? getClientIp(input.req) : null,
      userAgent: input.req?.headers.get("user-agent")?.slice(0, 255) ?? null,
    },
  });
}
