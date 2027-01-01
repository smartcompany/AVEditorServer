import { authorizeDashboard } from "@/lib/dashboard-auth";
import {
  FUNNEL,
  buildCrashes,
  buildRetention,
  fetchEvents,
  platformParam,
  resolveBaseline,
  storeRows,
  windowStart,
} from "@/lib/retention";
import { hasSupabaseConfig } from "@/lib/supabase";
import { buildVideoCutUsage } from "@/lib/video-cut-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/analytics/retention?days=30&from=2026-12-13&platform=ios&churn=3 —
 * installs since the later of the last `days` days and `from`: funnel by
 * OS, day-1/3/7 retention, where the ones who left stopped, ads vs coming
 * back. Store installs only; with `platform`, that OS only.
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
  const platform = platformParam(url);
  // Saved "기준일" (or `from=`): only installs from this date.
  const { baseline, from } = await resolveBaseline(url);
  const cohortSince = windowStart(days, baseline);
  try {
    const { rows: all, truncated } = await fetchEvents({
      since: new Date(cohortSince).toISOString(),
      platform,
    });
    const rows = storeRows(all);
    const report = buildRetention(rows, { cohortSince, churnDays });
    return Response.json(
      {
        days,
        from,
        platform,
        truncated,
        rows: rows.length,
        steps: FUNNEL,
        ...report,
        crashes: buildCrashes(rows),
        videoCut: buildVideoCutUsage(rows),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: "query_failed", message: String(e) }, { status: 500 });
  }
}
