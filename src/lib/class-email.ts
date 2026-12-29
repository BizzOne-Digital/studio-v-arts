import "server-only";
import { col } from "./db";
import { BRAND_FULL } from "./brand";
import { sendMail, studioInbox } from "./mail";
import { esc, layout, paras } from "./notify";
import { addressLine, emailConfigured, getSettings, hasAddress } from "./settings";
import { dueCents, fmtLongDate, priceLine, scheduleText } from "./classes";
import { money } from "./format";

export type TemplateDef = { key: string; label: string; when: string; subject: string; body: string };

/** Defaults. The admin can edit every one of these in Email templates; edits are stored in the database. */
export const TEMPLATE_DEFS: TemplateDef[] = [
  { key: "registration_ack", label: "Registration acknowledgement", when: "Sent as soon as someone registers.",
    subject: "We received your registration for {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nThank you for registering {{student}} for {{program}} ({{batch}}) at Studio VM.\n\nClass schedule: {{schedule}}\nStart date: {{start_date}}\nFee: {{fee}}\nReference: {{reference}}\n\nYour registration is {{status}}. No payment is needed yet. We will email you as soon as your place and the start date are confirmed, and then explain how to pay." },
  { key: "registration_confirmed", label: "Registration confirmation", when: "Sent when you confirm a student's place.",
    subject: "Your place is confirmed: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nGood news: {{student}} has a confirmed place in {{program}} ({{batch}}).\n\nClass schedule: {{schedule}}\nStart date: {{start_date}}\nInstructor: {{instructor}}\nFee: {{fee}}\n\nWe will send the payment request separately. Please reply to this email if anything needs to change." },
  { key: "waitlist", label: "Waiting list confirmation", when: "Sent when a student joins the waiting list.",
    subject: "You are on the waiting list: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\n{{batch}} is currently full, so {{student}} has been added to the waiting list.\n\nIf a place opens up or a new batch is approved, we will contact you straight away. Reference: {{reference}}." },
  { key: "batch_start", label: "Batch commencement announcement", when: "Sent to students when you confirm the start date.",
    subject: "Start date confirmed: {{program}} ({{batch}})",
    body: "Hello {{contact}},\n\nThe start date for {{program}} ({{batch}}) is now confirmed.\n\nFirst class: {{start_date}}\nSchedule: {{schedule}}\nInstructor: {{instructor}}\n\nPayment: {{payment_line}}\n\nWe look forward to seeing {{student}} in class." },
  { key: "payment_request", label: "Payment request", when: "Sent when you request payment for a registration.",
    subject: "Payment request: {{program}} ({{reference}})",
    body: "Hello {{contact}},\n\nTo secure {{student}}'s place in {{program}} ({{batch}}), please pay {{amount_due}} by Interac e-Transfer to {{interac_email}} and include the reference {{reference}} in the message.\n\n{{payment_instructions}}\n\nWe will confirm by email once your payment is received." },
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
  const vars: Record<string, string> = {
    student: reg.student_name, contact: reg.guardian_name || reg.student_name, program: svc?.title ?? "your class", batch: b?.name ?? "",
    schedule: scheduleText(b?.schedule), start_date: b?.start_confirmed && b?.start_date ? fmtLongDate(b.start_date) : "To be confirmed. We will email you the date.",
    instructor: b?.instructor_name ?? "", fee: priceLine(reg.price_snapshot), reference: reg.reference, status: reg.status === "waitlisted" ? "on the waiting list" : reg.status === "interested" ? "noted as an expression of interest" : reg.status === "pending" ? "received and awaiting confirmation" : reg.status,
    amount_due: money(due), balance: money(Math.max(0, due - (reg.paid_cents ?? 0))), interac_email: s.payment.interacEmail, payment_instructions: s.payment.instructions || "",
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
  const lines = `${r.kind === "interest" ? "Expressed interest" : r.kind === "trial" ? "Trial class request" : "New registration"} (${r.status})\n\nStudent: ${r.student_name}${r.age != null ? `, age ${r.age}` : ""}\nParent/guardian: ${r.guardian_name || "-"}\nEmail: ${r.email}\nPhone: ${r.phone}\nProgram: ${v.vars.program} (${v.vars.batch})\nExperience: ${r.experience || "-"}\nLevel: ${r.level || "-"}\nNotes: ${r.notes || "-"}\nReference: ${r.reference}\n\nOpen the admin panel, Registrations, to confirm.`;
  await sendMail(await studioInbox(), `New ${r.kind === "interest" ? "interest" : "registration"}: ${r.student_name} (${v.vars.program})`, lines, layout("New registration", [], [paras(lines)]), { replyTo: r.email });
}
