/* eslint-disable @next/next/no-img-element -- admin-entered URLs from any CDN */
import SiteHeader from "@/components/public/SiteHeader";
import { getPublishedGallery } from "@/lib/public-content";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gallery — Aayush Fitness Centre", description: "Inside Aayush Fitness Centre: equipment, classes and events." };

export default async function GalleryPage() {
  const items = await getPublishedGallery().catch(() => []);
  const categories = Array.from(new Set(items.map((i) => i.category ?? "More")));
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 md:py-20">
      <SiteHeader />
      <h1 className="text-4xl font-extrabold tracking-tight">Gallery</h1>
      <p className="mt-2 text-brand-grey">A look inside the gym.</p>
      {items.length === 0 ? (
        <p className="mt-12 text-brand-grey">Photos coming soon.</p>
      ) : (
        categories.map((cat) => (
          <section key={cat} className="mt-10">
            {categories.length > 1 && <h2 className="mb-4 text-lg font-semibold">{cat}</h2>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items
                .filter((i) => (i.category ?? "More") === cat)
                .map((i) => (
                  <figure key={i.id} className="overflow-hidden rounded-2xl border border-white/5 bg-brand-charcoal">
                    <div className="aspect-[4/3] overflow-hidden bg-brand-black">
                      <img src={i.imageUrl} alt={i.altText} className="h-full w-full object-cover" loading="lazy" />
                    </div>
                    {i.title && <figcaption className="p-3 text-sm text-brand-grey">{i.title}</figcaption>}
                  </figure>
                ))}
            </div>
          </section>
        ))
      )}
    </main>
  );
}
