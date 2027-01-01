import { EVENTS_TABLE, FUNNEL_STEPS } from "@/lib/analytics";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { FEATURE_USAGE_EVENTS, buildFeatureUsage } from "@/lib/feature-usage";
import { fetchEvents, resolveBaseline, windowStart } from "@/lib/retention";
import { fetchSubscriptionStats } from "@/lib/subscription-stats";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TotalRow = { event: string; events: number; installs: number };
type DailyRow = { day: string; event: string; events: number; installs: number };

/**
 * GET /api/analytics?days=30&platform=ios — dashboard aggregates.
 * Requires DASHBOARD_SECRET (x-dashboard-secret header).
 */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasSupabaseConfig()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const url = new URL(request.url);
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get("days")) || 30));
  const platformParam = url.searchParams.get("platform");
  const platform = platformParam === "ios" || platformParam === "android" ? platformParam : null;
  // Saved "기준일" (or `from=`): count only from this date.
  const { baseline, from } = await resolveBaseline(url);
  const since = new Date(windowStart(days, baseline)).toISOString();

  const db = getSupabaseAdmin();
  let firstOpens = db
    .from(EVENTS_TABLE)
    .select("install_id, props")
    .eq("event", "first_open")
    .gte("created_at", since)
    .limit(50000);
  if (platform) firstOpens = firstOpens.eq("platform", platform);
  const [totals, daily, sources, usageRows, subscriptions] = await Promise.all([
    db.rpc("aveditor_event_totals", { p_since: since, p_platform: platform }),
    db.rpc("aveditor_event_daily", { p_since: since, p_platform: platform }),
    firstOpens,
    // Tried in a panel vs. kept in exported videos (people, not taps).
    fetchEvents({ since, platform, events: FEATURE_USAGE_EVENTS }).catch((e: unknown) => ({
      rows: [],
      truncated: false,
      error: String(e),
    })),
    fetchSubscriptionStats({ since, platform }).catch((e: unknown) => {
      console.error("[analytics] subscriptions:", e);
      return null;
    }),
  ]);

  const failed = [totals, daily, sources].find((r) => r.error);
  if (failed?.error) {
    const missing = /function|relation|does not exist|schema cache/i.test(failed.error.message);
    return Response.json(
      {
        error: missing ? "schema_missing" : "query_failed",
        message: failed.error.message,
      },
      { status: missing ? 409 : 500 },
    );
  }

  return Response.json(
    {
      days,
      platform,
      since,
      from,
      funnel: FUNNEL_STEPS,
      totals: (totals.data ?? []) as TotalRow[],
      daily: (daily.data ?? []) as DailyRow[],
      usage: {
        ...buildFeatureUsage(usageRows.rows),
        truncated: usageRows.truncated,
        error: "error" in usageRows ? usageRows.error : null,
      },
      subscriptions,
      installSources: countInstallSources(
        (sources.data ?? []) as { install_id: string; props: Record<string, unknown> | null }[],
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * New installs (first_open devices) by where the app came from. Builds
 * before the app sent `installer` show as `unknown`.
 */
function countInstallSources(
  rows: { install_id: string; props: Record<string, unknown> | null }[],
): Record<string, number> {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const raw = row.props?.installer;
    const source = typeof raw === "string" && raw ? raw : "unknown";
    if (!seen.has(row.install_id)) seen.set(row.install_id, source);
  }
  const counts: Record<string, number> = {};
  for (const source of seen.values()) counts[source] = (counts[source] ?? 0) + 1;
  return counts;
}
