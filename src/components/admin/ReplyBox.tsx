"use client";
import { useState } from "react";
import { AdminForm, Field, type FormState } from "./ui";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

/** "Reply" button that opens an inline reply form; the reply is emailed to the sender. */
export function ReplyBox({ action, to, subject }: { action: Action; to: string; subject: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-full">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-10 rounded-full bg-plum px-4 text-sm font-semibold text-white hover:bg-mauve-deep">
        {open ? "Close reply" : "Reply"}
      </button>
      {open ? (
        <AdminForm action={action} submitLabel="Send reply" className="mt-4 rounded-2xl border border-plum/10 p-4">
          <p className="text-sm text-ink/70">To: <strong>{to}</strong></p>
          <Field label="Subject"><input name="subject" defaultValue={subject} maxLength={200} className="w-full rounded-xl border border-plum/20 px-3 py-2" /></Field>
          <Field label="Your reply"><textarea name="body" required rows={6} maxLength={5000} className="w-full rounded-xl border border-plum/20 px-3 py-2" /></Field>
        </AdminForm>
      ) : null}
    </div>
  );
}
