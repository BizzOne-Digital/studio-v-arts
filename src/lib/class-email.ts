import "server-only";
import { col } from "./db";
import { BRAND_FULL } from "./brand";
import { sendMail, studioInbox } from "./mail";
import { esc, layout, paras } from "./notify";
import { addressLine, emailConfigured, getSettings, hasAddress } from "./settings";
import { dueCents, fmtLongDate, paidCount, priceLine, scheduleText } from "./classes";
import { money } from "./format";
import { fmtDateTime } from "./time";

export type TemplateDef = { key: string; label: string; when: string; subject: string; body: string };

/** Defaults. The admin can edit every one of these in Email templates; edits are stored in the database. */
export const TEMPLATE_DEFS: TemplateDef[] = [
  { key: "registration_ack", label: "Registration acknowledgement", when: "Sent as soon as someone registers.",
    subject: "We received your registration for {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nThank you for registering {{student}} for {{program}} ({{batch}}) at Studio VM.\n\nClass schedule: {{schedule}}\nStart date: {{start_date}}\nFee: {{fee}}\nReference: {{reference}}\n\nYour registration is {{status}}. We will email you with the next steps." },
  { key: "registration_hold", label: "Registration received: spot on hold, how to pay", when: "Sent as soon as someone registers and a spot is held for them. Includes the Interac payment instructions.",
    subject: "Your spot is on hold: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nThank you for registering {{student}} for {{program}} ({{batch}}) at Studio VM. Your spot is on hold and is confirmed once we receive and verify your payment.\n\nReference: {{reference}}\nFee plan: {{plan}}\nFee: {{fee}}\n{{fee_after}}\nAmount to pay now: {{balance}}\nClass schedule: {{schedule}}\nStart date: {{start_date}}\n\nHOW TO PAY\nSend an Interac e-Transfer of {{balance}} to {{interac_email}} and include the reference {{reference}} in the message.\n{{payment_instructions}}\n\nYour spot is held until {{hold_until}}. If we have not received your payment by then, the spot is released and offered to the next person on the waiting list. We will email your confirmation and receipt once your payment is verified." },
  { key: "hold_expired", label: "Hold expired", when: "Sent automatically when a spot hold runs out without payment.",
    subject: "Your spot hold has expired: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nWe have not received payment for {{student}}'s spot in {{program}} ({{batch}}), so the hold has ended and the spot has been released.\n\nIf you have already sent your Interac e-Transfer, please reply to this email with the reference {{reference}} and we will help you. You are also welcome to register again if spots are still available." },
  { key: "waitlist_spot", label: "Waiting list: a spot opened", when: "Sent automatically when a spot opens and is offered to the next person on the waiting list.",
    subject: "A spot has opened: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nGood news: a spot has opened in {{program}} ({{batch}}) and we are holding it for {{student}}.\n\nReference: {{reference}}\nFee plan: {{plan}}\nAmount to pay now: {{balance}}\n\nHOW TO PAY\nSend an Interac e-Transfer of {{balance}} to {{interac_email}} and include the reference {{reference}} in the message.\n{{payment_instructions}}\n\nYour spot is held until {{hold_until}}. After that it is offered to the next person on the waiting list." },
  { key: "monthly_fee", label: "Monthly fee due", when: "Sent when you bill a new month (Bill the month on the batch page).",
    subject: "Fee due: {{program}} ({{charge_label}})",
    body: "Hello {{contact}},\n\nThe fee for {{charge_label}} is now due for {{student}} ({{program}}, {{batch}}).\n\nAmount due: {{balance}}\nDue date: {{due_date}}\nReference: {{reference}}\n\nPlease send an Interac e-Transfer to {{interac_email}} and include the reference {{reference}} in the message.\n{{payment_instructions}}\n\nWe will email your receipt once the payment is verified. No new registration is needed." },
  { key: "registration_confirmed", label: "Registration confirmation", when: "Sent when you confirm a student's place.",
    subject: "Your place is confirmed: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nGood news: {{student}} has a confirmed place in {{program}} ({{batch}}).\n\nClass schedule: {{schedule}}\nStart date: {{start_date}}\nInstructor: {{instructor}}\nFee: {{fee}}\n\n{{payment_summary}}\n\nPlease reply to this email if anything needs to change." },
  { key: "waitlist", label: "Waiting list confirmation", when: "Sent when a student joins the waiting list.",
    subject: "You are on the waiting list: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\n{{batch}} is currently full, so {{student}} has been added to the waiting list.\n\nIf a place opens up or a new batch is approved, we will contact you straight away. Reference: {{reference}}." },
  { key: "batch_start", label: "Batch commencement announcement", when: "Sent to students when you confirm the start date.",
    subject: "Start date confirmed: {{program}} ({{batch}})",
    body: "Hello {{contact}},\n\nThe start date for {{program}} ({{batch}}) is now confirmed.\n\nFirst class: {{start_date}}\nSchedule: {{schedule}}\nInstructor: {{instructor}}\n\nPayment: {{payment_line}}\n\nWe look forward to seeing {{student}} in class." },
  { key: "batch_start_changed", label: "Start date changed", when: "Sent to students when you move an already confirmed start date earlier or later.",
    subject: "New start date: {{program}} ({{batch}})",
    body: "Hello {{contact}},\n\nThe start date for {{program}} ({{batch}}) has changed.\n\nNew first class: {{start_date}}\nSchedule: {{schedule}}\nInstructor: {{instructor}}\n\nYour registration and payment stay exactly as they are. Please reply to this email if the new date does not work for you." },
  { key: "payment_request", label: "Payment request", when: "Sent when you request payment for a registration.",
    subject: "Payment request: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nTo secure {{student}}'s place in {{program}} ({{batch}}), please pay {{balance}} by Interac e-Transfer to {{interac_email}} and include the reference {{reference}} in the message.\n\n{{payment_instructions}}\n\nWe will confirm by email once your payment is received." },
  { key: "payment_confirmation", label: "Payment confirmation / receipt", when: "Sent when you record a payment.",
    subject: "Payment received: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nThank you. We have received {{amount_paid}} for {{student}} ({{program}}, {{batch}}).\n\nReceipt: {{receipt}}\nBalance remaining: {{balance}}\n\nThis email is your receipt." },
  { key: "payment_reminder", label: "Upcoming payment reminder", when: "Sent when you press Send reminder.",
    subject: "Payment reminder: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nThis is a friendly reminder that {{balance}} is still due for {{student}} ({{program}}, {{batch}}).\n\nPlease send an Interac e-Transfer to {{interac_email}} with the reference {{reference}}. If you have already paid, please ignore this message." },
  { key: "class_cancelled", label: "Class cancellation", when: "Sent when you cancel a class session.",
    subject: "Class cancelled: {{program}} on {{class_date}}",
    body: "Hello {{contact}},\n\nUnfortunately the {{program}} class ({{batch}}) on {{class_date}} has been cancelled.\n\n{{reason}}\n\nWe are sorry for the inconvenience and will share any makeup class as soon as it is arranged." },
  { key: "class_rescheduled", label: "Class rescheduling", when: "Sent when you reschedule a class session.",
    subject: "Class rescheduled: {{program}} ({{batch}})",
    body: "Hello {{contact}},\n\nThe {{program}} class ({{batch}}) originally on {{class_date}} has been moved.\n\nNew time: {{new_time}}\n\nPlease let us know if the new time does not work for you." },
  { key: "new_batch", label: "New batch availability", when: "Sent to waitlisted and interested students when a new batch is approved.",
    subject: "New batch available: {{program}} ({{batch}})",
    body: "Hello {{contact}},\n\nA new batch of {{program}} is now open for registration: {{batch}}.\n\nSchedule: {{schedule}}\nInstructor: {{instructor}}\nFee: {{fee}}\n\nRegister here: {{register_link}}" },
  { key: "batch_not_starting", label: "Batch cannot start: refund option", when: "Sent when you press 'Batch cannot start' on the batch page (the minimum was not reached).",
    subject: "{{program}} ({{batch}}) cannot start yet: your refund options",
    body: "Hello {{contact}},\n\nThank you for registering {{student}} for {{program}} ({{batch}}). Unfortunately we have not reached the minimum number of students needed to start this batch.\n\nYou have two options:\n1. Full refund: reply to this email and we will return your payment of {{amount_paid_total}} by Interac e-Transfer.\n2. Keep your place: we will start the batch as soon as enough students have joined and email you the start date.\n\nReference: {{reference}}. We are sorry for the inconvenience." },
  { key: "batch_message", label: "Message to a batch", when: "Used when you email everyone in a batch (each student gets their own email).",
    subject: "{{subject}}",
    body: "Hello {{contact}},\n\n{{message}}\n\n{{program}} ({{batch}})" },
];

export async function getTemplate(key: string) {
  const def = TEMPLATE_DEFS.find((d) => d.key === key)!;
  const row = await (await col("email_templates")).findOne({ _id: key } as any);
  return { subject: (row?.subject as string) || def.subject, body: (row?.body as string) || def.body, custom: !!row };
}

const fill = (t: string, v: Record<string, string>) => t.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");

/** Everything the templates can use, taken from a registration. Nothing here is hardcoded: it all comes from the batch and settings. */
export async function varsFor(regId: string, extra: Record<string, string> = {}): Promise<{ vars: Record<string, string>; to: string; reg: any } | null> {
  const reg: any = await (await col("registrations")).findOne({ _id: regId } as any);
  if (!reg) return null;
  const [b, s] = await Promise.all([(await col("batches")).findOne({ _id: reg.batch_id } as any) as Promise<any>, getSettings()]);
  const svc: any = b ? await (await col("services")).findOne({ _id: b.service_id } as any) : null;
  const due = dueCents(reg);
  const tz = s.booking.timezone;
  const lastPay: any = reg.paid_cents > 0 ? (await (await col("payments")).find({ registration_id: regId, kind: { $ne: "refund" } }).sort({ created_at: -1 }).limit(1).toArray())[0] : null;
  const balanceC = Math.max(0, due - (reg.paid_cents ?? 0));
  const snap = reg.price_snapshot;
  const vars: Record<string, string> = {
    student: reg.student_name, contact: reg.guardian_name || reg.student_name, program: svc?.title ?? "your class", batch: b?.name ?? "",
    schedule: scheduleText(b?.schedule), start_date: b?.start_confirmed && b?.start_date ? fmtLongDate(b.start_date) : "Start date will be confirmed by email.",
    instructor: b?.instructor_name ?? "", fee: priceLine(reg.price_snapshot), reference: reg.reference, status: reg.status === "waitlisted" ? "on the waiting list" : reg.status === "interested" ? "noted as an expression of interest" : reg.status === "pending" ? "received and awaiting confirmation" : reg.status === "on_hold" ? "on hold, awaiting payment" : reg.status,
    amount_paid_total: money(reg.paid_cents ?? 0), plan: snap?.planName || snap?.label || "", hold_until: reg.hold_expires_at ? fmtDateTime(reg.hold_expires_at, tz) : "", hold_hours: String(Math.round(((reg.hold_expires_at ? new Date(reg.hold_expires_at).getTime() : Date.now()) - Date.now()) / 3_600_000) || ""),
    fee_after: snap?.offer && snap?.regularCents != null ? `Regular monthly fee from the second month: ${money(snap.regularCents)}${snap.regularSessions ? ` (${snap.regularSessions} classes)` : ""}.` : "",
    payment_summary: (reg.paid_cents ?? 0) > 0
      ? `Payment received: ${money(reg.paid_cents)}${lastPay?.receipt ? `. Receipt number: ${lastPay.receipt}` : ""}. This email is also your receipt.${balanceC > 0 ? ` Balance remaining: ${money(balanceC)}.` : ""}`
      : balanceC > 0 ? `Payment of ${money(balanceC)} is still due. We will send the Interac details separately.` : "No payment is due.",
    amount_due: money(due), balance: money(balanceC), interac_email: s.payment.interacEmail, payment_instructions: s.payment.instructions || "",
    payment_line: b?.start_confirmed ? "We will email a payment request shortly. Payment secures your place." : "No payment is needed until the start date is confirmed.",
    studio_email: s.business.email, register_link: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/register`,
    ...extra,
  };
  return { vars, to: reg.email, reg };
}

export async function sendTemplate(key: string, regId: string, extra: Record<string, string> = {}): Promise<boolean> {
  if (!emailConfigured()) return false;
  const v = await varsFor(regId, extra);
  if (!v) return false;
  const t = await getTemplate(key);
  const s = await getSettings();
  const body = fill(t.body, v.vars);
  const subject = fill(t.subject, v.vars);
  const rows: [string, string][] = [];
  const foot = hasAddress(s.address) ? `Studio address: ${addressLine(s.address)}` : "";
  return sendMail(v.to, subject, `${body}\n\n${foot ? foot + "\n\n" : ""}${BRAND_FULL}`, layout(subject, rows, [paras(body), foot ? `<p style="margin-top:14px;font-size:13px;color:#6b665c">${esc(foot)}</p>` : ""]), { replyTo: s.business.email || undefined });
}

/** Tells the studio about a new registration. */
export async function notifyStudioRegistration(regId: string): Promise<void> {
  if (!emailConfigured()) return;
  const v = await varsFor(regId);
  if (!v) return;
  const r = v.reg;
  const lines = `${r.kind === "interest" ? "Expressed interest" : r.kind === "trial" ? "Trial class request" : "New registration"} (${r.status}${r.status === "on_hold" && r.hold_expires_at ? `, hold until ${v.vars.hold_until}` : ""})\n\nStudent: ${r.student_name}${r.age != null ? `, age ${r.age}` : ""}\nParent/guardian: ${r.guardian_name || "-"}\nEmail: ${r.email}\nPhone: ${r.phone}\nProgram: ${v.vars.program} (${v.vars.batch})\nExperience: ${r.experience || "-"}\nLevel: ${r.level || "-"}\nFee plan: ${v.vars.plan || "-"}\nAmount due: ${v.vars.balance}\nNotes: ${r.notes || "-"}\nReference: ${r.reference}\n\n${r.status === "on_hold" ? "Verify the Interac e-Transfer in the admin panel (Registrations), then confirm the registration." : "Open the admin panel, Registrations, to review."}`;
  await sendMail(await studioInbox(), `New ${r.kind === "interest" ? "interest" : "registration"}: ${r.student_name} (${v.vars.program})`, lines, layout("New registration", [], [paras(lines)]), { replyTo: r.email });
}

/** Emails the students whose hold expired or whose waiting-list spot opened. Each notice is claimed once, so nobody is emailed twice. */
export async function sendHoldNotices(): Promise<number> {
  const rc = await col("registrations");
  if (!(await rc.findOne({ pending_notice: { $exists: true } }))) return 0;
  let sent = 0;
  for (let n = 0; n < 50; n++) {
    const row: any = await rc.findOneAndUpdate({ pending_notice: { $in: ["hold_expired", "waitlist_spot"] } }, { $unset: { pending_notice: "" }, $set: { notice_sent_at: new Date() } }, { returnDocument: "before" });
    const doc = row?.value ?? row;
    if (!doc || !doc.pending_notice) break;
    if (await sendTemplate(doc.pending_notice, doc.id).catch(() => false)) sent++;
  }
  return sent;
}

/** Tells the studio when a batch has reached its minimum number of paid registrations, so the start date can be confirmed. Notifies once. */
export async function checkMinReached(batchId: string): Promise<boolean> {
  const bc = await col("batches");
  const b: any = await bc.findOne({ _id: batchId } as any);
  if (!b) return false;
  const paid = await paidCount(batchId);
  if (paid < (b.min_students ?? 1)) { if (b.min_notified) await bc.updateOne({ _id: batchId } as any, { $unset: { min_notified: "", min_notified_at: "" } }); return false; }
  if (b.min_notified || b.start_confirmed) return false;
  const res = await bc.updateOne({ _id: batchId, min_notified: { $ne: true } } as any, { $set: { min_notified: true, min_notified_at: new Date() } });
  if (!res.modifiedCount) return false;
  if (emailConfigured()) {
    const svc: any = await (await col("services")).findOne({ _id: b.service_id } as any);
    const link = `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/admin/batches/${batchId}`;
    const text = `${svc?.title ?? "A class"} - ${b.name} now has ${paid} paid registration${paid === 1 ? "" : "s"} (minimum ${b.min_students}).\n\nYou can now confirm the start date, create the class sessions and email the students.\n\nOpen the batch: ${link}`;
    await sendMail(await studioInbox(), `Ready to start: ${b.name} reached its minimum`, text, layout("Batch ready to start", [], [paras(text)])).catch(() => {});
  }
  return true;
}
