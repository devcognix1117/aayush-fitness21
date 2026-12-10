import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { PageHeader, EmptyRow } from "@/components/admin/ui";
import { DeleteButton, PatchButton } from "@/components/admin/form-kit";
import { TestimonialForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Testimonials" };

export default async function TestimonialsAdminPage({ searchParams }: { searchParams: { filter?: string } }) {
  const user = await requirePagePermission("content:read");
  const canWrite = hasPermission(user.role, "content:write");
  const filter = searchParams.filter;
  const items = await prisma.testimonial.findMany({
    where: { deletedAt: null, ...(filter === "pending" ? { isApproved: false } : filter === "published" ? { isPublished: true } : {}) },
    orderBy: [{ isPublished: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
  });

  return (
    <>
      <PageHeader title="Testimonials" subtitle="Publishing needs recorded consent and approval. Published ones appear on the home page.">
        {canWrite && <TestimonialForm />}
      </PageHeader>
      <div className="mb-4 flex gap-2 text-sm">
        {[["", "All"], ["pending", "Awaiting approval"], ["published", "Published"]].map(([v, label]) => (
          <Link key={v} href={v ? `/admin/testimonials?filter=${v}` : "/admin/testimonials"} className={`btn-ghost px-3 py-1 text-xs ${filter === v || (!filter && !v) ? "border-brand-orange text-brand-orange" : ""}`}>{label}</Link>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Author</th><th>Testimonial</th><th>Consent</th><th>Approved</th><th>Published</th>{canWrite && <th />}</tr></thead>
          <tbody>
            {items.length === 0 && <EmptyRow colSpan={6} />}
            {items.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link href={`/admin/testimonials/${t.id}`} className="font-medium hover:text-brand-orange">{t.authorName}</Link>
                  {t.rating && <p className="text-xs text-brand-orange">{"★".repeat(t.rating)}</p>}
                </td>
                <td className="max-w-md text-xs text-brand-grey">{t.content.length > 160 ? `${t.content.slice(0, 160)}…` : t.content}</td>
                <td className="text-xs">{t.consentGiven ? <span className="text-emerald-300">✓ {formatDateIST(t.consentAt)}</span> : <span className="text-red-300">Missing</span>}</td>
                <td className="text-xs">{t.isApproved ? <span className="text-emerald-300">✓ {formatDateIST(t.approvedAt)}</span> : <span className="text-amber-300">Pending</span>}</td>
                <td className="text-xs">{t.isPublished ? <span className="text-emerald-300">Live</span> : "—"}</td>
                {canWrite && (
                  <td className="space-y-1 whitespace-nowrap">
                    {!t.isApproved && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isApproved: true }} label="Approve" />}
                    {t.isApproved && !t.isPublished && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isPublished: true }} label="Publish" />}
                    {t.isPublished && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isPublished: false }} label="Unpublish" />}
                    <div><DeleteButton small url={`/api/testimonials/${t.id}`} confirmText="Delete this testimonial?" /></div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
