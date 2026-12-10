import Link from "next/link";
import { requirePagePermission } from "@/lib/rbac";
import { PageHeader } from "@/components/admin/ui";
import { BlogPostForm } from "@/components/admin/cms-forms";

export const metadata = { title: "New post" };

export default async function NewBlogPostPage() {
  await requirePagePermission("content:write");
  return (
    <>
      <Link href="/admin/blog" className="text-sm text-brand-grey hover:text-brand-white">← Blog</Link>
      <PageHeader title="New post" subtitle="Save as draft first; publish when it's ready." />
      <BlogPostForm />
    </>
  );
}
