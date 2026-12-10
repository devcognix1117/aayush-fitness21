import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

// Public website reads. Pages using these are rendered dynamically (never at build time) but the
// queries are cached for 5 minutes and invalidated immediately when an admin edits content.

export const CONTENT_TAGS = {
  blog: "public:blog",
  gallery: "public:gallery",
  testimonials: "public:testimonials",
  plans: "public:plans",
} as const;

const FIVE_MIN = 300;

/** Call from admin write routes. Never throws (e.g. when invoked outside a Next request). */
export function revalidatePublic(tag: keyof typeof CONTENT_TAGS) {
  try {
    revalidateTag(CONTENT_TAGS[tag]);
  } catch (err) {
    console.warn(`[public-content] revalidateTag(${tag}) failed`, err);
  }
}

export type PublicPostSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  publishedAt: string | null;
  tags: string[];
};

export const getPublishedPosts = unstable_cache(
  async (): Promise<PublicPostSummary[]> => {
    const posts = await prisma.blogPost.findMany({
      where: { status: "PUBLISHED", deletedAt: null, publishedAt: { lte: new Date() } },
      orderBy: { publishedAt: "desc" },
      take: 100,
      select: { slug: true, title: true, excerpt: true, coverImageUrl: true, publishedAt: true, tags: true },
    });
    return posts.map((p) => ({ ...p, publishedAt: p.publishedAt?.toISOString() ?? null }));
  },
  ["public-posts"],
  { revalidate: FIVE_MIN, tags: [CONTENT_TAGS.blog] },
);

export const getPublishedPost = unstable_cache(
  async (slug: string) => {
    const post = await prisma.blogPost.findFirst({
      where: { slug, status: "PUBLISHED", deletedAt: null, publishedAt: { lte: new Date() } },
      include: { author: { select: { fullName: true } } },
    });
    if (!post) return null;
    return {
      slug: post.slug,
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
      coverImageUrl: post.coverImageUrl,
      publishedAt: post.publishedAt?.toISOString() ?? null,
      tags: post.tags,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription,
      authorName: post.author?.fullName ?? null,
    };
  },
  ["public-post"],
  { revalidate: FIVE_MIN, tags: [CONTENT_TAGS.blog] },
);

export const getPublishedGallery = unstable_cache(
  async () =>
    prisma.galleryItem.findMany({
      where: { isPublished: true, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: 200,
      select: { id: true, title: true, imageUrl: true, altText: true, category: true },
    }),
  ["public-gallery"],
  { revalidate: FIVE_MIN, tags: [CONTENT_TAGS.gallery] },
);

/** Only approved, consented and published testimonials ever reach the website. */
export const getPublishedTestimonials = unstable_cache(
  async () =>
    prisma.testimonial.findMany({
      where: { isPublished: true, isApproved: true, consentGiven: true, deletedAt: null },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: 12,
      select: { id: true, authorName: true, content: true, rating: true, photoUrl: true },
    }),
  ["public-testimonials"],
  { revalidate: FIVE_MIN, tags: [CONTENT_TAGS.testimonials] },
);

export const getActivePlans = unstable_cache(
  async () =>
    prisma.membershipPlan.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, pricePaise: true, durationDays: true },
    }),
  ["public-plans"],
  { revalidate: FIVE_MIN, tags: [CONTENT_TAGS.plans] },
);
