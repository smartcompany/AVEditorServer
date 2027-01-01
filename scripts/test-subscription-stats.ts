import assert from "node:assert/strict";

import { buildSubscriptionStats, type SubscriptionStatsRow } from "../lib/subscription-stats";

const row = (over: Partial<SubscriptionStatsRow>): SubscriptionStatsRow => ({
  firebase_uid: "a",
  device_key: null,
  status: "active",
  environment: "Production",
  created_at: "2026-12-25T07:37:18+00:00",
  ...over,
});

const stats = buildSubscriptionStats([
  row({}),
  // The same person again on another day, given back.
  row({ status: "revoked", created_at: "2026-12-29T05:26:57+00:00" }),
  row({ firebase_uid: null, device_key: "d", status: "expired" }),
  row({ firebase_uid: "me", environment: "Sandbox" }),
  row({ firebase_uid: "me", environment: "Sandbox", status: "revoked" }),
]);

assert.deepEqual(stats, {
  paid: 3,
  paidPeople: 2,
  refunded: 1,
  test: 2,
  daily: [
    { day: "2026-12-25", count: 2, people: 2 },
    { day: "2026-12-29", count: 1, people: 1 },
  ],
});
assert.equal(buildSubscriptionStats([]).paid, 0);
console.log("subscription stats ok");
