import { FUNNEL_STEPS } from "@/lib/analytics";
import { CAPTIONS_API_EVENT } from "@/lib/captions";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type TotalRow = { event: string; events: number; installs: number };
type DailyRow = { day: string; event: string; events: number; installs: number };
type TopRow = { item_id: string; premium: boolean; events: number; installs: number };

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
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const db = getSupabaseAdmin();
  let captionRows = db
    .from("aveditor_events")
    .select("created_at, install_id, props")
    .eq("event", CAPTIONS_API_EVENT)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(20000);
  if (platform) captionRows = captionRows.eq("platform", platform);
  const [totals, daily, topTransitions, topText, captions] = await Promise.all([
    db.rpc("aveditor_event_totals", { p_since: since, p_platform: platform }),
    db.rpc("aveditor_event_daily", { p_since: since, p_platform: platform }),
    db.rpc("aveditor_top_items", { p_since: since, p_event: "transition_applied", p_limit: 15 }),
    db.rpc("aveditor_top_items", { p_since: since, p_event: "text_style_applied", p_limit: 15 }),
    captionRows,
  ]);

  const failed = [totals, daily, topTransitions, topText].find((r) => r.error);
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
      funnel: FUNNEL_STEPS,
      totals: (totals.data ?? []) as TotalRow[],
      daily: (daily.data ?? []) as DailyRow[],
      topTransitions: (topTransitions.data ?? []) as TopRow[],
      topText: (topText.data ?? []) as TopRow[],
      captionsApi: summarizeCaptions(
        (captions.data ?? []) as CaptionRow[],
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

type CaptionRow = {
  created_at: string;
  install_id: string;
  props: Record<string, unknown> | null;
};

type CaptionBucket = {
  calls: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

/** Auto captions Gemini usage: totals (release builds), debug cost, daily. */
function summarizeCaptions(rows: CaptionRow[]) {
  const empty = (): CaptionBucket => ({
    calls: 0,
    seconds: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
  });
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const total = empty();
  const debug = empty();
  const installs = new Set<string>();
  const byDay = new Map<string, CaptionBucket>();
  for (const row of rows) {
    const p = row.props ?? {};
    const bucket = p.debug === true ? debug : total;
    const add = (b: CaptionBucket) => {
      b.calls += 1;
      b.seconds += num(p.seconds);
      b.inputTokens += num(p.input_tokens);
      b.outputTokens += num(p.output_tokens);
      b.costUsd += num(p.cost_usd);
    };
    add(bucket);
    if (p.debug === true) continue;
    installs.add(row.install_id);
    const day = row.created_at.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, empty());
    add(byDay.get(day)!);
  }
  return {
    ...total,
    installs: installs.size,
    debug,
    truncated: rows.length >= 20000,
    daily: [...byDay.entries()]
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .map(([day, b]) => ({ day, ...b })),
  };
}
