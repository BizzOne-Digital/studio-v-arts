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
export const REG_STATUSES = ["on_hold", "pending", "confirmed", "waitlisted", "cancelled", "released", "interested"] as const;
export const REG_LABEL: Record<string, string> = {
  on_hold: "On hold - awaiting payment", pending: "Pending", confirmed: "Confirmed", waitlisted: "Waiting list", cancelled: "Cancelled", released: "Released (hold expired)", interested: "Interested",
};
export const DEFAULT_HOLD_HOURS = 24;
export const holdHoursOf = (b: any) => { const h = Number(b?.hold_hours); return Number.isFinite(h) && h >= 1 && h <= 336 ? Math.round(h) : DEFAULT_HOLD_HOURS; };
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export type Sched = { weekday: number; start: string; end: string };
export type Per = "month" | "session" | "package";
export const PER_LABEL: Record<string, string> = { month: "per month", session: "per session", package: "per package" };

export const t12 = (hhmm: string) => { const h = +hhmm.slice(0, 2); return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`; };
export const scheduleText = (s: Sched[] | undefined) =>
  (s ?? []).map((x) => `${WEEKDAYS[x.weekday]}s ${t12(x.start)} - ${t12(x.end)}`).join(", ") || "Schedule to be confirmed";
export const fmtLongDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-CA", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/* ---------- pricing ---------- */

export type PriceSnap = {
  label: string; cents: number; per: Per; sessions: number | null; offer: boolean; taxRatePct: number; level: string;
  /** Fee plan chosen at registration, and what it costs from the second month on (before tax). */
  planName?: string; regularCents?: number | null; regularSessions?: number | null;
};
type LevelFee = { level: string; cents: number; per: Per };
export type FeePlan = { id: string; name: string; level: string; cents: number; per: Per; sessions: number | null };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "x";

/** Parses "Beginner | 60 | month" lines. */
export function parseLevelFees(text: string): LevelFee[] {
  return text.split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((p) => p[0] && p[1] && !Number.isNaN(Number(p[1])))
    .map((p) => ({ level: p[0], cents: Math.round(Number(p[1]) * 100), per: (["month", "session", "package"].includes(p[2]) ? p[2] : "month") as Per }));
}
export const levelFeesText = (l: LevelFee[] | undefined) => (l ?? []).map((x) => `${x.level} | ${x.cents / 100} | ${x.per}`).join("\n");

/** Fee plans, one per line: Plan name | Level (or All) | amount | month, session or package | classes (optional). */
export function parseFeePlans(text: string): FeePlan[] {
  const seen = new Set<string>();
  const out: FeePlan[] = [];
  for (const line of text.split("\n")) {
    const p = line.split("|").map((x) => x.trim());
    if (!p[0] || p[2] === undefined || p[2] === "" || Number.isNaN(Number(p[2])) || Number(p[2]) < 0) continue;
    const level = !p[1] || p[1].toLowerCase() === "all" ? "All" : p[1];
    let id = slug(`${p[0]}-${level}`);
    while (seen.has(id)) id += "-2";
    seen.add(id);
    const n = Number(p[4]);
    out.push({ id, name: p[0], level, cents: Math.round(Number(p[2]) * 100), per: (["month", "session", "package"].includes(p[3]) ? p[3] : "month") as Per, sessions: Number.isInteger(n) && n > 0 ? n : null });
  }
  return out;
}
export const feePlansText = (l: FeePlan[] | undefined) => (l ?? []).map((x) => `${x.name} | ${x.level} | ${x.cents / 100} | ${x.per}${x.sessions ? ` | ${x.sessions}` : ""}`).join("\n");

/** All fee plans of a batch. Batches created before fee plans existed keep working: their level fees and regular fee become plans. */
export function plansOf(b: any): FeePlan[] {
  if (b.fee_plans?.length) return b.fee_plans as FeePlan[];
  const out: FeePlan[] = (b.level_fees ?? []).map((x: LevelFee) => ({ id: slug(x.level), name: `${x.level} fee`, level: x.level, cents: x.cents, per: x.per, sessions: null }));
  if (b.fee_cents != null) out.push({ id: "regular", name: "Regular fee", level: "All", cents: b.fee_cents, per: (b.fee_per as Per) || "month", sessions: b.package_sessions ?? null });
  return out;
}
/** Skill levels a student can choose from. */
export function levelsOf(b: any): string[] {
  const set = new Set<string>();
  for (const l of String(b.levels_text ?? "").split(",")) if (l.trim()) set.add(l.trim());
  for (const p of plansOf(b)) if (p.level !== "All") set.add(p.level);
  return [...set];
}
const planFits = (p: FeePlan, level: string) => p.level === "All" || p.level.toLowerCase() === level.toLowerCase();
export function pickPlan(plans: FeePlan[], level: string, planId?: string): FeePlan | undefined {
  if (planId) { const p = plans.find((x) => x.id === planId); return p && planFits(p, level) ? p : undefined; }
  return plans.find((x) => x.level !== "All" && planFits(x, level)) ?? plans.find((x) => x.level === "All");
}

const money0 = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
export const planLine = (p: { cents: number; per: Per; sessions: number | null }) => `${money0(p.cents)} ${PER_LABEL[p.per]}${p.sessions ? ` (${p.sessions} classes)` : ""}`;

/**
 * The price a new registration pays today. A launch offer covers the first month of a monthly plan only; the regular plan fee follows from the
 * second month. An expired offer falls back to the regular fee on its own.
 */
export function priceFor(b: any, level: string, today: string, taxRatePct: number, planId?: string): PriceSnap | null {
  const plans = plansOf(b);
  const plan = pickPlan(plans, level, planId);
  const o = b.offer;
  const live = o && o.price_cents != null && (!o.starts_on || today >= o.starts_on) && (!o.ends_on || today <= o.ends_on);
  const monthly = !plan || plan.per === "month";
  const common = { taxRatePct, level, planName: plan?.name ?? "", regularCents: plan && plan.per === "month" ? plan.cents : null, regularSessions: plan?.sessions ?? null };
  if (live && monthly) return { label: o.title || "Introductory offer", cents: o.price_cents, per: "month", sessions: o.sessions ?? null, offer: true, ...common };
  if (!plan) return null;
  return { label: plan.name, cents: plan.cents, per: plan.per, sessions: plan.sessions, offer: false, ...common };
}
export const priceLine = (p: PriceSnap | null) => {
  if (!p) return "Fee to be confirmed";
  if (p.offer) return `${money0(p.cents)} for the first month${p.sessions ? ` (${p.sessions} classes)` : ""}`;
  return p.sessions && p.per === "package" ? `${money0(p.cents)} for ${p.sessions} classes` : planLine(p);
};

/** What is owed in total: the first fee plus any later monthly or extra charges, less discount and credit, plus tax. */
export const dueCents = (r: any) => {
  const base = (r.custom_price_cents ?? r.price_snapshot?.cents ?? 0) + (r.charges ?? []).reduce((a: number, c: any) => a + (c.cents ?? 0), 0);
  const net = Math.max(0, base - (r.discount_cents ?? 0) - (r.credit_cents ?? 0));
  return Math.round(net * (1 + (r.price_snapshot?.taxRatePct ?? 0) / 100));
};
export const payStatus = (due: number, paid: number, hadRefund: boolean) => (paid <= 0 ? (hadRefund ? "refunded" : due <= 0 ? "paid" : "unpaid") : paid >= due ? "paid" : "partial");

/* ---------- counts + availability ---------- */

export async function confirmedCount(batchId: string, ses?: ClientSession) {
  return (await col("registrations")).countDocuments({ batch_id: batchId, status: "confirmed", kind: { $ne: "interest" } }, { session: ses });
}
/** Confirmed students plus live 24 hour holds: everyone who currently has a place. Expired holds do not count. */
export const occupiesFilter = (now = new Date()) => ({ kind: { $ne: "interest" }, $or: [{ status: "confirmed" }, { status: "on_hold", hold_expires_at: { $gt: now } }] });
export async function occupiedCount(batchId: string, ses?: ClientSession, excludeId?: string) {
  const q: any = { batch_id: batchId, ...occupiesFilter() };
  if (excludeId) q._id = { $ne: excludeId };
  return (await col("registrations")).countDocuments(q, { session: ses });
}
/** Registrations that are confirmed and fully paid: this is what the batch minimum is measured against. */
export async function paidCount(batchId: string, ses?: ClientSession) {
  return (await col("registrations")).countDocuments({ batch_id: batchId, status: "confirmed", kind: { $ne: "interest" }, payment_status: "paid" }, { session: ses });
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
  cta: BatchCta; ctaLabel: string; trial: string | null; image: string | null; featured: boolean; description: string; minStudents: number;
  /** Complete fee structure for the listing and registration pages. */
  fees: { offer: string | null; plans: PublicPlan[]; taxNote: string; holdHours: number };
};
export type PublicPlan = { id: string; name: string; level: string; line: string; regularCents: number; sessions: number | null; per: Per; firstCents: number | null; firstLine: string; thenLine: string; offer: boolean };

/** Everything a family needs to see about the cost of a batch: the launch offer, each fee plan, and what it costs after the first month. */
export function feeStructure(b: any, today: string, taxRatePct: number): { offer: string | null; plans: PublicPlan[] } {
  const plans = plansOf(b);
  const o = b.offer;
  const live = o && o.price_cents != null && (!o.starts_on || today >= o.starts_on) && (!o.ends_on || today <= o.ends_on);
  const out: PublicPlan[] = plans.map((p) => {
    const snap = priceFor(b, p.level === "All" ? "" : p.level, today, taxRatePct, p.id);
    const first = snap ?? null;
    return {
      id: p.id, name: p.name, level: p.level, line: planLine(p), regularCents: p.cents, sessions: p.sessions, per: p.per, firstCents: first ? first.cents : null, firstLine: first ? priceLine(first) : planLine(p),
      thenLine: first?.offer ? `then ${planLine(p)}` : "", offer: !!first?.offer,
    };
  });
  const offer = live ? `${o.title || "Introductory offer"}: ${money0(o.price_cents)} for your first month${o.sessions ? ` (${o.sessions} classes)` : ""}${plans.some((p) => p.per === "month") ? ", then the regular monthly fee for your plan from the second month" : ""}${o.ends_on ? `. Offer ends ${fmtLongDate(o.ends_on)}.` : "."}` : null;
  return { offer, plans: out };
}

export async function loadPublicBatches(filter: { serviceId?: string; instructorId?: string } = {}): Promise<PublicBatch[]> {
  await releaseExpiredClassHolds().catch(() => 0);
  const s = await getSettings();
  const today = dateStrIn(new Date(), s.booking.timezone);
  const q: any = { status: { $in: ["coming_soon", "open", "full", "waitlist_only", "paused"] } };
  if (filter.serviceId) q.service_id = filter.serviceId;
  if (filter.instructorId) q.instructor_id = filter.instructorId;
  const rows = await (await col("batches")).find(q).sort({ sort_order: 1, created_at: 1 }).toArray();
  if (!rows.length) return [];
  const [svcs, counts] = await Promise.all([
    (await col("services")).find({ _id: { $in: [...new Set(rows.map((r) => r.service_id))] }, status: "published" } as any).toArray(),
    (await col("registrations")).aggregate([{ $match: occupiesFilter() }, { $group: { _id: "$batch_id", n: { $sum: 1 } } }]).toArray(),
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
    const fs = feeStructure(b, today, taxRate);
    const plans = plansOf(b);
    const p = priceFor(b, "", today, taxRate) ?? (plans[0] ? priceFor(b, plans[0].level === "All" ? "" : plans[0].level, today, taxRate, plans[0].id) : null);
    const lowest = plans.length ? plans.reduce((a, x) => (x.cents < a.cents ? x : a)) : null;
    const regular = !lowest ? "" : plans.length > 1 ? `From ${planLine(lowest)}` : planLine(lowest);
    out.push({
      id: b.id, serviceId: svc.id, serviceSlug: svc.slug, program: svc.title, category: svc.category, name: b.name, instructor: b.instructor_name || svc.instructor || "",
      instructorId: b.instructor_id ?? null, audience: b.audience || svc.audience || "", minAge: b.min_age ?? null, maxAge: b.max_age ?? null, level: b.level || "",
      levels: levelsOf(b), schedule: scheduleText(b.schedule),
      // a tentative start date stays internal: only a confirmed date is ever sent to the website
      startDate: b.start_confirmed ? b.start_date ?? null : null, startConfirmed: !!b.start_confirmed, price: p?.offer ? priceLine(p) : regular || priceLine(p),
      priceNote: b.fee_note || "", offerNote: fs.offer ?? "",
      fees: { offer: fs.offer, plans: fs.plans, taxNote: taxRate ? `Prices are before ${taxRate}% tax, which is added at checkout.` : "", holdHours: holdHoursOf(b) },
      spotsLeft: Math.max(0, b.capacity - conf), capacity: b.capacity, status: b.status, statusLabel: BATCH_LABEL[b.status], cta: c.cta, ctaLabel: c.label,
      trial: b.trial_enabled ? (b.trial_cents ? `Trial class $${(b.trial_cents / 100).toFixed(0)}` : "Free trial class") : null,
      minStudents: b.min_students ?? 1, image: svc.image_url || null, featured: !!b.featured_home, description: svc.summary || "",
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
  experience: string; level: string; planId?: string; notes: string; adminAdded?: boolean; status?: string;
};
type RegResult = { ok: true; id: string; reference: string; status: string; batchName: string; holdUntil: Date | null } | { ok: false; error: string; field?: string };

/**
 * Creates a registration. Everything runs under the studio lock so two people cannot take the same last spot.
 * A new enrolment is put On Hold for the batch's payment window (24 hours by default) and keeps its spot until the studio verifies the Interac
 * payment. When the batch is full the student joins the waiting list instead.
 */
export async function createRegistration(i: RegInput): Promise<RegResult> {
  await releaseExpiredClassHolds().catch(() => 0);
  const s = await getSettings();
  const today = dateStrIn(new Date(), s.booking.timezone);
  const taxRate = s.booking.tax.enabled ? s.booking.tax.ratePct : 0;
  return tx(async (ses): Promise<RegResult> => {
    await lockStudio(ses);
    const b: any = await (await col("batches")).findOne({ _id: i.batchId } as any, { session: ses });
    if (!b || b.status === "draft" || b.status === "archived") return { ok: false, error: "This batch is not available." };
    const occ = await occupiedCount(b.id, ses);
    const c = ctaOf(b, occ, today);
    if (!i.adminAdded) {
      if (i.kind === "interest" ? c.cta === "closed" && b.status !== "paused" : false) return { ok: false, error: "Registration is closed for this batch." };
      if (i.kind !== "interest" && c.cta === "interest") return { ok: false, error: "Registration has not opened yet. You can express interest instead." };
      if (i.kind !== "interest" && c.cta === "closed") return { ok: false, error: b.status === "paused" ? "This batch is paused for now." : "Registration is closed for this batch." };
      if (i.age != null && ((b.min_age != null && i.age < b.min_age) || (b.max_age != null && i.age > b.max_age)))
        return { ok: false, error: `This batch is for ages ${b.min_age ?? 0}${b.max_age ? " to " + b.max_age : "+"}.`, field: "age" };
    }
    // Fee plan and level: required whenever the batch has them, so the price is never guessed.
    const plans = plansOf(b);
    const levels = levelsOf(b);
    let level = i.level;
    if (i.kind === "enrol" && !i.adminAdded) {
      if (levels.length && !levels.some((l) => l.toLowerCase() === level.toLowerCase())) return { ok: false, error: "Please choose the skill level.", field: "level" };
      if (plans.length && !pickPlan(plans, level, i.planId)) return { ok: false, error: "Please choose a fee plan.", field: "plan" };
    }
    if (levels.length) level = levels.find((l) => l.toLowerCase() === level.toLowerCase()) ?? level;
    const emailL = i.email.toLowerCase(), nameL = i.studentName.trim().toLowerCase();
    const dupe = await (await col("registrations")).findOne({ batch_id: b.id, email: emailL, student_name_lc: nameL, status: { $nin: ["cancelled", "released"] }, kind: i.kind === "interest" ? "interest" : { $ne: "interest" } }, { session: ses });
    if (dupe) return { ok: false, error: `${i.studentName} is already registered for this batch (reference ${dupe.reference}).`, field: "studentName" };
    const isFull = occ >= b.capacity;
    const status = i.kind === "interest" ? "interested" : i.kind === "trial" ? "pending" : i.status ?? (c.cta === "waitlist" || isFull ? "waitlisted" : "on_hold");
    if ((status === "confirmed" || status === "on_hold") && isFull) return { ok: false, error: "This batch is full. Increase its capacity or use the waiting list." };
    const price = priceFor(b, level, today, taxRate, i.planId);
    const now = new Date();
    const holdUntil = status === "on_hold" ? new Date(now.getTime() + holdHoursOf(b) * 3_600_000) : null;
    const reference = await newRef(ses);
    const r = await insert("registrations", {
      reference, kind: i.kind, batch_id: b.id, service_id: b.service_id, student_name: i.studentName.trim(), student_name_lc: nameL, age: i.age, guardian_name: i.guardianName.trim(),
      email: emailL, phone: i.phone.trim(), experience: i.experience.trim(), level, plan_id: price && i.planId ? i.planId : null, notes: i.notes.trim(), status, payment_status: "unpaid",
      price_snapshot: i.kind === "trial" ? { label: "Trial class", cents: b.trial_cents ?? 0, per: "session", sessions: 1, offer: false, taxRatePct: taxRate, level } : price,
      charges: [], hold_expires_at: holdUntil, custom_price_cents: null, discount_cents: 0, credit_cents: 0, paid_cents: 0, internal_notes: "", status_changed_at: now, updated_at: now,
    }, ses);
    await syncBatch(b.id, ses);
    return { ok: true, id: r.id, reference, status, batchName: b.name, holdUntil };
  });
}

/** Closes a batch when everyone holding a place reaches capacity, and reopens it if a spot frees up (only if the system closed it). */
export async function syncBatch(batchId: string, ses: ClientSession) {
  const bc = await col("batches");
  const b: any = await bc.findOne({ _id: batchId } as any, { session: ses });
  if (!b) return;
  const occ = await occupiedCount(batchId, ses);
  if (b.status === "open" && occ >= b.capacity) await bc.updateOne({ _id: batchId } as any, { $set: { status: "full", auto_closed: true } }, { session: ses });
  else if (b.status === "full" && b.auto_closed && occ < b.capacity) await bc.updateOne({ _id: batchId } as any, { $set: { status: "open", auto_closed: false } }, { session: ses });
}

/**
 * Offers each free spot to the next person on the waiting list (oldest first). They get a fresh payment hold and a notice email.
 * Runs inside the studio lock. Only batches that are open, or were closed by the system at capacity, hand out spots.
 */
export async function promoteWaitlist(batchId: string, ses: ClientSession): Promise<string[]> {
  const b: any = await (await col("batches")).findOne({ _id: batchId } as any, { session: ses });
  if (!b || !(b.status === "open" || (b.status === "full" && b.auto_closed))) return [];
  const rc = await col("registrations");
  let free = b.capacity - (await occupiedCount(batchId, ses));
  const promoted: string[] = [];
  while (free > 0) {
    const next: any = await rc.findOne({ batch_id: batchId, status: "waitlisted", kind: { $nin: ["interest", "trial"] } }, { sort: { created_at: 1 }, session: ses });
    if (!next) break;
    const now = new Date();
    await rc.updateOne({ _id: next.id } as any, { $set: { status: "on_hold", hold_expires_at: new Date(now.getTime() + holdHoursOf(b) * 3_600_000), status_changed_at: now, updated_at: now, pending_notice: "waitlist_spot" } }, { session: ses });
    promoted.push(next.id);
    free--;
  }
  return promoted;
}

/**
 * Releases On Hold registrations whose payment window has run out and offers the freed spots to the waiting list.
 * Cheap enough to run whenever batches are listed or the admin panel is opened. The students are emailed afterwards (see sendHoldNotices).
 */
export async function releaseExpiredClassHolds(): Promise<number> {
  const now = new Date();
  if (!(await (await col("registrations")).findOne({ status: "on_hold", hold_expires_at: { $lte: now } }))) return 0;
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const due = await rc.find({ status: "on_hold", hold_expires_at: { $lte: now } }, { session: ses }).toArray();
    const batches = new Set<string>();
    for (const r of due) {
      await rc.updateOne({ _id: r.id } as any, { $set: { status: "released", release_reason: "expired", status_changed_at: now, updated_at: now, pending_notice: "hold_expired" } }, { session: ses });
      batches.add(r.batch_id);
    }
    for (const id of batches) { await promoteWaitlist(id, ses); await syncBatch(id, ses); }
    return due.length;
  });
}

/** Frees the places after a cancellation, transfer or capacity change: gives them to the waiting list and reopens the batch if needed. */
export async function rebalanceBatch(batchId: string): Promise<string[]> {
  return tx(async (ses) => {
    await lockStudio(ses);
    const promoted = await promoteWaitlist(batchId, ses);
    await syncBatch(batchId, ses);
    return promoted;
  });
}

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const SET_STATUSES = ["on_hold", "pending", "confirmed", "waitlisted", "cancelled", "released"];

export async function setRegistrationStatus(id: string, next: string): Promise<R<{ prev: string; batchId: string; promoted: string[] }>> {
  if (!SET_STATUSES.includes(next)) return fail("Unknown status.");
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const r: any = await rc.findOne({ _id: id } as any, { session: ses });
    if (!r) return fail("Registration not found.");
    if (r.status === next) return fail(`Already ${next.replace("_", " ")}.`);
    const b: any = await (await col("batches")).findOne({ _id: r.batch_id } as any, { session: ses });
    if (!b) return fail("Batch not found.");
    const hadPlace = r.status === "confirmed" || (r.status === "on_hold" && r.hold_expires_at && new Date(r.hold_expires_at) > new Date());
    if ((next === "confirmed" || next === "on_hold") && !hadPlace && (await occupiedCount(b.id, ses, id)) >= b.capacity)
      return fail("This batch is full. Increase its capacity, or leave the student on the waiting list.");
    const now = new Date();
    const set: any = { status: next, status_changed_at: now, updated_at: now };
    const unset: any = {};
    if (next === "confirmed") { set.confirmed_at = now; set.kind = r.kind === "interest" ? "enrol" : r.kind; unset.hold_expires_at = ""; }
    else if (next === "on_hold") set.hold_expires_at = new Date(now.getTime() + holdHoursOf(b) * 3_600_000);
    else unset.hold_expires_at = "";
    if (next === "released") set.release_reason = "admin";
    await rc.updateOne({ _id: id } as any, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { session: ses });
    const gaveUpPlace = hadPlace && next !== "confirmed" && next !== "on_hold";
    const promoted = gaveUpPlace ? await promoteWaitlist(r.batch_id, ses) : [];
    await syncBatch(r.batch_id, ses);
    return { ok: true, prev: r.status as string, batchId: r.batch_id as string, promoted };
  });
}

/** Gives a student more time to pay: a fresh hold from now (or from `hours`). */
export async function extendHold(id: string, hours: number): Promise<R> {
  if (!Number.isFinite(hours) || hours < 1 || hours > 336) return fail("Choose between 1 and 336 hours.");
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const r: any = await rc.findOne({ _id: id } as any, { session: ses });
    if (!r) return fail("Registration not found.");
    if (r.status !== "on_hold" && r.status !== "released") return fail("Only a registration that is on hold (or just released) can have its hold extended.");
    const b: any = await (await col("batches")).findOne({ _id: r.batch_id } as any, { session: ses });
    if (r.status === "released" && b && (await occupiedCount(b.id, ses, id)) >= b.capacity) return fail("The spot has been given to someone else. The batch is full now.");
    const now = new Date();
    await rc.updateOne({ _id: id } as any, { $set: { status: "on_hold", hold_expires_at: new Date(now.getTime() + hours * 3_600_000), status_changed_at: now, updated_at: now }, $unset: { release_reason: "" } }, { session: ses });
    await syncBatch(r.batch_id, ses);
    return { ok: true };
  });
}

export async function transferRegistration(id: string, toBatchId: string): Promise<R<{ promoted: string[]; from: string }>> {
  return tx(async (ses) => {
    await lockStudio(ses);
    const rc = await col("registrations");
    const r: any = await rc.findOne({ _id: id } as any, { session: ses });
    const to: any = await (await col("batches")).findOne({ _id: toBatchId } as any, { session: ses });
    if (!r || !to) return fail("Registration or batch not found.");
    if (r.batch_id === toBatchId) return fail("The student is already in that batch.");
    if (await rc.findOne({ batch_id: toBatchId, email: r.email, student_name_lc: r.student_name_lc, status: { $nin: ["cancelled", "released"] } }, { session: ses })) return fail("That student is already registered for the selected batch.");
    const hadPlace = r.status === "confirmed" || r.status === "on_hold";
    if (hadPlace && (await occupiedCount(toBatchId, ses)) >= to.capacity) return fail("The selected batch is full.");
    const from = r.batch_id;
    await rc.updateOne({ _id: id } as any, { $set: { batch_id: toBatchId, service_id: to.service_id, updated_at: new Date(), transferred_from: from } }, { session: ses });
    const promoted = hadPlace ? await promoteWaitlist(from, ses) : [];
    await syncBatch(from, ses);
    await syncBatch(toBatchId, ses);
    return { ok: true, promoted, from };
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

/* ---------- monthly billing: later months are charged to the same registration, no re-registration needed ---------- */

/** Adds a charge (for example the next monthly fee) to a registration. The same label can only be billed once. Amount is before tax. */
export async function addCharge(regId: string, c: { label: string; cents: number; dueOn: string }): Promise<R<{ chargeId: string }>> {
  if (!c.label.trim()) return fail("Give the charge a label, for example 'February fee'.");
  if (!(c.cents >= 0)) return fail("Enter a valid amount.");
  if (!isDateStr(c.dueOn)) return fail("Choose the payment due date.");
  const chargeId = crypto.randomUUID();
  const res = await (await col("registrations")).updateOne(
    { _id: regId, "charges.label": { $ne: c.label.trim() } } as any,
    { $push: { charges: { id: chargeId, label: c.label.trim(), cents: Math.round(c.cents), due_on: c.dueOn, created_at: new Date() } } as any, $set: { updated_at: new Date() } },
  );
  if (!res.matchedCount) return fail("That charge already exists for this student (or the registration was not found).");
  await recomputePayment(regId);
  return { ok: true, chargeId };
}

/** The regular monthly fee for a registration, before tax. Uses the plan fee captured at registration, or the batch's current plan for older registrations. */
export function regularMonthlyCents(r: any, b: any): number | null {
  const snap = r.price_snapshot;
  if (snap?.regularCents != null) return snap.regularCents;
  const plan = pickPlan(plansOf(b), r.level ?? "", r.plan_id ?? undefined);
  return plan && plan.per === "month" ? plan.cents : null;
}

/** Bills every confirmed student of a batch for one month. Students without a monthly plan, or already billed for that label, are skipped. */
export async function billBatchMonth(batchId: string, label: string, dueOn: string): Promise<R<{ billed: string[]; skipped: string[] }>> {
  const b: any = await (await col("batches")).findOne({ _id: batchId } as any);
  if (!b) return fail("Batch not found.");
  if (!label.trim()) return fail("Give the billing period a label, for example 'February 2027'.");
  if (!isDateStr(dueOn)) return fail("Choose the payment due date.");
  const regs = await (await col("registrations")).find({ batch_id: batchId, status: "confirmed", kind: { $ne: "interest" }, inactive: { $ne: true } }).toArray();
  const billed: string[] = [], skipped: string[] = [];
  for (const r of regs) {
    const cents = regularMonthlyCents(r, b);
    if (cents == null) { skipped.push(`${r.student_name} (no monthly plan)`); continue; }
    const res = await addCharge(r.id, { label: label.trim(), cents, dueOn });
    if (res.ok) billed.push(r.id); else skipped.push(`${r.student_name} (already billed)`);
  }
  return { ok: true, billed, skipped };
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
