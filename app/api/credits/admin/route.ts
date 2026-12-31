import { CAPTIONS_API_EVENT } from "@/lib/captions";
import { summarizeCaptions, type CaptionRow } from "@/lib/captions-usage";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { CREDIT_FEATURES, MIN_AD_SECONDS } from "@/lib/plans-config";
import { getPlansConfig, putPlansConfig } from "@/lib/plans-config-store";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROW_LIMIT = 50000;

type LedgerRow = { delta: number; reason: string; ref: string | null };

/**
 * GET /api/credits/admin?days=30 — credits + AI overview for the dashboard:
 * per-feature cost and use, credit flow by reason, balances outstanding,
 * and the Gemini cost summary.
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
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const db = getSupabaseAdmin();

  const [config, ledger, accounts, captions] = await Promise.all([
    getPlansConfig(),
    db
      .from("aveditor_credit_ledger")
      .select("delta, reason, ref")
      .gte("created_at", since)
      .limit(ROW_LIMIT),
    db.from("aveditor_credit_accounts").select("balance, plan_tier").limit(ROW_LIMIT),
    db
      .from("aveditor_events")
      .select("created_at, install_id, props")
      .eq("event", CAPTIONS_API_EVENT)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(20000),
  ]);
  const failed = [ledger, accounts, captions].find((r) => r.error);
  if (failed?.error) {
    return Response.json(
      { error: "query_failed", message: failed.error.message },
      { status: 500 },
    );
  }

  // Credit flow by reason (+ per feature for spends / refunds).
  const byReason = new Map<string, { count: number; credits: number }>();
  const byFeature = new Map<string, { uses: number; spent: number; refunded: number }>();
  for (const row of (ledger.data ?? []) as LedgerRow[]) {
    const r = byReason.get(row.reason) ?? { count: 0, credits: 0 };
    r.count += 1;
    r.credits += row.delta;
    byReason.set(row.reason, r);
    if (row.reason === "spend_feature" || row.reason === "refund_feature") {
      const id = row.ref ?? "unknown";
      const f = byFeature.get(id) ?? { uses: 0, spent: 0, refunded: 0 };
      if (row.reason === "spend_feature") {
        f.uses += 1;
        f.spent += -row.delta;
      } else {
        f.uses -= 1;
        f.refunded += row.delta;
      }
      byFeature.set(id, f);
    }
  }

  let outstanding = 0;
  const tiers: Record<string, { accounts: number; balance: number }> = {};
  for (const a of (accounts.data ?? []) as { balance: number; plan_tier: string }[]) {
    outstanding += a.balance;
    const t = (tiers[a.plan_tier] ??= { accounts: 0, balance: 0 });
    t.accounts += 1;
    t.balance += a.balance;
  }

  return Response.json(
    {
      days,
      since,
      features: CREDIT_FEATURES.map((f) => ({
        ...f,
        cost: config.economy.featureCosts[f.id] ?? f.defaultCost,
        adLength: f.adSeconds
          ? {
              of: f.adSeconds.of,
              seconds: config.economy.adSeconds[f.id],
              min: MIN_AD_SECONDS,
              max: f.adSeconds.max,
            }
          : null,
        adRuns: f.adRuns
          ? { perDay: config.economy.adRunsPerDay[f.id], max: f.adRuns.max }
          : null,
        ...(byFeature.get(f.id) ?? { uses: 0, spent: 0, refunded: 0 }),
      })),
      economy: {
        startingCredits: config.economy.startingCredits,
        adRewardCredits: config.economy.adRewardCredits,
        monthly: Object.fromEntries(
          config.plans.map((p) => [p.id, p.monthlyCredits]),
        ),
      },
      flow: [...byReason.entries()]
        .map(([reason, v]) => ({ reason, ...v }))
        .sort((a, b) => Math.abs(b.credits) - Math.abs(a.credits)),
      balances: { outstanding, tiers },
      truncated:
        (ledger.data?.length ?? 0) >= ROW_LIMIT ||
        (accounts.data?.length ?? 0) >= ROW_LIMIT,
      captionsApi: summarizeCaptions((captions.data ?? []) as CaptionRow[]),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** PUT { featureCosts: { auto_captions: 30, … }, adSeconds: { ai_narration:
 * 90, … }, adRunsPerDay: { all_in_one: 1 } } — saves only these. */
export async function PUT(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let body: {
    featureCosts?: Record<string, unknown>;
    adSeconds?: Record<string, unknown>;
    adRunsPerDay?: Record<string, unknown>;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const incoming = body.featureCosts ?? {};
  const incomingAd = body.adSeconds ?? {};
  const incomingRuns = body.adRunsPerDay ?? {};
  try {
    const current = await getPlansConfig();
    const featureCosts = { ...current.economy.featureCosts };
    for (const f of CREDIT_FEATURES) {
      if (!(f.id in incoming)) continue;
      const v = Number(incoming[f.id]);
      if (!Number.isFinite(v) || v < 0 || v > 100000) {
        return Response.json(
          { error: "invalid_cost", feature: f.id },
          { status: 400 },
        );
      }
      featureCosts[f.id] = Math.floor(v);
    }
    const adSeconds = { ...current.economy.adSeconds };
    for (const f of CREDIT_FEATURES) {
      if (!f.adSeconds || !(f.id in incomingAd)) continue;
      const v = Number(incomingAd[f.id]);
      if (!Number.isInteger(v) || v < MIN_AD_SECONDS || v > f.adSeconds.max) {
        return Response.json(
          { error: "invalid_ad_seconds", feature: f.id },
          { status: 400 },
        );
      }
      adSeconds[f.id] = v;
    }
    const adRunsPerDay = { ...current.economy.adRunsPerDay };
    for (const f of CREDIT_FEATURES) {
      if (!f.adRuns || !(f.id in incomingRuns)) continue;
      const v = Number(incomingRuns[f.id]);
      if (!Number.isInteger(v) || v < 0 || v > f.adRuns.max) {
        return Response.json(
          { error: "invalid_ad_runs", feature: f.id },
          { status: 400 },
        );
      }
      adRunsPerDay[f.id] = v;
    }
    const saved = await putPlansConfig({
      ...current,
      economy: { ...current.economy, featureCosts, adSeconds, adRunsPerDay },
      version: current.version + 1,
    });
    return Response.json(
      {
        featureCosts: saved.economy.featureCosts,
        adSeconds: saved.economy.adSeconds,
        adRunsPerDay: saved.economy.adRunsPerDay,
        version: saved.version,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: "save_failed", message }, { status: 500 });
  }
}
