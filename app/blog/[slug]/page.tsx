/* eslint-disable @next/next/no-img-element -- admin-entered URLs from any CDN */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import SiteHeader from "@/components/public/SiteHeader";
import { formatDateIST } from "@/lib/dates";
import { getPublishedPost } from "@/lib/public-content";

export const dynamic = "force-dynamic";

type Props = { params: { slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPublishedPost(params.slug).catch(() => null);
  if (!post) return { title: "Post not found" };
  return {
    title: post.seoTitle ?? `${post.title} — Aayush Fitness Centre`,
    description: post.seoDescription ?? post.excerpt ?? undefined,
    openGraph: post.coverImageUrl ? { images: [post.coverImageUrl] } : undefined,
  };
}

/** Plain-text content → paragraphs; lines starting with "## " become headings. React escapes everything. */
function renderContent(content: string) {
  return content
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block, i) =>
      block.startsWith("## ") ? (
        <h2 key={i} className="mt-10 text-2xl font-bold">{block.slice(3)}</h2>
      ) : (
        <p key={i} className="mt-5 whitespace-pre-line leading-relaxed text-brand-white/90">{block}</p>
      ),
    );
}

export default async function BlogPostPage({ params }: Props) {
  const post = await getPublishedPost(params.slug);
  if (!post) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 md:py-20">
      <SiteHeader />
      <Link href="/blog" className="text-sm text-brand-grey hover:text-brand-white">← All posts</Link>
      <article className="mt-6">
        <p className="text-sm text-brand-grey">{formatDateIST(post.publishedAt)}{post.authorName && ` · ${post.authorName}`}</p>
        <h1 className="mt-2 text-4xl font-extrabold leading-tight tracking-tight">{post.title}</h1>
        {post.excerpt && <p className="mt-4 text-lg text-brand-grey">{post.excerpt}</p>}
        {post.coverImageUrl && <img src={post.coverImageUrl} alt="" className="mt-8 w-full rounded-2xl object-cover" />}
        <div className="mt-4">{renderContent(post.content)}</div>
        {post.tags.length > 0 && (
          <div className="mt-10 flex flex-wrap gap-2">
            {post.tags.map((t) => <span key={t} className="badge bg-white/10 text-brand-grey">#{t}</span>)}
          </div>
        )}
      </article>
    </main>
  );
}
