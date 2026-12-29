import { AdminForm, Check, Field } from "@/components/admin/ui";
import { addRegistration } from "@/app/(admin)/admin/(portal)/class-actions";

/** Manually add a student (phone or walk-in registrations). Age limits are not enforced for admins. */
export function AddRegistrationForm({ batches, batchId }: { batches: { id: string; name: string; program: string }[]; batchId?: string }) {
  return (
    <AdminForm action={addRegistration} submitLabel="Add student" resetOnSuccess>
      <div className="grid gap-4 sm:grid-cols-2">
        {batchId ? <input type="hidden" name="batchId" value={batchId} /> : (
          <Field label="Batch" wide><select name="batchId" required defaultValue="" className="admin-input"><option value="" disabled>Choose a batch</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.program} &middot; {b.name}</option>)}</select></Field>
        )}
        <Field label="Student's full name"><input name="studentName" required className="admin-input" /></Field>
        <Field label="Age"><input name="age" type="number" min={1} className="admin-input" /></Field>
        <Field label="Parent or guardian (if under 18)"><input name="guardianName" className="admin-input" /></Field>
        <Field label="Email"><input name="email" type="email" required className="admin-input" /></Field>
        <Field label="Phone"><input name="phone" className="admin-input" /></Field>
        <Field label="Level (optional)"><input name="level" className="admin-input" /></Field>
        <Field label="Previous experience" wide><input name="experience" className="admin-input" /></Field>
        <Field label="Add as"><select name="status" defaultValue="confirmed" className="admin-input"><option value="confirmed">Confirmed (payment already received)</option><option value="on_hold">On hold, awaiting payment</option><option value="pending">Pending</option><option value="waitlisted">Waitlisted</option></select></Field>
        <Check name="email_student" label="Email the student about this" defaultChecked />
      </div>
    </AdminForm>
  );
}
