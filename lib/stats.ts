import { prisma } from "@/lib/prisma";
import { addDays, endOfDayIST, startOfDayIST, startOfMonthIST } from "@/lib/dates";

export type DashboardStats = Awaited<ReturnType<typeof getDashboardStats>>;

/** Shared by GET /api/dashboard/stats and the /admin page. */
export async function getDashboardStats() {
  const now = new Date();
  const todayStart = startOfDayIST(now);
  const monthStart = startOfMonthIST(now);
  const in7Days = endOfDayIST(addDays(now, 7));

  const [
    activeMembers,
    totalMembers,
    newMembersThisMonth,
    revenueThisMonth,
    revenueToday,
    checkInsToday,
    inGymNow,
    expiringSoon,
    openEnquiries,
    enquiriesThisMonth,
    convertedThisMonth,
    upcomingTrials,
    leadsByStatus,
  ] = await Promise.all([
    prisma.member.count({
      where: {
        deletedAt: null,
        subscriptions: { some: { status: "ACTIVE", startDate: { lte: now }, endDate: { gte: now } } },
      },
    }),
    prisma.member.count({ where: { deletedAt: null } }),
    prisma.member.count({ where: { deletedAt: null, joinDate: { gte: monthStart } } }),
    prisma.payment.aggregate({
      _sum: { amountPaise: true },
      where: { status: "SUCCESS", paidAt: { gte: monthStart } },
    }),
    prisma.payment.aggregate({
      _sum: { amountPaise: true },
      where: { status: "SUCCESS", paidAt: { gte: todayStart } },
    }),
    prisma.attendance.count({ where: { checkInAt: { gte: todayStart } } }),
    prisma.attendance.count({ where: { checkInAt: { gte: todayStart }, checkOutAt: null, member: { deletedAt: null } } }),
    prisma.memberSubscription.count({
      where: {
        status: "ACTIVE",
        endDate: { gte: now, lte: in7Days },
        member: { deletedAt: null },
        renewedTo: { is: null },
      },
    }),
    prisma.enquiry.count({
      where: { deletedAt: null, status: { in: ["NEW", "CONTACTED", "TRIAL_BOOKED", "VISITED"] } },
    }),
    prisma.enquiry.count({ where: { deletedAt: null, createdAt: { gte: monthStart } } }),
    prisma.enquiry.count({ where: { deletedAt: null, status: "CONVERTED", updatedAt: { gte: monthStart } } }),
    prisma.trialBooking.count({
      where: { status: { in: ["REQUESTED", "CONFIRMED"] }, preferredDate: { gte: todayStart } },
    }),
    prisma.enquiry.groupBy({ by: ["status"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);

  return {
    generatedAt: now.toISOString(),
    members: { active: activeMembers, total: totalMembers, newThisMonth: newMembersThisMonth, lapsed: Math.max(0, totalMembers - activeMembers) },
    revenue: {
      thisMonthPaise: revenueThisMonth._sum.amountPaise ?? 0,
      todayPaise: revenueToday._sum.amountPaise ?? 0,
    },
    attendance: { checkInsToday, inGymNow },
    renewals: { expiringIn7Days: expiringSoon },
    leads: {
      open: openEnquiries,
      thisMonth: enquiriesThisMonth,
      convertedThisMonth,
      conversionRatePct: enquiriesThisMonth ? Math.round((convertedThisMonth / enquiriesThisMonth) * 100) : 0,
      byStatus: Object.fromEntries(leadsByStatus.map((r) => [r.status, r._count._all])) as Record<string, number>,
    },
    trials: { upcoming: upcomingTrials },
  };
}
