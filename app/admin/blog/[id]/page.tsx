import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { formatDateIST } from "@/lib/dates";
import { PageHeader } from "@/components/admin/ui";
import { DeleteButton, PatchButton } from "@/components/admin/form-kit";
import { BlogPostForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Edit post" };

export default async function EditBlogPostPage({ params }: { params: { id: string } }) {
  const user = await requirePagePermission("content:read");
  const canWrite = hasPermission(user.role, "content:write");
  const post = await prisma.blogPost.findFirst({ where: { id: params.id, deletedAt: null }, include: { author: { select: { fullName: true } } } });
  if (!post) notFound();

  return (
    <>
      <Link href="/admin/blog" className="text-sm text-brand-grey hover:text-brand-white">← Blog</Link>
      <PageHeader title={post.title} subtitle={`${post.status.toLowerCase()} · updated ${formatDateIST(post.updatedAt, true)}${post.author ? ` · by ${post.author.fullName}` : ""}`}>
        {post.status === "PUBLISHED" && <a href={`/blog/${post.slug}`} target="_blank" rel="noopener noreferrer" className="btn-ghost">View live</a>}
        {canWrite && post.status !== "PUBLISHED" && <PatchButton url={`/api/blog/${post.id}`} body={{ status: "PUBLISHED" }} label="Publish now" className="btn-primary" />}
        {canWrite && post.status === "PUBLISHED" && <PatchButton url={`/api/blog/${post.id}`} body={{ status: "DRAFT" }} label="Unpublish" className="btn-ghost" />}
        {canWrite && <DeleteButton url={`/api/blog/${post.id}`} redirectTo="/admin/blog" confirmText="Delete this post? It will be removed from the website." />}
      </PageHeader>
      {canWrite ? (
        <BlogPostForm
          initial={{
            id: post.id,
            title: post.title,
            slug: post.slug,
            excerpt: post.excerpt,
            content: post.content,
            coverImageUrl: post.coverImageUrl,
            status: post.status,
            publishedAt: post.publishedAt?.toISOString() ?? null,
            tags: post.tags,
            seoTitle: post.seoTitle,
            seoDescription: post.seoDescription,
          }}
        />
      ) : (
        <article className="card whitespace-pre-wrap text-sm">{post.content}</article>
      )}
    </>
  );
}
