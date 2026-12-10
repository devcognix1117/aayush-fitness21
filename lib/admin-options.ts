import "server-only";
import { prisma } from "@/lib/prisma";

/** Dropdown options for member pickers (single-gym scale; capped). */
export async function memberOptions(limit = 1000) {
  const members = await prisma.member.findMany({
    where: { deletedAt: null },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    take: limit,
    select: { id: true, firstName: true, lastName: true, memberCode: true },
  });
  return members.map((m) => ({ id: m.id, label: `${m.firstName} ${m.lastName ?? ""}`.trim() + ` · ${m.memberCode}` }));
}

export async function trainerOptions() {
  return prisma.trainer.findMany({ where: { isActive: true, deletedAt: null }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } });
}
