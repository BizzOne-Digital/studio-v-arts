import Link from "next/link";
import { Badge, Empty, Title } from "@/components/admin/server-ui";
import { col } from "@/lib/db";
import { dueCents } from "@/lib/classes";
import { money } from "@/lib/format";

export const metadata = { title: "Students" };
export const dynamic = "force-dynamic";

/** One row per student (a parent can register several children; a student can join several programs). */
export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string; show?: string }> }) {
  const sp = await searchParams;
  const [regs, batches, services] = await Promise.all([(await col("registrations")).find({ kind: { $ne: "interest" }, status: { $ne: "interested" } }).sort({ created_at: -1 }).toArray(), (await col("batches")).find({}).toArray(), (await col("services")).find({}).toArray()]);
  const bn = new Map(batches.map((b) => [b.id as string, b.name as string]));
  const sv = new Map(services.map((s) => [s.id as string, s.title as string]));
  const groups = new Map<string, any[]>();
  for (const r of regs) { const k = `${r.email}|${r.student_name_lc}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  let list = [...groups.values()].map((rs) => {
    const live = rs.filter((r) => r.status === "confirmed" && !r.inactive);
    return { rs, first: rs[0], active: live.length > 0, due: rs.filter((r) => r.status === "confirmed").reduce((a, r) => a + dueCents(r), 0), paid: rs.reduce((a, r) => a + (r.paid_cents ?? 0), 0) };
  });
  const q = sp.q?.trim().toLowerCase();
  if (q) list = list.filter((g) => [g.first.student_name, g.first.guardian_name, g.first.email, g.first.phone].join(" ").toLowerCase().includes(q));
  if (sp.show === "inactive") list = list.filter((g) => !g.active); else if (sp.show !== "all") list = list.filter((g) => g.active);
  return (
    <>
      <Title title="Students" sub="Everyone enrolled, with their programs, payments and outstanding balance. Open a registration for notes, discounts, credits and attendance." action={<a href="/api/class-export/students" download className="btn btn-ghost">Export CSV</a>} />
      <form className="mb-4 flex flex-wrap gap-3">
        <input name="q" defaultValue={sp.q} placeholder="Search name, email, phone" className="admin-input max-w-xs" />
        <select name="show" defaultValue={sp.show ?? ""} className="admin-input max-w-[12rem]"><option value="">Active students</option><option value="inactive">Inactive</option><option value="all">All</option></select>
        <button className="btn btn-primary" type="submit">Search</button>
      </form>
      {list.length === 0 ? <Empty>No students to show.</Empty> : (
        <div className="overflow-x-auto rounded-3xl border border-plum/10 bg-white">
          <table className="w-full min-w-[48rem] text-left text-sm">
            <thead><tr className="text-ink/60"><th className="p-3">Student</th><th>Contact</th><th>Programs and batches</th><th>Paid / due</th><th>Active</th></tr></thead>
            <tbody className="divide-y divide-plum/10">
              {list.map((g) => (
                <tr key={g.first.id} className="align-top">
                  <td className="p-3"><span className="font-semibold">{g.first.student_name}</span><br /><span className="text-xs text-ink/60">{g.first.age != null ? `Age ${g.first.age}` : ""}</span></td>
                  <td className="text-xs">{g.first.guardian_name ? `${g.first.guardian_name} (guardian)` : ""}<br />{g.first.email}<br />{g.first.phone}</td>
                  <td className="text-xs">{g.rs.map((r) => <div key={r.id}><Link className="underline" href={`/admin/registrations/${r.id}`}>{sv.get(r.service_id)} · {bn.get(r.batch_id)}</Link> <span className="text-ink/60">({r.status})</span></div>)}</td>
                  <td className="text-xs">{money(g.paid)} / {money(g.due)}</td>
                  <td><Badge v={g.active ? "active" : "inactive"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
