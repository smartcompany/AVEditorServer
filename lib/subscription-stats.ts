import type { StorePlatform, SubscriptionStatus } from "@/lib/subscriptions";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * New store subscriptions for the dashboard, from what the stores themselves
 * answered. The app's `purchase_success` event also fires for TestFlight and
 * Play license tester purchases, which cost nothing.
 */
export type SubscriptionStats = {
  /** Paid with real money. */
  paid: number;
  paidPeople: number;
  /** Paid ones the store gave back or withdrew since. */
  refunded: number;
  /** TestFlight / Play license tester purchases, in none of the above. */
  test: number;
  /** Paid ones per UTC day, like the other daily numbers. */
  daily: { day: string; count: number; people: number }[];
};

export type SubscriptionStatsRow = {
  firebase_uid: string | null;
  device_key: string | null;
  status: SubscriptionStatus;
  environment: string | null;
  created_at: string;
};

const REFUNDED: SubscriptionStatus[] = ["refunded", "revoked"];

/** Stores say "Production" for real money, "Sandbox" etc. for tests. */
const isTest = (row: SubscriptionStatsRow) =>
  row.environment !== null && row.environment !== "Production";

const people = (rows: SubscriptionStatsRow[]) =>
  new Set(rows.map((row) => row.firebase_uid ?? row.device_key)).size;

export function buildSubscriptionStats(rows: SubscriptionStatsRow[]): SubscriptionStats {
  const paid = rows.filter((row) => !isTest(row));
  const byDay = new Map<string, SubscriptionStatsRow[]>();
  for (const row of paid) {
    const day = new Date(row.created_at).toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), row]);
  }
  return {
    paid: paid.length,
    paidPeople: people(paid),
    refunded: paid.filter((row) => REFUNDED.includes(row.status)).length,
    test: rows.length - paid.length,
    daily: [...byDay].map(([day, list]) => ({ day, count: list.length, people: people(list) })),
  };
}

export async function fetchSubscriptionStats(opts: {
  since: string;
  platform: StorePlatform | null;
}): Promise<SubscriptionStats> {
  let query = getSupabaseAdmin()
    .from("aveditor_subscriptions")
    .select("firebase_uid, device_key, status, environment, created_at")
    .gte("created_at", opts.since);
  if (opts.platform) query = query.eq("platform", opts.platform);
  const { data, error } = await query;
  if (error) throw error;
  return buildSubscriptionStats((data ?? []) as SubscriptionStatsRow[]);
}
