import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST, startOfDayIST } from "@/lib/dates";
import { slotLabel } from "@/lib/constants";
import { buildWhatsAppLink, trialConfirmationMessage } from "@/lib/whatsapp";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";
import { TrialStatusSelect } from "@/components/admin/forms";

export const metadata = { title: "Trial bookings" };

export default async function TrialsPage({ searchParams }: { searchParams: { past?: string } }) {
  const user = await requirePagePermission("trials:read");
  const canWrite = hasPermission(user.role, "trials:write");
  const showPast = searchParams.past === "1";
  const today = startOfDayIST();

  const trials = await prisma.trialBooking.findMany({
    where: showPast ? { preferredDate: { lt: today } } : { preferredDate: { gte: today } },
    orderBy: [{ preferredDate: showPast ? "desc" : "asc" }, { createdAt: "asc" }],
    take: 100,
    include: { trainer: { select: { fullName: true } } },
  });

  return (
    <>
      <PageHeader title="Trial bookings" subtitle={showPast ? "Past trials" : "Upcoming free trials"}>
        <a href={showPast ? "/admin/trials" : "/admin/trials?past=1"} className="btn-ghost">{showPast ? "Show upcoming" : "Show past"}</a>
      </PageHeader>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>Slot</th><th>Name</th><th>Mobile</th><th>Trainer</th><th>Status</th><th>Notes</th></tr></thead>
          <tbody>
            {trials.length === 0 && <EmptyRow colSpan={7} text="No trials booked." />}
            {trials.map((t) => (
              <tr key={t.id}>
                <td className="font-medium">{formatDateIST(t.preferredDate)}</td>
                <td className="muted">{slotLabel(t.preferredSlot)}</td>
                <td>{t.name}</td>
                <td>
                  <a
                    className="text-brand-orange hover:underline"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={buildWhatsAppLink(t.phone, trialConfirmationMessage({ name: t.name, date: t.preferredDate, slot: slotLabel(t.preferredSlot) }))}
                  >
                    {t.phone}
                  </a>
                </td>
                <td className="muted">{t.trainer?.fullName ?? "—"}</td>
                <td>{canWrite ? <TrialStatusSelect id={t.id} status={t.status} /> : <StatusBadge status={t.status} />}</td>
                <td className="muted max-w-xs text-xs">{t.notes ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
