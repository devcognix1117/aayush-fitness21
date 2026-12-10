import { slugify } from "@/lib/validators";

/**
 * Returns `base` (slugified) or `base-2`, `base-3`… — the first one `exists` says is free.
 * Unique DB constraints still guard against races (P2002 → 409).
 */
export async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>, maxTries = 50): Promise<string> {
  const root = slugify(base) || "item";
  if (!(await exists(root))) return root;
  for (let i = 2; i <= maxTries; i++) {
    const candidate = `${root.slice(0, 110)}-${i}`;
    if (!(await exists(candidate))) return candidate;
  }
  return `${root.slice(0, 100)}-${Date.now().toString(36)}`;
}
