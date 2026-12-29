import { ActionButton, AdminForm, Field } from "@/components/admin/ui";
import { Card, Title } from "@/components/admin/server-ui";
import { TEMPLATE_DEFS, getTemplate } from "@/lib/class-email";
import { resetTemplate, saveTemplate } from "../class-actions";

export const metadata = { title: "Email templates" };
export const dynamic = "force-dynamic";

const VARS = "{{student}}, {{contact}}, {{program}}, {{batch}}, {{schedule}}, {{start_date}}, {{instructor}}, {{fee}}, {{reference}}, {{status}}, {{amount_due}}, {{balance}}, {{interac_email}}, {{payment_instructions}}, {{studio_email}}";

export default async function Templates() {
  const rows = await Promise.all(TEMPLATE_DEFS.map(async (d) => ({ d, t: await getTemplate(d.key) })));
  return (
    <>
      <Title title="Email templates" sub="Every email Studio VM sends to students. Edit the wording any time. Emails automatically use the Studio VM branding and contact details." />
      <p className="mb-6 rounded-2xl bg-sand p-4 text-sm">You can use these placeholders, which are filled in for each student: <code className="break-words">{VARS}</code>. Some templates also use {"{{amount_paid}}"}, {"{{receipt}}"}, {"{{class_date}}"}, {"{{new_time}}"}, {"{{reason}}"}, {"{{register_link}}"}, {"{{message}}"}.</p>
      <div className="space-y-4">
        {rows.map(({ d, t }) => (
          <details key={d.key} className="rounded-3xl border border-plum/10 bg-white p-5">
            <summary className="cursor-pointer font-semibold">{d.label} {t.custom ? <span className="text-xs font-normal text-plum">(customised)</span> : null}<span className="block text-sm font-normal text-ink/60">{d.when}</span></summary>
            <div className="mt-4 space-y-3">
              <AdminForm action={saveTemplate.bind(null, d.key)} submitLabel="Save template">
                <Field label="Subject"><input name="subject" defaultValue={t.subject} required className="admin-input" /></Field>
                <Field label="Message"><textarea name="body" rows={9} defaultValue={t.body} required className="admin-input" /></Field>
              </AdminForm>
              {t.custom ? <ActionButton action={resetTemplate.bind(null, d.key)} confirm="Go back to the original wording?">Reset to default</ActionButton> : null}
            </div>
          </details>
        ))}
      </div>
      <Card title="" className="mt-6"><p className="text-sm text-ink/70">Registration acknowledgements and the studio notification use these templates. Emails to a whole batch are sent one by one, so students never see each other&apos;s addresses.</p></Card>
    </>
  );
}
