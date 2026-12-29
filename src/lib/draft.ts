/**
 * Keeps what a visitor has typed in a form when they refresh the page, so they do not start again. Everything lives in sessionStorage, which belongs to
 * this browser tab only and disappears when the tab closes. The public layout's refresh rule (a refresh returns to the home page) lets a page stay put
 * only while a draft for it exists and is recent. Safe to import from client components only.
 */
const KEY = "sv-draft";
const MAX_AGE_MS = 30 * 60_000;

type Draft = { path: string; form: string; data: unknown; t: number };
const here = () => location.pathname + location.search;

export function saveDraft(form: string, data: unknown) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ path: here(), form, data, t: Date.now() } satisfies Draft)); } catch { /* storage unavailable: the form simply is not kept */ }
}
export function clearDraft() {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
/** True only when this page load is a browser refresh. A normal visit to the page never restores an old draft. */
export function isReload() {
  try { return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type === "reload"; } catch { return false; }
}
const restored = new Set<string>();
/** A draft is put back once per page load. After that (links clicked within the site, coming back later) the form starts empty. */
export function markRestored(form: string) { restored.add(form); }
export function loadDraft<T>(form: string): T | null {
  try {
    if (!isReload() || restored.has(form)) return null;
    const d = JSON.parse(sessionStorage.getItem(KEY) || "null") as Draft | null;
    return d && d.form === form && d.path === here() && Date.now() - d.t < MAX_AGE_MS ? (d.data as T) : null;
  } catch { return null; }
}
