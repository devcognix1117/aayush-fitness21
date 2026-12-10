import { prisma } from "@/lib/prisma";
import { handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { galleryCreateSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  await requirePermission("content:read");
  const items = await prisma.galleryItem.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });
  return json({ items, total: items.length });
});

export const POST = handle(async (req) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, galleryCreateSchema);
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.galleryItem.create({ data });
    await writeAudit({ actorId: user.id, action: "gallery.create", entityType: "GalleryItem", entityId: created.id, req }, tx);
    return created;
  });
  revalidatePublic("gallery");
  return json(item, 201);
});
