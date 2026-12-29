import Link from "next/link";
import { Card, Empty, Stat, Title, Warn } from "@/components/admin/server-ui";
import { dashboardStats } from "@/lib/class-reports";
import { money } from "@/lib/format";

export const metadata = { title: "Class dashboard" };
export const dynamic = "force-dynamic";

export default async function ClassDashboard() {
  const d = await dashboardStats();
  return (
    <>
      <Title title="Class dashboard" sub="Students, batches, payments and instructor earnings at a glance." action={<Link href="/admin/batches" className="btn btn-primary">Manage batches</Link>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Active students" value={d.activeStudents} href="/admin/students" />
        <Stat label="New registrations (7 days)" value={d.newRegs} href="/admin/registrations" />
        <Stat label="Awaiting payment or review" value={d.pending} href="/admin/registrations?status=on_hold" tone={d.pending ? "warn" : undefined} />
        <Stat label="Active batches" value={d.activeBatches} href="/admin/batches" />
        <Stat label="Interested (not yet registered)" value={d.interested} href="/admin/registrations?status=interested" />
        <Stat label="Outstanding payments" value={money(d.outstandingCents)} href="/admin/registrations?status=unpaid" tone={d.outstandingCents ? "warn" : undefined} />
        <Stat label={`Class revenue ${d.month}`} value={money(d.report.netCents)} href="/admin/revenue" />
        <Stat label="Instructor earnings / Studio VM share" value={`${money(d.report.earnCents)} / ${money(d.report.studioCents)}`} href="/admin/revenue" />
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card title="Batches approaching capacity">
          {d.nearFull.length === 0 ? <Empty>None right now.</Empty> : <ul className="space-y-2 text-sm">{d.nearFull.map((b) => <li key={b.id}><Link className="font-semibold underline" href={`/admin/batches/${b.id}`}>{b.name}</Link> {b.n}/{b.cap} confirmed</li>)}</ul>}
        </Card>
        <Card title="Waiting lists">
          {d.waitlist.length === 0 ? <Empty>No one is waiting.</Empty> : <ul className="space-y-2 text-sm">{d.waitlist.map((b) => <li key={b.id}><Link className="font-semibold underline" href={`/admin/batches/${b.id}`}>{b.name}</Link> {b.n} waiting</li>)}</ul>}
        </Card>
        <Card title="Upcoming classes (next 7 days)">
          {d.upcoming.length === 0 ? <Empty>No sessions scheduled.</Empty> : <ul className="space-y-2 text-sm">{d.upcoming.map((x) => <li key={x.id}>{x.when} · <Link className="underline" href={`/admin/batches/${x.batchId}`}>{x.batch}</Link></li>)}</ul>}
        </Card>
        <Card title="Needs attention">
          {d.underMin.length === 0 ? <Empty>All open batches have enough students.</Empty> : <div className="space-y-2">{d.underMin.map((b) => <Warn key={b.id}><Link className="font-semibold underline" href={`/admin/batches/${b.id}`}>{b.name}</Link>: {b.n} of {b.min} students needed to run.</Warn>)}</div>}
        </Card>
      </div>
      <Card title="Exports (CSV)" className="mt-8">
        <div className="flex flex-wrap gap-2">
          {[["registrations", "Registrations"], ["students", "Active students"], ["attendance", "Attendance"], ["payments", "Payments (this month)"], ["payouts", "Instructor payouts (this month)"]].map(([k, l]) => <a key={k} className="btn btn-ghost" href={`/api/class-export/${k}?month=${d.month}`}>{l}</a>)}
        </div>
      </Card>
    </>
  );
}
