import { authorizeDashboard } from "@/lib/dashboard-auth";
import { fetchEvents, resolveBaseline } from "@/lib/retention";
import { hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/analytics/export?days=30&platform=ios — the raw event stream as a
 * JSON download (anonymous install ids only) for offline analysis. Starts at
 * the saved "기준일" when one is set.
 */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasSupabaseConfig()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const url = new URL(request.url);
  const days = Math.min(180, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const p = url.searchParams.get("platform");
  const platform = p === "ios" || p === "android" ? p : null;
  // With a saved "기준일" the export is everything since that date (days is
  // ignored); without one, the last `days` days. `?from=none` skips it.
  const { baseline, from } = await resolveBaseline(url);
  const since = new Date(baseline ?? Date.now() - days * 86_400_000).toISOString();
  try {
    const { rows, truncated } = await fetchEvents({ since, platform });
    const stamp = new Date().toISOString().slice(0, 10);
    const body = JSON.stringify({
      exportedAt: new Date().toISOString(),
      days,
      from,
      platform,
      truncated,
      count: rows.length,
      events: rows,
    });
    return new Response(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="easyclip-events-${stamp}-${from ? `from-${from}` : `${days}d`}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return Response.json({ error: "query_failed", message: String(e) }, { status: 500 });
  }
}
