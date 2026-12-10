import Link from "next/link";
import type { Prisma, LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { LEAD_STATUSES, humanize } from "@/lib/constants";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import { PageHeader, StatusBadge, EmptyRow, Pagination } from "@/components/admin/ui";
import { EnquiryNoteForm, EnquiryStatusSelect } from "@/components/admin/forms";

export const metadata = { title: "Enquiries" };
const PAGE_SIZE = 25;

export default async function EnquiriesPage({ searchParams }: { searchParams: { status?: string; q?: string; page?: string } }) {
  const user = await requirePagePermission("enquiries:read");
  const canWrite = hasPermission(user.role, "enquiries:write");
  const status = LEAD_STATUSES.includes(searchParams.status as LeadStatus) ? (searchParams.status as LeadStatus) : undefined;
  const q = searchParams.q?.trim();
  const page = Math.max(1, Number(searchParams.page) || 1);

  const where: Prisma.EnquiryWhereInput = { deletedAt: null };
  if (status) where.status = status;
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }];

  const [enquiries, total, counts] = await Promise.all([
    prisma.enquiry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        assignedStaff: { select: { fullName: true } },
        enquiryNotes: { orderBy: { createdAt: "desc" }, take: 3, include: { author: { select: { staff: { select: { fullName: true } } } } } },
        followUps: { where: { completedAt: null }, orderBy: { dueAt: "asc" }, take: 1 },
      },
    }),
    prisma.enquiry.count({ where }),
    prisma.enquiry.groupBy({ by: ["status"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);
  const countFor = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;

  return (
    <>
      <PageHeader title="Enquiries" subtitle="Lead pipeline from website, walk-ins and calls" />

      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/admin/enquiries" className={`badge px-3 py-1 ${!status ? "bg-brand-orange text-brand-black" : "bg-white/5 text-brand-grey"}`}>All</Link>
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={`/admin/enquiries?status=${s}`} className={`badge px-3 py-1 ${status === s ? "bg-brand-orange text-brand-black" : "bg-white/5 text-brand-grey"}`}>
            {humanize(s)} · {countFor(s)}
          </Link>
        ))}
      </div>
      <form className="mb-4 flex gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <input name="q" defaultValue={q} placeholder="Search name or mobile" className="input max-w-sm" />
        <button className="btn-ghost">Search</button>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Lead</th><th>Interest</th><th>Source</th><th>Status</th><th>Assigned</th><th>Next follow-up</th><th className="w-[340px]">Notes</th></tr></thead>
          <tbody>
            {enquiries.length === 0 && <EmptyRow colSpan={7} text="No enquiries." />}
            {enquiries.map((e) => (
              <tr key={e.id}>
                <td>
                  <p className="font-medium">{e.name}</p>
                  <a className="text-xs text-brand-orange hover:underline" target="_blank" rel="noopener noreferrer" href={buildWhatsAppLink(e.phone, `Hi ${e.name}, thanks for your enquiry at Aayush Fitness Centre! `)}>
                    {e.phone}
                  </a>
                  <p className="text-xs text-brand-grey">{formatDateIST(e.createdAt, true)}</p>
                </td>
                <td className="muted max-w-[200px]">{e.interestedIn ?? "—"}{e.message && <p className="mt-1 line-clamp-2 text-xs">{e.message}</p>}</td>
                <td className="muted">{e.source}</td>
                <td>{canWrite ? <EnquiryStatusSelect id={e.id} status={e.status} /> : <StatusBadge status={e.status} />}</td>
                <td className="muted">{e.assignedStaff?.fullName ?? "—"}</td>
                <td className="muted">{e.followUps[0] ? formatDateIST(e.followUps[0].dueAt, true) : "—"}</td>
                <td>
                  <ul className="space-y-1 text-xs">
                    {e.enquiryNotes.map((n) => (
                      <li key={n.id}><span className="text-brand-grey">{n.author?.staff.fullName ?? "System"}:</span> {n.body}</li>
                    ))}
                  </ul>
                  {canWrite && (
                    <details>
                      <summary className="mt-1 cursor-pointer text-xs font-semibold text-brand-orange">+ Note / follow-up</summary>
                      <EnquiryNoteForm id={e.id} />
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} baseHref={`/admin/enquiries?${new URLSearchParams({ ...(status ? { status } : {}), ...(q ? { q } : {}) })}`} />
    </>
  );
}
