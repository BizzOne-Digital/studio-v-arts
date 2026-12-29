import { getAdmin } from "@/lib/auth";
import { exportCsv } from "@/lib/class-reports";
import { dateStrIn } from "@/lib/time";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ kind: string }> }) {
  if (!(await getAdmin())) return new Response("Not authorised", { status: 401 });
  const { kind } = await ctx.params;
  const u = new URL(req.url);
  const m = u.searchParams.get("month");
  const month = m && /^\d{4}-\d{2}$/.test(m) ? m : dateStrIn(new Date(), "America/Toronto").slice(0, 7);
  const body = await exportCsv(kind, month);
  if (body == null) return new Response("Unknown export", { status: 404 });
  return new Response("\uFEFF" + body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="studio-vm-${kind}-${month}.csv"`, "Cache-Control": "no-store" } });
}
