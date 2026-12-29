import "server-only";
import { col } from "./db";
import { dueCents, scheduleText } from "./classes";
import { getSettings } from "./settings";
import { dateStrIn, fmtDateTime, zonedToUtc } from "./time";

export const nextMonth = (m: string) => { const [y, mo] = m.split("-").map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; };

export type Earn = { id: string; name: string; rule: string; netCents: number; earnCents: number; sessions: number; hours: number; payout: { status: string; amount: number; paidAt: Date | null } | null };

export async function monthlyReport(month: string) {
  const s = await getSettings();
  const tz = s.booking.timezone;
  const from = zonedToUtc(`${month}-01`, "00:00", tz), to = zonedToUtc(`${nextMonth(month)}-01`, "00:00", tz);
  const [pays, regs, batches, team, sess, payouts] = await Promise.all([
    (await col("payments")).find({ paid_on: { $gte: `${month}-01`, $lte: `${month}-31` } }).toArray(),
    (await col("registrations")).find({}).project({ price_snapshot: 1, batch_id: 1 }).toArray(),
    (await col("batches")).find({}).project({ instructor_id: 1, name: 1 }).toArray(),
    (await col("team_members")).find({}).toArray(),
    (await col("sessions")).find({ batch_id: { $exists: true, $ne: null }, status: { $ne: "cancelled" }, starts_at: { $gte: from, $lt: to } }).toArray(),
    (await col("payouts")).find({ month }).toArray(),
  ]);
  const rate = new Map(regs.map((r) => [r.id as string, (r.price_snapshot?.taxRatePct ?? 0) as number]));
  const batchInstr = new Map(batches.map((b) => [b.id as string, (b.instructor_id ?? null) as string | null]));
  const net = new Map<string, number>();
  let totalNet = 0, totalGross = 0;
  for (const p of pays) {
    const sign = p.kind === "refund" ? -1 : 1;
    const n = Math.round((sign * p.amount_cents) / (1 + (rate.get(p.registration_id) ?? 0) / 100));
    totalNet += n; totalGross += sign * p.amount_cents;
    const k = batchInstr.get(p.batch_id) ?? "";
    net.set(k, (net.get(k) ?? 0) + n);
  }
  const rows: Earn[] = [];
  let earnTotal = 0;
  for (const t of team) {
    const type = t.share_type || "percent", val = Number(t.share_value ?? 0);
    const mine = sess.filter((x) => (x.substitute_id ?? x.instructor_id) === t.id);
    const hours = mine.reduce((a, x) => a + (x.ends_at.getTime() - x.starts_at.getTime()) / 3_600_000, 0);
    const n = net.get(t.id) ?? 0;
    if (!n && !mine.length) continue;
    const earn = type === "hourly" ? Math.round(hours * val) : type === "session" ? Math.round(mine.length * val) : Math.round((n * val) / 100);
    const po = payouts.find((x) => x.instructor_id === t.id);
    earnTotal += earn;
    rows.push({
      id: t.id, name: t.name, netCents: n, earnCents: earn, sessions: mine.length, hours: Math.round(hours * 10) / 10,
      rule: type === "hourly" ? `$${(val / 100).toFixed(2)} per hour` : type === "session" ? `$${(val / 100).toFixed(2)} per session` : `${val || 0}% of fees received`,
      payout: po ? { status: po.status, amount: po.amount_cents, paidAt: po.paid_at ?? null } : null,
    });
  }
  return { month, grossCents: totalGross, netCents: totalNet, earnCents: earnTotal, studioCents: totalNet - earnTotal, unassignedNet: net.get("") ?? 0, rows, payments: pays.length };
}

export async function dashboardStats() {
  const s = await getSettings();
  const tz = s.booking.timezone;
  const now = new Date();
  const [regs, batches, sessions] = await Promise.all([
    (await col("registrations")).find({}).toArray(),
    (await col("batches")).find({}).toArray(),
    (await col("sessions")).find({ batch_id: { $exists: true, $ne: null }, status: "published", starts_at: { $gt: now, $lt: new Date(now.getTime() + 7 * 86_400_000) } }).sort({ starts_at: 1 }).toArray(),
  ]);
  const confirmed = regs.filter((r) => r.status === "confirmed");
  const students = new Set(confirmed.map((r) => `${r.email}|${r.student_name_lc}`));
  const per = new Map<string, number>();
  for (const r of confirmed) per.set(r.batch_id, (per.get(r.batch_id) ?? 0) + 1);
  const wait = new Map<string, number>();
  for (const r of regs) if (r.status === "waitlisted") wait.set(r.batch_id, (wait.get(r.batch_id) ?? 0) + 1);
  const active = batches.filter((b) => ["open", "full", "waitlist_only", "coming_soon"].includes(b.status));
  const near = active.filter((b) => (per.get(b.id) ?? 0) >= Math.ceil(b.capacity * 0.8) && (per.get(b.id) ?? 0) < b.capacity);
  const outstanding = confirmed.reduce((a, r) => a + Math.max(0, dueCents(r) - (r.paid_cents ?? 0)), 0);
  const month = dateStrIn(now, tz).slice(0, 7);
  const rep = await monthlyReport(month);
  const bn = new Map(batches.map((b) => [b.id as string, b.name as string]));
  return {
    month, activeStudents: students.size, newRegs: regs.filter((r) => now.getTime() - r.created_at.getTime() < 7 * 86_400_000 && r.kind !== "interest").length,
    pending: regs.filter((r) => r.status === "pending" || r.status === "on_hold").length, onHold: regs.filter((r) => r.status === "on_hold").length, interested: regs.filter((r) => r.status === "interested").length,
    activeBatches: active.length, nearFull: near.map((b) => ({ id: b.id as string, name: b.name as string, n: per.get(b.id) ?? 0, cap: b.capacity as number })),
    waitlist: [...wait.entries()].map(([id, n]) => ({ id, name: bn.get(id) ?? "", n })), upcoming: sessions.map((x) => ({ id: x.id as string, when: fmtDateTime(x.starts_at, tz), batch: bn.get(x.batch_id) ?? "", batchId: x.batch_id as string })),
    outstandingCents: outstanding, report: rep,
    underMin: active.filter((b) => b.status === "open" && (per.get(b.id) ?? 0) < (b.min_students ?? 1)).map((b) => ({ id: b.id as string, name: b.name as string, n: per.get(b.id) ?? 0, min: b.min_students as number })),
  };
}

/* ---------- CSV ---------- */
const q = (v: unknown) => { const t = v == null ? "" : v instanceof Date ? v.toISOString() : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const csv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";

export async function exportCsv(kind: string, month: string): Promise<string | null> {
  const [batches, regs] = await Promise.all([(await col("batches")).find({}).toArray(), (await col("registrations")).find({}).sort({ created_at: 1 }).toArray()]);
  const bn = new Map(batches.map((b) => [b.id as string, b]));
  const rn = new Map(regs.map((r) => [r.id as string, r]));
  if (kind === "registrations" || kind === "students") {
    const svc = new Map((await (await col("services")).find({}).toArray()).map((x) => [x.id as string, x.title as string]));
    return csv(["Reference", "Student", "Age", "Parent/guardian", "Email", "Phone", "Program", "Batch", "Schedule", "Status", "Payment status", "Amount due (CAD)", "Paid (CAD)", "Balance (CAD)", "Level", "Experience", "Registered"],
      regs.filter((r) => kind === "registrations" || r.status === "confirmed").map((r) => {
        const due = dueCents(r), b = bn.get(r.batch_id);
        return [r.reference, r.student_name, r.age, r.guardian_name, r.email, r.phone, svc.get(r.service_id), b?.name, scheduleText(b?.schedule), r.status, r.payment_status, due / 100, (r.paid_cents ?? 0) / 100, Math.max(0, due - (r.paid_cents ?? 0)) / 100, r.level, r.experience, r.created_at];
      }));
  }
  if (kind === "payments") {
    const pays = await (await col("payments")).find({ paid_on: { $gte: `${month}-01`, $lte: `${month}-31` } }).sort({ paid_on: 1 }).toArray();
    return csv(["Date", "Receipt", "Type", "Student", "Reference", "Batch", "Method", "Amount (CAD)", "Note"], pays.map((p) => { const r = rn.get(p.registration_id); return [p.paid_on, p.receipt, p.kind, r?.student_name, r?.reference, bn.get(p.batch_id)?.name, p.method, (p.kind === "refund" ? -p.amount_cents : p.amount_cents) / 100, p.note]; }));
  }
  if (kind === "attendance") {
    const [att, sess] = await Promise.all([(await col("attendance")).find({}).toArray(), (await col("sessions")).find({ batch_id: { $exists: true } }).toArray()]);
    const sm = new Map(sess.map((x) => [x.id as string, x]));
    const tz = (await getSettings()).booking.timezone;
    return csv(["Class date", "Batch", "Student", "Reference", "Present"], att.sort((a, b) => (sm.get(a.session_id)?.starts_at?.getTime() ?? 0) - (sm.get(b.session_id)?.starts_at?.getTime() ?? 0)).map((a) => {
      const r = rn.get(a.registration_id);
      return [sm.get(a.session_id)?.starts_at ? fmtDateTime(sm.get(a.session_id).starts_at, tz, false) : "", bn.get(a.batch_id)?.name, r?.student_name, r?.reference, a.present ? "Yes" : "No"];
    }));
  }
  if (kind === "payouts") {
    const rep = await monthlyReport(month);
    return csv(["Month", "Instructor", "Rule", "Fees received excl. tax (CAD)", "Classes", "Hours", "Instructor earnings (CAD)", "Payout status"], rep.rows.map((r) => [month, r.name, r.rule, r.netCents / 100, r.sessions, r.hours, r.earnCents / 100, r.payout?.status ?? "pending"]));
  }
  return null;
}
