import "server-only";
import { cached } from "./cache";
import { col } from "./db";
import { loadOffers, loadUsage } from "./booking";
import { mediaSrc } from "./media";
import type { Category } from "./format";

export type Service = {
  id: string; slug: string; title: string; summary: string; description: string; category: Category;
  image: string | null; imageAlt: string; audience: string; ageInfo: string; durationMinutes: number | null;
  priceCents: number | null; priceNote: string; instructor: string; capacity: number | null;
  bookingType: "class" | "batch" | "rental" | "enquiry"; featuredOrder: number | null; upcoming: number; batchLabel: string | null;
};

const mapService = (r: any, upcoming: number, batchLabel: string | null = null): Service => ({
  id: r.id, slug: r.slug, title: r.title, summary: r.summary, description: r.description, category: r.category,
  image: r.image_url || mediaSrc(r.image_id), imageAlt: r.image_alt, audience: r.audience, ageInfo: r.age_info,
  durationMinutes: r.duration_minutes ?? null, priceCents: r.price_cents ?? null, priceNote: r.price_note, instructor: r.instructor,
  capacity: r.capacity ?? null, bookingType: r.booking_type, featuredOrder: r.featured_order ?? null, upcoming, batchLabel,
});

async function loadServices(): Promise<Service[]> {
  const [rows, up] = await Promise.all([
    (await col("services")).find({ status: "published" }).sort({ sort_order: 1, created_at: 1 }).toArray(),
    (await col("sessions")).aggregate([{ $match: { status: "published", starts_at: { $gt: new Date() } } }, { $group: { _id: "$service_id", n: { $sum: 1 } } }]).toArray(),
  ]);
  const counts = new Map(up.map((x) => [x._id as string, x.n as number]));
  // Batch programs show Register Now / Join Waitlist / Coming Soon depending on their batches.
  const labels = new Map<string, string>();
  if (rows.some((r) => r.booking_type === "batch")) {
    const { loadPublicBatches } = await import("./classes");
    for (const b of await loadPublicBatches()) {
      const rank = (l: string) => (l === "Register now" ? 3 : l === "Join waitlist" ? 2 : l === "Express interest" ? 1 : 0);
      const cur = labels.get(b.serviceId);
      if (!cur || rank(b.ctaLabel) > rank(cur)) labels.set(b.serviceId, b.ctaLabel);
    }
  }
  return rows.map((r) => mapService(r, counts.get(r.id) ?? 0, labels.get(r.id) ?? null));
}

export type PublicSession = {
  id: string; serviceId: string; serviceSlug: string; title: string; category: Category; startsAt: Date; endsAt: Date;
  instructor: string; priceCents: number | null; seatsLeft: number; capacity: number; image: string | null; imageAlt: string; audience: string;
};

async function loadSessions(limit = 60): Promise<PublicSession[]> {
  // One round of parallel queries (Atlas round trips dominate page time).
  const [sessions, services, booked] = await Promise.all([
    (await col("sessions")).find({ status: "published", starts_at: { $gt: new Date() } }).sort({ starts_at: 1 }).limit(limit * 2).toArray(),
    (await col("services")).find({ status: "published", booking_type: "class" }).toArray(),
    (await col("bookings")).aggregate([
      { $match: { session_id: { $ne: null }, status: { $in: ["pending", "confirmed", "completed"] } } },
      { $group: { _id: "$session_id", n: { $sum: "$attendees" } } },
    ]).toArray(),
  ]);
  const byId = new Map(services.map((x) => [x.id as string, x]));
  const taken = new Map(booked.map((x) => [x._id as string, x.n as number]));
  return sessions
    .filter((x) => byId.has(x.service_id))
    .slice(0, limit)
    .map((x) => {
      const sv = byId.get(x.service_id)!;
      return {
        id: x.id, serviceId: x.service_id, serviceSlug: sv.slug, title: sv.title, category: sv.category, startsAt: x.starts_at, endsAt: x.ends_at,
        instructor: x.instructor || sv.instructor, priceCents: x.price_cents ?? sv.price_cents ?? null,
        seatsLeft: Math.max(0, x.capacity - (taken.get(x.id) ?? 0)), capacity: x.capacity,
        image: sv.image_url || mediaSrc(sv.image_id), imageAlt: sv.image_alt, audience: sv.audience,
      };
    });
}

async function loadTestimonials() {
  const rows = await (await col("testimonials")).find({ status: "published" }).sort({ sort_order: 1, created_at: 1 }).toArray();
  return rows.map((r) => ({ id: r.id as string, author_name: r.author_name as string, author_role: r.author_role as string, quote: r.quote as string }));
}

async function loadFaqs(homeOnly = false) {
  const rows = await (await col("faqs")).find({ status: "published", ...(homeOnly ? { show_on_home: true } : {}) }).sort({ sort_order: 1, created_at: 1 }).toArray();
  return rows.map((r) => ({ id: r.id as string, question: r.question as string, answer: r.answer as string, category: (r.category as string) || "General" }));
}

async function loadTeam() {
  const [rows, svc, sess, batchRows] = await Promise.all([
    (await col("team_members")).find({ status: "published" }).sort({ sort_order: 1, created_at: 1 }).toArray(),
    (await col("services")).find({ status: "published", booking_type: "class" }).project({ title: 1, instructor: 1 }).toArray(),
    (await col("sessions")).find({ status: "published", starts_at: { $gt: new Date() }, instructor: { $ne: "" } }).project({ service_id: 1, instructor: 1 }).toArray(),
    (await col("batches")).find({ status: { $in: ["coming_soon", "open", "full", "waitlist_only"] } }).project({ service_id: 1, instructor_id: 1 }).toArray(),
  ]);
  const allSvc = await (await col("services")).find({ status: "published" }).project({ title: 1 }).toArray();
  const svcTitle = new Map(allSvc.map((v) => [v.id as string, v.title as string]));
  const key = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const titleOf = new Map(svc.map((v) => [v.id as string, v.title as string]));
  // classes each instructor teaches: the class's default instructor plus any upcoming session they are set on
  const taught = (name: string, id: string, programs: string[]) => {
    const set = new Set<string>();
    for (const p of programs) if (svcTitle.has(p)) set.add(svcTitle.get(p)!);
    for (const b of batchRows) if (b.instructor_id === id && svcTitle.has(b.service_id)) set.add(svcTitle.get(b.service_id)!);
    for (const v of svc) if (key(v.instructor) === key(name)) set.add(v.title as string);
    for (const x of sess) if (key(x.instructor) === key(name) && titleOf.has(x.service_id)) set.add(titleOf.get(x.service_id)!);
    return [...set];
  };
  return rows.map((r) => ({
    id: r.id as string, name: r.name as string, role: r.role as string, bio: r.bio as string, classes: taught(r.name as string, r.id as string, (r.programs ?? []) as string[]), specializations: (r.specializations ?? "") as string, qualifications: (r.qualifications ?? "") as string,
    showTeam: r.show_team !== false, showHome: r.show_home !== false,
    image: r.image_url || mediaSrc(r.image_id), imageAlt: (r.image_alt || r.name) as string,
  }));
}

async function loadGallery() {
  const rows = await (await col("gallery_images")).find({ status: "published" }).sort({ sort_order: 1, created_at: 1 }).toArray();
  return rows.map((r) => ({ id: r.id as string, src: (r.image_url || mediaSrc(r.image_id))!, alt: r.alt as string, caption: r.caption as string }));
}

async function loadLiveOffers() {
  const { dateStrIn } = await import("./time");
  const { getSettings } = await import("./settings");
  const { offerIsLive } = await import("./pricing");
  const s = await getSettings();
  const [offers, usage] = await Promise.all([loadOffers(), loadUsage()]);
  const today = dateStrIn(new Date(), s.booking.timezone);
  return offers.filter((o) => offerIsLive(o, today, usage)).map((o) => ({ ...o, used: usage[o.id] ?? 0 }));
}

const rehydrate = (rows: PublicSession[]): PublicSession[] => rows.map((r) => ({ ...r, startsAt: new Date(r.startsAt), endsAt: new Date(r.endsAt) }));

// Public content is cached across requests and expired immediately when the admin saves (see updateTag in admin actions).
export const getServices = cached("services", ["content"], loadServices);
export const getTestimonials = cached("testimonials", ["content"], loadTestimonials);
export const getFaqs = cached("faqs", ["content"], loadFaqs);
export const getTeam = cached("team", ["content"], loadTeam);
export const getGallery = cached("gallery", ["content"], loadGallery);
// Seat counts and promo usage change with bookings, so these also expire when a booking is made.
const cachedSessions = cached("sessions", ["content", "bookings"], loadSessions, 180);
export const getUpcomingSessions = async (limit = 60) => rehydrate(await cachedSessions(limit));
export const getLiveOffers = cached("live-offers", ["content", "bookings"], loadLiveOffers, 180);
