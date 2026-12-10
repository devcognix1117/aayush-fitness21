import { prisma } from "@/lib/prisma";
import { ApiError, handle, json, parseBody } from "@/lib/api";
import { requirePermission } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";
import { revalidatePublic } from "@/lib/public-content";
import { galleryUpdateSchema } from "@/lib/validators";

type Ctx = { params: { id: string } };
export const dynamic = "force-dynamic";

async function getLiveItem(id: string) {
  const item = await prisma.galleryItem.findFirst({ where: { id, deletedAt: null } });
  if (!item) throw new ApiError(404, "Gallery item not found");
  return item;
}

export const GET = handle<Ctx>(async (_req, { params }) => {
  await requirePermission("content:read");
  return json(await getLiveItem(params.id));
});

export const PATCH = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  const data = await parseBody(req, galleryUpdateSchema);
  await getLiveItem(params.id);
  const item = await prisma.$transaction(async (tx) => {
    const updated = await tx.galleryItem.update({ where: { id: params.id }, data });
    await writeAudit({ actorId: user.id, action: "gallery.update", entityType: "GalleryItem", entityId: params.id, metadata: { changed: Object.keys(data) }, req }, tx);
    return updated;
  });
  revalidatePublic("gallery");
  return json(item);
});

export const DELETE = handle<Ctx>(async (req, { params }) => {
  const user = await requirePermission("content:write");
  await getLiveItem(params.id);
  await prisma.$transaction(async (tx) => {
    await tx.galleryItem.update({ where: { id: params.id }, data: { deletedAt: new Date(), isPublished: false } });
    await writeAudit({ actorId: user.id, action: "gallery.delete", entityType: "GalleryItem", entityId: params.id, req }, tx);
  });
  revalidatePublic("gallery");
  return json({ ok: true });
});
