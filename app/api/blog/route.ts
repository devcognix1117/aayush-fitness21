import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { handle, json, parseBody, parseQuery } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { uniqueSlug } from "@/lib/slug";
import { staffIdForUser } from "@/lib/staff";
import { revalidatePublic } from "@/lib/public-content";
import { blogCreateSchema, blogListQuery } from "@/lib/validators";

export const dynamic = "force-dynamic";

// GET /api/blog?status=&q= (admin — the public site reads published posts server-side)
export const GET = handle(async (req) => {
  await requirePermission("content:read");
  const { status, q, page, pageSize } = parseQuery(req, blogListQuery);
  const where: Prisma.BlogPostWhereInput = { deletedAt: null };
  if (status) where.status = status;
  if (q) where.OR = [{ title: { contains: q, mode: "insensitive" } }, { slug: { contains: q.toLowerCase() } }];
  const [items, total] = await Promise.all([
    prisma.blogPost.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, title: true, slug: true, status: true, publishedAt: true, tags: true, updatedAt: true, author: { select: { fullName: true } } },
    }),
    prisma.blogPost.count({ where }),
  ]);
  return json({ items, total, page, pageSize });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, blogCreateSchema);
  const slug = data.slug ?? (await uniqueSlug(data.title, async (s) => !!(await prisma.blogPost.findUnique({ where: { slug: s }, select: { id: true } }))));
  const publishedAt = data.status === "PUBLISHED" ? (data.publishedAt ?? new Date()) : (data.publishedAt ?? null);
  const authorId = await staffIdForUser(user.id);

  const post = await prisma.$transaction(async (tx) => {
    const created = await tx.blogPost.create({ data: { ...data, slug, publishedAt, authorId } });
    await writeAudit(
      { actorId: user.id, action: "blog.create", entityType: "BlogPost", entityId: created.id, metadata: { slug, status: created.status }, req },
      tx,
    );
    return created;
  });
  revalidatePublic("blog");
  return json(post, 201);
});
