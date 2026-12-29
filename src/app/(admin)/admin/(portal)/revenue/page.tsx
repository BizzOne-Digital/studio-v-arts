import Link from "next/link";
import { AdminForm } from "@/components/admin/ui";
import { Badge, Card, Empty, Stat, Title, Warn } from "@/components/admin/server-ui";
import { monthlyReport } from "@/lib/class-reports";
import { money } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { dateStrIn } from "@/lib/time";
import { markPayout } from "../class-actions";

export const metadata = { title: "Revenue and payouts" };
export const dynamic = "force-dynamic";

export default async function Revenue({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const sp = await searchParams;
  const tz = (await getSettings()).booking.timezone;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : dateStrIn(new Date(), tz).slice(0, 7);
  const r = await monthlyReport(month);
  return (
    <>
      <Title title="Revenue and instructor payouts" sub="Calculated from payments you recorded, excluding tax, after refunds. Class fees only; studio rentals are not included." action={<a className="btn btn-ghost" href={`/api/class-export/payouts?month=${month}`}>Export payouts CSV</a>} />
      <form className="mb-6 flex items-end gap-3"><label className="text-sm font-semibold text-plum">Month<input type="month" name="month" defaultValue={month} className="admin-input mt-1" /></label><button className="btn btn-primary" type="submit">Show</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Fees received (before tax)" value={money(r.netCents)} />
        <Stat label="Instructor earnings" value={money(r.earnCents)} />
        <Stat label="Studio VM share" value={money(r.studioCents)} />
        <Stat label="Payments recorded" value={r.payments} />
      </div>
      {r.unassignedNet ? <div className="mt-4"><Warn>{money(r.unassignedNet)} was received for batches with no instructor; it counts fully as Studio VM revenue.</Warn></div> : null}
      <Card title="Instructors" className="mt-6">
        {r.rows.length === 0 ? <Empty>No class payments or sessions for {month}. Set each instructor&apos;s revenue share under Team.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-left text-sm">
              <thead><tr className="text-ink/60"><th className="py-2">Instructor</th><th>Rule</th><th>Fees received</th><th>Classes / hours</th><th>Earnings</th><th>Payout</th></tr></thead>
              <tbody className="divide-y divide-plum/10">
                {r.rows.map((x) => (
                  <tr key={x.id} className="align-top">
                    <td className="py-3 font-semibold">{x.name}</td><td className="text-xs">{x.rule}</td><td>{money(x.netCents)}</td><td>{x.sessions} / {x.hours} h</td><td className="font-semibold">{money(x.earnCents)}</td>
                    <td>
                      <Badge v={x.payout?.status === "paid" ? "paid" : "pending"} />
                      <AdminForm action={markPayout} submitLabel={x.payout?.status === "paid" ? "Mark pending" : "Mark paid"} className="mt-2 !space-y-1">
                        <input type="hidden" name="instructorId" value={x.id} /><input type="hidden" name="month" value={month} />
                        <input type="hidden" name="amount" value={String(x.earnCents)} /><input type="hidden" name="status" value={x.payout?.status === "paid" ? "pending" : "paid"} />
                      </AdminForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-4 text-sm"><Link href="/admin/team" className="underline">Edit instructor revenue-sharing rules under Team</Link></p>
    </>
  );
}
