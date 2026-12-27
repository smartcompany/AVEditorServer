/**
 * Ad income against AI cost, for the dashboard. The app logs what AdMob says
 * each ad earned (`ad_revenue`, always USD) with the AI feature it paid for
 * (`action`); the server logs what each AI call cost (lib/ai-usage.ts).
 *
 * Older app versions send no income, so on each platform only what happened
 * since the first income row, on that build or later, is compared.
 */
import type { AiPaidWith, AiUsageCall } from "@/lib/ai-usage";
import { EVENTS_TABLE } from "@/lib/analytics";
import type { EventRow } from "@/lib/retention";
import { getSupabaseAdmin } from "@/lib/supabase";

export const AD_REVENUE_EVENT = "ad_revenue";
export const AD_PROFIT_EVENTS = [AD_REVENUE_EVENT, "ad_shown"];

/** Ads that pay for no AI call, by placement. */
const OTHER_AD_LABELS: Record<string, string> = {
  export_premium: "영상 내보내기 광고",
  photo_save: "사진 저장 광고",
};

const AD_PLATFORMS = ["ios", "android"];

/** The income row comes a moment before or after its ad's other rows. */
const START_SLACK_MS = 60_000;

/** A narration run's token lives this long (lib/narration.ts). */
const RUN_MS = 60 * 60 * 1000;

export type AdProfitSums = {
  adsShown: number;
  /** Ads whose income is known. */
  adsPaid: number;
  adUsd: number;
  /** AI calls paid by an ad, and their cost. */
  adCalls: number;
  adCostUsd: number;
  /** AI calls given away (free run, free feature), and their cost. */
  freeCalls: number;
  freeCostUsd: number;
  /** adUsd − adCostUsd − freeCostUsd. */
  profitUsd: number;
};

export type AdProfit = {
  /** When counting began on each platform; empty: no income row yet. */
  since: { platform: string; at: string; appVersion: string | null }[];
  /** AI features only. */
  ai: AdProfitSums;
  byAction: (AdProfitSums & { action: string })[];
  /** Korean days, newest first. AI features only. */
  byDay: (AdProfitSums & { day: string })[];
  byUser: Record<string, AdProfitSums>;
  otherAds: { placement: string; label: string; adsShown: number; adsPaid: number; adUsd: number }[];
  /** Income rows left out because they were not in USD. */
  otherCurrency: number;
};

type Start = { at: number; build: number; row: { created_at: string; app_version: string | null } };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** `1.0.19+65` → 65. */
function buildOf(version: string | null): number | null {
  const build = Number(version?.split("+")[1]);
  return Number.isInteger(build) && build > 0 ? build : null;
}

/** The first income row of each platform. */
export async function fetchAdRevenueStarts(): Promise<Map<string, Start>> {
  const db = getSupabaseAdmin();
  const starts = new Map<string, Start>();
  await Promise.all(
    AD_PLATFORMS.map(async (platform) => {
      const { data, error } = await db
        .from(EVENTS_TABLE)
        .select("created_at, app_version")
        .eq("event", AD_REVENUE_EVENT)
        .eq("platform", platform)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw new Error(error.message);
      const row = data?.[0] as Start["row"] | undefined;
      const build = buildOf(row?.app_version ?? null);
      if (!row || build == null) return;
      starts.set(platform, {
        at: new Date(row.created_at).getTime() - START_SLACK_MS,
        build,
        row,
      });
    }),
  );
  return starts;
}

const emptySums = (): AdProfitSums => ({
  adsShown: 0,
  adsPaid: 0,
  adUsd: 0,
  adCalls: 0,
  adCostUsd: 0,
  freeCalls: 0,
  freeCostUsd: 0,
  profitUsd: 0,
});

/** Korean calendar day. */
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

/**
 * What a run's later calls (`run`) were really paid with: the same as the
 * call that opened the run. [calls] oldest first.
 */
function runPayments(calls: AiUsageCall[]): Map<AiUsageCall, AiPaidWith> {
  const opened = new Map<string, { at: number; paid: AiPaidWith }>();
  const paid = new Map<AiUsageCall, AiPaidWith>();
  for (const c of calls) {
    const key = `${c.installId}|${c.action}`;
    const at = new Date(c.at).getTime();
    if (c.paid !== "run") {
      opened.set(key, { at, paid: c.paid });
      paid.set(c, c.paid);
      continue;
    }
    const first = opened.get(key);
    paid.set(c, first && at - first.at <= RUN_MS ? first.paid : "run");
  }
  return paid;
}

/** [ads]: AD_PROFIT_EVENTS rows; [calls]: AI calls, oldest first. */
export function summarizeAdProfit(
  ads: EventRow[],
  calls: AiUsageCall[],
  starts: Map<string, Start>,
  action: string | null,
): AdProfit {
  const counted = (platform: string | null, version: string | null, at: string) => {
    const start = platform ? starts.get(platform) : undefined;
    const build = buildOf(version);
    if (!start || build == null) return false;
    return build >= start.build && new Date(at).getTime() >= start.at;
  };

  const ai = emptySums();
  const byAction = new Map<string, AdProfitSums>();
  const byDay = new Map<string, AdProfitSums>();
  const byUser = new Map<string, AdProfitSums>();
  const others = new Map<string, AdProfit["otherAds"][number]>();
  let otherCurrency = 0;

  const slot = (map: Map<string, AdProfitSums>, key: string) => {
    const found = map.get(key);
    if (found) return found;
    const made = emptySums();
    map.set(key, made);
    return made;
  };
  const add = (id: string, at: string, install: string, change: (s: AdProfitSums) => void) => {
    for (const s of [ai, slot(byAction, id), slot(byDay, dayOf(at)), slot(byUser, install)]) {
      change(s);
      s.profitUsd = s.adUsd - s.adCostUsd - s.freeCostUsd;
    }
  };

  for (const row of ads) {
    if (!counted(row.platform, row.app_version, row.created_at)) continue;
    const p = row.props ?? {};
    const isIncome = row.event === AD_REVENUE_EVENT;
    if (isIncome && p.currency !== "USD") {
      otherCurrency += 1;
      continue;
    }
    const usd = isIncome ? num(p.value) : 0;
    const count = (s: { adsShown: number; adsPaid: number; adUsd: number }) => {
      if (isIncome) s.adsPaid += 1;
      else s.adsShown += 1;
      s.adUsd += usd;
    };
    const id = str(p.action);
    if (id) {
      if (!action || id === action) add(id, row.created_at, row.install_id, count);
      continue;
    }
    if (action) continue;
    const placement = str(p.placement) ?? "unknown";
    const other = others.get(placement) ?? {
      placement,
      label: OTHER_AD_LABELS[placement] ?? placement,
      adsShown: 0,
      adsPaid: 0,
      adUsd: 0,
    };
    count(other);
    others.set(placement, other);
  }

  for (const [c, paid] of runPayments(calls)) {
    // Debug builds send no ad rows.
    if (c.debug || (action && c.action !== action)) continue;
    if (!counted(c.platform, c.appVersion, c.at)) continue;
    if (paid === "ad") {
      add(c.action, c.at, c.installId, (s) => {
        s.adCalls += 1;
        s.adCostUsd += c.costUsd;
      });
    } else if (paid === "pass" || paid === "free") {
      add(c.action, c.at, c.installId, (s) => {
        s.freeCalls += 1;
        s.freeCostUsd += c.costUsd;
      });
    }
  }

  return {
    since: [...starts].map(([platform, s]) => ({
      platform,
      at: s.row.created_at,
      appVersion: s.row.app_version,
    })),
    ai,
    byAction: [...byAction].map(([id, s]) => ({ action: id, ...s })),
    byDay: [...byDay]
      .map(([day, s]) => ({ day, ...s }))
      .sort((a, b) => b.day.localeCompare(a.day)),
    byUser: Object.fromEntries(byUser),
    otherAds: [...others.values()],
    otherCurrency,
  };
}
