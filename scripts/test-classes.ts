// Offline checks for the batch pricing and status rules (no database needed). Usage: npx tsx --conditions=react-server scripts/test-classes.ts
import { ctaOf, dueCents, feeStructure, holdHoursOf, levelsOf, occupiesFilter, parseFeePlans, payStatus, parseLevelFees, pickPlan, plansOf, priceFor, priceLine, regularMonthlyCents, scheduleText } from "../src/lib/classes";

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) failed++; };
const b: any = { capacity: 10, status: "open", fee_cents: 12000, fee_per: "month", package_sessions: 4, level_fees: [], offer: { title: "Launch", price_cents: 8000, per: "package", sessions: 4, starts_on: "2027-01-01", ends_on: "2027-01-31" } };

check("offer applies inside its window", priceFor(b, "", "2027-01-15", 0)?.cents === 8000);
check("offer expires and the regular fee returns", priceFor(b, "", "2027-02-01", 0)?.cents === 12000);
check("offer not live before it starts", priceFor(b, "", "2026-12-31", 0)?.cents === 12000);
check("offer line reads four classes", priceLine(priceFor(b, "", "2027-01-15", 0)) === "$80 for the first month (4 classes)");
check("level fee is used after the offer", priceFor({ ...b, offer: null, level_fees: parseLevelFees("Beginner | 60 | month\nAdvanced | 90 | month") }, "Advanced", "2027-03-01", 0)?.cents === 9000);
check("tax is added to what is due", dueCents({ price_snapshot: { cents: 8000, taxRatePct: 13 }, discount_cents: 0, credit_cents: 0 }) === 9040);
check("discount and credit reduce what is due", dueCents({ price_snapshot: { cents: 8000, taxRatePct: 0 }, discount_cents: 1000, credit_cents: 500 }) === 6500);
check("custom price overrides the fee (complimentary = 0)", dueCents({ custom_price_cents: 0, price_snapshot: { cents: 8000, taxRatePct: 0 } }) === 0);
check("open with spots shows Register", ctaOf(b, 9, "2027-01-10").cta === "register");
check("capacity reached switches to waitlist", ctaOf(b, 10, "2027-01-10").cta === "waitlist");
check("full status shows waitlist", ctaOf({ ...b, status: "full" }, 10, "2027-01-10").cta === "waitlist");
check("coming soon shows interest", ctaOf({ ...b, status: "coming_soon" }, 0, "2027-01-10").cta === "interest");
check("paused is closed", ctaOf({ ...b, status: "paused" }, 0, "2027-01-10").cta === "closed");
check("after the closing date registration is closed", ctaOf({ ...b, registration_closes: "2027-01-05" }, 3, "2027-01-10").cta === "closed");
check("payment status unpaid / partial / paid", payStatus(8000, 0, false) === "unpaid" && payStatus(8000, 3000, false) === "partial" && payStatus(8000, 8000, false) === "paid");
check("fully refunded shows refunded", payStatus(8000, 0, true) === "refunded");
check("schedule text", scheduleText([{ weekday: 3, start: "19:00", end: "20:00" }]) === "Wednesdays 7:00 PM - 8:00 PM");

// ---- fee plans, first-month offer, holds, monthly charges ----
const pb: any = { capacity: 10, status: "open", fee_plans: parseFeePlans("Monthly | Beginner | 60 | month | 4\nMonthly | Advanced | 90 | month | 4\nDrop-in | All | 25 | session"), levels_text: "Beginner, Advanced, Intermediate",
  offer: { title: "New Year Grand Launch Offer", price_cents: 8000, per: "month", sessions: 4, starts_on: "2027-01-01", ends_on: "2027-01-31" } };
check("fee plans parse (3 plans, classes captured)", plansOf(pb).length === 3 && plansOf(pb)[0].sessions === 4 && plansOf(pb)[2].level === "All");
check("levels combine the typed levels and plan levels", levelsOf(pb).join() === "Beginner,Advanced,Intermediate");
const first = priceFor(pb, "Advanced", "2027-01-10", 0, plansOf(pb)[1].id)!;
check("launch offer replaces the FIRST month of a monthly plan", first.offer && first.cents === 8000 && first.sessions === 4);
check("the regular plan fee is remembered for month two", first.regularCents === 9000);
check("offer does not apply to a per-session plan", priceFor(pb, "Beginner", "2027-01-10", 0, plansOf(pb)[2].id)!.cents === 2500 && !priceFor(pb, "Beginner", "2027-01-10", 0, plansOf(pb)[2].id)!.offer);
check("after the offer ends the plan fee applies from the start", priceFor(pb, "Advanced", "2027-02-02", 0, plansOf(pb)[1].id)!.cents === 9000);
check("a plan for another level cannot be chosen", pickPlan(plansOf(pb), "Beginner", plansOf(pb)[1].id) === undefined);
check("offer line says first month", priceLine(first) === "$80 for the first month (4 classes)");
const fsr = feeStructure(pb, "2027-01-10", 0);
check("fee structure shows the offer and every plan", !!fsr.offer && fsr.offer.includes("first month") && fsr.plans.length === 3 && fsr.plans[0].thenLine.startsWith("then"));
check("no offer text after it ends", feeStructure(pb, "2027-02-10", 0).offer === null);
check("old batches (single regular fee) still become a plan", plansOf(b).length === 1 && plansOf(b)[0].cents === 12000);
const reg: any = { price_snapshot: { cents: 8000, taxRatePct: 13, regularCents: 9000 }, charges: [{ cents: 9000 }], discount_cents: 0, credit_cents: 0 };
check("later monthly charges are added to what is owed (with tax)", dueCents(reg) === Math.round(17000 * 1.13));
check("credit reduces the total including later charges", dueCents({ ...reg, credit_cents: 1000, price_snapshot: { cents: 8000, taxRatePct: 0, regularCents: 9000 } }) === 16000);
check("next monthly fee comes from the registration plan", regularMonthlyCents(reg, pb) === 9000);
check("older registrations fall back to the batch plan", regularMonthlyCents({ price_snapshot: { cents: 8000 }, level: "Beginner" }, pb) === 6000);
check("hold defaults to 24 hours and is editable", holdHoursOf({}) === 24 && holdHoursOf({ hold_hours: 48 }) === 48 && holdHoursOf({ hold_hours: 0 }) === 24);
const occ: any = occupiesFilter(new Date("2027-01-01T12:00:00Z"));
check("capacity counts confirmed students and live holds only", JSON.stringify(occ).includes("on_hold") && JSON.stringify(occ).includes("hold_expires_at") && JSON.stringify(occ).includes("confirmed"));
const open: any = { ...pb, offer: { ...pb.offer, starts_on: null, ends_on: "2027-01-31" } };
check("offer with no start date also covers people registering in December", priceFor(open, "Beginner", "2026-12-29", 0, plansOf(open)[0].id)!.offer === true);
check("offer ends on its last day (31 Jan) and not after", priceFor(open, "Beginner", "2027-01-31", 0, plansOf(open)[0].id)!.offer === true && priceFor(open, "Beginner", "2027-02-01", 0, plansOf(open)[0].id)!.offer === false);
check("extending the end date extends the offer", priceFor({ ...open, offer: { ...open.offer, ends_on: "2027-02-28" } }, "Beginner", "2027-02-15", 0, plansOf(open)[0].id)!.offer === true);
process.exit(failed ? 1 : 0);
