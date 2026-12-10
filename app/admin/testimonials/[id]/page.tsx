import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/ui";
import { DeleteButton, PatchButton } from "@/components/admin/form-kit";
import { TestimonialForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Testimonial" };

export default async function TestimonialDetailPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("content:read");
  const canWrite = hasPermission(user.role, "content:write");
  const t = await prisma.testimonial.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!t) notFound();
  const state = t.isPublished ? "Published" : t.isApproved ? "Approved — not published" : "Awaiting approval";

  return (
    <>
      <Link href="/admin/testimonials" className="text-sm text-brand-grey hover:text-brand-white">← Testimonials</Link>
      <PageHeader title={t.authorName} subtitle={state}>
        {canWrite && !t.isApproved && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isApproved: true }} label="Approve" className="btn-primary" />}
        {canWrite && t.isApproved && !t.isPublished && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isPublished: true }} label="Publish" className="btn-primary" />}
        {canWrite && t.isPublished && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isPublished: false }} label="Unpublish" className="btn-ghost" />}
        {canWrite && t.isApproved && <PatchButton url={`/api/testimonials/${t.id}`} body={{ isApproved: false }} label="Revoke approval" className="btn-ghost" />}
        {canWrite && <DeleteButton url={`/api/testimonials/${t.id}`} redirectTo="/admin/testimonials" confirmText="Delete this testimonial?" />}
      </PageHeader>
      {canWrite ? (
        <TestimonialForm
          initial={{
            id: t.id,
            authorName: t.authorName,
            content: t.content,
            rating: t.rating,
            photoUrl: t.photoUrl,
            consentGiven: t.consentGiven,
            consentSource: t.consentSource,
            isApproved: t.isApproved,
            isPublished: t.isPublished,
            sortOrder: t.sortOrder,
          }}
        />
      ) : (
        <blockquote className="card text-sm">{t.content}</blockquote>
      )}
    </>
  );
}
