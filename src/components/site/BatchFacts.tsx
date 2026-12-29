import Link from "next/link";
import type { PublicBatch } from "@/lib/classes";
import { fmtLongDate } from "@/lib/classes";
import { cn } from "@/lib/cn";

export function BatchFacts({ b, className, stacked }: { b: PublicBatch; className?: string; stacked?: boolean }) {
  const ages = b.minAge != null || b.maxAge != null ? `Ages ${b.minAge ?? 0}${b.maxAge ? " to " + b.maxAge : "+"}` : "";
  const rows: [string, string][] = [
    ["Schedule", b.schedule],
    ["Who it is for", [b.audience, ages, b.level].filter(Boolean).join(" · ")],
    ["Instructor", b.instructor],
    ["Starts", b.startConfirmed && b.startDate ? fmtLongDate(b.startDate) : "Start date will be confirmed by email"],
    ["Batch runs when", `${b.minStudents} paid registrations are confirmed. If the batch cannot start, you can choose a full refund.`],
    ["Spots", b.status === "coming_soon" ? "Opening soon" : b.spotsLeft > 0 ? `${b.spotsLeft} of ${b.capacity} spots left` : "Full. Join the waiting list."],
  ].filter((r) => r[1]) as [string, string][];
  return (
    <div className={className}>
      <dl className={cn("grid gap-x-8 gap-y-4 text-sm", stacked ? "grid-cols-1" : "sm:grid-cols-2")}>
        {rows.map(([k, v]) => <div key={k}><dt className="eyebrow !tracking-[0.14em]">{k}</dt><dd className="mt-1 text-base">{v}</dd></div>)}
      </dl>
      <FeeStructure b={b} />
      {b.trial ? <p className="mt-3 text-sm text-ink/70">{b.trial} available.</p> : null}
    </div>
  );
}

export function BatchActions({ b, className }: { b: PublicBatch; className?: string }) {
  const href = (mode?: string) => `/register/${b.id}${mode ? `?mode=${mode}` : ""}`;
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      {b.cta === "register" ? <Link href={href()} className="btn btn-primary">Register now</Link> : null}
      {b.cta === "waitlist" ? <Link href={href("waitlist")} className="btn btn-primary">Join waitlist</Link> : null}
      {b.cta === "interest" ? <><span className="rounded-full bg-champagne-soft px-4 py-2 text-sm font-semibold">Coming soon</span><Link href={href("interest")} className="btn btn-ghost">Express interest</Link></> : null}
      {b.cta === "closed" ? <span className="rounded-full bg-sand px-4 py-2 text-sm font-semibold text-ink/70">{b.statusLabel === "Paused" ? "Paused" : "Registration closed"}</span> : null}
      {b.trial && (b.cta === "register" || b.cta === "waitlist") ? <Link href={href("trial")} className="btn btn-ghost">Book a trial</Link> : null}
    </div>
  );
}


/** The complete fee structure: launch offer, every fee plan, and how payment works. Everything comes from the batch settings in the admin panel. */
export function FeeStructure({ b }: { b: PublicBatch }) {
  const f = b.fees;
  if (!f.offer && !f.plans.length && !b.priceNote) return <p className="mt-4 text-sm text-ink/70">Fees: to be confirmed.</p>;
  return (
    <div className="mt-5 rounded-2xl border border-plum/15 bg-white p-4">
      <p className="eyebrow !tracking-[0.14em]">Fees</p>
      {f.offer ? <p className="mt-2 rounded-xl bg-champagne-soft/70 p-3 text-sm font-semibold">{f.offer}</p> : null}
      {f.plans.length ? (
        <ul className="mt-3 divide-y divide-plum/10 text-sm">
          {f.plans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
              <span className="font-semibold">{p.name}{p.level !== "All" ? <span className="font-normal text-ink/70"> ({p.level})</span> : null}</span>
              <span>{p.line}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {b.priceNote ? <p className="mt-2 text-sm text-ink/80">{b.priceNote}</p> : null}
      {f.taxNote ? <p className="mt-2 text-xs text-ink/60">{f.taxNote}</p> : null}
      <p className="mt-2 text-xs text-ink/60">Pay by Interac e-Transfer. The launch offer covers your first four classes, whenever the batch starts. Registering holds your spot for {f.holdHours} hours; it is confirmed once the studio verifies your payment.</p>
    </div>
  );
}
