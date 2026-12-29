import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, AdminForm, Check, Field } from "@/components/admin/ui";
import { Badge, Card, Empty, Title } from "@/components/admin/server-ui";
import { col } from "@/lib/db";
import { dueCents, priceLine, scheduleText } from "@/lib/classes";
import { money } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { dateStrIn, fmtDateTime } from "@/lib/time";
import { recordPaymentAction, requestPayment, saveRegMeta, sendPaymentReminder, setRegStatus, transferReg } from "../../class-actions";

export const metadata = { title: "Registration" };
export const dynamic = "force-dynamic";

export default async function RegistrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const r: any = await (await col("registrations")).findOne({ _id: id } as any);
  if (!r) notFound();
  const s = await getSettings();
  const tz = s.booking.timezone;
  const [b, batches, services, pays, att, siblings] = await Promise.all([
    (await col("batches")).findOne({ _id: r.batch_id } as any) as Promise<any>,
    (await col("batches")).find({ status: { $ne: "archived" } }).toArray(),
    (await col("services")).find({}).toArray(),
    (await col("payments")).find({ registration_id: id }).sort({ created_at: 1 }).toArray(),
    (await col("attendance")).find({ registration_id: id }).toArray(),
    (await col("registrations")).find({ email: r.email, _id: { $ne: id } } as any).sort({ created_at: -1 }).toArray(),
  ]);
  const sv = new Map(services.map((x) => [x.id as string, x.title as string]));
  const sessIds = att.map((a) => a.session_id);
  const sess = sessIds.length ? await (await col("sessions")).find({ _id: { $in: sessIds } } as any).sort({ starts_at: -1 }).toArray() : [];
  const am = new Map(att.map((a) => [a.session_id as string, a.present as boolean]));
  const due = dueCents(r), bal = Math.max(0, due - (r.paid_cents ?? 0));
  const dollars = (c: number | null | undefined) => (c ? String(c / 100) : "");
  return (
    <>
      <Title title={r.student_name} sub={`${r.reference} · ${sv.get(r.service_id) ?? ""} · ${b?.name ?? ""}`} action={<Link href="/admin/registrations" className="underline">&larr; All registrations</Link>} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Card title="Student">
            <div className="flex flex-wrap items-center gap-3"><Badge v={r.status === "waitlisted" || r.status === "interested" ? "pending" : r.status} /> <strong>{r.status}</strong> <span className="text-sm text-ink/60">Payment:</span> <Badge v={r.payment_status} /></div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="eyebrow">Age</dt><dd className="mt-1">{r.age ?? "-"}</dd></div>
              <div><dt className="eyebrow">Parent or guardian</dt><dd className="mt-1">{r.guardian_name || "-"}</dd></div>
              <div><dt className="eyebrow">Email</dt><dd className="mt-1"><a className="underline" href={`mailto:${r.email}`}>{r.email}</a></dd></div>
              <div><dt className="eyebrow">Phone</dt><dd className="mt-1"><a className="underline" href={`tel:${r.phone}`}>{r.phone}</a></dd></div>
              <div><dt className="eyebrow">Batch</dt><dd className="mt-1">{b ? <Link className="underline" href={`/admin/batches/${b.id}`}>{b.name}</Link> : "-"}<br /><span className="text-xs text-ink/60">{scheduleText(b?.schedule)}</span></dd></div>
              <div><dt className="eyebrow">Level</dt><dd className="mt-1">{r.level || "-"}</dd></div>
              <div className="sm:col-span-2"><dt className="eyebrow">Previous experience</dt><dd className="mt-1 whitespace-pre-line">{r.experience || "-"}</dd></div>
              <div className="sm:col-span-2"><dt className="eyebrow">Notes from the student</dt><dd className="mt-1 whitespace-pre-line">{r.notes || "-"}</dd></div>
              <div><dt className="eyebrow">Registered</dt><dd className="mt-1">{fmtDateTime(r.created_at, tz)}</dd></div>
              <div><dt className="eyebrow">Fee at registration</dt><dd className="mt-1">{priceLine(r.price_snapshot)}{r.price_snapshot?.offer ? " (offer)" : ""}</dd></div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-2 border-t border-plum/10 pt-5">
              {r.status !== "confirmed" && r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, id, "confirmed")} className="!bg-plum !text-white">Confirm place</ActionButton> : null}
              {r.status !== "waitlisted" && r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, id, "waitlisted")}>Move to waiting list</ActionButton> : null}
              {r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, id, "cancelled")} confirm="Cancel this registration? The spot is freed.">Cancel registration</ActionButton> : <ActionButton action={setRegStatus.bind(null, id, "pending")}>Reopen</ActionButton>}
            </div>
          </Card>

          <Card title="Payments">
            <p className="text-sm">Amount due <strong>{money(due)}</strong> {r.price_snapshot?.taxRatePct ? <span className="text-ink/60">(includes {r.price_snapshot.taxRatePct}% tax)</span> : null} · Received <strong>{money(r.paid_cents ?? 0)}</strong> · Balance <strong>{money(bal)}</strong></p>
            {pays.length === 0 ? <div className="mt-4"><Empty>No payments recorded.</Empty></div> : (
              <ul className="mt-4 divide-y divide-plum/10 text-sm">
                {pays.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>{p.paid_on} · {p.kind === "refund" ? "Refund" : "Payment"} · {p.method}{p.note ? ` · ${p.note}` : ""}</span>
                    <span className="flex items-center gap-3 font-semibold">{p.kind === "refund" ? "-" : ""}{money(p.amount_cents)} <a className="text-xs font-normal underline" target="_blank" href={`/admin/registrations/${id}/receipt/${p.id}`}>Receipt {p.receipt}</a></span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <ActionButton action={requestPayment.bind(null, id)} confirm={`Email a payment request for ${money(bal)}?`}>Email payment request</ActionButton>
              <ActionButton action={sendPaymentReminder.bind(null, id)}>Send reminder</ActionButton>
            </div>
            <div className="mt-6 border-t border-plum/10 pt-5">
              <AdminForm action={recordPaymentAction.bind(null, id)} submitLabel="Record" resetOnSuccess>
                <p className="text-sm font-semibold text-plum">Record a payment or refund</p>
                <div className="grid gap-4 sm:grid-cols-4">
                  <Field label="Amount (CAD)"><input name="amount" inputMode="decimal" required defaultValue={bal ? String(bal / 100) : ""} className="admin-input" /></Field>
                  <Field label="Type"><select name="kind" className="admin-input"><option value="payment">Payment received</option><option value="refund">Refund</option></select></Field>
                  <Field label="Date received"><input name="date" type="date" required defaultValue={dateStrIn(new Date(), tz)} className="admin-input" /></Field>
                  <Field label="Method"><input name="method" defaultValue="Interac e-Transfer" className="admin-input" /></Field>
                  <Field label="Note" wide><input name="note" className="admin-input" /></Field>
                  <Check name="email" label="Email a receipt to the student" defaultChecked />
                </div>
              </AdminForm>
            </div>
          </Card>

          <Card title="Attendance">
            {sess.length === 0 ? <Empty>No attendance marked yet.</Empty> : <ul className="divide-y divide-plum/10 text-sm">{sess.map((x) => <li key={x.id} className="flex justify-between py-2"><span>{fmtDateTime(x.starts_at, tz)}</span><span className={am.get(x.id) ? "font-semibold text-[#17532e]" : "text-ink/60"}>{am.get(x.id) ? "Present" : "Absent"}</span></li>)}</ul>}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Discounts and notes">
            <AdminForm action={saveRegMeta.bind(null, id)} submitLabel="Save">
              <Field label="Discount (CAD)" hint="Reduces what this student owes."><input name="discount" inputMode="decimal" defaultValue={dollars(r.discount_cents)} className="admin-input" /></Field>
              <Field label="Credit applied (CAD)"><input name="credit" inputMode="decimal" defaultValue={dollars(r.credit_cents)} className="admin-input" /></Field>
              <Field label="Custom price for this student (CAD)" hint="Overrides the fee. Enter 0 for a complimentary place. Leave empty for the normal fee."><input name="custom" inputMode="decimal" defaultValue={r.custom_price_cents == null ? "" : String(r.custom_price_cents / 100)} className="admin-input" /></Field>
              <Field label="Reason (optional)"><input name="adjustmentNote" defaultValue={r.adjustment_note} className="admin-input" /></Field>
              <Field label="Internal notes (never shown to the student)"><textarea name="notes" rows={4} defaultValue={r.internal_notes} className="admin-input" /></Field>
              <Check name="inactive" label="Mark student inactive" defaultChecked={!!r.inactive} />
            </AdminForm>
          </Card>
          <Card title="Transfer to another batch">
            <AdminForm action={transferReg.bind(null, id)} submitLabel="Transfer">
              <select name="toBatchId" required defaultValue="" className="admin-input"><option value="" disabled>Choose a batch</option>{batches.filter((x) => x.id !== r.batch_id).map((x) => <option key={x.id} value={x.id}>{sv.get(x.service_id)} · {x.name}</option>)}</select>
            </AdminForm>
          </Card>
          {siblings.length ? (
            <Card title="Other registrations from this email">
              <ul className="space-y-1 text-sm">{siblings.map((x) => <li key={x.id}><Link className="underline" href={`/admin/registrations/${x.id}`}>{x.student_name}</Link> <span className="text-ink/60">({x.status}, {sv.get(x.service_id)})</span></li>)}</ul>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
