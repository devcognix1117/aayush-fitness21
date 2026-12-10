import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { blogUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLivePost(id: string) {
  const post = await prisma.blogPost.findFirst({ where: { id, deletedAt: null } });
  if (!post) throw new ApiError(404, "Post not found");
  return post;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("content:read");
  return json(await getLivePost(params.id));
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, blogUpdateSchema);
  const before = await getLivePost(params.id);

  // First publish stamps publishedAt (unless an explicit, possibly future, date is given).
  const publishing = data.status === "PUBLISHED" && before.status !== "PUBLISHED";
  const publishedAt = data.publishedAt !== undefined ? data.publishedAt : publishing && !before.publishedAt ? new Date() : undefined;

  const post = await prisma.$transaction(async (tx) => {
    const updated = await tx.blogPost.update({ where: { id: params.id }, data: { ...data, ...(publishedAt !== undefined ? { publishedAt } : {}) } });
    const changed = Object.keys(data).filter(
      (k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((updated as Record<string, unknown>)[k]),
    );
    await writeAudit(
      {
        actorId: user.id,
        action: data.status && data.status !== before.status ? `blog.status_${data.status.toLowerCase()}` : "blog.update",
        entityType: "BlogPost",
        entityId: params.id,
        metadata: { changed, statusFrom: before.status, statusTo: updated.status },
        req,
      },
      tx,
    );
    return updated;
  });
  revalidatePublic("blog");
  return json(post);
});

// Soft delete (also archives so it can never be shown publicly).
export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  const before = await getLivePost(params.id);
  await prisma.$transaction(async (tx) => {
    await tx.blogPost.update({ where: { id: params.id }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
    await writeAudit({ actorId: user.id, action: "blog.delete", entityType: "BlogPost", entityId: params.id, metadata: { slug: before.slug }, req }, tx);
  });
  revalidatePublic("blog");
  return json({ ok: true });
});
