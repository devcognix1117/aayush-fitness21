"use client";

// Shared client-side form plumbing for admin screens (used by forms.tsx and the CMS/ops forms).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/client-fetch";
import { istDateString } from "@/lib/dates";

/** Shared submit helper: runs the request, shows errors, refreshes server components. */
export function useAction() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      if (success) setMessage(success);
      startTransition(() => router.refresh());
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, error, message, loading: busy || pending };
}

export function Feedback({ error, message }: { error: string | null; message: string | null }) {
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (message) return <p className="text-sm text-emerald-400">{message}</p>;
  return null;
}

/** Trimmed string or undefined for empty inputs. */
export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
};

/** Trimmed string or null (for PATCHing a field back to empty). */
export const strOrNull = (fd: FormData, k: string) => str(fd, k) ?? null;

/** Number or null for empty inputs. */
export const num = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const bool = (fd: FormData, k: string) => fd.get(k) === "on";

/** One item per line (or comma separated) → trimmed list. */
export const list = (fd: FormData, k: string) =>
  (str(fd, k) ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Date input value (YYYY-MM-DD, IST calendar day) for a Date/ISO string. */
export const dateInputValue = (d: Date | string | null | undefined) => istDateString(d);

export function DeleteButton({
  url,
  confirmText,
  label = "Delete",
  redirectTo,
  small = false,
}: {
  url: string;
  confirmText: string;
  label?: string;
  redirectTo?: string;
  small?: boolean;
}) {
  const router = useRouter();
  const { run, error, loading } = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={small ? "text-xs font-semibold text-red-300 hover:underline disabled:opacity-50" : "btn-danger"}
        disabled={loading}
        onClick={async () => {
          if (!window.confirm(confirmText)) return;
          if ((await run(() => apiFetch(url, { method: "DELETE" }))) && redirectTo) router.push(redirectTo);
        }}
      >
        {label}
      </button>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </span>
  );
}

/** Small PATCH toggle button, e.g. publish/unpublish. */
export function PatchButton({ url, body, label, className = "btn-ghost px-3 py-1 text-xs" }: { url: string; body: unknown; label: string; className?: string }) {
  const { run, error, loading } = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className={className} disabled={loading} onClick={() => run(() => apiFetch(url, { method: "PATCH", body }))}>
        {label}
      </button>
      {error && <span className="max-w-xs text-xs text-red-400">{error}</span>}
    </span>
  );
}
