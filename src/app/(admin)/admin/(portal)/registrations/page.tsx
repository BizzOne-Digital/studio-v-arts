import Link from "next/link";
import { Badge, Card, Empty, Title } from "@/components/admin/server-ui";
import { AddRegistrationForm } from "@/components/admin/AddRegistrationForm";
import { ActionButton } from "@/components/admin/ui";
import { col } from "@/lib/db";
import { REG_LABEL, dueCents } from "@/lib/classes";
import { money } from "@/lib/format";
import { cn } from "@/lib/cn";
import { setRegStatus } from "../class-actions";

export const metadata = { title: "Registrations" };
export const dynamic = "force-dynamic";

const TABS = [["", "All"], ["on_hold", "On hold"], ["pending", "Pending"], ["confirmed", "Confirmed"], ["paid", "Paid"], ["unpaid", "Balance due"], ["waitlisted", "Waitlisted"], ["released", "Released"], ["cancelled", "Cancelled"], ["interested", "Interested"]];

export default async function Registrations({ searchParams }: { searchParams: Promise<{ status?: string; batch?: string; q?: string }> }) {
  const sp = await searchParams;
  const f: Record<string, any> = {};
  if (sp.status === "paid") f.payment_status = "paid";
  else if (sp.status === "unpaid") { f.payment_status = { $in: ["unpaid", "partial"] }; f.status = { $in: ["confirmed", "on_hold"] }; }
  else if (sp.status) f.status = sp.status;
  if (sp.batch) f.batch_id = sp.batch;
  if (sp.q?.trim()) {
    const rx = new RegExp(sp.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    f.$or = [{ student_name: rx }, { guardian_name: rx }, { email: rx }, { reference: rx }, { phone: rx }];
  }
  const [rows, batches, services] = await Promise.all([
    (await col("registrations")).find(f).sort({ created_at: -1 }).limit(300).toArray(),
    (await col("batches")).find({}).sort({ created_at: -1 }).toArray(),
    (await col("services")).find({}).toArray(),
  ]);
  const sv = new Map(services.map((s) => [s.id as string, s.title as string]));
  const bm = new Map(batches.map((b) => [b.id as string, b]));
  const href = (st: string) => `/admin/registrations?${new URLSearchParams({ ...(st ? { status: st } : {}), ...(sp.batch ? { batch: sp.batch } : {}), ...(sp.q ? { q: sp.q } : {}) })}`;
  return (
    <>
      <Title title="Registrations" sub="Every student who registered, joined a waiting list or expressed interest. Registration status and payment status are tracked separately." action={<a href="/api/class-export/registrations" download className="btn btn-ghost">Export CSV</a>} />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, l]) => <Link key={k} href={href(k)} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", (sp.status ?? "") === k ? "border-plum bg-plum text-white" : "border-plum/25")}>{l}</Link>)}
      </nav>
      <form className="mb-6 flex flex-wrap gap-3">
        <input name="q" defaultValue={sp.q} placeholder="Search name, email, phone, reference" className="admin-input max-w-xs" />
        <select name="batch" defaultValue={sp.batch ?? ""} className="admin-input max-w-xs"><option value="">All batches</option>{batches.map((b) => <option key={b.id} value={b.id}>{sv.get(b.service_id)} · {b.name}</option>)}</select>
        {sp.status ? <input type="hidden" name="status" value={sp.status} /> : null}
        <button className="btn btn-primary" type="submit">Search</button>
      </form>
      {rows.length === 0 ? <Empty>No registrations match.</Empty> : (
        <div className="overflow-x-auto rounded-3xl border border-plum/10 bg-white">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead><tr className="text-ink/60"><th className="p-3">Student</th><th>Batch</th><th>Status</th><th>Payment</th><th>Registered</th><th className="pr-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-plum/10">
              {rows.map((r) => {
                const b = bm.get(r.batch_id);
                return (
                  <tr key={r.id} className="align-top">
                    <td className="p-3"><Link href={`/admin/registrations/${r.id}`} className="font-semibold underline">{r.student_name}</Link><br /><span className="text-xs text-ink/60">{r.reference} · {r.email}</span></td>
                    <td className="text-xs">{sv.get(r.service_id)}<br />{b?.name}</td>
                    <td><Badge v={r.status === "waitlisted" || r.status === "interested" ? "pending" : r.status} /> <span className="text-xs">{REG_LABEL[r.status] ?? r.status}{r.status === "on_hold" && r.hold_expires_at ? `, until ${r.hold_expires_at.toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" })}` : ""}</span></td>
                    <td><Badge v={r.payment_status} /><br /><span className="text-xs text-ink/60">{money(r.paid_cents ?? 0)} / {money(dueCents(r))}</span></td>
                    <td className="text-xs">{r.created_at.toLocaleDateString("en-CA")}</td>
                    <td className="pr-3">{r.status === "on_hold" || r.status === "released" ? <Link href={`/admin/registrations/${r.id}`} className="underline">Verify payment</Link> : r.status !== "confirmed" && r.status !== "cancelled" ? <ActionButton action={setRegStatus.bind(null, r.id, "confirmed")}>Confirm</ActionButton> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Card title="Add a student manually" className="mt-8"><AddRegistrationForm batches={batches.filter((b) => b.status !== "archived").map((b) => ({ id: b.id, name: b.name, program: sv.get(b.service_id) ?? "" }))} /></Card>
    </>
  );
}
