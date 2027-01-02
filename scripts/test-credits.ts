/**
 * Credit account and purchase-check tests against an in-memory database
 * (no network, no Supabase): npm run test:credits
 */
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";

process.env.SUPABASE_URL = "http://memory.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
process.env.APPLE_IAP_BUNDLE_ID = "com.example.app";

type Row = Record<string, unknown>;
let db: Record<string, Row[]> = {};
let nextId = 0;
const UNIQUE: Record<string, string[][]> = {
  aveditor_credit_accounts: [["device_key"], ["firebase_uid"]],
  aveditor_subscriptions: [["platform", "store_identity"]],
  aveditor_credit_ledger: [["id"]],
};

/** The part of PostgREST the credit code uses. */
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  await new Promise((r) => setTimeout(r, Math.random() * 3)); // interleave
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (!url.pathname.startsWith("/rest/v1/")) {
    return new Response(JSON.stringify({ message: "not found" }), { status: 400 });
  }
  const name = url.pathname.slice("/rest/v1/".length);
  const table = (db[name] ??= []);
  const headers = new Headers(init?.headers);
  const method = init?.method ?? "GET";
  const reserved = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
  const match = (row: Row) =>
    [...url.searchParams].every(([k, v]) => {
      if (reserved.has(k)) return true;
      if (v === "is.null") return row[k] == null;
      if (v.startsWith("gte.")) return String(row[k]) >= v.slice(4);
      assert.ok(v.startsWith("eq."), `filter ${k}=${v}`);
      return row[k] != null && String(row[k]) === v.slice(3);
    });
  const clash = (row: Row) =>
    (UNIQUE[name] ?? []).some((cols) =>
      table.some((r) => r !== row && cols.every((c) => row[c] != null && r[c] === row[c])),
    );
  const conflict = () =>
    new Response(JSON.stringify({ code: "23505", message: "duplicate" }), { status: 409 });

  let out: Row[];
  if (method === "GET") {
    out = table.filter(match);
  } else if (method === "PATCH") {
    out = table.filter(match);
    for (const row of out) {
      const before = { ...row };
      Object.assign(row, JSON.parse(String(init!.body)));
      if (clash(row)) {
        Object.assign(row, before);
        return conflict();
      }
    }
  } else if (method === "DELETE") {
    out = table.filter(match);
    db[name] = table.filter((r) => !out.includes(r));
  } else {
    const body = JSON.parse(String(init!.body)) as Row;
    const cols = url.searchParams.get("on_conflict")?.split(",");
    const old = cols && table.find((r) => cols.every((c) => r[c] === body[c]));
    const row = old ?? {
      id: `id${++nextId}`,
      firebase_uid: null,
      last_credit_grant_ym: null,
      created_at: new Date().toISOString(),
    };
    Object.assign(row, body);
    if (clash(row)) return conflict();
    if (!old) table.push(row);
    out = [row];
  }
  const limit = url.searchParams.get("limit");
  const offset = Number(url.searchParams.get("offset") ?? 0);
  if (limit) out = out.slice(offset, offset + Number(limit));
  const single = headers.get("accept")?.includes("vnd.pgrst.object");
  if (single && out.length !== 1) {
    return new Response(
      JSON.stringify({ code: "PGRST116", details: `Results contain ${out.length} rows` }),
      { status: 406 },
    );
  }
  return new Response(JSON.stringify(single ? out[0] : out), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}) as typeof fetch;

async function main() {
  const accounts = await import("../lib/credit-accounts");
  const subs = await import("../lib/subscriptions");
  const apple = await import("../lib/apple-iap");
  const { defaultPlansConfig } = await import("../lib/plans-config");
  const plus = defaultPlansConfig().plans.find((p) => p.id === "plus")!;
  const monthly = plus.monthlyCredits;
  const DAY = 86_400_000;
  const PHONE = "0123456789abcdef0123456789abcdef";

  const buy = (uid: string, device: string, expires = Date.now() + 20 * DAY) =>
    subs.upsertSubscription({
      firebaseUid: uid,
      deviceKey: device,
      platform: "ios",
      productId: plus.storeProductIdMonthly,
      storeIdentity: "tx1",
      originalTransactionId: "tx1",
      status: "active",
      expiresAt: new Date(expires),
    });
  const signedIn = (uid: string, device: string) =>
    subs.syncPlanTierForOwner({ firebaseUid: uid, deviceKey: device, signedIn: true });
  /** What the app sends when it starts, all at once. */
  const launch = async (uid: string, device: string) => {
    await Promise.all([
      accounts.bootstrapAccount(device),
      accounts.linkFirebaseUid(device, uid),
      signedIn(uid, device),
    ]);
    return accounts.bootstrapAccount(device);
  };
  /** Runs [body] with the clock standing at [time]. */
  const at = async (time: number, body: () => Promise<void>) => {
    const RealDate = Date;
    globalThis.Date = class extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [time]) as [number]));
      }
      static now() {
        return time;
      }
    } as DateConstructor;
    try {
      await body();
    } finally {
      globalThis.Date = RealDate;
    }
  };
  const total = () =>
    (db.aveditor_credit_accounts ?? []).reduce((n, r) => n + Number(r.balance), 0);

  const tests: Record<string, () => Promise<void>> = {
    async "a new subscriber gets the month's credits once"() {
      await accounts.bootstrapAccount("phone");
      await accounts.linkFirebaseUid("phone", "A");
      const before = total();
      await buy("A", "phone");
      const synced = await signedIn("A", "phone");
      assert.equal(synced.planTier, "plus");
      assert.equal(synced.account!.balance, before + monthly);
      for (let i = 0; i < 3; i++) await launch("A", "phone");
      assert.equal((await accounts.bootstrapAccount("phone")).balance, before + monthly);
    },
    async "a second phone shares the balance; launches add nothing"() {
      await accounts.linkFirebaseUid("old", "A");
      await buy("A", "old");
      await signedIn("A", "old");
      await accounts.bootstrapAccount("new");
      const sum = total();
      for (let i = 0; i < 4; i++) {
        await launch("A", "new");
        await launch("A", "old");
      }
      assert.equal(total(), sum);
      assert.equal((await accounts.bootstrapAccount("new")).balance, sum);
      assert.equal((await accounts.bootstrapAccount("old")).balance, sum);
      const { account, cost } = await accounts.spendFeature("new", "auto_captions", 1);
      assert.ok(cost > 0);
      assert.equal(account.balance, sum - cost);
      assert.equal((await accounts.bootstrapAccount("old")).balance, sum - cost);
      assert.equal(await accounts.refundFeature(account.id, cost, "auto_captions"), sum);
    },
    async "launches at the same time move the credits once"() {
      await accounts.linkFirebaseUid("old", "A");
      await buy("A", "old");
      await signedIn("A", "old");
      await accounts.bootstrapAccount("new");
      const sum = total();
      await Promise.all(Array.from({ length: 5 }, () => launch("A", "new")));
      assert.equal(total(), sum);
    },
    async "a renewal pays again, once, and the old month's rest is gone"() {
      await accounts.linkFirebaseUid("old", "A");
      const ends = Date.now() + DAY;
      await buy("A", "old", ends);
      await signedIn("A", "old");
      await launch("A", "new");
      const other = total() - monthly;
      await accounts.spendFeature("new", "auto_captions", 1);
      await at(ends + 1000, async () => {
        await buy("A", "old", ends + 30 * DAY);
        // Store notification: names the owner, nobody signed in.
        await subs.syncPlanTierForOwner({ firebaseUid: "A", deviceKey: "old" });
        await launch("A", "new");
        await launch("A", "old");
        assert.equal(total(), other + monthly);
      });
    },
    async "launches at the same time after a renewal lose nothing"() {
      await accounts.linkFirebaseUid("old", "A");
      const other = total();
      const ends = Date.now() + DAY;
      await buy("A", "old", ends);
      await signedIn("A", "old");
      await at(ends + 1000, async () => {
        await buy("A", "old", ends + 30 * DAY);
        await Promise.all(Array.from({ length: 6 }, () => launch("A", "old")));
        assert.equal(total(), other + monthly);
      });
    },
    async "an annual plan's credits are valid a month each"() {
      await accounts.linkFirebaseUid("phone", "A");
      const other = total();
      const start = Date.now();
      await buy("A", "phone", start + 365 * DAY);
      await signedIn("A", "phone");
      for (const days of [40, 80, 200]) {
        await at(start + days * DAY, async () => {
          assert.equal((await launch("A", "phone")).balance, other + monthly);
        });
      }
    },
    async "credits that are not the plan's stay, and are spent last"() {
      await accounts.linkFirebaseUid("phone", "A");
      const ends = Date.now() + DAY;
      await buy("A", "phone", ends);
      const { account } = await signedIn("A", "phone");
      const own = 70;
      account!.balance += own;
      db.aveditor_credit_accounts!.find((r) => r.id === account!.id)!.balance = account!.balance;
      db.aveditor_credit_ledger!.push({
        id: "own", account_id: account!.id, delta: own, reason: "ad_reward",
        ref: null, created_at: new Date().toISOString(),
      });
      const before = account!.balance - monthly;
      const { cost } = await accounts.spendFeature("phone", "auto_captions", 1);
      await accounts.refundFeature(account!.id, cost, "auto_captions");
      await accounts.spendFeature("phone", "auto_captions", 1);
      await at(ends + 1000, async () => {
        assert.equal((await accounts.bootstrapAccount("phone")).balance, before);
      });
    },
    async "credits moved into a login still end with their month"() {
      await accounts.linkFirebaseUid("other", "A");
      await accounts.bootstrapAccount("phone");
      const other = total();
      const ends = Date.now() + DAY;
      await subs.upsertSubscription({
        deviceKey: "phone",
        platform: "android",
        productId: plus.storeProductIdMonthly,
        storeIdentity: "tx3",
        status: "active",
        expiresAt: new Date(ends),
      });
      await subs.syncPlanTierForOwner({ deviceKey: "phone" });
      await launch("A", "phone");
      assert.equal(total(), other + monthly);
      await at(ends + 1000, async () => {
        assert.equal((await launch("A", "phone")).balance, other);
      });
    },
    async "another login on the phone leaves the first one's credits alone"() {
      await accounts.linkFirebaseUid("phone", "A");
      await buy("A", "phone");
      const a = (await signedIn("A", "phone")).account!.balance;
      const b = await accounts.linkFirebaseUid("phone", "B");
      assert.equal(b.balance, 0);
      assert.equal((await accounts.findAccountByUid("A"))!.balance, a);
      assert.equal((await launch("A", "phone")).balance, a);
      assert.equal(total(), a);
    },
    async "credits last to the end of the paid month, then go"() {
      await accounts.linkFirebaseUid("phone", "A");
      const other = total();
      const ends = Date.now() + 20 * DAY;
      await buy("A", "phone", ends);
      const had = (await signedIn("A", "phone")).account!.balance;
      await at(ends - 1000, async () => {
        assert.equal((await launch("A", "phone")).balance, had);
      });
      await at(ends + 1000, async () => {
        const after = await signedIn("A", "phone");
        assert.equal(after.planTier, "free");
        assert.equal(after.account!.balance, other);
      });
    },
    async "a deleted login frees its other devices"() {
      await accounts.linkFirebaseUid("old", "A");
      await launch("A", "new");
      db.aveditor_credit_accounts = db.aveditor_credit_accounts!.filter(
        (r) => r.firebase_uid !== "A",
      );
      const alone = await accounts.bootstrapAccount("new");
      assert.equal(alone.device_key, "new");
      await accounts.linkFirebaseUid("new", "B");
      assert.equal((await accounts.findAccountByUid("B"))!.id, alone.id);
    },
    async "a phone id finds an older install's credits after a reinstall"() {
      const old = await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      const sum = total();
      const again = await accounts.bootstrapAccount(PHONE);
      assert.equal(again.id, old.id);
      assert.equal(total(), sum);
      // Not signed in before: the login takes over those credits.
      const linked = await accounts.linkFirebaseUid(PHONE, "A");
      assert.equal(linked.id, old.id);
      await launch("A", PHONE);
      assert.equal(total(), sum);
    },
    async "reinstall and login into an account that exists"() {
      await accounts.linkFirebaseUid("other", "A");
      await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      const sum = total();
      for (let i = 0; i < 3; i++) await launch("A", PHONE);
      const uid = (await accounts.findAccountByUid("A"))!;
      assert.equal(uid.balance, sum);
      assert.equal((await accounts.bootstrapAccount(PHONE)).id, uid.id);
      assert.equal((await accounts.bootstrapAccount("random-old")).id, uid.id);
      assert.equal(total(), sum);
    },
    async "linked before login: follows the login; signed out keeps its plan"() {
      await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      await accounts.linkFirebaseUid("random-old", "A");
      await buy("A", "random-old");
      await signedIn("A", "random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      const sum = total();
      await subs.syncPlanTierForOwner({ deviceKey: PHONE });
      const uid = (await accounts.findAccountByUid("A"))!;
      assert.equal(uid.plan_tier, "plus");
      assert.equal((await launch("A", PHONE)).id, uid.id);
      assert.equal(total(), sum);
      // Someone else signs in on the reinstalled app.
      assert.equal((await accounts.linkFirebaseUid(PHONE, "B")).balance, 0);
      assert.equal((await accounts.findAccountByUid("A"))!.balance, sum);
    },
    async "a purchase without a login survives the reinstall"() {
      await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      await subs.upsertSubscription({
        deviceKey: "random-old",
        platform: "android",
        productId: plus.storeProductIdMonthly,
        storeIdentity: "tx2",
        status: "active",
        expiresAt: new Date(Date.now() + 20 * DAY),
      });
      const synced = await subs.syncPlanTierForOwner({ deviceKey: PHONE });
      assert.equal(synced.planTier, "plus");
      const sum = total();
      const linked = await accounts.linkFirebaseUid(PHONE, "A");
      assert.equal(linked.plan_tier, "plus");
      assert.equal(total(), sum);
    },
    async "a phone id with its own credits is left alone; bad ids too"() {
      const own = await accounts.bootstrapAccount(PHONE);
      await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      assert.equal((await accounts.bootstrapAccount(PHONE)).id, own.id);
      await accounts.linkPhoneId("random-old", "uid:A");
      assert.equal(db.aveditor_credit_accounts!.length, 2);
    },
    async "free captions once per phone, also after a reinstall"() {
      await accounts.bootstrapAccount("random-old");
      await accounts.linkPhoneId("random-old", PHONE);
      const before = total();
      assert.equal(await accounts.freeRunUsed("random-old", "free_captions"), false);
      await accounts.recordFreeRun("random-old", "free_captions", false);
      await accounts.recordFreeRun("random-old", "free_captions", false);
      assert.equal(await accounts.freeRunUsed(PHONE, "free_captions"), false);
      await accounts.recordFreeRun("random-old", "free_captions", true);
      assert.equal(await accounts.freeRunUsed(PHONE, "free_captions"), true);
      for (let i = 0; i < 3; i++) await accounts.recordFreeRun("music", "free_captions", false);
      assert.equal(await accounts.freeRunUsed("music", "free_captions"), true);
      assert.equal(await accounts.freeRunUsed("nobody", "free_captions"), false);
      // The free AI auto cut is a run of its own.
      assert.equal(await accounts.freeRunUsed("music", "free_auto_cut"), false);
      await accounts.recordFreeRun("music", "free_auto_cut", true);
      assert.equal(await accounts.freeRunUsed("music", "free_auto_cut"), true);
      await accounts.linkFirebaseUid(PHONE, "A");
      assert.equal(await accounts.freeRunUsed(PHONE, "free_captions"), true);
      assert.ok(total() >= before);
    },
    async "an ad pays for so many runs a day, by the phone's clock"() {
      const { adRunsOf, dayStart, noteAdRun, readUtcOffset, refuseUsedAdRun } =
        await import("../lib/ad-runs");
      const KST = 540;
      assert.equal(
        dayStart(KST, Date.parse("2026-12-31T14:59:00Z")).toISOString(),
        "2026-12-30T15:00:00.000Z",
      );
      assert.equal(
        dayStart(KST, Date.parse("2026-12-31T15:00:00Z")).toISOString(),
        "2026-12-31T15:00:00.000Z",
      );
      assert.equal(
        dayStart(-300, Date.parse("2026-12-31T04:00:00Z")).toISOString(),
        "2026-12-30T05:00:00.000Z",
      );
      assert.deepEqual(
        [null, "", "x", "900", "540", 0].map(readUtcOffset),
        [null, null, null, null, 540, 0],
      );

      const run = (pay: string, install = "random-old", offset: string | null = "540") =>
        new Request("http://x.test", {
          headers: {
            "x-pay": pay,
            "x-install-id": install,
            ...(offset === null ? {} : { "x-utc-offset": offset }),
          },
        });
      const config = defaultPlansConfig();
      assert.deepEqual(await adRunsOf("random-old", config, KST), {
        all_in_one: { perDay: 1, left: 1 },
      });
      assert.equal(await refuseUsedAdRun(run("ad"), "all_in_one"), null);
      assert.equal((await refuseUsedAdRun(run("ad", "random-old", null), "all_in_one"))!.status, 400);
      await noteAdRun(run("credits"), "all_in_one");
      assert.equal(await refuseUsedAdRun(run("ad"), "all_in_one"), null);
      await noteAdRun(run("ad"), "all_in_one");
      const refused = (await refuseUsedAdRun(run("ad"), "all_in_one"))!;
      assert.equal(refused.status, 402);
      assert.deepEqual(await refused.json(), { error: "ad_used_today" });
      // Only the ad is used up, and only for this phone.
      assert.equal(await refuseUsedAdRun(run("credits"), "all_in_one"), null);
      assert.equal(await refuseUsedAdRun(run("ad", "somebody-else"), "all_in_one"), null);
      // A new install of the same phone finds it.
      await accounts.linkPhoneId("random-old", PHONE);
      assert.equal((await refuseUsedAdRun(run("ad", PHONE), "all_in_one"))!.status, 402);
      // Tomorrow it is there again.
      for (const row of db.aveditor_credit_ledger) {
        row.created_at = new Date(dayStart(KST).getTime() - 1000).toISOString();
      }
      assert.equal(await refuseUsedAdRun(run("ad"), "all_in_one"), null);
      // The dashboard can turn it off.
      config.economy.adRunsPerDay.all_in_one = 0;
      assert.equal((await adRunsOf("random-old", config, KST)).all_in_one.left, 0);
    },
    async "a purchase signed with a home-made key is refused"() {
      const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
      const forge = (header: unknown) => {
        const body = `${enc(header)}.${enc({
          bundleId: "com.example.app",
          productId: plus.storeProductIdMonthly,
          originalTransactionId: "fake",
          expiresDate: Date.now() + DAY,
        })}`;
        const sig = sign("sha256", Buffer.from(body), {
          key: privateKey,
          dsaEncoding: "ieee-p1363",
        });
        return `${body}.${sig.toString("base64url")}`;
      };
      assert.throws(() => apple.verifyAppleSignedTransaction(forge({ alg: "ES256" })), /x5c/);
      assert.throws(
        () => apple.verifyAppleSignedTransaction(forge({ alg: "ES256", x5c: ["AAAA"] })),
        /chain_length/,
      );
      assert.throws(() => apple.verifyAppleSignedTransaction(forge({ alg: "none" })), /alg/);
    },
  };

  let failed = 0;
  for (const [name, run] of Object.entries(tests)) {
    db = {};
    try {
      await run();
      console.log(`ok   ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL ${name}\n`, e);
    }
  }
  if (failed) process.exit(1);
}

void main();
