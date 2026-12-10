/* eslint-disable @next/next/no-img-element -- admin-entered URLs from any CDN */
import Link from "next/link";
import SiteHeader from "@/components/public/SiteHeader";
import { formatDateIST } from "@/lib/dates";
import { getPublishedPosts } from "@/lib/public-content";

export const dynamic = "force-dynamic";
export const metadata = { title: "Blog — Aayush Fitness Centre", description: "Training, nutrition and member stories from Aayush Fitness Centre." };

export default async function BlogIndexPage() {
  const posts = await getPublishedPosts().catch(() => []);
  return (
    <main className="mx-auto max-w-5xl px-4 py-12 md:py-20">
      <SiteHeader />
      <h1 className="text-4xl font-extrabold tracking-tight">Blog</h1>
      <p className="mt-2 text-brand-grey">Training tips, nutrition and news from the gym floor.</p>
      {posts.length === 0 ? (
        <p className="mt-12 text-brand-grey">No posts yet — check back soon.</p>
      ) : (
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {posts.map((p) => (
            <Link key={p.slug} href={`/blog/${p.slug}`} className="group overflow-hidden rounded-2xl border border-white/5 bg-brand-charcoal transition hover:border-brand-orange/40">
              {p.coverImageUrl && (
                <div className="aspect-video overflow-hidden bg-brand-black">
                  <img src={p.coverImageUrl} alt="" className="h-full w-full object-cover transition group-hover:scale-[1.02]" loading="lazy" />
                </div>
              )}
              <div className="p-5">
                <p className="text-xs text-brand-grey">{formatDateIST(p.publishedAt)}{p.tags.length > 0 && ` · ${p.tags.join(", ")}`}</p>
                <h2 className="mt-2 text-xl font-bold group-hover:text-brand-orange">{p.title}</h2>
                {p.excerpt && <p className="mt-2 text-sm text-brand-grey">{p.excerpt}</p>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
