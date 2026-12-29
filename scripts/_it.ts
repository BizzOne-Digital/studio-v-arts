// Integration test for the class hold / waiting list / billing flow. It creates ONE throwaway batch (named __TEST__) plus its registrations in the
// database from .env.local, checks the rules, then deletes everything it created. No emails are sent unless SMTP is configured.
// Usage: npx tsx --conditions=react-server --env-file=.env.local scripts/_it.ts
import { col, insert } from "../src/lib/db";
import { addCharge, billBatchMonth, createRegistration, dueCents, extendHold, occupiedCount, paidCount, recordPayment, releaseExpiredClassHolds, setRegistrationStatus } from "../src/lib/classes";

let failed = 0;
const check = (n: string, ok: boolean, extra?: unknown) => { console.log(`${ok ? "PASS" : "FAIL"}  ${n}${ok ? "" : "  " + JSON.stringify(extra)}`); if (!ok) failed++; };

(async () => {
  const svc: any = await (await col("services")).findOne({ booking_type: "batch" });
  const b = await insert("batches", {
    service_id: svc?.id ?? "x", name: "__TEST__ batch", status: "open", capacity: 2, min_students: 2, hold_hours: 1, auto_closed: false, schedule: [],
    fee_plans: [{ id: "m", name: "Monthly", level: "All", cents: 6000, per: "month", sessions: 4 }], levels_text: "",
    offer: { title: "Launch", price_cents: 8000, per: "month", sessions: 4, starts_on: "2000-01-01", ends_on: "2999-12-31" }, fee_cents: null, fee_per: "month", sort_order: 0,
  });
  const mk = (n: string) => createRegistration({ batchId: b.id, kind: "enrol", studentName: n, age: 20, guardianName: "", email: `${n}@test.invalid`, phone: "1", experience: "", level: "", planId: "m", notes: "" });
  const reg = async (id: string) => (await (await col("registrations")).findOne({ _id: id } as any)) as any;
  try {
    const a = await mk("Anna"), c = await mk("Cara");
    if (!a.ok || !c.ok) throw new Error("first registrations failed: " + JSON.stringify([a, c]));
    check("first two registrations are put On Hold with a hold time", a.status === "on_hold" && !!a.holdUntil && c.status === "on_hold");
    const d = await mk("Dina");
    if (!d.ok) throw new Error("third failed");
    check("third goes to the waiting list (capacity counts holds)", d.status === "waitlisted", d.status);
    const bs: any = await (await col("batches")).findOne({ _id: b.id } as any);
    check("batch closed itself at capacity (confirmed + holds)", bs.status === "full" && bs.auto_closed === true, bs.status);
    const ar = await reg(a.id);
    check("price snapshot: launch offer first month, regular fee remembered", ar.price_snapshot.cents === 8000 && ar.price_snapshot.regularCents === 6000 && ar.price_snapshot.offer === true);
    check("hold lasts the batch's hold window (1h)", Math.abs(new Date(ar.hold_expires_at).getTime() - Date.now() - 3_600_000) < 60_000);
    check("same student cannot hold two spots in one batch", !(await mk("Anna")).ok);

    await (await col("registrations")).updateOne({ _id: a.id } as any, { $set: { hold_expires_at: new Date(Date.now() - 1000) } });
    check("an expired hold stops counting immediately", (await occupiedCount(b.id)) === 1);
    const n = await releaseExpiredClassHolds();
    const a2 = await reg(a.id), d2 = await reg(d.id);
    check("expired hold is released", n === 1 && a2.status === "released", { n, s: a2.status });
    check("waiting-list student is offered the spot (On Hold, new hold, notice queued)", d2.status === "on_hold" && new Date(d2.hold_expires_at) > new Date() && d2.pending_notice === "waitlist_spot", d2.status);
    check("released student is queued for an expiry notice", a2.pending_notice === "hold_expired");

    const conf = await setRegistrationStatus(c.id, "confirmed");
    await recordPayment(c.id, { amountCents: 8000, method: "Interac", kind: "payment", note: "", date: "2027-01-05" });
    const c2 = await reg(c.id);
    check("confirm + payment: confirmed, hold cleared, paid", conf.ok && c2.status === "confirmed" && !c2.hold_expires_at && c2.payment_status === "paid" && c2.paid_cents === 8000, c2);
    check("paid count measures the minimum", (await paidCount(b.id)) === 1);

    check("a released student cannot be confirmed when the spot is gone", !(await setRegistrationStatus(a.id, "confirmed")).ok);
    check("cannot extend a released hold when the batch is full", !(await extendHold(a.id, 24)).ok);

    const bill = await billBatchMonth(b.id, "February 2027", "2027-02-01");
    const c3 = await reg(c.id);
    check("monthly billing adds the regular plan fee to the same registration", bill.ok && bill.billed.length === 1 && dueCents(c3) === 14000 && c3.paid_cents === 8000 && c3.payment_status === "partial", { due: dueCents(c3), st: c3.payment_status });
    check("the same month cannot be billed twice", !(await addCharge(c.id, { label: "February 2027", cents: 6000, dueOn: "2027-02-01" })).ok);
    await recordPayment(c.id, { amountCents: 6000, method: "Interac", kind: "payment", note: "", date: "2027-02-02" });
    check("paying the month settles the balance", (await reg(c.id)).payment_status === "paid");
    await recordPayment(c.id, { amountCents: 2000, method: "Interac", kind: "refund", note: "", date: "2027-02-03" });
    const c5 = await reg(c.id);
    check("a refund reduces paid and reopens a balance", c5.paid_cents === 12000 && c5.payment_status === "partial", c5.paid_cents);

    await (await col("registrations")).updateMany({ batch_id: b.id }, { $set: { status: "cancelled" }, $unset: { hold_expires_at: "" } });
    await (await col("batches")).updateOne({ _id: b.id } as any, { $set: { status: "open", auto_closed: false, capacity: 1 } });
    const race = await Promise.all(["R1", "R2", "R3", "R4", "R5", "R6"].map((x) => mk(x)));
    const holds = race.filter((x) => x.ok && x.status === "on_hold").length, wl = race.filter((x) => x.ok && x.status === "waitlisted").length;
    check("6 simultaneous registrations for 1 spot: exactly 1 hold, 5 waiting", holds === 1 && wl === 5, { holds, wl, errs: race.filter((x) => !x.ok) });
  } finally {
    await (await col("payments")).deleteMany({ batch_id: b.id });
    await (await col("registrations")).deleteMany({ batch_id: b.id });
    await (await col("batches")).deleteOne({ _id: b.id } as any);
    console.log("test data removed");
  }
  console.log(failed ? `${failed} FAILED` : "ALL PASSED");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
