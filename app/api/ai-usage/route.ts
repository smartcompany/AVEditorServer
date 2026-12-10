import {
  AI_ACTIONS,
  AI_USAGE_EVENTS,
  summarizeByUser,
  toAiUsageCall,
  type AiUsageEventRow,
} from "@/lib/ai-usage";
import { EVENTS_TABLE } from "@/lib/analytics";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROW_LIMIT = 20000;

/**
 * GET /api/ai-usage — per-call AI usage log for the dashboard.
 *
 * Query: `days` (1–365, default 30), `action` (e.g. `auto_captions`; omitted =
 * all), `install` (one install id), `debug=0` to leave out debug builds,
 * `limit` (calls listed, 1–1000, default 200). Returns the newest calls, a
 * per-user summary over the whole range, and totals per action.
 */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!hasSupabaseConfig()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  const url = new URL(request.url);
  const q = url.searchParams;
  const days = Math.min(365, Math.max(1, Number(q.get("days")) || 30));
  const limit = Math.min(1000, Math.max(1, Number(q.get("limit")) || 200));
  const action = q.get("action")?.trim() || null;
  const install = q.get("install")?.trim() || null;
  const withDebug = q.get("debug") !== "0";
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  let query = getSupabaseAdmin()
    .from(EVENTS_TABLE)
    .select("created_at, install_id, platform, app_version, event, props")
    .in("event", AI_USAGE_EVENTS)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(ROW_LIMIT);
  if (install) query = query.eq("install_id", install);
  const { data, error } = await query;
  if (error) {
    return Response.json(
      { error: "query_failed", message: error.message },
      { status: 500 },
    );
  }

  const rows = (data ?? []) as AiUsageEventRow[];
  const calls = rows
    .map(toAiUsageCall)
    .filter((c) => (withDebug || !c.debug) && (!action || c.action === action));

  const totals = new Map<string, { calls: number; costUsd: number; credits: number; users: Set<string> }>();
  for (const c of calls) {
    const t = totals.get(c.action) ?? { calls: 0, costUsd: 0, credits: 0, users: new Set<string>() };
    t.calls += 1;
    t.costUsd += c.costUsd;
    t.credits += c.credits;
    t.users.add(c.installId);
    totals.set(c.action, t);
  }

  return Response.json(
    {
      days,
      since,
      actions: AI_ACTIONS,
      totals: [...totals.entries()].map(([id, t]) => ({
        action: id,
        calls: t.calls,
        costUsd: t.costUsd,
        credits: t.credits,
        users: t.users.size,
      })),
      calls: calls.slice(0, limit),
      callCount: calls.length,
      users: summarizeByUser(calls).slice(0, 500),
      truncated: rows.length >= ROW_LIMIT,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
