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
    fee_note: "Regular monthly fees after the launch offer vary by level and will be confirmed.", level_fees: [],
    offer: { title: "January Grand Launch Offer", price_cents: 8000, per: "package", sessions: 4, starts_on: start, ends_on: end },
    trial_enabled: false, trial_cents: 0, registration_opens: null, registration_closes: null, start_date: null, start_confirmed: false, auto_closed: false, featured_home: true, description: "", level: "",
  };
  const defs = [
    { name: "Kids Batch 1", audience: "Kids", min_age: 6, max_age: null, schedule: [{ weekday: 3, start: "19:00", end: "20:00" }] },
    { name: "Adults Batch 1", audience: "Adults", min_age: null, max_age: null, schedule: [{ weekday: 0, start: "11:00", end: "12:00" }] },
  ];
  for (const d of defs) {
    if (await batches.findOne({ service_id: svc.id, name: d.name })) { console.log(`${d.name} already exists, skipping.`); continue; }
    await insert("batches", { ...common, ...d, sort_order: Date.now() });
    console.log(`Created batch: ${d.name} (${slugify(d.name)}), registrations open, start date to be confirmed.`);
  }
  process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
