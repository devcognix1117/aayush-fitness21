"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-fetch";
import { Feedback, bool, dateInputValue, list, num, str, strOrNull, useAction } from "@/components/admin/form-kit";

// ───────────────────────── Blog ─────────────────────────

export type BlogInitial = {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string;
  coverImageUrl: string | null;
  status: string;
  publishedAt: string | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
};

export function BlogPostForm({ initial }: { initial?: BlogInitial }) {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  const isEdit = !!initial;
  return (
    <form
      className="card space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const publishedAt = str(fd, "publishedAt");
        const body = {
          title: str(fd, "title"),
          slug: str(fd, "slug"),
          excerpt: strOrNull(fd, "excerpt"),
          content: str(fd, "content") ?? "",
          coverImageUrl: strOrNull(fd, "coverImageUrl"),
          status: str(fd, "status") ?? "DRAFT",
          publishedAt: publishedAt ? new Date(`${publishedAt}T00:00:00+05:30`).toISOString() : isEdit ? undefined : null,
          tags: list(fd, "tags"),
          seoTitle: strOrNull(fd, "seoTitle"),
          seoDescription: strOrNull(fd, "seoDescription"),
        };
        let createdId: string | undefined;
        const ok = await run(async () => {
          if (isEdit) await apiFetch(`/api/blog/${initial.id}`, { method: "PATCH", body });
          else createdId = (await apiFetch<{ id: string }>("/api/blog", { method: "POST", body })).id;
        }, isEdit ? "Saved" : "Post created");
        if (ok && createdId) router.push(`/admin/blog/${createdId}`);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><label className="label">Title *</label><input name="title" required minLength={3} maxLength={160} defaultValue={initial?.title} className="input" /></div>
        <div><label className="label">Slug {isEdit ? "*" : "(auto from title)"}</label><input name="slug" required={isEdit} defaultValue={initial?.slug} className="input" placeholder="my-first-post" /></div>
      </div>
      <div><label className="label">Excerpt</label><textarea name="excerpt" rows={2} maxLength={400} defaultValue={initial?.excerpt ?? ""} className="input" /></div>
      <div>
        <label className="label">Content * (plain text — blank line = new paragraph, lines starting with “## ” become headings)</label>
        <textarea name="content" required rows={16} defaultValue={initial?.content} className="input font-mono" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label">Status</label>
          <select name="status" defaultValue={initial?.status ?? "DRAFT"} className="input">
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </div>
        <div><label className="label">Publish date (blank = now on publish)</label><input name="publishedAt" type="date" defaultValue={dateInputValue(initial?.publishedAt)} className="input" /></div>
        <div><label className="label">Tags (comma separated)</label><input name="tags" defaultValue={initial?.tags.join(", ")} className="input" placeholder="nutrition, beginners" /></div>
      </div>
      <div><label className="label">Cover image URL</label><input name="coverImageUrl" defaultValue={initial?.coverImageUrl ?? ""} className="input" placeholder="https://…" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">SEO title (≤70)</label><input name="seoTitle" maxLength={70} defaultValue={initial?.seoTitle ?? ""} className="input" /></div>
        <div><label className="label">SEO description (≤170)</label><input name="seoDescription" maxLength={170} defaultValue={initial?.seoDescription ?? ""} className="input" /></div>
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : isEdit ? "Save post" : "Create post"}</button>
    </form>
  );
}

// ───────────────────────── Gallery ─────────────────────────

export type GalleryInitial = { id: string; title: string | null; imageUrl: string; altText: string; category: string | null; isPublished: boolean; sortOrder: number };

export function GalleryItemForm({ initial, onDone }: { initial?: GalleryInitial; onDone?: () => void }) {
  const { run, error, message, loading } = useAction();
  const isEdit = !!initial;
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const body = {
          title: strOrNull(fd, "title"),
          imageUrl: str(fd, "imageUrl"),
          altText: str(fd, "altText"),
          category: strOrNull(fd, "category"),
          isPublished: bool(fd, "isPublished"),
          sortOrder: num(fd, "sortOrder") ?? 0,
        };
        const ok = await run(
          () => (isEdit ? apiFetch(`/api/gallery/${initial.id}`, { method: "PATCH", body }) : apiFetch("/api/gallery", { method: "POST", body })),
          isEdit ? "Saved" : "Image added",
        );
        if (ok && !isEdit) form.reset();
        if (ok) onDone?.();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Image URL *</label><input name="imageUrl" required defaultValue={initial?.imageUrl} className="input" placeholder="https://cdn…/photo.jpg" /></div>
        <div><label className="label">Alt text * (describe the photo)</label><input name="altText" required minLength={3} defaultValue={initial?.altText} className="input" /></div>
        <div><label className="label">Title</label><input name="title" defaultValue={initial?.title ?? ""} className="input" /></div>
        <div><label className="label">Category</label><input name="category" defaultValue={initial?.category ?? ""} className="input" placeholder="Equipment, Classes, Events…" /></div>
        <div><label className="label">Sort order</label><input name="sortOrder" type="number" min={0} defaultValue={initial?.sortOrder ?? 0} className="input" /></div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="isPublished" defaultChecked={initial?.isPublished ?? true} /> Show on website</label>
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : isEdit ? "Save" : "Add image"}</button>
    </form>
  );
}

// ───────────────────────── Testimonials ─────────────────────────

export type TestimonialInitial = {
  id: string;
  authorName: string;
  content: string;
  rating: number | null;
  photoUrl: string | null;
  consentGiven: boolean;
  consentSource: string | null;
  isApproved: boolean;
  isPublished: boolean;
  sortOrder: number;
};

export function TestimonialForm({ initial }: { initial?: TestimonialInitial }) {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  const isEdit = !!initial;
  const [open, setOpen] = useState(isEdit);
  if (!open) return <button className="btn-primary" onClick={() => setOpen(true)}>+ Add testimonial</button>;
  return (
    <form
      className="card w-full space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const body = {
          authorName: str(fd, "authorName"),
          content: str(fd, "content"),
          rating: num(fd, "rating"),
          photoUrl: strOrNull(fd, "photoUrl"),
          consentGiven: bool(fd, "consentGiven"),
          consentSource: strOrNull(fd, "consentSource"),
          sortOrder: num(fd, "sortOrder") ?? 0,
        };
        const ok = await run(
          () => (isEdit ? apiFetch(`/api/testimonials/${initial.id}`, { method: "PATCH", body }) : apiFetch("/api/testimonials", { method: "POST", body })),
          isEdit ? "Saved" : "Testimonial added — approve it to publish",
        );
        if (ok && !isEdit) form.reset();
        if (ok && isEdit) router.refresh();
      }}
    >
      {!isEdit && (
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">New testimonial</h2>
          <button type="button" className="text-sm text-brand-grey hover:text-brand-white" onClick={() => setOpen(false)}>Close</button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Author name *</label><input name="authorName" required defaultValue={initial?.authorName} className="input" /></div>
        <div>
          <label className="label">Rating</label>
          <select name="rating" defaultValue={initial?.rating ?? ""} className="input">
            <option value="">—</option>
            {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{"★".repeat(r)}</option>)}
          </select>
        </div>
        <div><label className="label">Sort order</label><input name="sortOrder" type="number" min={0} defaultValue={initial?.sortOrder ?? 0} className="input" /></div>
      </div>
      <div><label className="label">Testimonial *</label><textarea name="content" required minLength={10} rows={4} defaultValue={initial?.content} className="input" /></div>
      <div><label className="label">Photo URL</label><input name="photoUrl" defaultValue={initial?.photoUrl ?? ""} className="input" placeholder="https://…" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentGiven" defaultChecked={initial?.consentGiven} /> Member gave consent to publish (name + text{initial?.photoUrl ? " + photo" : ""})</label>
        <div><label className="label">Consent source</label><input name="consentSource" defaultValue={initial?.consentSource ?? ""} className="input" placeholder="Signed form, WhatsApp message…" /></div>
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : isEdit ? "Save" : "Add testimonial"}</button>
    </form>
  );
}

// ───────────────────────── Trainers ─────────────────────────

export type TrainerInitial = {
  id: string;
  fullName: string;
  slug: string;
  staffId: string | null;
  specializations: string[];
  certifications: string[];
  experienceYears: number;
  bio: string | null;
  photoUrl: string | null;
  isActive: boolean;
  isFeatured: boolean;
};

export function TrainerForm({ initial, staffOptions }: { initial?: TrainerInitial; staffOptions: { id: string; fullName: string }[] }) {
  const router = useRouter();
  const { run, error, message, loading } = useAction();
  const isEdit = !!initial;
  const [open, setOpen] = useState(isEdit);
  if (!open) return <button className="btn-primary" onClick={() => setOpen(true)}>+ Add trainer</button>;
  return (
    <form
      className="card w-full space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const body = {
          fullName: str(fd, "fullName"),
          slug: str(fd, "slug"),
          staffId: str(fd, "staffId") ?? null,
          specializations: list(fd, "specializations"),
          certifications: list(fd, "certifications"),
          experienceYears: num(fd, "experienceYears") ?? 0,
          bio: strOrNull(fd, "bio"),
          photoUrl: strOrNull(fd, "photoUrl"),
          isActive: bool(fd, "isActive"),
          isFeatured: bool(fd, "isFeatured"),
        };
        let createdId: string | undefined;
        const ok = await run(async () => {
          if (isEdit) await apiFetch(`/api/trainers/${initial.id}`, { method: "PATCH", body });
          else createdId = (await apiFetch<{ id: string }>("/api/trainers", { method: "POST", body })).id;
        }, isEdit ? "Saved" : "Trainer added");
        if (ok && createdId) router.push(`/admin/trainers/${createdId}`);
      }}
    >
      {!isEdit && (
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">New trainer</h2>
          <button type="button" className="text-sm text-brand-grey hover:text-brand-white" onClick={() => setOpen(false)}>Close</button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Full name *</label><input name="fullName" required defaultValue={initial?.fullName} className="input" /></div>
        <div><label className="label">Slug {isEdit ? "" : "(auto)"}</label><input name="slug" defaultValue={initial?.slug} className="input" /></div>
        <div><label className="label">Experience (years)</label><input name="experienceYears" type="number" min={0} max={60} defaultValue={initial?.experienceYears ?? 0} className="input" /></div>
        <div>
          <label className="label">Linked staff login</label>
          <select name="staffId" defaultValue={initial?.staffId ?? ""} className="input">
            <option value="">— None —</option>
            {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
          </select>
        </div>
        <div className="sm:col-span-2"><label className="label">Photo URL</label><input name="photoUrl" defaultValue={initial?.photoUrl ?? ""} className="input" placeholder="https://…" /></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Specializations (one per line)</label><textarea name="specializations" rows={3} defaultValue={initial?.specializations.join("\n")} className="input" /></div>
        <div><label className="label">Certifications (one per line)</label><textarea name="certifications" rows={3} defaultValue={initial?.certifications.join("\n")} className="input" /></div>
      </div>
      <div><label className="label">Bio</label><textarea name="bio" rows={3} defaultValue={initial?.bio ?? ""} className="input" /></div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={initial?.isActive ?? true} /> Active</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isFeatured" defaultChecked={initial?.isFeatured ?? false} /> Featured on website</label>
      </div>
      <Feedback error={error} message={message} />
      <button className="btn-primary" disabled={loading}>{loading ? "Saving…" : isEdit ? "Save trainer" : "Add trainer"}</button>
    </form>
  );
}
