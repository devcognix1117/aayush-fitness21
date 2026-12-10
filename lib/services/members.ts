import type { Prisma } from "@prisma/client";
import { ApiError } from "@/lib/api";

type Tx = Prisma.TransactionClient;

/** Find a live member by id, member code (AFC-XXXXXX) or 10-digit phone. */
export async function resolveMember(
  tx: Tx,
  ref: { memberId?: string; memberCode?: string; lookup?: string },
) {
  let where: Prisma.MemberWhereInput | null = null;
  if (ref.memberId) where = { id: ref.memberId };
  else if (ref.memberCode) where = { memberCode: ref.memberCode.toUpperCase() };
  else if (ref.lookup) {
    const v = ref.lookup.trim();
    const digits = v.replace(/\D/g, "").slice(-10);
    where = /^[6-9]\d{9}$/.test(digits) && !/^AFC/i.test(v) ? { phone: digits } : { memberCode: v.toUpperCase() };
  }
  if (!where) throw new ApiError(422, "Member reference required");
  const member = await tx.member.findFirst({ where: { ...where, deletedAt: null } });
  if (!member) throw new ApiError(404, "Member not found");
  return member;
}

export function memberDisplayName(m: { firstName: string; lastName: string | null }) {
  return [m.firstName, m.lastName].filter(Boolean).join(" ");
}
