"use server";
import { revalidatePath, updateTag } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { col, insert, lockStudio, tx } from "@/lib/db";
import {
  BATCH_STATUSES, addCharge, billBatchMonth, classConflict, createRegistration, dueCents, extendHold, generateSessions, holdHoursOf, occupiedCount, parseFeePlans, parseLevelFees, priceLine,
  rebalanceBatch, recomputePayment, recordPayment, scheduleText, setRegistrationStatus, syncBatch, transferRegistration, type Sched,
} from "@/lib/classes";
import { checkMinReached, sendHoldNotices, sendTemplate } from "@/lib/class-email";
import { money } from "@/lib/format";
import { TEMPLATE_DEFS } from "@/lib/class-email";
import { slugify } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { dateStrIn, fmtDateTime, isDateStr, isTimeStr, zonedToUtc } from "@/lib/time";
import { cents, num } from "@/components/admin/server-ui";
import type { FormState } from "@/components/admin/ui";

const ok = (message: string): FormState => ({ ok: true, message });
const bad = (message: string): FormState => ({ ok: false, message });
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const chk = (fd: FormData, k: string) => fd.get(k) === "on";

/** Every admin action: must be signed in, never throws to the browser, refreshes cached pages on success. */
async function run(fn: () => Promise<FormState>): Promise<FormState> {
  await assertAdmin();
  try {
    const r = await fn();
    if (r?.ok) { revalidatePath("/", "layout"); updateTag("content"); updateTag("registrations"); }
    return r;
  } catch (e) {
    console.error("class admin action failed", e);
    return bad("Could not complete that action. Please check the values and try again.");
  }
}
const intOrNull = (fd: FormData, k: string) => { const n = num(fd.get(k)); return n == null || Number.isNaN(n) ? null : Math.round(n); };

/* ---------------- batches ---------------- */
export async function saveBatch(_p: FormState, fd: FormData) {
  return run(async () => {
    const id = str(fd, "id");
    const serviceId = str(fd, "serviceId");
    const svc: any = await (await col("services")).findOne({ _id: serviceId } as any);
    if (!svc) return bad("Choose a program (service).");
    const name = str(fd, "name");
    if (name.length < 2) return bad("Give the batch a name, for example 'Kids Batch 1'.");
    const schedule: Sched[] = [];
    for (let i = 0; i < 4; i++) {
      const d = str(fd, `day${i}`), a = str(fd, `from${i}`), b = str(fd, `to${i}`);
      if (d === "" && !a && !b) continue;
      if (!/^[0-6]$/.test(d) || !isTimeStr(a) || !isTimeStr(b) || a >= b) return bad(`Schedule row ${i + 1}: choose a day, a start time and a later end time.`);
      schedule.push({ weekday: Number(d), start: a, end: b });
    }
    const capacity = intOrNull(fd, "capacity") ?? 0, minStudents = intOrNull(fd, "minStudents") ?? 1;
    if (capacity < 1) return bad("Maximum capacity must be at least 1.");
    if (minStudents < 1 || minStudents > capacity) return bad("Minimum enrolment must be between 1 and the maximum capacity.");
    const status = str(fd, "status");
    if (!(BATCH_STATUSES as readonly string[]).includes(status)) return bad("Choose a status.");
    const startDate = str(fd, "startDate");
    if (startDate && !isDateStr(startDate)) return bad("Enter a valid start date or leave it empty.");
    const fee = cents(fd.get("fee"));
    if (fee != null && fee < 0) return bad("Fee cannot be negative.");
    const per = str(fd, "feePer");
    if (!["month", "session", "package"].includes(per)) return bad("Choose whether the fee is per month, session or package.");
    const offerPrice = cents(fd.get("offerPrice"));
    const offerStarts = str(fd, "offerStarts"), offerEnds = str(fd, "offerEnds");
    if ((offerStarts && !isDateStr(offerStarts)) || (offerEnds && !isDateStr(offerEnds)) || (offerStarts && offerEnds && offerStarts > offerEnds)) return bad("Check the offer start and end dates.");
    const opens = str(fd, "regOpens"), closes = str(fd, "regCloses");
    if ((opens && !isDateStr(opens)) || (closes && !isDateStr(closes))) return bad("Check the registration opening and closing dates.");
    const feePlansText = String(fd.get("feePlans") ?? "");
    const feePlans = parseFeePlans(feePlansText);
    if (feePlansText.split("\n").filter((l) => l.trim()).length !== feePlans.length) return bad("Check the fee plans. Each line must be: Plan name | Level (or All) | amount | month, session or package | classes (optional).");
    const holdHours = intOrNull(fd, "holdHours") ?? 24;
    if (holdHours < 1 || holdHours > 336) return bad("The payment hold must be between 1 and 336 hours.");
    const instrId = str(fd, "instructorId");
    const inst: any = instrId ? await (await col("team_members")).findOne({ _id: instrId } as any) : null;
    const fields: Record<string, unknown> = {
      service_id: serviceId, name, instructor_id: inst?.id ?? null, instructor_name: inst?.name ?? str(fd, "instructorName"),
      audience: str(fd, "audience").slice(0, 120), min_age: intOrNull(fd, "minAge"), max_age: intOrNull(fd, "maxAge"), level: str(fd, "level").slice(0, 60),
      schedule, capacity, min_students: minStudents, status, description: str(fd, "description").slice(0, 2000),
      fee_plans: feePlans, levels_text: str(fd, "levelsText").slice(0, 200), hold_hours: holdHours, fee_cents: fee, fee_per: per, package_sessions: intOrNull(fd, "packageSessions"), fee_note: str(fd, "feeNote").slice(0, 160), level_fees: parseLevelFees(str(fd, "levelFees")),
      offer: offerPrice != null ? { title: str(fd, "offerTitle").slice(0, 80) || "Introductory offer", price_cents: offerPrice, per: "month", sessions: intOrNull(fd, "offerSessions"), starts_on: offerStarts || null, ends_on: offerEnds || null } : null,
      trial_enabled: chk(fd, "trial"), trial_cents: cents(fd.get("trialPrice")) ?? 0, registration_opens: opens || null, registration_closes: closes || null,
      featured_home: chk(fd, "featured"), updated_at: new Date(),
    };
    if (id) {
      const cur: any = await (await col("batches")).findOne({ _id: id } as any);
      if (!cur) return bad("Batch not found.");
      if (capacity < (await occupiedCount(id))) return bad("Capacity cannot be lower than the number of students who are confirmed or on hold.");
      fields.start_date = startDate || null;
      fields.start_confirmed = startDate ? cur.start_confirmed && cur.start_date === startDate : false;
      await (await col("batches")).updateOne({ _id: id } as any, { $set: fields });
      await rebalanceBatch(id); // a higher capacity or an opened batch gives spots to the waiting list
      await sendHoldNotices().catch(() => 0);
      return ok("Batch saved.");
    }
    const b = await insert("batches", { ...fields, start_date: startDate || null, start_confirmed: false, auto_closed: false, sort_order: Date.now() });
    await tx(async (ses) => { await lockStudio(ses); await syncBatch(b.id, ses); });
    return ok("Batch created. Open it from the list to manage students and sessions.");
  });
}

export async function setBatchStatus(id: string, status: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    if (!(BATCH_STATUSES as readonly string[]).includes(status)) return bad("Unknown status.");
    await (await col("batches")).updateOne({ _id: id } as any, { $set: { status, auto_closed: false, updated_at: new Date() } });
    await tx(async (ses) => { await lockStudio(ses); await syncBatch(id, ses); });
    const now: any = await (await col("batches")).findOne({ _id: id } as any);
    return ok(now?.status === status ? `Batch is now ${status.replace("_", " ")}.` : `Batch is at capacity, so it stays ${String(now?.status).replace("_", " ")}. Raise the capacity to open it.`);
  });
}

export async function duplicateBatch(id: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const b: any = await (await col("batches")).findOne({ _id: id } as any);
    if (!b) return bad("Batch not found.");
    const { _id, id: _i, created_at, ...rest } = b;
    void _id; void _i; void created_at;
    await insert("batches", { ...rest, name: `${b.name} (copy)`, status: "draft", start_date: null, start_confirmed: false, auto_closed: false, sort_order: Date.now() });
    return ok("Batch duplicated as a draft. Review it, then open registrations.");
  });
}

export async function duplicateService(id: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const sc = await col("services");
    const s: any = await sc.findOne({ _id: id } as any);
    if (!s) return bad("Service not found.");
    const { _id, id: _i, created_at, slug, ...rest } = s;
    void _id; void _i; void created_at;
    let next = slugify(`${s.title} copy`);
    while (await sc.findOne({ slug: next })) next += "-" + Math.floor(Math.random() * 90 + 10);
    await insert("services", { ...rest, title: `${s.title} (copy)`, slug: next, status: "draft", featured_order: null, sort_order: Date.now(), original_slug: slug });
    return ok("Program duplicated as a draft.");
  });
}

/** Confirm the commencement date, optionally create the weekly sessions, and tell the registered students. */
export async function confirmStart(batchId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const date = str(fd, "startDate");
    if (!isDateStr(date)) return bad("Choose the start date.");
    const b: any = await (await col("batches")).findOne({ _id: batchId } as any);
    if (!b) return bad("Batch not found.");
    const wasConfirmed = !!b.start_confirmed, changed = wasConfirmed && b.start_date !== date;
    await (await col("batches")).updateOne({ _id: batchId } as any, { $set: { start_date: date, start_confirmed: true, updated_at: new Date() } });
    let msg = changed ? "Start date changed." : "Start date confirmed.";
    // Moving the start earlier or later: the upcoming sessions made for the old date are cancelled so they can be recreated from the new date.
    if (chk(fd, "replace")) {
      const old = await (await col("sessions")).updateMany({ batch_id: batchId, status: { $ne: "cancelled" }, starts_at: { $gt: new Date() }, attendance_marked: { $ne: true }, makeup: { $ne: true } } as any, { $set: { status: "cancelled", cancel_reason: "Start date changed" } });
      if (old.modifiedCount) msg += ` ${old.modifiedCount} upcoming session${old.modifiedCount === 1 ? "" : "s"} for the old date removed.`;
    }
    const count = intOrNull(fd, "sessions") ?? 0;
    if (count > 0) {
      const g = await generateSessions(batchId, date, count, str(fd, "holidays").split(/[\s,;]+/).filter(isDateStr));
      msg += g.ok ? ` ${g.created} class session${g.created === 1 ? "" : "s"} created${g.skipped.length ? `; skipped because of clashes: ${g.skipped.join(", ")}` : ""}.` : ` Sessions not created: ${g.error}`;
    }
    if (chk(fd, "notify")) {
      const regs = await (await col("registrations")).find({ batch_id: batchId, status: { $in: ["on_hold", "pending", "confirmed"] }, kind: { $ne: "interest" } }).toArray();
      let sent = 0;
      for (const r of regs) if (await sendTemplate(changed ? "batch_start_changed" : "batch_start", r.id).catch(() => false)) sent++;
      msg += ` Emailed ${sent} of ${regs.length} student${regs.length === 1 ? "" : "s"}.`;
    }
    return ok(msg);
  });
}

export async function generateSessionsAction(batchId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const g = await generateSessions(batchId, str(fd, "firstDate"), intOrNull(fd, "count") ?? 0, str(fd, "holidays").split(/[\s,;]+/).filter(isDateStr));
    if (!g.ok) return bad(g.error);
    return ok(`${g.created} session${g.created === 1 ? "" : "s"} created.${g.skipped.length ? ` Skipped because of clashes: ${g.skipped.join(", ")}.` : ""}`);
  });
}

export async function emailBatch(batchId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const subject = str(fd, "subject"), message = str(fd, "message");
    if (subject.length < 3 || message.length < 5) return bad("Write a subject and a message.");
    const group = str(fd, "group");
    const q: any = { batch_id: batchId };
    if (group === "all") q.status = { $in: ["on_hold", "pending", "confirmed", "waitlisted"] }; else q.status = group;
    const regs = await (await col("registrations")).find(q).toArray();
    // one separate email per person, so nobody sees anyone else's address
    const seen = new Set<string>();
    let sent = 0;
    for (const r of regs) {
      if (seen.has(r.email)) continue;
      seen.add(r.email);
      if (await sendTemplate("batch_message", r.id, { subject, message }).catch(() => false)) sent++;
    }
    return ok(`Sent ${sent} separate email${sent === 1 ? "" : "s"} (${regs.length} student${regs.length === 1 ? "" : "s"} selected).`);
  });
}

export async function announceNewBatch(batchId: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const b: any = await (await col("batches")).findOne({ _id: batchId } as any);
    if (!b) return bad("Batch not found.");
    const today = dateStrIn(new Date(), (await getSettings()).booking.timezone);
    void today;
    const regs = await (await col("registrations")).find({ service_id: b.service_id, batch_id: { $ne: batchId }, status: { $in: ["waitlisted", "interested"] } }).toArray();
    const seen = new Set<string>();
    let sent = 0;
    for (const r of regs) {
      if (seen.has(r.email)) continue;
      seen.add(r.email);
      const price = b.fee_cents != null ? priceLine({ label: "", cents: b.fee_cents, per: b.fee_per, sessions: b.package_sessions, offer: false, taxRatePct: 0, level: "" }) : "To be confirmed";
      if (await sendTemplate("new_batch", r.id, { batch: b.name, schedule: scheduleText(b.schedule), instructor: b.instructor_name ?? "", fee: price }).catch(() => false)) sent++;
    }
    return ok(`Announced to ${sent} waitlisted or interested ${sent === 1 ? "person" : "people"}.`);
  });
}

/* ---------------- class sessions ---------------- */
const dtParts = (fd: FormData) => ({ date: str(fd, "date"), start: str(fd, "start"), end: str(fd, "end") });

async function emailSessionStudents(session: any, key: string, extra: Record<string, string>) {
  const tz = (await getSettings()).booking.timezone;
  const regs = await (await col("registrations")).find({ batch_id: session.batch_id, status: "confirmed" }).toArray();
  const seen = new Set<string>();
  let sent = 0;
  for (const r of regs) {
    if (seen.has(r.email)) continue;
    seen.add(r.email);
    if (await sendTemplate(key, r.id, { class_date: fmtDateTime(session.starts_at, tz), ...extra }).catch(() => false)) sent++;
  }
  return sent;
}

export async function cancelClassSession(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const s: any = await (await col("sessions")).findOne({ _id: id } as any);
    if (!s) return bad("Session not found.");
    await (await col("sessions")).updateOne({ _id: id } as any, { $set: { status: "cancelled", cancel_reason: str(fd, "reason") } });
    const sent = chk(fd, "notify") ? await emailSessionStudents(s, "class_cancelled", { reason: str(fd, "reason") }) : 0;
    return ok(`Class cancelled.${chk(fd, "notify") ? ` ${sent} student${sent === 1 ? "" : "s"} emailed.` : ""}`);
  });
}

export async function rescheduleClassSession(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const { date, start, end } = dtParts(fd);
    if (!isDateStr(date) || !isTimeStr(start) || !isTimeStr(end) || start >= end) return bad("Enter a date, a start time and a later end time.");
    const tz = (await getSettings()).booking.timezone;
    const s: any = await (await col("sessions")).findOne({ _id: id } as any);
    if (!s) return bad("Session not found.");
    const a = zonedToUtc(date, start, tz), b = zonedToUtc(date, end, tz);
    const clash = await tx(async (ses) => { await lockStudio(ses); return classConflict(ses, a, b, s.substitute_id ?? s.instructor_id ?? null, id); });
    if (clash) return bad(`That time clashes: ${clash}.`);
    await (await col("sessions")).updateOne({ _id: id } as any, { $set: { starts_at: a, ends_at: b, rescheduled_from: s.starts_at } });
    const sent = chk(fd, "notify") ? await emailSessionStudents(s, "class_rescheduled", { new_time: `${fmtDateTime(a, tz)} to ${fmtDateTime(b, tz, false).split(",").pop()?.trim() ?? ""}` }) : 0;
    return ok(`Class moved.${chk(fd, "notify") ? ` ${sent} student${sent === 1 ? "" : "s"} emailed.` : ""}`);
  });
}

export async function addMakeupSession(batchId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const { date, start, end } = dtParts(fd);
    if (!isDateStr(date) || !isTimeStr(start) || !isTimeStr(end) || start >= end) return bad("Enter a date, a start time and a later end time.");
    const tz = (await getSettings()).booking.timezone;
    const b: any = await (await col("batches")).findOne({ _id: batchId } as any);
    if (!b) return bad("Batch not found.");
    const a = zonedToUtc(date, start, tz), e = zonedToUtc(date, end, tz);
    const clash = await tx(async (ses) => {
      await lockStudio(ses);
      const c = await classConflict(ses, a, e, b.instructor_id ?? null);
      if (c) return c;
      await insert("sessions", { service_id: b.service_id, batch_id: batchId, starts_at: a, ends_at: e, capacity: b.capacity, price_cents: null, instructor: b.instructor_name ?? "", instructor_id: b.instructor_id ?? null, substitute_id: null, status: "published", notes: "Makeup class", makeup: true }, ses);
      return null;
    });
    return clash ? bad(`That time clashes: ${clash}.`) : ok("Makeup class added.");
  });
}

export async function setSubstitute(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const subId = str(fd, "substituteId");
    const t: any = subId ? await (await col("team_members")).findOne({ _id: subId } as any) : null;
    const s: any = await (await col("sessions")).findOne({ _id: id } as any);
    if (!s) return bad("Session not found.");
    const b: any = s.batch_id ? await (await col("batches")).findOne({ _id: s.batch_id } as any) : null;
    if (t) {
      const clash = await classConflict(undefined, s.starts_at, s.ends_at, t.id, id);
      if (clash && clash.includes("instructor")) return bad("That instructor is teaching another class at this time.");
    }
    await (await col("sessions")).updateOne({ _id: id } as any, { $set: { substitute_id: t?.id ?? null, instructor: t?.name ?? b?.instructor_name ?? s.instructor } });
    return ok(t ? `Substitute set: ${t.name}.` : "Substitute removed.");
  });
}

export async function saveAttendance(sessionId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const s: any = await (await col("sessions")).findOne({ _id: sessionId } as any);
    if (!s) return bad("Session not found.");
    const regs = await (await col("registrations")).find({ batch_id: s.batch_id, status: "confirmed" }).toArray();
    const ac = await col("attendance");
    for (const r of regs) {
      const _id = `${sessionId}:${r.id}`;
      await ac.updateOne({ _id } as any, { $set: { id: _id, session_id: sessionId, registration_id: r.id, batch_id: s.batch_id, present: chk(fd, `p_${r.id}`), marked_at: new Date() }, $setOnInsert: { created_at: new Date() } }, { upsert: true });
    }
    await (await col("sessions")).updateOne({ _id: sessionId } as any, { $set: { attendance_marked: true } });
    return ok("Attendance saved.");
  });
}

/* ---------------- registrations ---------------- */
export async function setRegStatus(id: string, next: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const r = await setRegistrationStatus(id, next);
    if (!r.ok) return bad(r.error);
    let mailed = "";
    if (next === "confirmed") { mailed = (await sendTemplate("registration_confirmed", id).catch(() => false)) ? " Confirmation email sent." : " (No email sent.)"; await checkMinReached(r.batchId).catch(() => false); }
    if (next === "waitlisted") mailed = (await sendTemplate("waitlist", id).catch(() => false)) ? " Waiting list email sent." : "";
    if (next === "on_hold") mailed = (await sendTemplate("registration_hold", id).catch(() => false)) ? " Payment instructions emailed." : "";
    const sent = await sendHoldNotices().catch(() => 0);
    return ok(`Marked ${next.replace("_", " ")}.${mailed}${r.promoted.length ? ` ${r.promoted.length} waiting-list student${r.promoted.length === 1 ? " was" : "s were"} offered the freed spot (${sent} emailed).` : ""}`);
  });
}

export async function addRegistration(_p: FormState, fd: FormData) {
  return run(async () => {
    const status = str(fd, "status");
    if (!["on_hold", "pending", "confirmed", "waitlisted"].includes(status)) return bad("Choose a status.");
    const age = intOrNull(fd, "age");
    const r = await createRegistration({
      batchId: str(fd, "batchId"), kind: "enrol", studentName: str(fd, "studentName"), age, guardianName: str(fd, "guardianName"), email: str(fd, "email").toLowerCase(),
      phone: str(fd, "phone"), experience: str(fd, "experience"), level: str(fd, "level"), notes: str(fd, "notes"), adminAdded: true, status,
    });
    if (!r.ok) return bad(r.error);
    if (!/^\S+@\S+\.\S+$/.test(str(fd, "email"))) return bad("Enter a valid email address.");
    if (chk(fd, "email_student")) await sendTemplate(status === "confirmed" ? "registration_confirmed" : status === "waitlisted" ? "waitlist" : status === "on_hold" ? "registration_hold" : "registration_ack", r.id).catch(() => false);
    if (status === "confirmed") await checkMinReached(str(fd, "batchId")).catch(() => false);
    return ok(`Added ${str(fd, "studentName")} (${r.reference}) as ${status}.`);
  });
}

export async function transferReg(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const r = await transferRegistration(id, str(fd, "toBatchId"));
    if (r.ok) { await sendHoldNotices().catch(() => 0); await checkMinReached(str(fd, "toBatchId")).catch(() => false); }
    return r.ok ? ok("Student transferred.") : bad(r.error);
  });
}

export async function saveRegMeta(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const discount = cents(fd.get("discount")) ?? 0, credit = cents(fd.get("credit")) ?? 0, custom = cents(fd.get("custom"));
    if (discount < 0 || credit < 0 || (custom != null && custom < 0)) return bad("Amounts cannot be negative.");
    await (await col("registrations")).updateOne({ _id: id } as any, { $set: { internal_notes: str(fd, "notes").slice(0, 4000), discount_cents: discount, credit_cents: credit, custom_price_cents: custom, adjustment_note: str(fd, "adjustmentNote").slice(0, 200), inactive: chk(fd, "inactive"), updated_at: new Date() } });
    await recomputePayment(id);
    return ok("Saved.");
  });
}

export async function recordPaymentAction(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const amount = cents(fd.get("amount"));
    const date = str(fd, "date");
    if (amount == null || !isDateStr(date)) return bad("Enter an amount and the date received.");
    const kind = str(fd, "kind") === "refund" ? "refund" : "payment";
    const r = await recordPayment(id, { amountCents: amount, method: str(fd, "method") || "Interac e-Transfer", kind, note: str(fd, "note").slice(0, 200), date });
    if (!r.ok) return bad(r.error);
    const reg0: any = await (await col("registrations")).findOne({ _id: id } as any);
    if (reg0) await checkMinReached(reg0.batch_id).catch(() => false);
    let mailed = "";
    if (kind === "payment" && chk(fd, "email")) {
      mailed = (await sendTemplate("payment_confirmation", id, { amount_paid: money(amount), receipt: r.receipt }).catch(() => false)) ? " Receipt emailed." : " (Receipt email not sent.)";
    }
    return ok(`${kind === "refund" ? "Refund" : "Payment"} recorded. Receipt ${r.receipt}.${mailed}`);
  });
}

export async function requestPayment(id: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const sent = await sendTemplate("payment_request", id).catch(() => false);
    if (sent) await (await col("registrations")).updateOne({ _id: id } as any, { $set: { payment_requested_at: new Date() } });
    return sent ? ok("Payment request emailed.") : bad("Email could not be sent (check the email settings).");
  });
}

export async function sendPaymentReminder(id: string, _p: FormState, _fd: FormData) {
  return run(async () => ((await sendTemplate("payment_reminder", id).catch(() => false)) ? ok("Reminder emailed.") : bad("Email could not be sent (check the email settings).")));
}

/** Verify the Interac e-Transfer: records the payment, confirms the registration, and emails the confirmation with the receipt. */
export async function verifyPayment(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const amount = cents(fd.get("amount"));
    const date = str(fd, "date");
    if (amount == null || amount <= 0 || !isDateStr(date)) return bad("Enter the amount received and the date it arrived.");
    const reg: any = await (await col("registrations")).findOne({ _id: id } as any);
    if (!reg) return bad("Registration not found.");
    const wasConfirmed = reg.status === "confirmed";
    if (!wasConfirmed) {
      const c = await setRegistrationStatus(id, "confirmed");
      if (!c.ok) return bad(`${c.error} The payment was not recorded.`);
    }
    const p = await recordPayment(id, { amountCents: amount, method: str(fd, "method") || "Interac e-Transfer", kind: "payment", note: str(fd, "note").slice(0, 200), date });
    if (!p.ok) return bad(`The registration was confirmed, but the payment could not be recorded: ${p.error}`);
    await checkMinReached(reg.batch_id).catch(() => false);
    let mailed = "";
    if (chk(fd, "email")) mailed = (await sendTemplate(wasConfirmed ? "payment_confirmation" : "registration_confirmed", id, { amount_paid: money(amount), receipt: p.receipt }).catch(() => false)) ? " Confirmation and receipt emailed." : " (Email not sent. Check the email settings.)";
    await sendHoldNotices().catch(() => 0);
    const after: any = await (await col("registrations")).findOne({ _id: id } as any);
    const bal = Math.max(0, dueCents(after) - (after?.paid_cents ?? 0));
    return ok(`${wasConfirmed ? "Payment recorded" : "Payment verified and registration confirmed"}. Receipt ${p.receipt}.${bal > 0 ? ` Balance remaining: ${money(bal)}.` : ""}${mailed}`);
  });
}

export async function extendHoldAction(id: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const hours = intOrNull(fd, "hours") ?? 0;
    const r = await extendHold(id, hours);
    if (!r.ok) return bad(r.error);
    if (chk(fd, "notify")) await sendTemplate("registration_hold", id).catch(() => false);
    return ok(`Hold extended: the spot is held for ${hours} more hour${hours === 1 ? "" : "s"}.`);
  });
}

/** Charges the next month (or any extra fee) to one student without re-registering. */
export async function addChargeAction(regId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const label = str(fd, "label"), dueOn = str(fd, "dueOn"), amount = cents(fd.get("amount"));
    if (amount == null) return bad("Enter the amount (before tax).");
    const r = await addCharge(regId, { label, cents: amount, dueOn });
    if (!r.ok) return bad(r.error);
    const sent = chk(fd, "notify") ? await sendTemplate("monthly_fee", regId, { charge_label: label, due_date: dueOn }).catch(() => false) : false;
    return ok(`Charge added.${chk(fd, "notify") ? (sent ? " Payment request emailed." : " (Email not sent.)") : ""}`);
  });
}

/** Bills every confirmed student in a batch for the month, at each student's own plan fee. */
export async function billMonthAction(batchId: string, _p: FormState, fd: FormData) {
  return run(async () => {
    const label = str(fd, "label"), dueOn = str(fd, "dueOn");
    const r = await billBatchMonth(batchId, label, dueOn);
    if (!r.ok) return bad(r.error);
    let sent = 0;
    if (chk(fd, "notify")) for (const id of r.billed) if (await sendTemplate("monthly_fee", id, { charge_label: label, due_date: dueOn }).catch(() => false)) sent++;
    return ok(`Billed ${r.billed.length} student${r.billed.length === 1 ? "" : "s"} for ${label}${chk(fd, "notify") ? ` (${sent} emailed)` : ""}.${r.skipped.length ? ` Skipped: ${r.skipped.join("; ")}.` : ""}`);
  });
}

/** Reminds everyone in the batch who still owes money. */
export async function remindOutstanding(batchId: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const regs = await (await col("registrations")).find({ batch_id: batchId, status: { $in: ["confirmed", "on_hold"] }, kind: { $ne: "interest" }, inactive: { $ne: true } }).toArray();
    let due = 0, sent = 0;
    for (const r of regs) {
      if (dueCents(r) - (r.paid_cents ?? 0) <= 0) continue;
      due++;
      if (await sendTemplate("payment_reminder", r.id).catch(() => false)) sent++;
    }
    return due ? ok(`${sent} of ${due} reminder${due === 1 ? "" : "s"} emailed.`) : ok("Nobody in this batch has an outstanding balance.");
  });
}

/** The minimum was not reached: tell every confirmed student they can keep their place or take a full refund (refunds are recorded on each student's page). */
export async function batchCannotStart(batchId: string, _p: FormState, _fd: FormData) {
  return run(async () => {
    const regs = await (await col("registrations")).find({ batch_id: batchId, status: "confirmed", kind: { $ne: "interest" } }).toArray();
    if (!regs.length) return bad("No confirmed students to notify.");
    const seen = new Set<string>();
    let sent = 0;
    for (const r of regs) {
      if (seen.has(r.email + r.student_name_lc)) continue;
      seen.add(r.email + r.student_name_lc);
      if (await sendTemplate("batch_not_starting", r.id).catch(() => false)) sent++;
    }
    return ok(`Emailed ${sent} of ${regs.length} student${regs.length === 1 ? "" : "s"} about keeping their place or a full refund. When someone asks for a refund, record it on their page under Record a payment or refund.`);
  });
}

/* ---------------- payouts + templates ---------------- */
export async function markPayout(_p: FormState, fd: FormData) {
  return run(async () => {
    const instructorId = str(fd, "instructorId"), month = str(fd, "month");
    if (!/^\d{4}-\d{2}$/.test(month) || !instructorId) return bad("Missing instructor or month.");
    const status = str(fd, "status") === "paid" ? "paid" : "pending";
    const _id = `${instructorId}:${month}`;
    await (await col("payouts")).updateOne({ _id } as any, { $set: { id: _id, instructor_id: instructorId, month, amount_cents: intOrNull(fd, "amount") ?? 0, status, paid_at: status === "paid" ? new Date() : null, note: str(fd, "note") }, $setOnInsert: { created_at: new Date() } }, { upsert: true });
    return ok(status === "paid" ? "Marked paid." : "Marked pending.");
  });
}

export async function saveTemplate(key: string, _p: FormState, fd: FormData) {
  return run(async () => {
    if (!TEMPLATE_DEFS.some((d) => d.key === key)) return bad("Unknown template.");
    const subject = str(fd, "subject"), body = String(fd.get("body") ?? "").trim();
    if (subject.length < 3 || body.length < 10) return bad("Write a subject and a message.");
    await (await col("email_templates")).updateOne({ _id: key } as any, { $set: { id: key, key, subject: subject.slice(0, 200), body: body.slice(0, 6000), updated_at: new Date() } }, { upsert: true });
    return ok("Template saved.");
  });
}

export async function resetTemplate(key: string, _p: FormState, _fd: FormData) {
  return run(async () => { await (await col("email_templates")).deleteOne({ _id: key } as any); return ok("Reset to the default wording."); });
}
