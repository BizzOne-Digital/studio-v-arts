"use client";
import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { useFormDraft } from "./useFormDraft";
import { submitRegistration, type RegisterState } from "@/app/(site)/actions";
import { cn } from "@/lib/cn";
import type { PublicPlan } from "@/lib/classes";

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

function Field({ id, label, error, children, hint }: { id: string; label: string; error?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-plum">{label}</label>
      {children}
      {hint && !error ? <p className="mt-1 text-xs text-ink/60">{hint}</p> : null}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1.5 text-sm font-medium text-[#9b1c3a]">{error}</p> : null}
    </div>
  );
}
const input = (bad?: boolean) => cn("w-full min-h-12 rounded-2xl border bg-white px-4 py-3 text-base outline-none transition-shadow focus:shadow-[0_0_0_3px_rgba(201,169,97,.45)]", bad ? "border-[#9b1c3a]" : "border-plum/25");

export function RegisterForm({ batchId, mode, levels, plans, taxPct, holdHours, minAge, maxAge, paymentNote }: {
  batchId: string; mode: "enrol" | "waitlist" | "interest" | "trial"; levels: string[]; plans: PublicPlan[]; taxPct: number; holdHours: number; minAge: number | null; maxAge: number | null; paymentNote: string;
}) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(submitRegistration, null);
  const formRef = useRef<HTMLFormElement>(null);
  useFormDraft(formRef, `register-${batchId}-${mode}`, !!state?.ok);
  const [age, setAge] = useState("");
  const [level, setLevel] = useState("");
  const [planId, setPlanId] = useState("");
  const buying = mode === "enrol" || mode === "waitlist";
  const needsLevel = buying && levels.length > 0;
  const shown = plans.filter((p) => p.level === "All" || !needsLevel || p.level.toLowerCase() === level.toLowerCase());
  const chosen = shown.find((p) => p.id === planId) ?? (shown.length === 1 && buying && (!needsLevel || level) ? shown[0] : undefined);
  const payNow = chosen?.firstCents != null ? Math.round(chosen.firstCents * (1 + taxPct / 100)) : null;
  const f = state?.fields ?? {};
  const minor = age !== "" && Number(age) < 18;
  const kind = mode === "interest" ? "interest" : mode === "trial" ? "trial" : "enrol";
  if (state?.ok) {
    return (
      <div role="status" className="rounded-[2rem] bg-lilac p-8 sm:p-10">
        <p className="eyebrow">{state.status === "waitlisted" ? "Waiting list" : state.status === "interested" ? "Interest noted" : "Registration received"}</p>
        <h3 className="display mt-2 text-4xl">{state.message}</h3>
        {state.reference ? <p className="mt-4 text-lg">Reference: <strong>{state.reference}</strong></p> : null}
        {state.payment ? (
          <div className="mt-5 rounded-2xl bg-white/80 p-5 text-ink">
            <p className="font-semibold text-plum">Your spot is on hold until {state.payment.holdUntil}</p>
            <p className="mt-2 text-sm">It is confirmed once we receive and verify your Interac e-Transfer. If payment does not arrive in time, the spot is released to the next person on the waiting list.</p>
            <dl className="mt-4 space-y-2 text-sm">
              {state.payment.plan ? <div><dt className="eyebrow !tracking-[0.14em]">Fee plan</dt><dd>{state.payment.plan} ({state.payment.fee})</dd></div> : null}
              <div><dt className="eyebrow !tracking-[0.14em]">Amount to send now</dt><dd className="text-lg font-semibold">{state.payment.amount}</dd></div>
              <div><dt className="eyebrow !tracking-[0.14em]">Send the Interac e-Transfer to</dt><dd className="font-semibold">{state.payment.interacEmail}</dd></div>
              <div><dt className="eyebrow !tracking-[0.14em]">Put this reference in the message</dt><dd className="text-lg font-semibold">{state.reference}</dd></div>
            </dl>
            {state.payment.feeAfter ? <p className="mt-3 text-sm text-ink/70">{state.payment.feeAfter}</p> : null}
            {state.payment.instructions ? <p className="mt-3 whitespace-pre-line text-sm text-ink/80">{state.payment.instructions}</p> : null}
          </div>
        ) : null}
        <p className="mt-3 text-ink/80">
          {state.status === "waitlisted" ? "We will contact you if a place opens up or a new batch is approved."
            : state.status === "interested" ? "We will email you as soon as this program opens for registration."
            : state.status === "on_hold" ? "We have also emailed you these payment instructions and will email your confirmation and receipt once your payment is verified."
            : "We will email you with the next steps."}
        </p>
        {state.emailed === false ? <p className="mt-3 text-sm text-ink/60">Your details are saved with our team. A confirmation email could not be sent, so please keep your reference.</p> : null}
        <p className="mt-6"><Link href="/register" className="btn btn-ghost">See other classes</Link></p>
      </div>
    );
  }
  return (
    <form ref={formRef} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} noValidate className="space-y-5">
      {state && !state.ok ? <p role="alert" className="rounded-2xl bg-[#f8e4e9] p-4 text-sm font-medium text-[#7a1530]">{state.message}</p> : null}
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="kind" value={kind} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="r-name" label="Student's full name" error={f.studentName}><input id="r-name" name="studentName" required autoComplete="off" aria-invalid={!!f.studentName} className={input(!!f.studentName)} /></Field>
        <Field id="r-age" label="Student's age" error={f.age} hint={minAge != null || maxAge != null ? `This batch is for ages ${minAge ?? 0}${maxAge ? " to " + maxAge : "+"}.` : undefined}>
          <input id="r-age" name="age" inputMode="numeric" required value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))} aria-invalid={!!f.age} className={input(!!f.age)} />
        </Field>
        <Field id="r-guardian" label={minor ? "Parent or guardian's name" : "Parent or guardian's name (only if under 18)"} error={f.guardianName}>
          <input id="r-guardian" name="guardianName" autoComplete="name" required={minor} aria-invalid={!!f.guardianName} className={input(!!f.guardianName)} />
        </Field>
        <Field id="r-email" label={minor ? "Parent or guardian's email" : "Email"} error={f.email}><input id="r-email" name="email" type="email" autoComplete="email" required aria-invalid={!!f.email} className={input(!!f.email)} /></Field>
        <Field id="r-phone" label={minor ? "Parent or guardian's phone" : "Phone number"} error={f.phone}><input id="r-phone" name="phone" type="tel" autoComplete="tel" required aria-invalid={!!f.phone} className={input(!!f.phone)} /></Field>
        {levels.length ? (
          <Field id="r-level" label="Skill level" error={f.level}>
            <select id="r-level" name="level" required={needsLevel} className={input(!!f.level)} value={level} onChange={(e) => { setLevel(e.target.value); setPlanId(""); }}>
              <option value="" disabled={needsLevel}>{needsLevel ? "Choose a level" : "Not sure / not applicable"}</option>
              {levels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
      {buying && plans.length ? (
        <fieldset aria-describedby={f.plan ? "r-plan-err" : undefined}>
          <legend className="mb-1.5 text-sm font-semibold text-plum">Fee plan</legend>
          {needsLevel && !level ? <p className="rounded-2xl bg-sand p-4 text-sm text-ink/70">Choose the skill level to see the fee plans.</p> : (
            <div className="space-y-2">
              {shown.map((p) => (
                <label key={p.id} className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border p-4", chosen?.id === p.id ? "border-plum bg-lilac/50" : "border-plum/20 bg-white")}>
                  <input type="radio" name="planId" value={p.id} checked={chosen?.id === p.id} onChange={() => setPlanId(p.id)} className="mt-1" required />
                  <span><span className="block font-semibold">{p.name}{p.level !== "All" ? ` (${p.level})` : ""}</span><span className="block text-sm">{p.firstLine}{p.thenLine ? `, ${p.thenLine}` : ""}</span></span>
                </label>
              ))}
            </div>
          )}
          {f.plan ? <p id="r-plan-err" role="alert" className="mt-1.5 text-sm font-medium text-[#9b1c3a]">{f.plan}</p> : null}
        </fieldset>
      ) : null}
      {buying && chosen && payNow != null && chosen.firstCents != null ? (
        <div className="rounded-2xl bg-champagne-soft/70 p-4 text-sm">
          {chosen.offer ? (
            <dl className="space-y-1">
              <div className="flex justify-between"><dt>Regular monthly fee</dt><dd className="font-semibold">{usd(chosen.regularCents)}</dd></div>
              <div className="flex justify-between text-[#17532e]"><dt>Launch offer discount</dt><dd className="font-semibold">&minus;{usd(chosen.regularCents - chosen.firstCents)}</dd></div>
              <div className="flex justify-between border-t border-plum/15 pt-2 text-base"><dt className="font-semibold">First month{chosen.sessions ? ` (${chosen.sessions} classes)` : ""}</dt><dd className="text-xl font-semibold">{usd(chosen.firstCents)}</dd></div>
            </dl>
          ) : null}
          <p className={chosen.offer ? "mt-2" : ""}><strong>{mode === "enrol" ? "Amount to send now" : "Amount when a spot opens"}: {usd(payNow)}</strong>{taxPct ? ` (includes ${taxPct}% tax)` : " (CAD)"}.</p>
          {chosen.offer ? <p className="mt-1 text-ink/70">Subsequent months: {usd(chosen.regularCents)}/month. {taxPct ? "" : "Applicable taxes, if any, are disclosed before payment."}</p> : null}
          {mode === "enrol" ? <p className="mt-1 text-ink/70">Payment method: Interac e-Transfer. Your place is held for {holdHours} hours while we verify your payment.</p> : null}
        </div>
      ) : null}
      <Field id="r-exp" label="Previous dance or class experience" error={f.experience} hint="For example: none, 2 years of dance training, school performances.">
        <textarea id="r-exp" name="experience" rows={3} maxLength={600} className={input(!!f.experience)} />
      </Field>
      <Field id="r-notes" label="Anything else we should know? (optional)" error={f.notes}><textarea id="r-notes" name="notes" rows={2} maxLength={600} className={input(!!f.notes)} /></Field>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {mode === "enrol" || mode === "waitlist" ? <p className="rounded-2xl bg-sand p-4 text-sm">{paymentNote}</p> : null}
      <button type="submit" disabled={pending} aria-busy={pending} className="btn btn-primary">
        {pending ? "Sending..." : mode === "waitlist" ? "Join the waiting list" : mode === "interest" ? "Express interest" : mode === "trial" ? "Book a trial class" : "Register and hold my spot"}
      </button>
    </form>
  );
}
