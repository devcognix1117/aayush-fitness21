/* eslint-disable @next/next/no-img-element -- admin-entered URLs from any CDN */
type Item = { id: string; authorName: string; content: string; rating: number | null; photoUrl: string | null };

export default function Testimonials({ items }: { items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-24">
      <p className="text-sm font-semibold uppercase tracking-[0.25em] text-brand-orange">Member stories</p>
      <h2 className="mt-3 text-3xl font-extrabold tracking-tight">What our members say</h2>
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((t) => (
          <figure key={t.id} className="flex flex-col rounded-2xl border border-white/5 bg-brand-charcoal p-5">
            {t.rating && <p className="text-brand-orange" aria-label={`${t.rating} out of 5`}>{"★".repeat(t.rating)}<span className="text-white/15">{"★".repeat(5 - t.rating)}</span></p>}
            <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-brand-white/90">“{t.content}”</blockquote>
            <figcaption className="mt-4 flex items-center gap-3 text-sm font-semibold">
              {t.photoUrl && <img src={t.photoUrl} alt="" className="h-9 w-9 rounded-full object-cover" loading="lazy" />}
              {t.authorName}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
