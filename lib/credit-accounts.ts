import { getSupabaseAdmin } from "./supabase";
import {
  costFor,
  featureCost,
  monthlyCreditsFor,
  totalCost,
  type CreditItemKind,
  type PlanTier,
} from "./credits";
import { getPlansConfig } from "./plans-config-store";
import {
  calendarGrantKey,
  isCalendarGrantKey,
  subscriptionGrantKey,
} from "./credit-grant-period";

export type CreditAccount = {
  id: string;
  device_key: string;
  firebase_uid: string | null;
  balance: number;
  plan_tier: PlanTier;
  last_credit_grant_ym: string | null;
};

const ACCOUNT_COLS =
  "id, device_key, firebase_uid, balance, plan_tier, last_credit_grant_ym";

async function ledger(
  accountId: string,
  delta: number,
  reason: string,
  ref?: string,
) {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from("aveditor_credit_ledger").insert({
    account_id: accountId,
    delta,
    reason,
    ref: ref ?? null,
  });
  if (error) throw error;
}

export async function findAccountByDevice(
  deviceKey: string,
): Promise<CreditAccount | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .select(ACCOUNT_COLS)
    .eq("device_key", deviceKey)
    .maybeSingle();
  if (error) throw error;
  return (data as CreditAccount | null) ?? null;
}

export async function findAccountByUid(
  firebaseUid: string,
): Promise<CreditAccount | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .select(ACCOUNT_COLS)
    .eq("firebase_uid", firebaseUid)
    .maybeSingle();
  if (error) throw error;
  return (data as CreditAccount | null) ?? null;
}

/** Create account with starting credits, or return existing (+ monthly grant). */
export async function bootstrapAccount(
  deviceKey: string,
): Promise<CreditAccount> {
  const existing = await findAccountByDevice(deviceKey);
  if (existing) return ensureMonthlyGrant(existing);

  // Dashboard economy.startingCredits is authoritative — including 0.
  const plansConfig = await getPlansConfig();
  const starting = Math.max(
    0,
    Math.floor(plansConfig.economy.startingCredits || 0),
  );

  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .insert({
      device_key: deviceKey,
      balance: starting,
      plan_tier: "free",
    })
    .select(ACCOUNT_COLS)
    .single();
  if (error) {
    // Race: another request created it.
    const again = await findAccountByDevice(deviceKey);
    if (again) return ensureMonthlyGrant(again);
    throw error;
  }
  const account = data as CreditAccount;
  if (starting > 0) {
    await ledger(account.id, starting, "bootstrap");
  }
  return ensureMonthlyGrant(account);
}

/**
 * Once per paid billing month of the account's active store subscription,
 * add the plan's monthly allotment (see credit-grant-period.ts): monthly
 * plans on each renewal, annual plans every month of the year. No matching
 * active subscription → nothing, so a paid plan_tier left over after expiry
 * earns no credits. Free tier is a no-op.
 */
export async function ensureMonthlyGrant(
  account: CreditAccount,
): Promise<CreditAccount> {
  const plansConfig = await getPlansConfig();
  const amount = monthlyCreditsFor(account.plan_tier, plansConfig);
  if (amount <= 0) return account;

  const { listSubscriptionsForOwner, isSubscriptionActive } = await import(
    "@/lib/subscriptions"
  );
  const rows = await listSubscriptionsForOwner({
    firebaseUid: account.firebase_uid,
    deviceKey: account.device_key,
  });
  const subscription = rows.find(
    (row) =>
      row.tier === account.plan_tier &&
      isSubscriptionActive(row.status, row.expires_at),
  );
  if (!subscription) return account;

  const key = subscriptionGrantKey(subscription.id, subscription.expires_at);
  const previous = account.last_credit_grant_ym;
  if (previous === key) return account;
  // Switching from calendar-month keys: this month was already paid out.
  const paidThisMonth =
    isCalendarGrantKey(previous) && previous === calendarGrantKey();
  return applyGrant(account, paidThisMonth ? 0 : amount, key);
}

/**
 * Dashboard plan overrides have no store subscription (and so no billing
 * cycle): they keep the calendar-month allotment.
 */
export async function ensureCalendarMonthGrant(
  account: CreditAccount,
): Promise<CreditAccount> {
  const plansConfig = await getPlansConfig();
  const amount = monthlyCreditsFor(account.plan_tier, plansConfig);
  if (amount <= 0) return account;
  const key = calendarGrantKey();
  if (account.last_credit_grant_ym === key) return account;
  return applyGrant(account, amount, key);
}

/**
 * Adds [amount] and stores [key] only if the stored key is still the one
 * read, so two requests at once can't both pay the same month.
 */
async function applyGrant(
  account: CreditAccount,
  amount: number,
  key: string,
): Promise<CreditAccount> {
  const sb = getSupabaseAdmin();
  let query = sb
    .from("aveditor_credit_accounts")
    .update({
      balance: account.balance + amount,
      last_credit_grant_ym: key,
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id);
  query =
    account.last_credit_grant_ym == null
      ? query.is("last_credit_grant_ym", null)
      : query.eq("last_credit_grant_ym", account.last_credit_grant_ym);
  const { data, error } = await query.select(ACCOUNT_COLS).maybeSingle();
  if (error) throw error;
  if (!data) {
    // Another request granted first: return the row as it is now.
    const { data: current, error: readError } = await sb
      .from("aveditor_credit_accounts")
      .select(ACCOUNT_COLS)
      .eq("id", account.id)
      .single();
    if (readError) throw readError;
    return current as CreditAccount;
  }
  if (amount > 0) await ledger(account.id, amount, "monthly_grant", key);
  return data as CreditAccount;
}

export async function grantAdReward(deviceKey: string): Promise<CreditAccount> {
  const account = await bootstrapAccount(deviceKey);
  const sb = getSupabaseAdmin();

  // Light rate limit: max 1 reward per 8 seconds.
  const { data: recent } = await sb
    .from("aveditor_credit_ledger")
    .select("created_at")
    .eq("account_id", account.id)
    .eq("reason", "ad_reward")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (recent?.created_at) {
    const age = Date.now() - new Date(recent.created_at as string).getTime();
    if (age < 8000) {
      const err = new Error("ad_reward_too_soon");
      (err as Error & { status: number }).status = 429;
      throw err;
    }
  }

  const plansConfig = await getPlansConfig();
  const reward = Math.max(
    0,
    Math.floor(plansConfig.economy.adRewardCredits || 0),
  );
  if (reward <= 0) return account;
  const next = account.balance + reward;
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .update({ balance: next, updated_at: new Date().toISOString() })
    .eq("id", account.id)
    .select(ACCOUNT_COLS)
    .single();
  if (error) throw error;
  await ledger(account.id, reward, "ad_reward");
  return data as CreditAccount;
}

export async function spendCredits(
  deviceKey: string,
  items: Array<{ kind: CreditItemKind; id: string }>,
): Promise<{ account: CreditAccount; cost: number; skipped: boolean }> {
  // Paid plans still spend credits — they receive a monthly allotment instead
  // of unlimited free exports.
  const account = await bootstrapAccount(deviceKey);

  const cost = totalCost(items);
  if (cost <= 0) {
    return { account, cost: 0, skipped: true };
  }
  if (account.balance < cost) {
    const err = new Error("insufficient_credits");
    (err as Error & { status: number; need: number; balance: number }).status =
      402;
    (err as Error & { need: number }).need = cost;
    (err as Error & { balance: number }).balance = account.balance;
    throw err;
  }

  const sb = getSupabaseAdmin();
  const next = account.balance - cost;
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .update({ balance: next, updated_at: new Date().toISOString() })
    .eq("id", account.id)
    .eq("balance", account.balance) // optimistic
    .select(ACCOUNT_COLS)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const err = new Error("concurrent_update");
    (err as Error & { status: number }).status = 409;
    throw err;
  }
  const ref = items.map((i) => `${i.kind}:${i.id}`).join(",");
  await ledger(account.id, -cost, "spend_export", ref.slice(0, 500));
  return { account: data as CreditAccount, cost, skipped: false };
}

/**
 * Charges [featureId]'s dashboard cost (auto captions, …). Throws
 * insufficient_credits (402) with need/balance when short.
 */
export async function spendFeature(
  deviceKey: string,
  featureId: string,
  /** Times the feature's cost to charge (e.g. AI narration per 90 s). */
  units: number,
): Promise<{ account: CreditAccount; cost: number }> {
  const [account, plansConfig] = await Promise.all([
    bootstrapAccount(deviceKey),
    getPlansConfig(),
  ]);
  const cost = featureCost(featureId, plansConfig) * Math.max(1, Math.floor(units));
  if (cost <= 0) return { account, cost: 0 };
  if (account.balance < cost) {
    const err = new Error("insufficient_credits") as Error & {
      status: number;
      need: number;
      balance: number;
    };
    err.status = 402;
    err.need = cost;
    err.balance = account.balance;
    throw err;
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .update({
      balance: account.balance - cost,
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id)
    .eq("balance", account.balance) // optimistic
    .select(ACCOUNT_COLS)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    const err = new Error("concurrent_update") as Error & { status: number };
    err.status = 409;
    throw err;
  }
  await ledger(account.id, -cost, "spend_feature", featureId);
  return { account: data as CreditAccount, cost };
}

/** Gives back a [spendFeature] charge when the feature failed. */
export async function refundFeature(
  accountId: string,
  cost: number,
  featureId: string,
): Promise<number | null> {
  if (cost <= 0) return null;
  const sb = getSupabaseAdmin();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error: readError } = await sb
      .from("aveditor_credit_accounts")
      .select("balance")
      .eq("id", accountId)
      .single();
    if (readError) throw readError;
    const balance = (row as { balance: number }).balance;
    const { data, error } = await sb
      .from("aveditor_credit_accounts")
      .update({
        balance: balance + cost,
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId)
      .eq("balance", balance)
      .select("balance")
      .maybeSingle();
    if (error) throw error;
    if (data) {
      await ledger(accountId, cost, "refund_feature", featureId);
      return (data as { balance: number }).balance;
    }
  }
  throw new Error("refund_conflict");
}

/** Merge device account into firebase uid (sum balances, prefer richer tier). */
export async function linkFirebaseUid(
  deviceKey: string,
  firebaseUid: string,
): Promise<CreditAccount> {
  const device = await bootstrapAccount(deviceKey);
  const byUid = await findAccountByUid(firebaseUid);
  const sb = getSupabaseAdmin();
  const tierRank: Record<string, number> = {
    free: 0,
    plus: 1,
    pro: 2,
    studio: 3,
  };

  // Claim any store subscriptions bought on this device before login.
  const { claimDeviceSubscriptions } = await import("@/lib/subscriptions");
  await claimDeviceSubscriptions(deviceKey, firebaseUid);

  if (!byUid || byUid.id === device.id) {
    const { data, error } = await sb
      .from("aveditor_credit_accounts")
      .update({
        firebase_uid: firebaseUid,
        updated_at: new Date().toISOString(),
      })
      .eq("id", device.id)
      .select(ACCOUNT_COLS)
      .single();
    if (error) throw error;
    await ledger(device.id, 0, "link_uid", firebaseUid);
    return ensureMonthlyGrant(data as CreditAccount);
  }

  // Merge: keep uid row, add device balance, delete device row.
  const mergedBalance = byUid.balance + device.balance;
  const mergedTier =
    (tierRank[byUid.plan_tier] ?? 0) >= (tierRank[device.plan_tier] ?? 0)
      ? byUid.plan_tier
      : device.plan_tier;

  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .update({
      balance: mergedBalance,
      plan_tier: mergedTier,
      updated_at: new Date().toISOString(),
    })
    .eq("id", byUid.id)
    .select(ACCOUNT_COLS)
    .single();
  if (error) throw error;

  if (device.balance > 0) {
    await ledger(byUid.id, device.balance, "migrate_from_device", deviceKey);
  }
  await sb.from("aveditor_credit_accounts").delete().eq("id", device.id);
  return ensureMonthlyGrant(data as CreditAccount);
}

export { costFor, totalCost };
