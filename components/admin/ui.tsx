import Link from "next/link";

export function KpiCard({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) {
  const inner = (
    <div className="card h-full transition hover:border-brand-orange/40">
      <p className="text-xs font-medium uppercase tracking-wide text-brand-grey">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-brand-grey">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

const BADGE_COLORS: Record<string, string> = {
  ACTIVE: "bg-emerald-500/15 text-emerald-300",
  SUCCESS: "bg-emerald-500/15 text-emerald-300",
  CONVERTED: "bg-emerald-500/15 text-emerald-300",
  ATTENDED: "bg-emerald-500/15 text-emerald-300",
  CONFIRMED: "bg-sky-500/15 text-sky-300",
  CONTACTED: "bg-sky-500/15 text-sky-300",
  TRIAL_BOOKED: "bg-brand-orange/15 text-brand-orange",
  VISITED: "bg-violet-500/15 text-violet-300",
  NEW: "bg-brand-orange/20 text-brand-orange",
  REQUESTED: "bg-brand-orange/20 text-brand-orange",
  PENDING: "bg-amber-500/15 text-amber-300",
  SUSPENDED: "bg-amber-500/15 text-amber-300",
  EXPIRED: "bg-white/10 text-brand-grey",
  NO_SHOW: "bg-white/10 text-brand-grey",
  NOT_INTERESTED: "bg-white/10 text-brand-grey",
  CANCELLED: "bg-red-500/15 text-red-300",
  FAILED: "bg-red-500/15 text-red-300",
  REFUNDED: "bg-red-500/15 text-red-300",
  PUBLISHED: "bg-emerald-500/15 text-emerald-300",
  SCHEDULED: "bg-sky-500/15 text-sky-300",
  DRAFT: "bg-amber-500/15 text-amber-300",
  ARCHIVED: "bg-white/10 text-brand-grey",
  INACTIVE: "bg-white/10 text-brand-grey",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge whitespace-nowrap ${BADGE_COLORS[status] ?? "bg-white/10 text-brand-grey"}`}>{status.replace(/_/g, " ")}</span>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-brand-grey">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function EmptyRow({ colSpan, text = "Nothing here yet." }: { colSpan: number; text?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 text-center text-brand-grey">
        {text}
      </td>
    </tr>
  );
}

export function Pagination({ page, pageSize, total, baseHref }: { page: number; pageSize: number; total: number; baseHref: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const sep = baseHref.includes("?") ? "&" : "?";
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-brand-grey">
      <span>
        Page {page} of {pages} · {total} records
      </span>
      <div className="flex gap-2">
        {page > 1 && <Link className="btn-ghost" href={`${baseHref}${sep}page=${page - 1}`}>Previous</Link>}
        {page < pages && <Link className="btn-ghost" href={`${baseHref}${sep}page=${page + 1}`}>Next</Link>}
      </div>
    </div>
  );
}
