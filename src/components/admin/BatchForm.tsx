import { AdminForm, Check, Field } from "@/components/admin/ui";
import { BATCH_LABEL, BATCH_STATUSES, WEEKDAYS, feePlansText, holdHoursOf, levelFeesText, plansOf } from "@/lib/classes";
import { saveBatch } from "@/app/(admin)/admin/(portal)/class-actions";

const dollars = (c: number | null | undefined) => (c == null ? "" : String(c / 100));

export function BatchForm({ b, services, team }: { b?: any; services: any[]; team: any[] }) {
  const o = b?.offer;
  return (
    <AdminForm action={saveBatch} submitLabel={b ? "Save batch" : "Create batch"} resetOnSuccess={!b}>
      {b ? <input type="hidden" name="id" value={b.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Program (service)" hint="Create programs under Services first. Use booking type 'Batch registration'.">
          <select name="serviceId" required defaultValue={b?.service_id ?? ""} className="admin-input"><option value="" disabled>Choose a program</option>{services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
        </Field>
        <Field label="Batch name" hint="For example: Kids Batch 1, Adult Beginner."><input name="name" required defaultValue={b?.name} className="admin-input" /></Field>
        <Field label="Instructor"><select name="instructorId" defaultValue={b?.instructor_id ?? ""} className="admin-input"><option value="">(none yet)</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}{t.status !== "published" ? ` (${t.status})` : ""}</option>)}</select></Field>
        <Field label="Status">
          <select name="status" defaultValue={b?.status ?? "draft"} className="admin-input">{BATCH_STATUSES.map((s) => <option key={s} value={s}>{BATCH_LABEL[s]}</option>)}</select>
        </Field>
        <Field label="Audience" hint="Kids, Adults, Seniors, or your own wording."><input name="audience" defaultValue={b?.audience} className="admin-input" /></Field>
        <Field label="Skill level (optional)" hint="Beginner, Intermediate, Advanced, or your own."><input name="level" defaultValue={b?.level} className="admin-input" /></Field>
        <Field label="Minimum age"><input name="minAge" type="number" min={0} defaultValue={b?.min_age ?? ""} className="admin-input" /></Field>
        <Field label="Maximum age (optional)"><input name="maxAge" type="number" min={0} defaultValue={b?.max_age ?? ""} className="admin-input" /></Field>
        <Field label="Minimum enrolment"><input name="minStudents" type="number" min={1} required defaultValue={b?.min_students ?? 7} className="admin-input" /></Field>
        <Field label="Maximum capacity"><input name="capacity" type="number" min={1} required defaultValue={b?.capacity ?? 10} className="admin-input" /></Field>
        <Field label="Registration opens (optional)"><input name="regOpens" type="date" defaultValue={b?.registration_opens ?? ""} className="admin-input" /></Field>
        <Field label="Registration closes (optional)"><input name="regCloses" type="date" defaultValue={b?.registration_closes ?? ""} className="admin-input" /></Field>
        <Field label="Tentative start date (internal)" hint="Never shown on the website, which says the date will be confirmed by email. Use 'Confirm start date' on the batch page to announce the real date." wide><input name="startDate" type="date" defaultValue={b?.start_date ?? ""} className="admin-input sm:max-w-xs" /></Field>
      </div>

      <fieldset className="rounded-2xl border border-plum/15 p-4">
        <legend className="px-2 text-sm font-semibold text-plum">Weekly schedule</legend>
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => {
            const x = b?.schedule?.[i];
            return (
              <div key={i} className="grid gap-3 sm:grid-cols-3">
                <select name={`day${i}`} defaultValue={x ? String(x.weekday) : ""} className="admin-input" aria-label={`Day ${i + 1}`}><option value="">{i === 0 ? "Choose a day" : "(no extra day)"}</option>{WEEKDAYS.map((d, k) => <option key={d} value={k}>{d}</option>)}</select>
                <input name={`from${i}`} type="time" defaultValue={x?.start ?? ""} className="admin-input" aria-label="Start time" />
                <input name={`to${i}`} type="time" defaultValue={x?.end ?? ""} className="admin-input" aria-label="End time" />
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-plum/15 p-4">
        <legend className="px-2 text-sm font-semibold text-plum">Fees and payment</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Skill levels students can choose (optional)" hint="Separate with commas, for example: Beginner, Intermediate, Advanced. Levels used in the fee plans are added automatically."><input name="levelsText" defaultValue={b?.levels_text} className="admin-input" /></Field>
          <Field label="Payment hold (hours)" hint="How long a new registration keeps its spot while the Interac e-Transfer is awaited. After this the spot is released and offered to the waiting list."><input name="holdHours" type="number" min={1} max={336} defaultValue={b ? holdHoursOf(b) : 24} className="admin-input" /></Field>
          <Field label="Fee plans" hint="One per line: Plan name | Level (or All) | amount | month, session or package | classes (optional). Examples: Monthly | Beginner | 60 | month | 4   or   Monthly | All | 90 | month | 4" wide>
            <textarea name="feePlans" rows={5} defaultValue={feePlansText(b?.fee_plans?.length ? b.fee_plans : b ? plansOf(b) : [])} className="admin-input font-mono text-sm" placeholder="Monthly | Beginner | 60 | month | 4" />
          </Field>
          <Field label="Fee note (shown to customers)" wide><input name="feeNote" defaultValue={b?.fee_note} placeholder="For example: fees vary by level after the launch offer" className="admin-input" /></Field>
        </div>
        <p className="mb-2 mt-5 text-sm font-semibold text-plum">Launch offer for the first month (optional)</p>
        <p className="mb-3 text-xs text-ink/65">The offer price replaces the first month of a monthly fee plan. From the second month the plan&apos;s regular fee applies. After the end date, new registrations pay the regular fee from the start. People who already registered keep the price they signed up at.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Offer name"><input name="offerTitle" defaultValue={o?.title} placeholder="New Year Grand Launch Offer" className="admin-input" /></Field>
          <Field label="First-month price (CAD)"><input name="offerPrice" inputMode="decimal" defaultValue={dollars(o?.price_cents)} className="admin-input" /></Field>
          <Field label="Classes included"><input name="offerSessions" type="number" min={1} defaultValue={o?.sessions ?? ""} className="admin-input" /></Field>
          <Field label="Offer starts (optional)" hint="Leave empty to open the offer right away, so people registering and paying before the offer's start are covered too."><input name="offerStarts" type="date" defaultValue={o?.starts_on ?? ""} className="admin-input" /></Field>
          <Field label="Offer ends" hint="You can extend or change this any time. The $ price covers the student's first month (their first four classes) whenever the batch starts."><input name="offerEnds" type="date" defaultValue={o?.ends_on ?? ""} className="admin-input" /></Field>
        </div>
        <details className="mt-4 rounded-xl bg-sand/60 p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-plum">Older single-fee fields (only used when there are no fee plans)</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Regular fee (CAD)"><input name="fee" inputMode="decimal" defaultValue={dollars(b?.fee_cents)} className="admin-input" /></Field>
            <Field label="Charged"><select name="feePer" defaultValue={b?.fee_per ?? "month"} className="admin-input"><option value="month">per month</option><option value="session">per session</option><option value="package">per package</option></select></Field>
            <Field label="Classes in a package"><input name="packageSessions" type="number" min={1} defaultValue={b?.package_sessions ?? ""} className="admin-input" /></Field>
            <Field label="Fees by level" hint="Level | amount | month, session or package" wide><textarea name="levelFees" rows={2} defaultValue={levelFeesText(b?.level_fees)} className="admin-input" /></Field>
          </div>
        </details>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Check name="trial" label="Offer a trial class" defaultChecked={!!b?.trial_enabled} hint="Shows a Book a trial button." />
          <Field label="Trial price (CAD, 0 = free)"><input name="trialPrice" inputMode="decimal" defaultValue={dollars(b?.trial_cents ?? 0)} className="admin-input" /></Field>
        </div>
      </fieldset>

      <Field label="Extra description (optional)" wide><textarea name="description" rows={3} defaultValue={b?.description} className="admin-input" /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Check name="featured" label="Feature on the homepage" defaultChecked={!!b?.featured_home} hint="Tentative batches never block studio rentals. Creating class sessions is what reserves the studio." />
      </div>
    </AdminForm>
  );
}
