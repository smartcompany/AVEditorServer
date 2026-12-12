import { authorizeDashboard } from "@/lib/dashboard-auth";
import { FUNNEL, buildRetention, fetchEvents } from "@/lib/retention";
import { hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/analytics/retention?days=30&store=1&churn=3 — installs in the
 * last `days` days: funnel by OS, day-1/3/7 retention, where the ones who
 * left stopped, ads vs coming back. Activity is read 8 days past the window
 * start so late returns of early installs count.
 */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasSupabaseConfig()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const url = new URL(request.url);
  const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const churnDays = Math.min(14, Math.max(1, Number(url.searchParams.get("churn")) || 3));
  const storeOnly = url.searchParams.get("store") === "1";
  const cohortSince = Date.now() - days * 86_400_000;
  try {
    const { rows, truncated } = await fetchEvents({
      since: new Date(cohortSince).toISOString(),
    });
    const report = buildRetention(rows, { cohortSince, churnDays, storeOnly });
    return Response.json(
      { days, storeOnly, truncated, rows: rows.length, steps: FUNNEL, ...report },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: "query_failed", message: String(e) }, { status: 500 });
  }
}
