import { getSupabaseAdmin } from "@/lib/supabase";
import {
  accountForLogin,
  bootstrapAccount,
  ensureCalendarMonthGrant,
  ensureMonthlyGrant,
  findAccountByDevice,
  findAccountByUid,
  type CreditAccount,
} from "@/lib/credit-accounts";
import {
  currentAppleSubscription,
  isOlderAppleTransaction,
} from "@/lib/apple-iap";
import type { PlanTier } from "@/lib/credits";
import { verifyGoogleSubscription } from "@/lib/google-iap";
import { getPlansConfig } from "@/lib/plans-config-store";
import type { PlanConfigItem, PlansConfig } from "@/lib/plans-config";

export type StorePlatform = "ios" | "android";

export type SubscriptionStatus =
  | "active"
  | "expired"
  | "refunded"
  | "grace"
  | "billing_retry"
  | "revoked";

export type SubscriptionRow = {
  id: string;
  firebase_uid: string | null;
  device_key: string | null;
  platform: StorePlatform;
  product_id: string;
  tier: Exclude<PlanTier, "free">;
  store_identity: string;
  original_transaction_id: string | null;
  purchase_token: string | null;
  status: SubscriptionStatus;
  expires_at: string | null;
  environment: string | null;
  raw: unknown;
  last_verified_at: string;
  created_at: string;
  updated_at: string;
};

const SUB_COLS =
  "id, firebase_uid, device_key, platform, product_id, tier, store_identity, original_transaction_id, purchase_token, status, expires_at, environment, raw, last_verified_at, created_at, updated_at";

const TIER_RANK: Record<PlanTier, number> = {
  free: 0,
  plus: 1,
  pro: 2,
  studio: 3,
};

function productIdMapFromPlans(
  plans: PlanConfigItem[],
): Record<string, Exclude<PlanTier, "free">> {
  const map: Record<string, Exclude<PlanTier, "free">> = {};
  for (const plan of plans) {
    if (plan.id === "free") continue;
    const tier = plan.id as Exclude<PlanTier, "free">;
    const monthly = plan.storeProductIdMonthly?.trim();
    const annual = plan.storeProductIdAnnual?.trim();
    if (monthly) map[monthly] = tier;
    if (annual) map[annual] = tier;
  }
  return map;
}

export function tierFromProductIdInConfig(
  config: PlansConfig,
  productId: string | null | undefined,
): Exclude<PlanTier, "free"> | null {
  if (!productId) return null;
  return productIdMapFromPlans(config.plans)[productId] ?? null;
}

/** Resolve tier from dashboard-configured Product IDs. */
export async function tierFromProductId(
  productId: string | null | undefined,
): Promise<Exclude<PlanTier, "free"> | null> {
  if (!productId) return null;
  const config = await getPlansConfig();
  return tierFromProductIdInConfig(config, productId);
}

export async function allStoreProductIds(): Promise<string[]> {
  const config = await getPlansConfig();
  return Object.keys(productIdMapFromPlans(config.plans));
}

export function isSubscriptionActive(
  status: SubscriptionStatus,
  expiresAt: string | null | undefined,
  now = new Date(),
): boolean {
  if (status === "refunded" || status === "revoked" || status === "expired") {
    return false;
  }
  if (status === "active" || status === "grace" || status === "billing_retry") {
    if (!expiresAt) return status === "active";
    return new Date(expiresAt).getTime() > now.getTime();
  }
  return false;
}

export type UpsertSubscriptionInput = {
  /** Optional — set when the app user is signed in. */
  firebaseUid?: string | null;
  /** Install/device key — used when there is no app login. */
  deviceKey?: string | null;
  platform: StorePlatform;
  productId: string;
  storeIdentity: string;
  originalTransactionId?: string | null;
  purchaseToken?: string | null;
  status: SubscriptionStatus;
  expiresAt?: Date | string | null;
  environment?: string | null;
  raw?: unknown;
};

export async function upsertSubscription(
  input: UpsertSubscriptionInput,
): Promise<SubscriptionRow> {
  const tier = await tierFromProductId(input.productId);
  if (!tier) {
    throw new Error(`unknown_product:${input.productId}`);
  }
  if (!input.firebaseUid && !input.deviceKey) {
    throw new Error("owner_required");
  }

  // Preserve any existing owner fields when webhook updates omit one side.
  const existing = await findSubscriptionByStoreIdentity(
    input.platform,
    input.storeIdentity,
  );
  const firebaseUid = input.firebaseUid ?? existing?.firebase_uid ?? null;
  const deviceKey = input.deviceKey ?? existing?.device_key ?? null;

  const inputExpiresAt =
    input.expiresAt instanceof Date
      ? input.expiresAt.toISOString()
      : (input.expiresAt ?? null);
  // News of an earlier period only says who owns the subscription.
  const state =
    existing &&
    input.platform === "ios" &&
    isOlderAppleTransaction(input.raw, existing.raw)
      ? {
          product_id: existing.product_id,
          tier: existing.tier,
          status: existing.status,
          expires_at: existing.expires_at,
          environment: existing.environment,
          raw: existing.raw,
        }
      : {
          product_id: input.productId,
          tier,
          status: input.status,
          expires_at: inputExpiresAt,
          environment: input.environment ?? null,
          raw: input.raw ?? null,
        };

  const sb = getSupabaseAdmin();
  const now = new Date().toISOString();
  const { data, error } = await sb
    .from("aveditor_subscriptions")
    .upsert(
      {
        firebase_uid: firebaseUid,
        device_key: deviceKey,
        platform: input.platform,
        ...state,
        store_identity: input.storeIdentity,
        original_transaction_id: input.originalTransactionId ?? null,
        purchase_token: input.purchaseToken ?? null,
        last_verified_at: now,
        updated_at: now,
      },
      { onConflict: "platform,store_identity" },
    )
    .select(SUB_COLS)
    .single();
  if (error) throw error;
  return data as SubscriptionRow;
}

export async function listSubscriptionsForUid(
  firebaseUid: string,
): Promise<SubscriptionRow[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_subscriptions")
    .select(SUB_COLS)
    .eq("firebase_uid", firebaseUid)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as SubscriptionRow[]) ?? [];
}

export async function listSubscriptionsForDevice(
  deviceKey: string,
): Promise<SubscriptionRow[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_subscriptions")
    .select(SUB_COLS)
    .eq("device_key", deviceKey)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data as SubscriptionRow[]) ?? [];
}

export async function listSubscriptionsForOwner(opts: {
  firebaseUid?: string | null;
  deviceKey?: string | null;
}): Promise<SubscriptionRow[]> {
  const uid = opts.firebaseUid?.trim() || null;
  const deviceKey = opts.deviceKey?.trim() || null;
  if (!uid && !deviceKey) return [];

  if (uid && deviceKey) {
    const [byUid, byDevice] = await Promise.all([
      listSubscriptionsForUid(uid),
      listSubscriptionsForDevice(deviceKey),
    ]);
    const map = new Map<string, SubscriptionRow>();
    for (const row of [...byUid, ...byDevice]) map.set(row.id, row);
    return [...map.values()].sort((a, b) =>
      (b.updated_at || "").localeCompare(a.updated_at || ""),
    );
  }
  if (uid) return listSubscriptionsForUid(uid);
  return listSubscriptionsForDevice(deviceKey!);
}

export async function findSubscriptionByStoreIdentity(
  platform: StorePlatform,
  storeIdentity: string,
): Promise<SubscriptionRow | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_subscriptions")
    .select(SUB_COLS)
    .eq("platform", platform)
    .eq("store_identity", storeIdentity)
    .maybeSingle();
  if (error) throw error;
  return (data as SubscriptionRow | null) ?? null;
}

export async function findSubscriptionByOriginalTransactionId(
  originalTransactionId: string,
): Promise<SubscriptionRow | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_subscriptions")
    .select(SUB_COLS)
    .eq("original_transaction_id", originalTransactionId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as SubscriptionRow | null) ?? null;
}

export async function searchSubscriptions(opts: {
  firebaseUid?: string;
  originalTransactionId?: string;
  storeIdentity?: string;
  limit?: number;
}): Promise<SubscriptionRow[]> {
  const sb = getSupabaseAdmin();
  let q = sb.from("aveditor_subscriptions").select(SUB_COLS);
  if (opts.firebaseUid) q = q.eq("firebase_uid", opts.firebaseUid);
  if (opts.originalTransactionId) {
    q = q.eq("original_transaction_id", opts.originalTransactionId);
  }
  if (opts.storeIdentity) q = q.eq("store_identity", opts.storeIdentity);
  const { data, error } = await q
    .order("updated_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  return (data as SubscriptionRow[]) ?? [];
}

/** Highest active tier for a user, or free. */
export function bestActiveTier(
  rows: SubscriptionRow[],
  now = new Date(),
): PlanTier {
  let best: PlanTier = "free";
  for (const row of rows) {
    if (!isSubscriptionActive(row.status, row.expires_at, now)) continue;
    if (TIER_RANK[row.tier] > TIER_RANK[best]) best = row.tier;
  }
  return best;
}

/** A lapsed subscription can still come back this long (billing retry). */
const RECHECK_DAYS = 60;
/** The app asks often; the store is asked at most this often per row. */
const RECHECK_PAUSE_MS = 60_000;
const RECHECK_TIMEOUT_MS = 4_000;
const RECHECK_MAX_ROWS = 2;

/** Ended rows worth asking the store about again, latest first. */
export function rowsToRecheck(
  rows: SubscriptionRow[],
  now = new Date(),
): SubscriptionRow[] {
  const since = now.getTime() - RECHECK_DAYS * 24 * 60 * 60 * 1000;
  return rows
    .filter(
      (row) =>
        row.status !== "refunded" &&
        row.status !== "revoked" &&
        row.expires_at != null &&
        new Date(row.expires_at).getTime() > since &&
        now.getTime() - new Date(row.last_verified_at).getTime() >
          RECHECK_PAUSE_MS,
    )
    .sort((a, b) => b.expires_at!.localeCompare(a.expires_at!))
    .slice(0, RECHECK_MAX_ROWS);
}

/** Asks the store for [row] as it is now and saves the answer. */
async function recheckWithStore(row: SubscriptionRow): Promise<void> {
  const owner = { firebaseUid: row.firebase_uid, deviceKey: row.device_key };
  if (row.platform === "ios") {
    const current = await currentAppleSubscription(
      row.original_transaction_id ?? row.store_identity,
      row.environment,
    );
    if (!current) return;
    await upsertSubscription({
      ...owner,
      platform: "ios",
      productId: current.productId,
      storeIdentity: row.store_identity,
      originalTransactionId: current.originalTransactionId,
      status: current.status,
      expiresAt: current.expiresAt,
      environment: current.environment,
      raw: current.raw,
    });
    return;
  }
  const token = row.purchase_token ?? row.store_identity;
  const current = await verifyGoogleSubscription({
    productId: row.product_id,
    purchaseToken: token,
  });
  await upsertSubscription({
    ...owner,
    platform: "android",
    productId: current.productId,
    storeIdentity: row.store_identity,
    purchaseToken: token,
    originalTransactionId: current.orderId,
    status: current.status,
    expiresAt: current.expiresAt,
    environment: current.environment,
    raw: current.raw,
  });
}

/**
 * A renewal reaches the server by a store notification or the app's next
 * receipt, and either can be missing: before calling a subscriber free, ask
 * the store. True when something was asked. A store that does not answer
 * leaves the rows as they are.
 */
async function recheckLapsed(rows: SubscriptionRow[]): Promise<boolean> {
  const due = rowsToRecheck(rows);
  await Promise.all(
    due.map(async (row) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          recheckWithStore(row),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("store_timeout")),
              RECHECK_TIMEOUT_MS,
            );
          }),
        ]);
      } catch (e) {
        console.warn(
          "[subscriptions recheck]",
          row.platform,
          e instanceof Error ? e.message : e,
        );
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  return due.length > 0;
}

async function applyPlanTierToAccount(
  account: CreditAccount,
  planTier: PlanTier,
): Promise<CreditAccount> {
  if (account.plan_tier === planTier) {
    return ensureMonthlyGrant(account);
  }
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("aveditor_credit_accounts")
    .update({
      plan_tier: planTier,
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id)
    .select(
      "id, device_key, firebase_uid, balance, plan_tier, last_credit_grant_ym",
    )
    .single();
  if (error) throw error;
  return ensureMonthlyGrant(data as CreditAccount);
}

/**
 * Recompute credit account plan_tier from active subscriptions.
 * [signedIn]: [firebaseUid] is signed in on [deviceKey] right now, so the
 * device is linked to that login's account. Store notifications leave it
 * out: they name the device of the purchase, which may have changed hands,
 * and only touch the owner's account.
 */
export async function syncPlanTierForOwner(opts: {
  firebaseUid?: string | null;
  deviceKey?: string | null;
  signedIn?: boolean;
}): Promise<{ planTier: PlanTier; account: CreditAccount | null }> {
  const firebaseUid = opts.firebaseUid?.trim() || null;
  const deviceKey =
    firebaseUid && !opts.signedIn ? null : opts.deviceKey?.trim() || null;
  let rows = await listSubscriptionsForOwner({ firebaseUid, deviceKey });
  let planTier = bestActiveTier(rows);
  if (planTier === "free" && opts.signedIn && (await recheckLapsed(rows))) {
    rows = await listSubscriptionsForOwner({ firebaseUid, deviceKey });
    planTier = bestActiveTier(rows);
  }

  let account: CreditAccount | null = null;
  if (deviceKey && firebaseUid) {
    account = await accountForLogin(deviceKey, firebaseUid);
  } else if (deviceKey) {
    account = await findAccountByDevice(deviceKey);
    if (account && account.device_key !== deviceKey) {
      // Signed out: what the device knows says nothing about the plan of the
      // login it leads to.
      if (account.firebase_uid) return { planTier, account };
      // An earlier install on this phone: its purchases count too.
      planTier = bestActiveTier([
        ...rows,
        ...(await listSubscriptionsForDevice(account.device_key)),
      ]);
    }
    if (!account && planTier !== "free") {
      account = await bootstrapAccount(deviceKey);
    }
  }
  if (!account && firebaseUid) {
    account = await findAccountByUid(firebaseUid);
    if (!account && planTier !== "free") {
      const sb = getSupabaseAdmin();
      const { data, error } = await sb
        .from("aveditor_credit_accounts")
        .upsert(
          {
            device_key: `uid:${firebaseUid}`,
            firebase_uid: firebaseUid,
            balance: 0,
            plan_tier: planTier,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "firebase_uid" },
        )
        .select(
          "id, device_key, firebase_uid, balance, plan_tier, last_credit_grant_ym",
        )
        .single();
      if (error) {
        account = await findAccountByUid(firebaseUid);
        if (!account) throw error;
      } else {
        account = data as CreditAccount;
      }
    }
  }

  if (!account) {
    return { planTier, account: null };
  }

  account = await applyPlanTierToAccount(account, planTier);
  return { planTier: account.plan_tier, account };
}

export async function syncPlanTierForUid(
  firebaseUid: string,
): Promise<{ planTier: PlanTier; account: CreditAccount | null }> {
  return syncPlanTierForOwner({ firebaseUid });
}

/**
 * After app login: attaches store rows bought on this device without a login
 * and returns the user's account with plan and credits up to date.
 */
export async function claimDeviceSubscriptions(
  deviceKey: string,
  firebaseUid: string,
): Promise<CreditAccount | null> {
  const sb = getSupabaseAdmin();
  const { error } = await sb
    .from("aveditor_subscriptions")
    .update({
      firebase_uid: firebaseUid,
      updated_at: new Date().toISOString(),
    })
    .eq("device_key", deviceKey)
    .is("firebase_uid", null);
  if (error) throw error;
  const synced = await syncPlanTierForOwner({
    firebaseUid,
    deviceKey,
    signedIn: true,
  });
  return synced.account;
}

/** Support/dashboard override — does not create a store row. */
export async function overridePlanTierForUid(
  firebaseUid: string,
  planTier: PlanTier,
): Promise<CreditAccount> {
  let account = await findAccountByUid(firebaseUid);
  const sb = getSupabaseAdmin();
  if (!account) {
    const { data, error } = await sb
      .from("aveditor_credit_accounts")
      .insert({
        device_key: `uid:${firebaseUid}`,
        firebase_uid: firebaseUid,
        balance: 0,
        plan_tier: planTier,
      })
      .select(
        "id, device_key, firebase_uid, balance, plan_tier, last_credit_grant_ym",
      )
      .single();
    if (error) throw error;
    account = data as CreditAccount;
  } else {
    const { data, error } = await sb
      .from("aveditor_credit_accounts")
      .update({
        plan_tier: planTier,
        updated_at: new Date().toISOString(),
      })
      .eq("id", account.id)
      .select(
        "id, device_key, firebase_uid, balance, plan_tier, last_credit_grant_ym",
      )
      .single();
    if (error) throw error;
    account = data as CreditAccount;
  }
  return ensureCalendarMonthGrant(account);
}
