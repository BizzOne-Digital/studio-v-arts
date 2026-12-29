import type { Metadata } from "next";
import Link from "next/link";
import { BookCTA, EmptyNote, PageHero } from "@/components/site/sections";
import { Reveal } from "@/components/site/motion";
import { BatchActions, BatchFacts } from "@/components/site/BatchFacts";
import { loadPublicBatches } from "@/lib/classes";
import { CATEGORIES, type Category } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Register for Classes",
  description: "Browse Studio VM class batches, see schedules, fees and available spots, and register online or join the waiting list.",
};
export const dynamic = "force-dynamic";

export default async function Register({ searchParams }: { searchParams: Promise<{ service?: string; category?: string; age?: string; level?: string }> }) {
  const q = await searchParams;
  let batches = await loadPublicBatches();
  const cats = [...new Set(batches.map((b) => b.category))] as Category[];
  const levels = [...new Set(batches.map((b) => b.level).filter(Boolean))];
  if (q.service) batches = batches.filter((b) => b.serviceSlug === q.service);
  if (q.category) batches = batches.filter((b) => b.category === q.category);
  if (q.level) batches = batches.filter((b) => b.level === q.level);
  const age = /^\d{1,3}$/.test(q.age ?? "") ? Number(q.age) : null;
  if (age != null) batches = batches.filter((b) => (b.minAge == null || age >= b.minAge) && (b.maxAge == null || age <= b.maxAge));
  const sel = "min-h-11 rounded-2xl border border-plum/25 bg-white px-3 text-sm";
  return (
    <>
      <PageHero eyebrow="Classes" title="Find your batch." italic={["batch."]} body="Choose a class, see the schedule, fees and spots left, and register. You pay only after we confirm your place and the start date." tone="about" photo={12} />
      <section className="mx-auto max-w-5xl px-5 pb-24 sm:px-8">
        <form method="get" className="mb-8 flex flex-wrap items-end gap-3 rounded-3xl border border-plum/10 bg-white/70 p-4">
          <label className="text-sm"><span className="mb-1 block font-semibold text-plum">Category</span>
            <select name="category" defaultValue={q.category ?? ""} className={sel}><option value="">All</option>{cats.map((c) => <option key={c} value={c}>{CATEGORIES[c]?.label ?? c}</option>)}</select></label>
          <label className="text-sm"><span className="mb-1 block font-semibold text-plum">Student age</span>
            <input name="age" inputMode="numeric" defaultValue={q.age ?? ""} placeholder="Any" className={cn(sel, "w-24")} /></label>
          <label className="text-sm"><span className="mb-1 block font-semibold text-plum">Level</span>
            <select name="level" defaultValue={q.level ?? ""} className={sel}><option value="">All</option>{levels.map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
          <button className="btn btn-primary" type="submit">Filter</button>
          {q.service || q.category || q.age || q.level ? <Link href="/register" className="text-sm underline">Clear</Link> : null}
        </form>
        {batches.length === 0 ? (
          <EmptyNote>No batches match right now. <Link href="/contact" className="ulink font-semibold text-plum">Ask what is coming up</Link>.</EmptyNote>
        ) : (
          <ul className="space-y-6">
            {batches.map((b, i) => (
              <Reveal as="li" key={b.id} delay={(i % 3) * 0.05} className="rounded-[2rem] border border-plum/15 bg-white/70 p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">{b.program}</p>
                    <h2 className="display mt-1 text-3xl sm:text-4xl">{b.name}</h2>
                  </div>
                  <span className={cn("rounded-full px-4 py-1.5 text-sm font-semibold", b.cta === "register" ? "bg-[#d9f0e1] text-[#17532e]" : b.cta === "waitlist" ? "bg-champagne-soft text-[#5c4515]" : "bg-sand text-ink/70")}>{b.statusLabel}</span>
                </div>
                <BatchFacts b={b} className="mt-5" />
                <BatchActions b={b} className="mt-6" />
              </Reveal>
            ))}
          </ul>
        )}
      </section>
      <BookCTA />
    </>
  );
}
