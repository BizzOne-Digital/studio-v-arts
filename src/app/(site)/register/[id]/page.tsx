import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/site/sections";
import { BatchFacts } from "@/components/site/BatchFacts";
import { RegisterForm } from "@/components/site/RegisterForm";
import { loadPublicBatches } from "@/lib/classes";
import { col } from "@/lib/db";

export const metadata: Metadata = { title: "Register", description: "Register for a Studio VM class batch." };
export const dynamic = "force-dynamic";

export default async function RegisterBatch({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const b = (await loadPublicBatches()).find((x) => x.id === id);
  if (!b) notFound();
  const raw = await (await col("batches")).findOne({ _id: id } as any);
  const allowed = b.cta === "register" ? ["enrol", "trial"] : b.cta === "waitlist" ? ["waitlist", "trial"] : b.cta === "interest" ? ["interest"] : [];
  const mode = (q.mode === "trial" && b.trial ? "trial" : q.mode === "waitlist" && b.cta === "waitlist" ? "waitlist" : q.mode === "interest" && b.cta === "interest" ? "interest" : b.cta === "register" ? "enrol" : b.cta === "waitlist" ? "waitlist" : b.cta === "interest" ? "interest" : "") as "enrol" | "waitlist" | "interest" | "trial" | "";
  void allowed;
  return (
    <>
      <PageHero eyebrow={b.program} title={b.name} body={b.schedule} tone="about" photo={12} />
      <section className="mx-auto grid max-w-5xl gap-10 px-5 pb-24 sm:px-8 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <BatchFacts b={b} stacked />
          {raw?.description ? <p className="mt-6 whitespace-pre-line text-ink/80">{raw.description}</p> : null}
          <p className="mt-6"><Link href="/register" className="ulink text-sm font-semibold text-plum">&larr; All classes</Link></p>
        </div>
        <div className="lg:col-span-3">
          {mode ? (
            <>
              <h2 className="display mb-5 text-3xl">{mode === "waitlist" ? "Join the waiting list" : mode === "interest" ? "Express your interest" : mode === "trial" ? "Book a trial class" : "Register"}</h2>
              <RegisterForm
                batchId={b.id} mode={mode} levels={b.levels} minAge={b.minAge} maxAge={b.maxAge}
                paymentNote="No payment is needed now. We will email you when your place and the start date are confirmed, and ask for payment then."
              />
            </>
          ) : <p className="rounded-2xl bg-sand p-6">Registration is not open for this batch right now. <Link href="/contact" className="ulink font-semibold text-plum">Contact us</Link> to ask about the next one.</p>}
        </div>
      </section>
    </>
  );
}
