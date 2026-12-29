import { requireAdmin } from "@/lib/auth";
import { releaseExpiredClassHolds } from "@/lib/classes";
import { sendHoldNotices } from "@/lib/class-email";
import { col } from "@/lib/db";
import { logout } from "../auth-actions";
import { AdminNav } from "./AdminNav";

const NAV = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/schedule", label: "Schedule & availability" },
  { href: "/admin/classes", label: "Class dashboard" },
  { href: "/admin/batches", label: "Batches" },
  { href: "/admin/registrations", label: "Registrations" },
  { href: "/admin/students", label: "Students" },
  { href: "/admin/revenue", label: "Revenue & payouts" },
  { href: "/admin/email-templates", label: "Email templates" },
  { href: "/admin/rooms", label: "Rooms" },
  { href: "/admin/services", label: "Services" },
  { href: "/admin/pricing", label: "Pricing & offers" },
  { href: "/admin/testimonials", label: "Testimonials" },
  { href: "/admin/faqs", label: "FAQs" },
  { href: "/admin/team", label: "Team & instructors" },
  { href: "/admin/gallery", label: "Gallery" },
  { href: "/admin/messages", label: "Messages" },
  { href: "/admin/settings", label: "Website settings" },
];

export default async function Portal({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  // Class payment holds that ran out are released and their spots offered to the waiting list (like rental holds, whenever the admin panel is opened).
  await releaseExpiredClassHolds().catch(() => 0);
  await sendHoldNotices().catch(() => 0);
  const counts = {
    p: await (await col("bookings")).countDocuments({ status: "pending" }),
    m: await (await col("contact_messages")).countDocuments({ status: "new" }),
    r: await (await col("registrations")).countDocuments({ status: { $in: ["pending", "on_hold"] } }),
  };
  return (
    <div className="lg:grid lg:grid-cols-[17rem_1fr]">
      <AdminNav items={NAV} badges={{ "/admin/bookings": counts.p, "/admin/messages": counts.m, "/admin/registrations": counts.r }} email={admin.email} logout={logout} />
      <main id="main" className="min-w-0 p-4 sm:p-8 lg:p-10">{children}</main>
    </div>
  );
}
