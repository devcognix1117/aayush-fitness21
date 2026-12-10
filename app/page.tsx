import SiteHeader from "@/components/public/SiteHeader";
import EnquiryTrialForm from "@/components/public/EnquiryTrialForm";
import Testimonials from "@/components/public/Testimonials";
import { formatINR } from "@/lib/money";
import { getActivePlans, getPublishedTestimonials } from "@/lib/public-content";

// Minimal public landing page to host the enquiry / trial form. The full marketing
// site (Phase 1) can import <EnquiryTrialForm /> wherever it needs it.
// Rendered per request (never queries the DB at build time); data is cached for 5 min and
// invalidated when admins edit plans/testimonials.
export const dynamic = "force-dynamic";

export default async function Home() {
  const [plans, testimonials] = await Promise.all([
    getActivePlans().catch(() => []),
    getPublishedTestimonials().catch(() => []),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 md:py-20">
      <SiteHeader />

      <section className="grid items-start gap-12 lg:grid-cols-2">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-brand-orange">Train with purpose</p>
          <h1 className="mt-4 text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Stronger every <span className="text-brand-orange">single</span> day.
          </h1>
          <p className="mt-6 max-w-md text-brand-grey">Certified trainers, modern equipment and plans that fit your schedule. Your first session is on us.</p>

          <div className="mt-10 grid grid-cols-2 gap-3">
            {plans.map((p) => (
              // An odd last card spans the row so the grid never ends with an orphan.
              <div key={p.id} className="rounded-2xl border border-white/5 bg-brand-charcoal p-4 [&:last-child:nth-child(odd)]:col-span-2">
                <p className="text-sm text-brand-grey">{p.name}</p>
                <p className="mt-1 text-2xl font-bold">{formatINR(p.pricePaise)}</p>
                <p className="text-xs text-brand-grey">{p.durationDays} days</p>
              </div>
            ))}
          </div>
        </div>
        <EnquiryTrialForm plans={plans.map((p) => p.name)} />
      </section>

      <Testimonials items={testimonials} />
    </main>
  );
}
