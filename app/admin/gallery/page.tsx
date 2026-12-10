/* eslint-disable @next/next/no-img-element -- admin-entered URLs from any CDN; next/image needs remotePatterns */
import { prisma } from "@/lib/prisma";
import { requirePagePermission, hasPermission } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/ui";
import { DeleteButton, PatchButton } from "@/components/admin/form-kit";
import { GalleryItemForm } from "@/components/admin/cms-forms";

export const metadata = { title: "Gallery" };

export default async function GalleryAdminPage() {
  const user = await requirePagePermission("content:read");
  const canWrite = hasPermission(user.role, "content:write");
  const items = await prisma.galleryItem.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] });

  return (
    <>
      <PageHeader title="Gallery" subtitle={`${items.length} images · ${items.filter((i) => i.isPublished).length} shown on /gallery`} />
      {canWrite && (
        <details className="card mb-6">
          <summary className="cursor-pointer text-sm font-semibold text-brand-orange">+ Add image</summary>
          <div className="mt-4"><GalleryItemForm /></div>
        </details>
      )}
      {items.length === 0 ? (
        <p className="card py-10 text-center text-brand-grey">No images yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <div key={item.id} className="card space-y-3 p-3">
              <div className="aspect-video overflow-hidden rounded-xl bg-brand-black">
                <img src={item.imageUrl} alt={item.altText} className="h-full w-full object-cover" loading="lazy" />
              </div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{item.title ?? "Untitled"}</p>
                  <p className="text-xs text-brand-grey">{item.category ?? "Uncategorised"} · #{item.sortOrder}</p>
                </div>
                <span className={`badge ${item.isPublished ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-brand-grey"}`}>{item.isPublished ? "Published" : "Hidden"}</span>
              </div>
              {canWrite && (
                <div className="flex flex-wrap items-center gap-3">
                  <PatchButton url={`/api/gallery/${item.id}`} body={{ isPublished: !item.isPublished }} label={item.isPublished ? "Hide" : "Publish"} />
                  <DeleteButton small url={`/api/gallery/${item.id}`} confirmText="Delete this image from the gallery?" />
                  <details className="w-full">
                    <summary className="cursor-pointer text-xs text-brand-orange">Edit</summary>
                    <div className="mt-3"><GalleryItemForm initial={item} /></div>
                  </details>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
