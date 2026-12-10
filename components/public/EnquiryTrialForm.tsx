"use client";

import { useEffect, useRef, useState } from "react";
import { TRIAL_SLOTS } from "@/lib/constants";

type Mode = "enquiry" | "trial";

/**
 * Public website form: general enquiry OR free-trial booking.
 * Spam protection: hidden honeypot field ("website") + time-trap (formStartedAt);
 * the API also rate-limits per IP.
 */
export default function EnquiryTrialForm({ defaultMode = "trial", plans = [] }: { defaultMode?: Mode; plans?: string[] }) {
  const [mode, setMode] = useState<Mode>(defaultMode);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const startedAt = useRef<number>(0);
  useEffect(() => {
    startedAt.current = Date.now();
  }, [mode]);

  const minDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("sending");
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => {
      const v = fd.get(k);
      return typeof v === "string" && v.trim() ? v.trim() : undefined;
    };
    const common = {
      name: get("name"),
      phone: get("phone"),
      email: get("email"),
      message: get("message"),
      website: (fd.get("website") as string) ?? "",
      formStartedAt: startedAt.current,
    };
    const body =
      mode === "trial"
        ? { ...common, preferredDate: get("preferredDate"), preferredSlot: get("preferredSlot") }
        : { ...common, interestedIn: get("interestedIn") };

    try {
      const res = await fetch(mode === "trial" ? "/api/trials" : "/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const field = data?.details?.fieldErrors ? Object.values(data.details.fieldErrors as Record<string, string[]>)[0]?.[0] : null;
        throw new Error(field ?? data?.error ?? "Could not submit. Please call us instead.");
      }
      setStatus("done");
      setMsg(data.message ?? "Thank you! We'll be in touch shortly.");
    } catch (err) {
      setStatus("error");
      setMsg(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (status === "done") {
    return (
      <div className="rounded-2xl border border-brand-orange/40 bg-brand-charcoal p-8 text-center">
        <p className="text-4xl">💪</p>
        <p className="mt-3 text-lg font-semibold">{msg}</p>
        <button className="mt-6 text-sm text-brand-grey underline" onClick={() => setStatus("idle")}>Send another</button>
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl border border-white/5 bg-brand-charcoal p-6 md:p-8">
      <div className="mb-6 grid grid-cols-2 rounded-xl bg-brand-black p-1 text-sm font-semibold">
        {(["trial", "enquiry"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-lg py-2 transition ${mode === m ? "bg-brand-orange text-brand-black" : "text-brand-grey hover:text-brand-white"}`}
          >
            {m === "trial" ? "Book a free trial" : "Ask a question"}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
        {/* Honeypot — visually hidden, skipped by keyboard & screen readers */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ef-name">Full name *</label>
            <input id="ef-name" name="name" required minLength={2} maxLength={80} className="input" autoComplete="name" />
          </div>
          <div>
            <label className="label" htmlFor="ef-phone">Mobile (WhatsApp) *</label>
            <input id="ef-phone" name="phone" required inputMode="tel" pattern="[0-9+\s\-]{10,15}" className="input" placeholder="98765 43210" autoComplete="tel" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ef-email">Email</label>
          <input id="ef-email" name="email" type="email" className="input" autoComplete="email" />
        </div>

        {mode === "trial" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="ef-date">Preferred date *</label>
              <input id="ef-date" name="preferredDate" type="date" required min={minDate} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="ef-slot">Preferred time *</label>
              <select id="ef-slot" name="preferredSlot" required className="input" defaultValue="EVENING_4_7">
                {TRIAL_SLOTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="ef-interest">Interested in</label>
            <select id="ef-interest" name="interestedIn" className="input" defaultValue="">
              <option value="">Not sure yet</option>
              {plans.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value="Weight loss">Weight loss</option>
              <option value="Strength training">Strength training</option>
            </select>
          </div>
        )}

        <div>
          <label className="label" htmlFor="ef-msg">{mode === "trial" ? "Anything we should know?" : "Your message"}</label>
          <textarea id="ef-msg" name="message" rows={3} maxLength={1000} className="input" />
        </div>

        {status === "error" && <p className="text-sm text-red-400">{msg}</p>}
        <button className="btn-primary w-full py-3 text-base" disabled={status === "sending"}>
          {status === "sending" ? "Sending…" : mode === "trial" ? "Book my free trial" : "Send enquiry"}
        </button>
        <p className="text-center text-xs text-brand-grey">We&apos;ll only use your number to contact you about your enquiry.</p>
      </form>
    </div>
  );
}
