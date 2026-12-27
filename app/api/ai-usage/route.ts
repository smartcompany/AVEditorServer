import {
  AD_PROFIT_EVENTS,
  fetchAdRevenueStarts,
  summarizeAdProfit,
} from "@/lib/ad-profit";
import {
  AI_ACTIONS,
  AI_USAGE_EVENTS,
  summarizeByUser,
  toAiUsageCall,
} from "@/lib/ai-usage";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { fetchEvents } from "@/lib/retention";
import { hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ai-usage — per-call AI usage log for the dashboard.
 *
 * Query: `days` (1–365, default 30), `action` (e.g. `auto_captions`; omitted =
 * all), `install` (one install id), `debug=0` to leave out debug builds,
 * `limit` (calls listed, 1–1000, default 200). Returns the newest calls, a
 * per-user summary over the whole range, totals per action, and ad income
 * against AI cost (`adProfit`).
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

  let usage, ads, starts;
  try {
    [usage, ads, starts] = await Promise.all([
      fetchEvents({ since, install, events: AI_USAGE_EVENTS }),
      fetchEvents({ since, install, events: AD_PROFIT_EVENTS }),
      fetchAdRevenueStarts(),
    ]);
  } catch (e) {
    return Response.json(
      { error: "query_failed", message: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }

  const allCalls = usage.rows.map(toAiUsageCall);
  // Newest first.
  const calls = allCalls
    .filter((c) => (withDebug || !c.debug) && (!action || c.action === action))
    .reverse();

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
      adProfit: summarizeAdProfit(ads.rows, allCalls, starts, action),
      truncated: usage.truncated || ads.truncated,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
