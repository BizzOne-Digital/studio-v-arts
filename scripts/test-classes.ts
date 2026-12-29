// Offline checks for the batch pricing and status rules (no database needed). Usage: npx tsx --conditions=react-server scripts/test-classes.ts
import { ctaOf, dueCents, parseLevelFees, payStatus, priceFor, priceLine, scheduleText } from "../src/lib/classes";

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) failed++; };
const b: any = { capacity: 10, status: "open", fee_cents: 12000, fee_per: "month", package_sessions: 4, level_fees: [], offer: { title: "Launch", price_cents: 8000, per: "package", sessions: 4, starts_on: "2027-01-01", ends_on: "2027-01-31" } };

check("offer applies inside its window", priceFor(b, "", "2027-01-15", 0)?.cents === 8000);
check("offer expires and the regular fee returns", priceFor(b, "", "2027-02-01", 0)?.cents === 12000);
check("offer not live before it starts", priceFor(b, "", "2026-12-31", 0)?.cents === 12000);
check("offer line reads four classes", priceLine(priceFor(b, "", "2027-01-15", 0)) === "$80 for 4 classes");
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
process.exit(failed ? 1 : 0);
