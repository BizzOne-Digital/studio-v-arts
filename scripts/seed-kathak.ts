// Creates the initial Kathak program and its Kids and Adults batches, as plain editable data.
// Everything it creates can be changed afterwards in the admin panel (Services, Batches, Team).
// It is safe to run twice: it skips anything that already exists, and never touches other records.
// Usage: npm run db:kathak            (offer start/end default to January of the next year)
//        npm run db:kathak -- 2027-01-01 2027-01-31
import { col, insert } from "../src/lib/db";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function main() {
  const [offerStart, offerEnd] = process.argv.slice(2);
  const y = new Date().getMonth() >= 1 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const start = offerStart || `${y}-01-01`, end = offerEnd || `${y}-01-31`;

  const services = await col("services");
  let svc: any = await services.findOne({ slug: "kathak" });
  if (!svc) {
    svc = await insert("services", {
      title: "Kathak", slug: "kathak", category: "move", booking_type: "batch", status: "published",
      summary: "Classical North Indian dance, taught in small batches for kids and adults.", description: "", audience: "Kids and adults", age_info: "Kids 6+",
      duration_minutes: 60, price_cents: null, price_note: "January Grand Launch Offer: $80 for four classes", instructor: "Shailaja Shah", capacity: 10,
      image_url: null, image_id: null, image_alt: "", featured_order: null, sort_order: Date.now(), levels: "Beginner, Intermediate, Advanced", frequency: "Weekly",
    });
    console.log("Created program: Kathak");
  } else console.log("Program Kathak already exists, leaving it as is.");

  const team = await col("team_members");
  let inst: any = (await team.find({ name: "Shailaja Shah" }).sort({ status: -1 }).toArray()).find((x: any) => x.status === "published") ?? (await team.findOne({ name: "Shailaja Shah" }));
  if (!inst) {
    inst = await insert("team_members", { name: "Shailaja Shah", role: "Kathak instructor", bio: "", status: "draft", image_url: null, image_id: null, image_alt: "", sort_order: Date.now(), programs: [svc.id], share_type: "percent", share_value: 0, show_home: true, show_team: true, availability: [] });
    console.log("Created a DRAFT team profile for Shailaja Shah. Add her photo and biography, then set her to Active.");
  }

  const batches = await col("batches");
  const common = {
    service_id: svc.id, instructor_id: inst.id, instructor_name: "Shailaja Shah", min_students: 7, capacity: 10, status: "open", fee_cents: null, fee_per: "month", package_sessions: 4,
    fee_note: "All amounts are in CAD. The launch offer applies to the first month (four classes) only; the regular monthly fee applies from the second month.", level_fees: [], hold_hours: 24,
    offer: { title: "2027 New Year Launch Offer", price_cents: 8000, per: "month", sessions: 4, starts_on: offerStart || null, ends_on: end },
    trial_enabled: false, trial_cents: 0, registration_opens: null, registration_closes: null, start_confirmed: false, auto_closed: false, featured_home: true, description: "", level: "",
  };
  const defs = [
    { name: "Kids Batch 1", start_date: "2027-01-20", audience: "Kids", min_age: 6, max_age: null, schedule: [{ weekday: 3, start: "19:00", end: "20:00" }], levels_text: "",
      fee_plans: [{ id: "monthly-kids", name: "Kids monthly fee", level: "All", cents: 10000, per: "month", sessions: 4 }] },
    { name: "Adults Batch 1", start_date: "2027-01-24", audience: "Adults", min_age: null, max_age: null, schedule: [{ weekday: 0, start: "11:00", end: "12:00" }], levels_text: "Beginner, Intermediate, Advanced",
      fee_plans: [
        { id: "monthly-adults-beginner", name: "Adults monthly fee", level: "Beginner", cents: 12000, per: "month", sessions: 4 },
        { id: "monthly-adults-intermediate", name: "Adults monthly fee", level: "Intermediate", cents: 16000, per: "month", sessions: 4 },
        { id: "monthly-adults-advanced", name: "Adults monthly fee", level: "Advanced", cents: 18500, per: "month", sessions: 4 },
      ] },
  ];
  for (const d of defs) {
    const have: any = await batches.findOne({ service_id: svc.id, name: d.name });
    if (have) {
      // Batches seeded earlier get the confirmed fees, but only while they still have no fee plans. Anything the studio edited is left alone.
      if (!have.fee_plans?.length) {
        await batches.updateOne({ _id: have.id } as any, { $set: { fee_plans: d.fee_plans, levels_text: d.levels_text, offer: common.offer, fee_note: common.fee_note, hold_hours: have.hold_hours ?? 24, updated_at: new Date() } });
        console.log(`${d.name}: confirmed fee plans and launch offer added.`);
      } else console.log(`${d.name} already has fee plans, leaving it as is.`);
      continue;
    }
    await insert("batches", { ...common, ...d, sort_order: Date.now() });
    console.log(`Created batch: ${d.name} (${slugify(d.name)}), registrations open, start date to be confirmed.`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
