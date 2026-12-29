"use client";
import { useEffect, type RefObject } from "react";
import { clearDraft, loadDraft, markRestored, saveDraft } from "@/lib/draft";

type Saved = Record<string, string | boolean>;
const SKIP = new Set(["password", "file", "hidden", "submit", "button"]);

const fields = (form: HTMLFormElement) =>
  [...form.elements].filter((el): el is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
    (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) && !!el.name && el.name !== "website" && !SKIP.has((el as HTMLInputElement).type));

function snapshot(form: HTMLFormElement): Saved {
  const out: Saved = {};
  for (const el of fields(form)) {
    if (el instanceof HTMLInputElement && el.type === "radio") { if (el.checked) out[el.name] = el.value; }
    else if (el instanceof HTMLInputElement && el.type === "checkbox") out[`${el.name}::${el.value}`] = el.checked;
    else out[el.name] = el.value;
  }
  return out;
}

/** Sets a value the way a person would, so React-controlled fields notice it. */
function put(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  if (el.value === value) return;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function restore(form: HTMLFormElement, saved: Saved) {
  for (const el of fields(form)) {
    if (el instanceof HTMLInputElement && el.type === "radio") { if (saved[el.name] === el.value && !el.checked) el.click(); }
    else if (el instanceof HTMLInputElement && el.type === "checkbox") { const v = saved[`${el.name}::${el.value}`]; if (typeof v === "boolean" && v !== el.checked) el.click(); }
    else if (typeof saved[el.name] === "string") put(el, saved[el.name] as string);
  }
}

/**
 * Remembers a form's fields while the visitor types and puts them back after a refresh.
 * `done` should become true once the form was sent successfully, which discards the draft.
 */
export function useFormDraft(ref: RefObject<HTMLFormElement | null>, key: string, done = false) {
  useEffect(() => {
    const form = ref.current;
    if (!form || done) return;
    const onInput = () => {
      const snap = snapshot(form);
      if (Object.values(snap).some((v) => v === true || (typeof v === "string" && v.trim() !== "" && v !== "0"))) saveDraft(key, snap);
    };
    form.addEventListener("input", onInput);
    form.addEventListener("change", onInput);
    const saved = loadDraft<Saved>(key);
    if (!saved) clearDraft(); // a normal visit: any old draft is stale
    // Fields can appear a moment later (a level choice reveals the fee plans), so restoring runs a few times; it only fills what still differs.
    const timers = saved ? [0, 200, 600].map((ms) => setTimeout(() => { markRestored(key); restore(form, saved); }, ms)) : [];
    return () => { form.removeEventListener("input", onInput); form.removeEventListener("change", onInput); timers.forEach(clearTimeout); };
  }, [ref, key, done]);
  useEffect(() => { if (done) clearDraft(); }, [done]);
}
