import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, AdminForm, Check, Field } from "@/components/admin/ui";
import { Badge, Card, Empty, Stat, Title, Warn } from "@/components/admin/server-ui";
import { AddRegistrationForm } from "@/components/admin/AddRegistrationForm";
import { BatchForm } from "@/components/admin/BatchForm";
import { col } from "@/lib/db";
import { BATCH_LABEL, REG_LABEL, dueCents, holdHoursOf, scheduleText } from "@/lib/classes";
import { money } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { dateStrIn, fmtDateTime, timeStrIn } from "@/lib/time";
import {
  addMakeupSession, announceNewBatch, cancelClassSession, confirmStart, duplicateBatch, emailBatch, generateSessionsAction, rescheduleClassSession,
  batchCannotStart, billMonthAction, remindOutstanding, saveAttendance, setBatchStatus, setRegStatus, setSubstitute,
} from "../../class-actions";

export const metadata = { title: "Batch" };
export const dynamic = "force-dynamic";
const clock = () => Date.now();

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b: any = await (await col("batches")).findOne({ _id: id } as any);
  if (!b) notFound();
  const s = await getSettings();
  const tz = s.booking.timezone;
  const [svc, services, team, regs, sessions, att] = await Promise.all([
    (await col("services")).findOne({ _id: b.service_id } as any) as Promise<any>,
    (await col("services")).find({ booking_type: "batch" }).sort({ title: 1 }).toArray(),
    (await col("team_members")).find({}).sort({ name: 1 }).toArray(),
    (await col("registrations")).find({ batch_id: id, kind: { $ne: "interest" } }).sort({ created_at: 1 }).toArray(),
    (await col("sessions")).find({ batch_id: id }).sort({ starts_at: 1 }).toArray(),
    (await col("attendance")).find({ batch_id: id }).toArray(),
  ]);
  const interested = await (await col("registrations")).countDocuments({ batch_id: id, status: "interested" });
  const by = (st: string) => regs.filter((r) => r.status === st);
  const confirmed = by("confirmed");
  const nowMs = clock();
  const held = regs.filter((r) => r.status === "on_hold" && r.hold_expires_at && new Date(r.hold_expires_at).getTime() > nowMs);
  const paidN = confirmed.filter((r) => r.payment_status === "paid").length;
  const owing = regs.filter((r) => (r.status === "confirmed" || r.status === "on_hold") && dueCents(r) - (r.paid_cents ?? 0) > 0).length;
  const nextMonth = new Date(clock() + 31 * 86_400_000).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: tz });
  const present = new Set(att.filter((a) => a.present).map((a) => `${a.session_id}:${a.registration_id}`));
  const statusBtn = (st: string, label: string, confirm?: string) => b.status === st ? null : <ActionButton key={st} action={setBatchStatus.bind(null, id, st)} confirm={confirm}>{label}</ActionButton>;

  return (
    <>
      <Title title={b.name} sub={`${svc?.title ?? "Program"} · ${scheduleText(b.schedule)} · ${b.instructor_name || "No instructor yet"}`} action={<Link href="/admin/batches" className="underline">&larr; All batches</Link>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Places taken (confirmed + on hold)" value={`${confirmed.length + held.length} / ${b.capacity}`} />
        <Stat label="Paid and confirmed (minimum to run)" value={`${paidN} / ${b.min_students}`} tone={paidN < b.min_students ? "warn" : undefined} />
        <Stat label="On hold, awaiting payment" value={held.length} tone={held.length ? "warn" : undefined} />
        <Stat label="Waiting list" value={by("waitlisted").length} />
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-3 text-sm">Status: <Badge v={b.status === "open" ? "published" : b.status === "draft" ? "draft" : b.status === "full" ? "cancelled" : "pending"} /> <strong>{BATCH_LABEL[b.status]}</strong>{b.auto_closed ? <span className="text-ink/60">(closed automatically at capacity; reopens by itself if a spot frees up)</span> : null}</p>
      {paidN >= b.min_students && !b.start_confirmed ? <div className="mt-3"><Warn tone="ok">Minimum reached: {paidN} paid registrations (minimum {b.min_students}). Confirm the start date in &ldquo;Start date and class sessions&rdquo; below.</Warn></div> : null}
      {paidN < b.min_students && b.status !== "draft" && !b.start_confirmed ? <div className="mt-3"><Warn>{paidN} of the {b.min_students} paid registrations needed to run this batch. You will get an email when the minimum is reached.</Warn></div> : null}

      <Card title="Registrations" className="mt-6">
        <div className="flex flex-wrap gap-2">
          {statusBtn("open", "Open registrations")}
          {statusBtn("paused", "Close registrations", "Close registrations? Visitors will see the batch as paused.")}
          {statusBtn("waitlist_only", "Waitlist only")}
          {statusBtn("coming_soon", "Mark coming soon")}
          {statusBtn("archived", "Archive batch", "Archive this batch? It disappears from the website. Records are kept.")}
          <ActionButton action={duplicateBatch.bind(null, id)}>Duplicate batch</ActionButton>
          <ActionButton action={batchCannotStart.bind(null, id)} confirm="Email every confirmed student that the batch cannot start yet, and offer them a full refund or to keep their place?">Batch cannot start: offer refunds</ActionButton>
          <ActionButton action={announceNewBatch.bind(null, id)} confirm="Email everyone waitlisted or interested in this program about this batch?">Announce to waitlist and interested ({interested} interested)</ActionButton>
        </div>
        <p className="mt-3 text-xs text-ink/60">New registrations are held for {holdHoursOf(b)} hours while they pay. The batch closes by itself when confirmed students and active holds reach capacity, extra applicants join the waiting list, and expired holds pass their spot to the next person on it. No other batch is ever created automatically.</p>
      </Card>

      <Card title="Students in this batch" className="mt-6">
        {regs.length === 0 ? <Empty>No registrations yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead><tr className="text-ink/60"><th className="py-2 pr-3">Student</th><th className="pr-3">Contact</th><th className="pr-3">Status</th><th className="pr-3">Payment</th><th>Actions</th></tr></thead>
              <tbody className="divide-y divide-plum/10">
                {regs.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="py-3 pr-3"><Link href={`/admin/registrations/${r.id}`} className="font-semibold underline">{r.student_name}</Link><br /><span className="text-xs text-ink/60">{r.age != null ? `Age ${r.age} · ` : ""}{r.reference}</span></td>
                    <td className="pr-3 text-xs">{r.guardian_name ? `${r.guardian_name} (guardian)` : ""}<br />{r.email}<br />{r.phone}</td>
                    <td className="pr-3"><Badge v={r.status === "waitlisted" ? "pending" : r.status} /> <span className="text-xs">{REG_LABEL[r.status] ?? r.status}</span>{r.status === "on_hold" && r.hold_expires_at ? <span className="block text-xs text-ink/60">until {fmtDateTime(r.hold_expires_at, tz)}</span> : null}</td>
                    <td className="pr-3"><Badge v={r.payment_status} /><br /><span className="text-xs text-ink/60">{money(r.paid_cents ?? 0)} of {money(dueCents(r))}</span></td>
                    <td><div className="flex flex-wrap gap-1">
                      {r.status === "on_hold" || r.status === "released" ? <Link href={`/admin/registrations/${r.id}`} className="inline-flex min-h-10 items-center rounded-full bg-plum px-4 text-sm font-semibold text-white">Verify payment</Link> : r.status !== "confirmed" && r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, r.id, "confirmed")} className="!bg-plum !text-white">Confirm</ActionButton> : null}
                      {r.status !== "waitlisted" && r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, r.id, "waitlisted")}>Waitlist</ActionButton> : null}
                      {r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, r.id, "cancelled")} confirm="Cancel this registration? It frees the spot.">Cancel</ActionButton> : <ActionButton action={setRegStatus.bind(null, r.id, "pending")}>Reopen</ActionButton>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <details className="mt-5"><summary className="cursor-pointer font-semibold text-plum">Add a student manually</summary><div className="mt-4"><AddRegistrationForm batches={[]} batchId={id} /></div></details>
      </Card>

      <Card title="Start date and class sessions" className="mt-6">
        <p className="mb-4 text-sm text-ink/70">{b.start_confirmed ? <>Start date confirmed: <strong>{b.start_date}</strong>.</> : `${b.start_date ? `Tentative date (internal, not shown on the website): ${b.start_date}. ` : ""}The start date is not confirmed yet, so the website says it will be confirmed by email, and this batch does not block any studio time.`} Creating class sessions reserves the studio for those times and checks for rental and instructor clashes.</p>
        <AdminForm action={confirmStart.bind(null, id)} submitLabel={b.start_confirmed ? "Update start date" : "Confirm start date"}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="First class date"><input name="startDate" type="date" required defaultValue={b.start_date ?? ""} className="admin-input" /></Field>
            <Field label="Create this many classes" hint="0 = do not create sessions yet"><input name="sessions" type="number" min={0} max={60} defaultValue={b.offer?.sessions ?? b.package_sessions ?? 4} className="admin-input" /></Field>
            <Field label="Holiday dates to skip" hint="YYYY-MM-DD, separated by commas"><input name="holidays" className="admin-input" /></Field>
          </div>
          {b.start_confirmed ? <Check name="replace" label="Moving the date: remove the upcoming sessions made for the old date and create them from the new date" defaultChecked /> : null}
          <Check name="notify" label={b.start_confirmed ? "Email registered students that the start date has changed" : "Email registered students that the start date is confirmed"} defaultChecked />
        </AdminForm>
        <details className="mt-6"><summary className="cursor-pointer font-semibold text-plum">Create more weekly sessions (continue the schedule)</summary>
          <div className="mt-4"><AdminForm action={generateSessionsAction.bind(null, id)} submitLabel="Create sessions">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="From date"><input name="firstDate" type="date" required className="admin-input" /></Field>
              <Field label="Number of classes"><input name="count" type="number" min={1} max={60} defaultValue={4} className="admin-input" /></Field>
              <Field label="Holiday dates to skip"><input name="holidays" className="admin-input" /></Field>
            </div>
          </AdminForm></div>
        </details>
        <details className="mt-4"><summary className="cursor-pointer font-semibold text-plum">Add a makeup class</summary>
          <div className="mt-4"><AdminForm action={addMakeupSession.bind(null, id)} submitLabel="Add makeup class">
            <div className="grid gap-4 sm:grid-cols-3"><Field label="Date"><input name="date" type="date" required className="admin-input" /></Field><Field label="Start"><input name="start" type="time" required className="admin-input" /></Field><Field label="End"><input name="end" type="time" required className="admin-input" /></Field></div>
          </AdminForm></div>
        </details>
      </Card>

      <Card title="Class sessions and attendance" className="mt-6">
        {sessions.length === 0 ? <Empty>No sessions yet. They are created after you confirm the start date.</Empty> : (
          <ul className="space-y-3">
            {sessions.map((x) => (
              <li key={x.id} className="rounded-2xl border border-plum/10 p-4">
                <details>
                  <summary className="cursor-pointer font-semibold">{fmtDateTime(x.starts_at, tz)} {x.makeup ? <span className="text-xs text-plum">(makeup)</span> : null} {x.status === "cancelled" ? <Badge v="cancelled" /> : null} {x.substitute_id ? <span className="text-xs font-normal text-ink/60">Substitute: {x.instructor}</span> : null} {x.attendance_marked ? <span className="text-xs font-normal text-[#17532e]">attendance saved</span> : null}</summary>
                  {x.status === "cancelled" ? <p className="mt-3 text-sm text-ink/70">Cancelled{x.cancel_reason ? `: ${x.cancel_reason}` : ""}.</p> : (
                    <div className="mt-4 space-y-6">
                      <AdminForm action={saveAttendance.bind(null, x.id)} submitLabel="Save attendance">
                        {confirmed.length === 0 ? <p className="text-sm text-ink/60">No confirmed students.</p> : <div className="grid gap-1 sm:grid-cols-2">{confirmed.map((r) => <Check key={r.id} name={`p_${r.id}`} label={r.student_name} defaultChecked={present.has(`${x.id}:${r.id}`)} />)}</div>}
                      </AdminForm>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <AdminForm action={rescheduleClassSession.bind(null, x.id)} submitLabel="Reschedule">
                          <p className="text-sm font-semibold text-plum">Reschedule</p>
                          <div className="grid gap-3 sm:grid-cols-3"><input name="date" type="date" required defaultValue={dateStrIn(x.starts_at, tz)} className="admin-input" /><input name="start" type="time" required defaultValue={timeStrIn(x.starts_at, tz)} className="admin-input" /><input name="end" type="time" required defaultValue={timeStrIn(x.ends_at, tz)} className="admin-input" /></div>
                          <Check name="notify" label="Email confirmed students" defaultChecked />
                        </AdminForm>
                        <AdminForm action={cancelClassSession.bind(null, x.id)} submitLabel="Cancel this class" danger>
                          <p className="text-sm font-semibold text-plum">Cancel (holiday, illness...)</p>
                          <input name="reason" placeholder="Reason shown to students" className="admin-input" />
                          <Check name="notify" label="Email confirmed students" defaultChecked />
                        </AdminForm>
                      </div>
                      <AdminForm action={setSubstitute.bind(null, x.id)} submitLabel="Set substitute">
                        <Field label="Substitute instructor (leave empty to remove)"><select name="substituteId" defaultValue={x.substitute_id ?? ""} className="admin-input sm:max-w-xs"><option value="">(regular instructor)</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
                      </AdminForm>
                    </div>
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Monthly billing and balances" className="mt-6">
        <p className="mb-4 text-sm text-ink/70">Bill the next month for every confirmed student at their own plan fee. Students do not register again. Each student can be billed once per label. Students with a balance can be reminded in one click; refunds, credits and partial payments are handled on each student&apos;s page.</p>
        <AdminForm action={billMonthAction.bind(null, id)} submitLabel="Bill this month" resetOnSuccess>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Billing period" hint="Shown to the student, for example February 2027"><input name="label" required defaultValue={nextMonth} className="admin-input" /></Field>
            <Field label="Payment due"><input name="dueOn" type="date" required className="admin-input" /></Field>
            <Check name="notify" label="Email each student the payment request" defaultChecked />
          </div>
        </AdminForm>
        <div className="mt-4"><ActionButton action={remindOutstanding.bind(null, id)} confirm={`Email a reminder to everyone with an outstanding balance (${owing})?`}>Remind everyone with a balance ({owing})</ActionButton></div>
      </Card>

      <Card title="Email this batch" className="mt-6">
        <p className="mb-3 text-sm text-ink/70">Each student receives their own separate email, so no one sees anyone else&apos;s address. It uses the Studio VM branding.</p>
        <AdminForm action={emailBatch.bind(null, id)} submitLabel="Send">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Send to"><select name="group" defaultValue="all" className="admin-input"><option value="all">Everyone (on hold, pending, confirmed, waitlisted)</option><option value="confirmed">Confirmed students</option><option value="on_hold">On hold, awaiting payment</option><option value="pending">Pending</option><option value="waitlisted">Waiting list</option><option value="interested">Interested</option></select></Field>
            <Field label="Subject"><input name="subject" required className="admin-input" /></Field>
            <Field label="Message" wide><textarea name="message" rows={4} required className="admin-input" /></Field>
          </div>
        </AdminForm>
      </Card>

      <Card title="Edit batch" className="mt-6"><BatchForm b={b} services={services} team={team} /></Card>
    </>
  );
}
