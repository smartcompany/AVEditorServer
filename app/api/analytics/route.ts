import { authorizeDashboard } from "@/lib/dashboard-auth";
import { FEATURE_USAGE_EVENTS, buildFeatureUsage } from "@/lib/feature-usage";
import {
  countEvents,
  fetchEvents,
  platformParam,
  resolveBaseline,
  storeRows,
  windowStart,
  withShares,
  type EventRow,
  type EventTotal,
} from "@/lib/retention";
import { fetchSubscriptionStats } from "@/lib/subscription-stats";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** In place of an SQL count this request does not use. */
const NOT_ASKED = { data: null, error: null };

/**
 * GET /api/analytics?days=30&platform=ios&store=1 — dashboard aggregates.
 * With `store=1` the events of store installs only (`installSources` still
 * lists every source).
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
  const platform = platformParam(url);
  const storeOnly = url.searchParams.get("store") === "1";
  // Saved "기준일" (or `from=`): count only from this date.
  const { baseline, from } = await resolveBaseline(url);
  const since = new Date(windowStart(days, baseline)).toISOString();

  const db = getSupabaseAdmin();
  const [totals, daily, usageRows, subscriptions] = await Promise.all([
    storeOnly ? NOT_ASKED : db.rpc("aveditor_event_totals", { p_since: since, p_platform: platform }),
    storeOnly ? NOT_ASKED : db.rpc("aveditor_event_daily", { p_since: since, p_platform: platform }),
    // Tried in a panel vs. kept in exported videos (people, not taps).
    // The store count needs every event, so there a failed read is an error.
    fetchEvents({
      since,
      platform,
      events: storeOnly ? undefined : [...FEATURE_USAGE_EVENTS, "first_open"],
    }).catch((e: unknown) => ({ rows: [], truncated: false, error: String(e) })),
    fetchSubscriptionStats({ since, platform }).catch((e: unknown) => {
      console.error("[analytics] subscriptions:", e);
      return null;
    }),
  ]);

  const failed = [totals, daily].find((r) => r.error);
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

  const readError = "error" in usageRows ? usageRows.error : null;
  if (storeOnly && readError) {
    return Response.json({ error: "query_failed", message: readError }, { status: 500 });
  }
  const rows = storeOnly ? storeRows(usageRows.rows) : usageRows.rows;
  const counts = storeOnly
    ? countEvents(withShares(rows))
    : {
        totals: (totals.data ?? []) as EventTotal[],
        daily: (daily.data ?? []) as (EventTotal & { day: string })[],
      };

  return Response.json(
    {
      days,
      platform,
      since,
      from,
      ...counts,
      usage: {
        ...buildFeatureUsage(rows),
        truncated: usageRows.truncated,
        error: readError,
      },
      subscriptions,
      installSources: countInstallSources(usageRows.rows.filter((row) => row.event === "first_open")),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * New installs (first_open devices) by where the app came from. Builds
 * before the app sent `installer` show as `unknown`.
 */
function countInstallSources(rows: EventRow[]): Record<string, number> {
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
