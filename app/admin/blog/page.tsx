import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { PageHeader, StatusBadge, EmptyRow } from "@/components/admin/ui";

export const metadata = { title: "Blog" };

const STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;

export default async function BlogAdminPage({ searchParams }: { searchParams: { status?: string; q?: string } }) {
  const user = await requirePagePermission("content:read");
  const canWrite = hasPermission(user.role, "content:write");
  const status = STATUSES.find((s) => s === searchParams.status);
  const q = searchParams.q?.trim();
  const where: Prisma.BlogPostWhereInput = { deletedAt: null };
  if (status) where.status = status;
  if (q) where.title = { contains: q, mode: "insensitive" };
  const posts = await prisma.blogPost.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: 200,
    select: { id: true, title: true, slug: true, status: true, publishedAt: true, updatedAt: true, tags: true, author: { select: { fullName: true } } },
  });
  const now = new Date();

  return (
    <>
      <PageHeader title="Blog" subtitle="Only published posts with a publish date in the past appear on /blog">
        {canWrite && <Link href="/admin/blog/new" className="btn-primary">+ New post</Link>}
      </PageHeader>
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Search titles" className="input max-w-sm" />
        <select name="status" defaultValue={status ?? ""} className="input w-auto">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
        </select>
        <button className="btn-ghost">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Title</th><th>Status</th><th>Published</th><th>Updated</th><th>Author</th><th /></tr></thead>
          <tbody>
            {posts.length === 0 && <EmptyRow colSpan={6} text="No posts yet." />}
            {posts.map((p) => {
              const scheduled = p.status === "PUBLISHED" && p.publishedAt && p.publishedAt > now;
              return (
                <tr key={p.id}>
                  <td>
                    <Link href={`/admin/blog/${p.id}`} className="font-medium hover:text-brand-orange">{p.title}</Link>
                    <p className="font-mono text-xs text-brand-grey">/blog/{p.slug}</p>
                  </td>
                  <td><StatusBadge status={scheduled ? "SCHEDULED" : p.status} /></td>
                  <td className="muted">{formatDateIST(p.publishedAt)}</td>
                  <td className="muted">{formatDateIST(p.updatedAt)}</td>
                  <td className="muted">{p.author?.fullName ?? "—"}</td>
                  <td>{p.status === "PUBLISHED" && !scheduled && <a href={`/blog/${p.slug}`} target="_blank" rel="noopener noreferrer" className="text-xs text-brand-orange hover:underline">View</a>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
