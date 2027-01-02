import { createHash } from "node:crypto";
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
import {
  endedLots,
  MONTHLY_GRANT,
  MOVED_GRANT,
  PLAN_EXPIRED,
  planLots,
  type LedgerEntry,
  type PlanLot,
} from "./plan-credit-lots";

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

/**
 * A device whose credits moved to a login's account keeps its row, with this
 * plus that account's id in last_credit_grant_ym: the app asks by device key,
 * and several devices can share one account. (Deleting the row made the next
 * request open a new one, which was paid the month's credits again.)
 */
const MERGED_PREFIX = "merged:";

function mergedInto(row: CreditAccount): string | null {
  const key = row.last_credit_grant_ym;
  return key?.startsWith(MERGED_PREFIX) ? key.slice(MERGED_PREFIX.length) : null;
}

/** The device's own row, not followed to the account it was merged into. */
async function findDeviceRow(deviceKey: string): Promise<CreditAccount | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .select(ACCOUNT_COLS)
    .eq("device_key", deviceKey)
    .maybeSingle();
  if (error) throw error;
  return (data as CreditAccount | null) ?? null;
}

async function findAccountById(id: string): Promise<CreditAccount | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("aveditor_credit_accounts")
    .select(ACCOUNT_COLS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as CreditAccount | null) ?? null;
}

/**
 * The device's row and every row it leads to; the last one is the account
 * it uses. At most: phone id -> the install it was linked to -> a login.
 */
async function deviceChain(deviceKey: string): Promise<CreditAccount[]> {
  const chain: CreditAccount[] = [];
  let row = await findDeviceRow(deviceKey);
  while (row && !chain.some((seen) => seen.id === row!.id)) {
    chain.push(row);
    const target = mergedInto(row);
    row = target ? await findAccountById(target) : null;
  }
  return chain;
}

/** Account the device uses: its own, or the one it was merged into. */
export async function findAccountByDevice(
  deviceKey: string,
): Promise<CreditAccount | null> {
  const row = (await deviceChain(deviceKey)).at(-1);
  if (!row) return null;
  if (!mergedInto(row)) return row;

  // The login's account was deleted: the device is on its own again.
  const { error: resetError } = await getSupabaseAdmin()
    .from("aveditor_credit_accounts")
    .update({ last_credit_grant_ym: null, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("last_credit_grant_ym", row.last_credit_grant_ym!);
  if (resetError) throw resetError;
  return { ...row, last_credit_grant_ym: null };
}

/** An id the phone itself has (Android), as the app sends it. */
const PHONE_ID = /^[0-9a-f]{32}$/;

/**
 * Installs from before the app used the phone's own id have a random key
 * that is lost with the app. This makes [phoneId] lead to the same account,
 * so a new install, which uses [phoneId] as its key, finds it again.
 * [deviceKey] must have its row already. A phone id with credits of its own
 * is left alone.
 */
export async function linkPhoneId(
  deviceKey: string,
  phoneId: string,
): Promise<void> {
  if (phoneId === deviceKey || !PHONE_ID.test(phoneId)) return;
  const row = await findDeviceRow(deviceKey);
  if (!row) return;
  const link = `${MERGED_PREFIX}${row.id}`;
  const sb = getSupabaseAdmin();
  const existing = await findDeviceRow(phoneId);
  if (!existing) {
    const { error } = await sb.from("aveditor_credit_accounts").insert({
      device_key: phoneId,
      balance: 0,
      plan_tier: "free",
      last_credit_grant_ym: link,
    });
    if (error && error.code !== UNIQUE_VIOLATION) throw error;
    return;
  }
  if (!mergedInto(existing) || existing.last_credit_grant_ym === link) return;
  if (mergedInto(row) === existing.id) return;
  const { error } = await sb
    .from("aveditor_credit_accounts")
    .update({ last_credit_grant_ym: link, updated_at: new Date().toISOString() })
    .eq("id", existing.id)
    .eq("last_credit_grant_ym", existing.last_credit_grant_ym!);
  if (error) throw error;
}

/** AI features whose first run on a phone costs nothing, as the ledger notes
 * them. Each is free once on its own. */
export type FreeRunKind = "free_captions" | "free_auto_cut" | "free_all_in_one";

/** Free runs that gave nothing before the free one counts as used (the
 * app's FirstFreeRun has the same number). */
const FREE_RUN_TRIES = 3;

/** Whether this phone had its one free run of [kind]. */
export async function freeRunUsed(
  deviceKey: string,
  kind: FreeRunKind,
): Promise<boolean> {
  let empty = 0;
  for (const row of await deviceChain(deviceKey)) {
    const { data, error } = await getSupabaseAdmin()
      .from("aveditor_credit_ledger")
      .select("ref")
      .eq("account_id", row.id)
      .eq("reason", kind);
    if (error) throw error;
    for (const { ref } of data as { ref: string | null }[]) {
      if (ref === "done") return true;
      empty++;
    }
  }
  return empty >= FREE_RUN_TRIES;
}

/** A free run was made; one that [gaveResult] uses it up at once. */
export async function recordFreeRun(
  deviceKey: string,
  kind: FreeRunKind,
  gaveResult: boolean,
): Promise<void> {
  const row =
    (await findDeviceRow(deviceKey)) ?? (await bootstrapAccount(deviceKey));
  await ledger(row.id, 0, kind, gaveResult ? "done" : "empty");
}

/** Ledger reason of a run an ad paid for, where a day has only so many. */
const AD_RUN = "ad_run";

/** Runs of [featureId] this phone paid with an ad since [since]. */
export async function countAdRuns(
  deviceKey: string,
  featureId: string,
  since: Date,
): Promise<number> {
  const counts = await Promise.all(
    (await deviceChain(deviceKey)).map(async (row) => {
      const { data, error } = await getSupabaseAdmin()
        .from("aveditor_credit_ledger")
        .select("id")
        .eq("account_id", row.id)
        .eq("reason", AD_RUN)
        .eq("ref", featureId)
        .gte("created_at", since.toISOString());
      if (error) throw error;
      return (data ?? []).length;
    }),
  );
  return counts.reduce((sum, n) => sum + n, 0);
}

export async function recordAdRun(deviceKey: string, featureId: string): Promise<void> {
  const row =
    (await findDeviceRow(deviceKey)) ?? (await bootstrapAccount(deviceKey));
  await ledger(row.id, 0, AD_RUN, featureId);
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

const LEDGER_PAGE = 1000;

/** What is left of each monthly allotment in this account. */
async function readPlanLots(accountId: string): Promise<PlanLot[]> {
  const entries: LedgerEntry[] = [];
  for (let from = 0; ; from += LEDGER_PAGE) {
    const { data, error } = await getSupabaseAdmin()
      .from("aveditor_credit_ledger")
      .select("delta, reason, ref")
      .eq("account_id", accountId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + LEDGER_PAGE - 1);
    if (error) throw error;
    entries.push(...(data as LedgerEntry[]));
    if (data.length < LEDGER_PAGE) return planLots(entries);
  }
}

/** The same id for the same removal, so the ledger takes it only once. */
function removalId(accountId: string, lot: PlanLot): string {
  const hex = createHash("sha256")
    .update(`${accountId}|${lot.ref}|${lot.removals}`)
    .digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

/**
 * Monthly credits are valid for the month they were paid for: takes away
 * what is left of months that are over. Other credits stay.
 *
 * The app asks several times at once: only the request whose ledger row is
 * accepted takes the credits.
 */
async function removeEndedCredits(
  account: CreditAccount,
): Promise<CreditAccount> {
  if (account.balance <= 0) return account;
  const ended = endedLots(await readPlanLots(account.id), account.balance);
  if (ended.length === 0) return account;
  for (const { lot, amount } of ended) {
    const { error } = await getSupabaseAdmin()
      .from("aveditor_credit_ledger")
      .insert({
        id: removalId(account.id, lot),
        account_id: account.id,
        delta: -amount,
        reason: PLAN_EXPIRED,
        ref: lot.ref,
      });
    if (error?.code === UNIQUE_VIOLATION) continue;
    if (error) throw error;
    await addToBalance(account.id, -amount);
  }
  return (await findAccountById(account.id)) ?? account;
}

/**
 * Once per paid billing month of the account's active store subscription,
 * add the plan's monthly allotment (see credit-grant-period.ts): monthly
 * plans on each renewal, annual plans every month of the year. No matching
 * active subscription → nothing, so a paid plan_tier left over after expiry
 * earns no credits. Free tier is a no-op.
 */
export async function ensureMonthlyGrant(
  stored: CreditAccount,
): Promise<CreditAccount> {
  const account = await removeEndedCredits(stored);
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
  // The subscription may have paid this month into another account (bought
  // under one login, then used with a second one).
  const paid = paidThisMonth || (await grantRecorded(key));
  return applyGrant(account, paid ? 0 : amount, key);
}

/** Whether any account was already paid for this subscription month. */
async function grantRecorded(key: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_ledger")
    .select("id")
    .eq("reason", MONTHLY_GRANT)
    .eq("ref", key)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Dashboard plan overrides have no store subscription (and so no billing
 * cycle): they keep the calendar-month allotment.
 */
export async function ensureCalendarMonthGrant(
  stored: CreditAccount,
): Promise<CreditAccount> {
  const account = await removeEndedCredits(stored);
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
    .eq("id", account.id)
    .eq("balance", account.balance);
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
    const latest = current as CreditAccount;
    // Only the balance changed: the month is still to be paid.
    return latest.last_credit_grant_ym === account.last_credit_grant_ym
      ? applyGrant(latest, amount, key)
      : latest;
  }
  if (amount > 0) await ledger(account.id, amount, MONTHLY_GRANT, key);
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
  /** Times the feature's cost to charge (one per length an ad covers). */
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
  const balance = await addToBalance(accountId, cost);
  await ledger(accountId, cost, "refund_feature", featureId);
  return balance;
}

/**
 * The one credit account of a signed-in user, with [deviceKey] pointing at
 * it. A device's own credits move into the login's account once; credits
 * that belong to another login stay with that login.
 */
export async function accountForLogin(
  deviceKey: string,
  firebaseUid: string,
): Promise<CreditAccount> {
  const sb = getSupabaseAdmin();
  const now = () => new Date().toISOString();

  // Each pass makes one guarded change and reads again, so requests running
  // at the same time (app launch sends several) can't both move the credits.
  for (let attempt = 0; attempt < 8; attempt++) {
    const chain = await deviceChain(deviceKey);
    if (chain.length === 0) {
      await bootstrapAccount(deviceKey);
      continue;
    }
    // A phone id leads to an earlier install's row: without a login on it,
    // those credits are this device's own.
    const device =
      chain.findLast((row, i) => i === 0 || !row.firebase_uid) ?? chain[0];
    const byUid = await findAccountByUid(firebaseUid);
    if (byUid?.id === device.id) return byUid;

    const target = mergedInto(device);
    if (byUid && target === byUid.id) return byUid;

    if (!byUid && (target || device.firebase_uid)) {
      // The device's credits are another login's: this one starts empty.
      const { error } = await sb.from("aveditor_credit_accounts").insert({
        device_key: `uid:${firebaseUid}`,
        firebase_uid: firebaseUid,
        balance: 0,
        plan_tier: "free",
      });
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
      continue;
    }

    if (!byUid) {
      const { data, error } = await sb
        .from("aveditor_credit_accounts")
        .update({ firebase_uid: firebaseUid, updated_at: now() })
        .eq("id", device.id)
        .is("firebase_uid", null)
        .select(ACCOUNT_COLS)
        .maybeSingle();
      if (error && error.code !== UNIQUE_VIOLATION) throw error;
      if (!data) continue;
      await ledger(device.id, 0, "link_uid", firebaseUid);
      return data as CreditAccount;
    }

    if (device.firebase_uid) {
      // Another login's account sits on this device's row: free the device
      // key and give the device a row of its own that points at this login.
      const { error } = await sb
        .from("aveditor_credit_accounts")
        .update({ device_key: `uid:${device.firebase_uid}`, updated_at: now() })
        .eq("id", device.id)
        .eq("device_key", deviceKey);
      if (error) throw error;
      const { error: insertError } = await sb
        .from("aveditor_credit_accounts")
        .insert({
          device_key: deviceKey,
          balance: 0,
          plan_tier: "free",
          last_credit_grant_ym: `${MERGED_PREFIX}${byUid.id}`,
        });
      if (insertError && insertError.code !== UNIQUE_VIOLATION) throw insertError;
      continue;
    }

    // Empty the device's row and point it at the login, only if nothing
    // changed it since it was read; whoever succeeds adds the credits.
    let query = sb
      .from("aveditor_credit_accounts")
      .update({
        balance: 0,
        plan_tier: "free",
        last_credit_grant_ym: `${MERGED_PREFIX}${byUid.id}`,
        updated_at: now(),
      })
      .eq("id", device.id)
      .eq("balance", device.balance)
      .is("firebase_uid", null);
    query =
      device.last_credit_grant_ym == null
        ? query.is("last_credit_grant_ym", null)
        : query.eq("last_credit_grant_ym", device.last_credit_grant_ym);
    const { data: moved, error } = await query.select("id").maybeSingle();
    if (error) throw error;
    if (!moved) continue;
    if (device.balance > 0) {
      await addToBalance(byUid.id, device.balance);
      // Monthly credits keep the month they are valid for.
      let rest = device.balance;
      for (const lot of (await readPlanLots(device.id)).reverse()) {
        const part = Math.min(lot.left, rest);
        if (part <= 0) break;
        await ledger(byUid.id, part, MOVED_GRANT, lot.ref);
        rest -= part;
      }
      if (rest > 0) {
        await ledger(byUid.id, rest, "migrate_from_device", deviceKey);
      }
    }
  }
  throw new Error("link_conflict");
}

/** Postgres unique_violation: another request created the row first. */
const UNIQUE_VIOLATION = "23505";

/** Adds [amount] (or takes it, below 0) from whatever the balance is by then. */
async function addToBalance(accountId: string, amount: number): Promise<number> {
  const sb = getSupabaseAdmin();
  for (let attempt = 0; attempt < 8; attempt++) {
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
        balance: Math.max(0, balance + amount),
        updated_at: new Date().toISOString(),
      })
      .eq("id", accountId)
      .eq("balance", balance)
      .select("balance")
      .maybeSingle();
    if (error) throw error;
    if (data) return (data as { balance: number }).balance;
  }
  throw new Error("balance_conflict");
}

/** After login: one account for the user, with this device's purchases. */
export async function linkFirebaseUid(
  deviceKey: string,
  firebaseUid: string,
): Promise<CreditAccount> {
  // Bought by an earlier install on this phone, still without a login.
  const own = await findAccountByDevice(deviceKey);
  const linked = await accountForLogin(deviceKey, firebaseUid);
  const { claimDeviceSubscriptions } = await import("@/lib/subscriptions");
  if (own && !own.firebase_uid && own.device_key !== deviceKey) {
    await claimDeviceSubscriptions(own.device_key, firebaseUid);
  }
  return (await claimDeviceSubscriptions(deviceKey, firebaseUid)) ?? linked;
}

export { costFor, totalCost };
