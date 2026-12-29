import { notFound } from "next/navigation";
import { col } from "@/lib/db";
import { BRAND_FULL } from "@/lib/brand";
import { dueCents } from "@/lib/classes";
import { money } from "@/lib/format";
import { addressLine, getSettings, hasAddress } from "@/lib/settings";

export const metadata = { title: "Receipt" };
export const dynamic = "force-dynamic";

export default async function Receipt({ params }: { params: Promise<{ id: string; payId: string }> }) {
  const { id, payId } = await params;
  const [r, p, s] = await Promise.all([(await col("registrations")).findOne({ _id: id } as any) as Promise<any>, (await col("payments")).findOne({ _id: payId } as any) as Promise<any>, getSettings()]);
  if (!r || !p || p.registration_id !== id) notFound();
  const [b, svc] = await Promise.all([(await col("batches")).findOne({ _id: r.batch_id } as any) as Promise<any>, (await col("services")).findOne({ _id: r.service_id } as any) as Promise<any>]);
  const due = dueCents(r);
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-plum/15 bg-white p-8 print:border-0">
      <h1 className="display text-3xl">{BRAND_FULL}</h1>
      {hasAddress(s.address) ? <p className="text-sm text-ink/70">{addressLine(s.address)}</p> : null}
      <h2 className="display mt-6 text-2xl">{p.kind === "refund" ? "Refund receipt" : "Payment receipt"} {p.receipt}</h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between"><dt>Date</dt><dd>{p.paid_on}</dd></div>
        <div className="flex justify-between"><dt>Student</dt><dd>{r.student_name}{r.guardian_name ? ` (guardian: ${r.guardian_name})` : ""}</dd></div>
        <div className="flex justify-between"><dt>Program</dt><dd>{svc?.title} · {b?.name}</dd></div>
        <div className="flex justify-between"><dt>Reference</dt><dd>{r.reference}</dd></div>
        <div className="flex justify-between"><dt>Method</dt><dd>{p.method}</dd></div>
        <div className="flex justify-between border-t border-plum/10 pt-2 text-base font-semibold"><dt>{p.kind === "refund" ? "Amount refunded" : "Amount received"}</dt><dd>{money(p.amount_cents)} CAD</dd></div>
        <div className="flex justify-between"><dt>Total fees</dt><dd>{money(due)}</dd></div>
        <div className="flex justify-between"><dt>Balance</dt><dd>{money(Math.max(0, due - (r.paid_cents ?? 0)))}</dd></div>
      </dl>
      <p className="mt-6 text-xs text-ink/60">Thank you. Use your browser&apos;s Print to save this receipt as a PDF.</p>
    </div>
  );
}
