import "server-only";
import crypto from "node:crypto";
import { col, insert, lockStudio, tx, type ClientSession } from "./db";
import { getSettings } from "./settings";
import { addDays, dateStrIn, fromMinutes, isDateStr, isTimeStr, minutesOf, weekdayOf, zonedToUtc } from "./time";
import { findConflict, loadBusy } from "./booking";
import { mainRoomId } from "./rooms";

/* ---------- vocabulary ---------- */

export const BATCH_STATUSES = ["draft", "coming_soon", "open", "full", "waitlist_only", "paused", "archived"] as const;
export const BATCH_LABEL: Record<string, string> = {
  draft: "Draft", coming_soon: "Coming soon", open: "Registrations open", full: "Batch full", waitlist_only: "Waitlist only", paused: "Paused", archived: "Archived",
};
export const REG_STATUSES = ["pending", "confirmed", "waitlisted", "cancelled", "interested"] as const;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export type Sched = { weekday: number; start: string; end: string };
export type Per = "month" | "session" | "package";
export const PER_LABEL: Record<string, string> = { month: "per month", session: "per session", package: "per package" };

export const t12 = (hhmm: string) => { const h = +hhmm.slice(0, 2); return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`; };
export const scheduleText = (s: Sched[] | undefined) =>
  (s ?? []).map((x) => `${WEEKDAYS[x.weekday]}s ${t12(x.start)} - ${t12(x.end)}`).join(", ") || "Schedule to be confirmed";
export const fmtLongDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/* ---------- pricing ---------- */

export type PriceSnap = { label: string; cents: number; per: Per; sessions: number | null; offer: boolean; taxRatePct: number; level: string };
type LevelFee = { level: string; cents: number; per: Per };

/** Parses "Beginner | 60 | month" lines. */
export function parseLevelFees(text: string): LevelFee[] {
  return text.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0] && p[1] && !Number.isNaN(Number(p[1])))
    .map((p) => ({ level: p[0], cents: Math.round(Number(p[1]) * 100), per: (["month", "session", "package"].includes(p[2]) ? p[2] : "month") as Per }));
}
export const levelFeesText = (l: LevelFee[] | undefined) => (l ?? []).map((x) => `${x.level} | ${x.cents / 100} | ${x.per}`).join("\n");

/** The price a new registration pays today. An expired promotion falls back to the regular fee on its own. */
export function priceFor(b: any, level: string, today: string, taxRatePct: number): PriceSnap | null {
  const lf: LevelFee | undefined = (b.level_fees ?? []).find((x: LevelFee) => x.level === level);
  const o = b.offer;
  const live = o && o.price_cents != null && (!o.starts_on || today >= o.starts_on) && (!o.ends_on || today <= o.ends_on);
  if (live) return { label: o.title || "Introductory offer", cents: o.price_cents, per: (o.per as Per) || "package", sessions: o.sessions ?? null, offer: true, taxRatePct, level };
  const cents = lf?.cents ?? b.fee_cents;
  if (cents == null) return null;
  return { label: lf?.level ? `${lf.level} fee` : "Regular fee", cents, per: lf?.per ?? (b.fee_per as Per) ?? "month", sessions: b.package_sessions ?? null, offer: false, taxRatePct, level };
}
export const priceLine = (p: PriceSnap | null) => (p ? `$${(p.cents / 100).toFixed(p.cents % 100 ? 2 : 0)} ${p.sessions && p.per === "package" ? `for ${p.sessions} classes` : PER_LABEL[p.per]}` : "Fee to be confirmed");

export const dueCents = (r: any) => {
  const base = r.custom_price_cents ?? r.price_snapshot?.cents ?? 0;
  const net = Math.max(0, base - (r.discount_cents ?? 0) - (r.credit_cents ?? 0));
  return Math.round(net * (1 + (r.price_snapshot?.taxRatePct ?? 0) / 100));
};
export const payStatus = (due: number, paid: number, hadRefund: boolean) => (paid <= 0 ? (hadRefund ? "refunded" : due <= 0 ? "paid" : "unpaid") : paid >= due ? "paid" : "partial");

/* ---------- counts + availability ---------- */

export async function confirmedCount(batchId: string, ses?: ClientSession) {
  return (await col("registrations")).countDocuments({ batch_id: batchId, status: "confirmed", kind: { $ne: "interest" } }, { session: ses });
}

export type BatchCta = "register" | "waitlist" | "interest" | "closed";
export function ctaOf(b: any, confirmed: number, today: string): { cta: BatchCta; label: string } {
  const full = confirmed >= b.capacity;
  if (b.status === "coming_soon") return { cta: "interest", label: "Express interest" };
  if (b.status === "full" || b.status === "waitlist_only" || (b.status === "open" && full)) return { cta: "waitlist", label: "Join waitlist" };
  if (b.status === "open") {
    if (b.registration_closes && today > b.registration_closes) return { cta: "closed", label: "Registration closed" };
    if (b.registration_opens && today < b.registration_opens) return { cta: "interest", label: "Express interest" };
    return { cta: "register", label: "Register now" };
  }
  return { cta: "closed", label: b.status === "paused" ? "Paused" : "Not available" };
}

export type PublicBatch = {
  id: string; serviceId: string; serviceSlug: string; program: string; category: string; name: string; instructor: string; instructorId: string | null;
  audience: string; minAge: number | null; maxAge: number | null; level: string; levels: string[]; schedule: string; startDate: string | null; startConfirmed: boolean;
  price: string; priceNote: string; offerNote: string; spotsLeft: number; capacity: number; status: string; statusLabel: string;
  cta: BatchCta; ctaLabel: string; trial: string | null; image: string | null; featured: boolean; description: string;
};

export async function loadPublicBatches(filter: { serviceId?: string; instructorId?: string } = {}): Promise<PublicBatch[]> {
  const s = await getSettings();
  const today = dateStrIn(new Date(), s.booking.timezone);
  const q: any = { status: { $in: ["coming_soon", "open", "full", "waitlist_only", "paused"] } };
  if (filter.serviceId) q.service_id = filter.serviceId;
  if (filter.instructorId) q.instructor_id = filter.instructorId;
  const rows = await (await col("batches")).find(q).sort({ sort_order: 1, created_at: 1 }).toArray();
  if (!rows.length) return [];
  const [svcs, counts] = await Promise.all([
    (await col("services")).find({ _id: { $in: [...new Set(rows.map((r) => r.service_id))] }, status: "published" } as any).toArray(),
    (await col("registrations")).aggregate([{ $match: { status: "confirmed", kind: { $ne: "interest" } } }, { $group: { _id: "$batch_id", n: { $sum: 1 } } }]).toArray(),
  ]);
  const sv = new Map(svcs.map((x) => [x.id as string, x]));
  const cm = new Map(counts.map((x) => [x._id as string, x.n as number]));
  const taxRate = s.booking.tax.enabled ? s.booking.tax.ratePct : 0;
  const out: PublicBatch[] = [];
  for (const b of rows) {
    const svc = sv.get(b.service_id);
    if (!svc) continue;
    const conf = cm.get(b.id) ?? 0;
    const c = ctaOf(b, conf, today);
    const p = priceFor(b, b.level_fees?.[0]?.level ?? "", today, taxRate);
    const reg = (b.level_fees?.length ? b.fee_cents : null) ?? b.fee_cents;
    const regular = reg != null ? `$${(reg / 100).toFixed(reg % 100 ? 2 : 0)} ${PER_LABEL[b.fee_per || "month"]}` : (b.level_fees?.length ? "Fee depends on level" : "");
    out.push({
      id: b.id, serviceId: svc.id, serviceSlug: svc.slug, program: svc.title, category: svc.category, name: b.name, instructor: b.instructor_name || svc.instructor || "",
      instructorId: b.instructor_id ?? null, audience: b.audience || svc.audience || "", minAge: b.min_age ?? null, maxAge: b.max_age ?? null, level: b.level || "",
      levels: (b.level_fees ?? []).map((x: LevelFee) => x.level), schedule: scheduleText(b.schedule),
      startDate: b.start_date ?? null, startConfirmed: !!b.start_confirmed, price: p?.offer ? priceLine(p) : (b.level_fees?.length ? "Fee depends on level" : regular || priceLine(p)),
      priceNote: b.fee_note || "", offerNote: p?.offer ? `${p.label}${b.offer?.ends_on ? `, until ${fmtLongDate(b.offer.ends_on)}` : ""}${regular ? `. Regular fee: ${regular}` : ""}` : "",
      spotsLeft: Math.max(0, b.capacity - conf), capacity: b.capacity, status: b.status, statusLabel: BATCH_LABEL[b.status], cta: c.cta, ctaLabel: c.label,
      trial: b.trial_enabled ? (b.trial_cents ? `Trial class $${(b.trial_cents / 100).toFixed(0)}` : "Free trial class") : null,
      image: svc.image_url || null, featured: !!b.featured_home, description: svc.summary || "",
    });
  }
  return out;
}

/* ---------- registration ---------- */

const REF = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
async function newRef(ses: ClientSession) {
  for (;;) {
    const ref = "KV-" + Array.from(crypto.randomBytes(6), (x) => REF[x % REF.length]).join("");
    if (!(await (await col("registrations")).findOne({ reference: ref }, { session: ses }))) return ref;
  }
}

export type RegInput = {
  batchId: string; kind: "enrol" | "trial" | "interest"; studentName: string; age: number | null; guardianName: string; email: string; phone: string;
  experience: string; level: string; notes: string; adminAdded?: boolean; status?: string;
};
type RegResult = { ok: true; id: string; reference: string; status: string; batchName: string } | { ok: false; error: string; field?: string };

/** Creates a registration. Everything runs under the studio lock so two people cannot take the same last spot. */
export async function createRegistration(i: RegInput): Promise<RegResult> {
  const s = await getSettings();
  const today = dateStrIn(new Date(), s.booking.timezone);
  const taxRate = s.booking.tax.enabled ? s.booking.tax.ratePct : 0;
  return tx(async (ses): Promise<RegResult> => {
    await lockStudio(ses);
    const b: any = await (await col("batches")).findOne({ _id: i.batchId } as any, { session: ses });
    if (!b || b.status === "draft" || b.status === "archived") return { ok: false, error: "This batch is not available." };
    const conf = await confirmedCount(b.id, ses);
    const c = ctaOf(b, conf, today);
    if (!i.adminAdded) {
      if (i.kind === "interest" ? c.cta === "closed" && b.status !== "paused" : false) return { ok: false, error: "Registration is closed for this batch." };
      if (i.kind !== "interest" && c.cta === "interest") return { ok: false, error: "Registration has not opened yet. You can express interest instead." };
      if (i.kind !== "interest" && c.cta === "closed") return { ok: false, error: b.status === "paused" ? "This batch is paused for now." : "Registration is closed for this batch." };
      if (i.age != null && ((b.min_age != null && i.age < b.min_age) || (b.max_age != null && i.age > b.max_age)))
        return { ok: false, error: `This batch is for ages ${b.min_age ?? 0}${b.max_age ? " to " + b.max_age : "+"}.`, field: "age" };
    }
    const emailL = i.email.toLowerCase(), nameL = i.studentName.trim().toLowerCase();
    const dupe = await (await col("registrations")).findOne({ batch_id: b.id, email: emailL, student_name_lc: nameL, status: { $ne: "cancelled" }, kind: i.kind === "interest" ? "interest" : { $ne: "interest" } }, { session: ses });
    if (dupe) return { ok: false, error: `${i.studentName} is already registered for this batch (reference ${dupe.reference}).`, field: "studentName" };
    const status = i.kind === "interest" ? "interested" : i.status ?? (c.cta === "waitlist" ? "waitlisted" : "pending");
    if (status === "confirmed" && conf >= b.capacity) return { ok: false, error: "This batch is full. Increase its capacity or use the waiting list." };
    const price = priceFor(b, i.level, today, taxRate);
    const now = new Date();
    const reference = await newRef(ses);
    const r = await insert("registrations", {
      reference, kind: i.kind, batch_id: b.id, service_id: b.service_id, student_name: i.studentName.trim(), student_name_lc: nameL, age: i.age, guardian_name: i.guardianName.trim(),
      email: emailL, phone: i.phone.trim(), experience: i.experience.trim(), level: i.level, notes: i.notes.trim(), status, payment_status: "unpaid",
      price_snapshot: i.kind === "trial" ? { label: "Trial class", cents: b.trial_cents ?? 0, per: "session", sessions: 1, offer: false, taxRatePct: taxRate, level: i.level } : price,
      custom_price_cents: null, discount_cents: 0, credit_cents: 0, paid_cents: 0, internal_notes: "", status_changed_at: now, updated_at: now,
    }, ses);
    if (status === "confirmed") await syncBatch(b.id, ses);
    return { ok: true, id: r.id, reference, status, batchName: b.name };
  });
}

/** Closes a batch when confirmed students reach capacity, and reopens it if a spot frees up (only if the system closed it). */
export async function syncBatch(batchId: string, ses: ClientSession) {
  const bc = await col("batches");
  const b: any = await bc.findOne({ _id: batchId } as any, { session: ses });
  if (!b) return;
  const conf = await confirmedCount(batchId, ses);
  if (b.status === "open" && conf >= b.capacity) await bc.updateOne({ _id: batchId } as any, { $set: { status: "full", auto_closed: true } }, { session: ses });
  else if (b.status === "full" && b.auto_closed && conf < b.capacity) await bc.updateOne({ _id: batchId } as any, { $set: { status: "open", auto_closed: false } }, { session: ses });
}

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export async function setRegistrationStatus(id: string, next: string): Promise<R<{ prev: string; batchId: string }>> {
  if (!["pending", "confirmed", "waitlisted", "cancelled"].includes(next)) return fail("Unknown status.");
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const r: any = await rc.findOne({ _id: id } as any, { session: ses });
    if (!r) return fail("Registration not found.");
    if (r.status === next) return fail(`Already ${next}.`);
    if (next === "confirmed") {
      const b: any = await (await col("batches")).findOne({ _id: r.batch_id } as any, { session: ses });
      if (!b) return fail("Batch not found.");
      if ((await confirmedCount(b.id, ses)) >= b.capacity) return fail("This batch is full. Increase its capacity, or leave the student on the waiting list.");
    }
    const now = new Date();
    await rc.updateOne({ _id: id } as any, { $set: { status: next, status_changed_at: now, updated_at: now, ...(next === "confirmed" ? { confirmed_at: now, kind: r.kind === "interest" ? "enrol" : r.kind } : {}) } }, { session: ses });
    await syncBatch(r.batch_id, ses);
    return { ok: true, prev: r.status as string, batchId: r.batch_id as string };
  });
}

export async function transferRegistration(id: string, toBatchId: string): Promise<R> {
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const r: any = await rc.findOne({ _id: id } as any, { session: ses });
    const to: any = await (await col("batches")).findOne({ _id: toBatchId } as any, { session: ses });
    if (!r || !to) return fail("Registration or batch not found.");
    if (r.batch_id === toBatchId) return fail("The student is already in that batch.");
    if (await rc.findOne({ batch_id: toBatchId, email: r.email, student_name_lc: r.student_name_lc, status: { $ne: "cancelled" } }, { session: ses })) return fail("That student is already registered for the selected batch.");
    let status = r.status;
    if (r.status === "confirmed" && (await confirmedCount(toBatchId, ses)) >= to.capacity) return fail("The selected batch is full.");
    const from = r.batch_id;
    await rc.updateOne({ _id: id } as any, { $set: { batch_id: toBatchId, service_id: to.service_id, status, updated_at: new Date(), transferred_from: from } }, { session: ses });
    await syncBatch(from, ses);
    await syncBatch(toBatchId, ses);
    return { ok: true };
  });
}

/* ---------- payments ---------- */

export async function recomputePayment(regId: string, ses?: ClientSession) {
  const rc = await col("registrations");
  const r: any = await rc.findOne({ _id: regId } as any, { session: ses });
  if (!r) return;
  const pays = await (await col("payments")).find({ registration_id: regId }, { session: ses }).toArray();
  const paid = pays.reduce((a, p) => a + (p.kind === "refund" ? -p.amount_cents : p.amount_cents), 0);
  const refunded = pays.some((p) => p.kind === "refund");
  await rc.updateOne({ _id: regId } as any, { $set: { paid_cents: paid, payment_status: payStatus(dueCents(r), paid, refunded), updated_at: new Date() } }, { session: ses });
}

export async function recordPayment(regId: string, p: { amountCents: number; method: string; kind: "payment" | "refund"; note: string; date: string }): Promise<R<{ paymentId: string; receipt: string }>> {
  if (!(p.amountCents > 0)) return fail("Enter an amount above 0.");
  const r: any = await (await col("registrations")).findOne({ _id: regId } as any);
  if (!r) return fail("Registration not found.");
  const receipt = "R-" + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString("hex").toUpperCase();
  const row = await insert("payments", { registration_id: regId, batch_id: r.batch_id, amount_cents: p.amountCents, method: p.method, kind: p.kind, note: p.note, paid_on: p.date, receipt });
  await recomputePayment(regId);
  return { ok: true, paymentId: row.id, receipt };
}

/* ---------- sessions (generated from a batch schedule) ---------- */

async function instructorBusy(ses: ClientSession | undefined, instructorId: string | null, start: Date, end: Date, excludeId?: string) {
  if (!instructorId) return null;
  const q: any = { status: { $ne: "cancelled" }, starts_at: { $lt: end }, ends_at: { $gt: start }, $or: [{ instructor_id: instructorId, substitute_id: null }, { substitute_id: instructorId }] };
  if (excludeId) q._id = { $ne: excludeId };
  return (await col("sessions")).findOne(q, { session: ses });
}

/** Why a class time cannot be used (studio rental, another class, or the instructor is teaching elsewhere). */
export async function classConflict(ses: ClientSession | undefined, start: Date, end: Date, instructorId: string | null, excludeSessionId?: string): Promise<string | null> {
  const s = await getSettings();
  const mainId = (await mainRoomId()) ?? "";
  const busy = await loadBusy(ses, new Date(start.getTime() - 86_400_000), new Date(end.getTime() + 86_400_000), { id: mainId, mainId }, { sessionId: excludeSessionId });
  const c = findConflict({ start, end }, busy, s);
  if (c) return c.kind === "rental" ? "a studio rental" : "another class";
  if (await instructorBusy(ses, instructorId, start, end, excludeSessionId)) return "the instructor is teaching another class";
  return null;
}

export async function generateSessions(batchId: string, firstDate: string, count: number, skip: string[]): Promise<R<{ created: number; skipped: string[] }>> {
  if (!isDateStr(firstDate)) return fail("Enter the first class date.");
  if (!Number.isInteger(count) || count < 1 || count > 60) return fail("Number of classes must be between 1 and 60.");
  const s = await getSettings();
  const tz = s.booking.timezone;
  return tx(async (ses) => {
    await lockStudio(ses);
    const b: any = await (await col("batches")).findOne({ _id: batchId } as any, { session: ses });
    if (!b?.schedule?.length) return fail("Add a weekly schedule to this batch first.");
    const svc: any = await (await col("services")).findOne({ _id: b.service_id } as any, { session: ses });
    let created = 0, planned = 0;
    const skipped: string[] = [];
    let d = firstDate;
    for (let guard = 0; planned < count && guard < 800; guard++, d = addDays(d, 1)) {
      const slot = (b.schedule as Sched[]).find((x) => x.weekday === weekdayOf(d));
      if (!slot) continue;
      if (skip.includes(d)) continue; // holiday break: the date is simply left out
      const start = zonedToUtc(d, slot.start, tz);
      const end = zonedToUtc(d, slot.end, tz);
      const dupe = await (await col("sessions")).findOne({ batch_id: batchId, starts_at: start, status: { $ne: "cancelled" } }, { session: ses });
      planned++;
      if (dupe) continue;
      const clash = await classConflict(ses, start, end, b.instructor_id ?? null);
      if (clash) { skipped.push(`${d} (${clash})`); continue; }
      await insert("sessions", {
        service_id: b.service_id, batch_id: batchId, starts_at: start, ends_at: end, capacity: b.capacity, price_cents: null, instructor: b.instructor_name || svc?.instructor || "",
        instructor_id: b.instructor_id ?? null, substitute_id: null, status: "published", notes: b.name, session_no: null,
      }, ses);
      created++;
    }
    return { ok: true, created, skipped };
  });
}

export const timeLabel = (a: string, b: string) => `${t12(a)} - ${t12(b)}`;
export { addDays, dateStrIn, fromMinutes, isDateStr, isTimeStr, minutesOf, zonedToUtc };
