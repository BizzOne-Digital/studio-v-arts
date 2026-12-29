"use client";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { submitRegistration, type RegisterState } from "@/app/(site)/actions";
import { cn } from "@/lib/cn";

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

export function RegisterForm({ batchId, mode, levels, minAge, maxAge, paymentNote }: {
  batchId: string; mode: "enrol" | "waitlist" | "interest" | "trial"; levels: string[]; minAge: number | null; maxAge: number | null; paymentNote: string;
}) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(submitRegistration, null);
  const [age, setAge] = useState("");
  const f = state?.fields ?? {};
  const minor = age !== "" && Number(age) < 18;
  const kind = mode === "interest" ? "interest" : mode === "trial" ? "trial" : "enrol";
  if (state?.ok) {
    return (
      <div role="status" className="rounded-[2rem] bg-lilac p-8 sm:p-10">
        <p className="eyebrow">{state.status === "waitlisted" ? "Waiting list" : state.status === "interested" ? "Interest noted" : "Registration received"}</p>
        <h3 className="display mt-2 text-4xl">{state.message}</h3>
        {state.reference ? <p className="mt-4 text-lg">Reference: <strong>{state.reference}</strong></p> : null}
        <p className="mt-3 text-ink/80">
          {state.status === "waitlisted" ? "We will contact you if a place opens up or a new batch is approved."
            : state.status === "interested" ? "We will email you as soon as this program opens for registration."
            : "We will email you once your place and the start date are confirmed. You do not need to pay anything yet."}
        </p>
        {state.emailed === false ? <p className="mt-3 text-sm text-ink/60">Your details are saved with our team. A confirmation email could not be sent, so please keep your reference.</p> : null}
        <p className="mt-6"><Link href="/register" className="btn btn-ghost">See other classes</Link></p>
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} noValidate className="space-y-5">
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
          <Field id="r-level" label="Level" error={f.level}>
            <select id="r-level" name="level" required className={input(!!f.level)} defaultValue="">
              <option value="" disabled>Choose a level</option>
              {levels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
        ) : null}
      </div>
      <Field id="r-exp" label="Previous dance or class experience" error={f.experience} hint="For example: none, 2 years of Kathak, school performances.">
        <textarea id="r-exp" name="experience" rows={3} maxLength={600} className={input(!!f.experience)} />
      </Field>
      <Field id="r-notes" label="Anything else we should know? (optional)" error={f.notes}><textarea id="r-notes" name="notes" rows={2} maxLength={600} className={input(!!f.notes)} /></Field>
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {mode === "enrol" || mode === "waitlist" ? <p className="rounded-2xl bg-champagne-soft/60 p-4 text-sm">{paymentNote}</p> : null}
      <button type="submit" disabled={pending} aria-busy={pending} className="btn btn-primary">
        {pending ? "Sending..." : mode === "waitlist" ? "Join the waiting list" : mode === "interest" ? "Express interest" : mode === "trial" ? "Book a trial class" : "Register now"}
      </button>
    </form>
  );
}
