import Link from "next/link";
import { Badge, Card, Empty, Title, Warn } from "@/components/admin/server-ui";
import { BatchForm } from "@/components/admin/BatchForm";
import { col } from "@/lib/db";
import { BATCH_LABEL, scheduleText } from "@/lib/classes";

export const metadata = { title: "Batches" };
export const dynamic = "force-dynamic";

export default async function Batches() {
  const [batches, services, team, counts] = await Promise.all([
    (await col("batches")).find({}).sort({ created_at: -1 }).toArray(),
    (await col("services")).find({ booking_type: "batch", status: { $ne: "archived" } }).sort({ title: 1 }).toArray(),
    (await col("team_members")).find({}).sort({ name: 1 }).toArray(),
    (await col("registrations")).aggregate([{ $match: { kind: { $ne: "interest" } } }, { $group: { _id: { b: "$batch_id", s: "$status" }, n: { $sum: 1 } } }]).toArray(),
  ]);
  const n = (b: string, s: string) => counts.find((c) => c._id.b === b && c._id.s === s)?.n ?? 0;
  const svc = new Map(services.map((s) => [s.id as string, s.title as string]));
  const allSvc = new Map((await (await col("services")).find({}).toArray()).map((s) => [s.id as string, s.title as string]));
  return (
    <>
      <Title title="Batches" sub="Each program can have many batches (for example Kids Batch 1, Adult Beginner), each with its own instructor, schedule, fees, capacity and waiting list." />
      {services.length === 0 ? <Warn>First create a program under <Link href="/admin/services" className="underline">Services</Link> with the booking type &ldquo;Batch registration&rdquo;. Then come back and add its batches.</Warn> : null}
      <Card title="Create a batch" className="mt-6"><BatchForm services={services} team={team} /></Card>
      <div className="mt-8 space-y-3">
        {batches.length === 0 ? <Empty>No batches yet.</Empty> : batches.map((b) => (
          <Link key={b.id} href={`/admin/batches/${b.id}`} className="block rounded-3xl border border-plum/10 bg-white p-5 hover:shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold">{allSvc.get(b.service_id) ?? svc.get(b.service_id)} &middot; {b.name} <Badge v={b.status === "open" ? "published" : b.status === "draft" ? "draft" : b.status === "full" ? "cancelled" : "pending"} /> <span className="text-sm font-normal text-ink/60">{BATCH_LABEL[b.status]}</span></p>
              <p className="text-sm font-semibold text-plum">{n(b.id, "confirmed")}/{b.capacity} confirmed &middot; {n(b.id, "on_hold")} on hold &middot; {n(b.id, "waitlisted")} waiting</p>
            </div>
            <p className="mt-1 text-sm text-ink/70">{scheduleText(b.schedule)} &middot; {b.instructor_name || "No instructor yet"} &middot; {b.start_confirmed ? `Starts ${b.start_date}` : "Start date to be confirmed"}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
