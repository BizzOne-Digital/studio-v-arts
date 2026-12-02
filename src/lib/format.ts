export const money = (cents: number | null | undefined, currency = "CAD") =>
  cents == null
    ? ""
    : new Intl.NumberFormat("en-CA", { style: "currency", currency, minimumFractionDigits: cents % 100 === 0 ? 0 : 2 }).format(cents / 100);

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "item";

export const CATEGORIES = {
  move: { label: "Move", blurb: "Dance, yoga, Zumba and fitness." },
  create: { label: "Create", blurb: "Painting, costume making and creative workshops." },
  learn: { label: "Learn & Play", blurb: "Chess, board games, tutoring and educational workshops." },
  connect: { label: "Connect & Celebrate", blurb: "Small birthdays, gatherings, baithaks and lunch-and-learns." },
  rental: { label: "Studio Rental", blurb: "Space hire for suitable classes, workshops and intimate events." },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

/** How long a requested rental slot is held while the customer pays by Interac e-Transfer. */
export const HOLD_HOURS = 24;
export const HOLD_NOTICE =
  "Your selected date and time will be held for 24 hours. Please complete your payment via Interac e-Transfer within this period to secure your booking. Your booking will be confirmed only upon receipt and verification of payment. If payment is not received within 24 hours, your reserved slot will be automatically released.";
