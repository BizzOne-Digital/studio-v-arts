import { ActionButton, AdminForm, Check, Field, ImageField } from "@/components/admin/ui";
import { Badge, Card, Empty, Title } from "@/components/admin/server-ui";
import { col } from "@/lib/db";
import { WEEKDAYS } from "@/lib/classes";
import { mediaSrc } from "@/lib/media";
import { deleteRow, moveRow, saveTeam } from "../actions";

export const metadata = { title: "Team and instructors" };
export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = { draft: "Draft", published: "Active", inactive: "Inactive" };

function TeamForm({ r, services }: { r?: any; services: any[] }) {
  const sharePct = r?.share_type === "hourly" || r?.share_type === "session" ? (r.share_value ?? 0) / 100 : r?.share_value ?? "";
  return (
    <AdminForm action={saveTeam} submitLabel={r ? "Save" : "Add team member"} resetOnSuccess={!r}>
      {r ? <input type="hidden" name="id" value={r.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" required defaultValue={r?.name} className="admin-input" /></Field>
        <Field label="Role"><input name="role" defaultValue={r?.role} placeholder="Kathak instructor" className="admin-input" /></Field>
        <Field label="Biography" wide hint="Only credentials and facts the person has confirmed."><textarea name="bio" rows={4} defaultValue={r?.bio} className="admin-input" /></Field>
        <Field label="Qualifications" wide><textarea name="qualifications" rows={2} defaultValue={r?.qualifications} className="admin-input" /></Field>
        <Field label="Specializations" wide hint="Dance styles or subjects, separated by commas."><input name="specializations" defaultValue={r?.specializations} className="admin-input" /></Field>
        <ImageField name="image_url" folder="team" current={r?.image_url || mediaSrc(r?.image_id)} label="Photo" />
        <Field label="Photo alt text"><input name="imageAlt" defaultValue={r?.image_alt} className="admin-input" /></Field>
        <Field label="Status" hint="Active shows on the website. Inactive keeps the history (past classes and earnings) but hides the profile.">
          <select name="status" defaultValue={r?.status ?? "draft"} className="admin-input"><option value="draft">Draft (hidden)</option><option value="published">Active</option><option value="inactive">Inactive (left or on leave)</option></select>
        </Field>
        <Field label="Date left (optional)"><input name="leftOn" type="date" defaultValue={r?.left_on ?? ""} className="admin-input" /></Field>
      </div>

      <fieldset className="rounded-2xl border border-plum/15 p-4">
        <legend className="px-2 text-sm font-semibold text-plum">Programs this instructor teaches</legend>
        {services.length === 0 ? <p className="text-sm text-ink/60">No programs yet. Create them under Services.</p> : (
          <div className="grid gap-1 sm:grid-cols-2">
            {services.map((s) => (
              <label key={s.id} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" name="programs" value={s.id} defaultChecked={(r?.programs ?? []).includes(s.id)} className="h-5 w-5 accent-[#15120e]" />{s.title}</label>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="rounded-2xl border border-plum/15 p-4">
        <legend className="px-2 text-sm font-semibold text-plum">Availability to teach (used to plan batches)</legend>
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => {
            const x = r?.availability?.[i];
            return (
              <div key={i} className="grid gap-3 sm:grid-cols-3">
                <select name={`av_day${i}`} defaultValue={x ? String(x.weekday) : ""} className="admin-input" aria-label={`Day ${i + 1}`}><option value="">{i === 0 ? "Choose a day" : "(none)"}</option>{WEEKDAYS.map((d, k) => <option key={d} value={k}>{d}</option>)}</select>
                <input name={`av_from${i}`} type="time" defaultValue={x?.start ?? ""} className="admin-input" aria-label="From" />
                <input name={`av_to${i}`} type="time" defaultValue={x?.end ?? ""} className="admin-input" aria-label="To" />
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-plum/15 p-4">
        <legend className="px-2 text-sm font-semibold text-plum">Revenue sharing (admin only)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Compensation type"><select name="shareType" defaultValue={r?.share_type ?? "percent"} className="admin-input"><option value="percent">Percentage of fees received (excluding tax)</option><option value="hourly">Fixed amount per hour taught</option><option value="session">Fixed amount per session taught</option></select></Field>
          <Field label="Value" hint="Percent (for example 60) or dollars (for example 35 per hour)."><input name="shareValue" inputMode="decimal" defaultValue={sharePct} className="admin-input" /></Field>
        </div>
      </fieldset>

      <div className="grid gap-2 sm:grid-cols-2">
        <Check name="showHome" label="Show on the homepage" defaultChecked={!!r?.show_home} />
        <Check name="showTeam" label="Show on Instructors & Classes" defaultChecked={r ? r.show_team !== false : true} />
      </div>
    </AdminForm>
  );
}

export default async function Team() {
  const [rows, services] = await Promise.all([
    (await col("team_members")).find({}).sort({ sort_order: 1, created_at: 1 }).toArray(),
    (await col("services")).find({ status: { $ne: "archived" } }).sort({ title: 1 }).toArray(),
  ]);
  return (
    <>
      <Title title="Team and instructors" sub="Instructor profiles, the programs they teach, availability and revenue sharing. Inactive instructors keep their history." />
      <Card title="Add a team member" className="mt-6"><TeamForm services={services} /></Card>
      <div className="mt-6 space-y-4">
        {rows.length === 0 ? <Empty>No team members yet. The Team page shows a friendly placeholder.</Empty> : rows.map((r) => (
          <details key={r.id} className="rounded-3xl border border-plum/10 bg-white p-5">
            <summary className="cursor-pointer font-semibold">{r.name} <span className="font-normal text-ink/60">{r.role}</span> <Badge v={r.status === "published" ? "active" : r.status} /> <span className="text-xs font-normal">{STATUS_LABEL[r.status] ?? r.status}</span></summary>
            <div className="mt-5 space-y-4">
              <TeamForm r={r} services={services} />
              <div className="flex flex-wrap gap-2">
                <ActionButton action={moveRow.bind(null, "team_members", r.id, "up")}>Move up</ActionButton>
                <ActionButton action={moveRow.bind(null, "team_members", r.id, "down")}>Move down</ActionButton>
                <ActionButton action={deleteRow.bind(null, "team_members", r.id)} confirm="Delete this team member? Set them Inactive instead if you want to keep their class and payout history.">Delete</ActionButton>
              </div>
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
