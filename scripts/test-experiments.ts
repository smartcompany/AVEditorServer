/** A/B test counting with made-up rows (no network): npm run test:experiments */
import assert from "node:assert/strict";
import {
  EXPERIMENTS,
  appExperiments,
  applyAction,
  buildResult,
  judge,
  type Counts,
  type ExperimentState,
} from "../lib/experiments";
import type { EventRow } from "../lib/retention";

const [autoCut, videoCut, newVideo] = EXPERIMENTS;
const row = (id: string, event: string, at: string, props = {}): EventRow => ({
  install_id: id,
  platform: "ios",
  app_version: "1",
  event,
  props,
  created_at: `${at}+09:00`,
});
const exposure = (id: string, at: string, variant: string, more = {}) =>
  row(id, "ab_exposure", at, { test: autoCut.id, run: 2, variant, installer: "app_store", ...more });

const run = {
  number: 2,
  share: 50,
  startedAt: "2027-01-01T00:00:00+09:00",
  endedAt: "2027-01-03T12:00:00+09:00",
};
const now = Date.parse("2027-01-04T12:00:00+09:00");
const rows = [
  row("new", "first_open", "2027-01-01T10:00:00"),
  row("new", "media_pick_done", "2027-01-01T10:00:30", { source: "auto_cut" }), // before exposure
  exposure("new", "2027-01-01T23:50:00", "menu"),
  exposure("new", "2027-01-01T23:51:00", "menu"),
  row("new", "app_open", "2027-01-02T00:10:00"),
  exposure("old", "2027-01-02T10:00:00", "album"),
  row("old", "media_pick_done", "2027-01-02T10:01:00", { source: "cut" }), // the other tool
  row("old", "media_pick_done", "2027-01-02T10:02:00", { source: "auto_cut" }),
  row("old", "export_completed", "2027-01-02T10:03:00", {}), // not an auto cut
  row("old", "export_completed", "2027-01-03T13:00:00", { auto_cut: "diary" }), // after the end
  exposure("again", "2027-01-02T10:00:00", "menu"),
  row("again", "first_open", "2027-01-02T11:00:00", { reinstall: true }),
  row("again", "export_completed", "2027-01-02T12:00:00", { auto_cut: "diary" }),
  exposure("today", "2027-01-03T11:00:00", "menu"),
  exposure("late", "2027-01-03T13:00:00", "album"),
  exposure("testflight", "2027-01-02T10:00:00", "album", { installer: "testflight" }),
  exposure("lastRun", "2027-01-02T10:00:00", "album", { run: 1 }),
  exposure("other", "2027-01-02T10:00:00", "album", { test: videoCut.id }),
];
const { all, fresh } = buildResult(autoCut, run, rows, now);
assert.deepEqual(all.a, { exposed: 1, picked: 1, saved: 0, returnable: 1, returned: 0 });
assert.deepEqual(all.b, { exposed: 3, picked: 0, saved: 1, returnable: 2, returned: 1 });
assert.deepEqual(fresh.a.exposed, 0);
assert.deepEqual(fresh.b, { exposed: 1, picked: 0, saved: 0, returnable: 1, returned: 1 });
assert.ok(videoCut.saved(row("x", "video_cut_cancelled", "2027-01-01T00:00:00", { saved: 1 })));
assert.ok(!videoCut.saved(row("x", "video_cut_cancelled", "2027-01-01T00:00:00", { saved: 0 })));

assert.ok(newVideo.picked(row("x", "media_pick_done", "2027-01-01T00:00:00", { source: "gallery", from: "editor" })));
assert.ok(newVideo.saved(row("x", "export_completed", "2027-01-01T00:00:00")));
assert.ok(!newVideo.saved(row("x", "export_completed", "2027-01-01T00:00:00", { auto_cut: "diary" })));

const counts = (exposed: number, picked: number, saved = 0): Counts => ({
  exposed,
  picked,
  saved,
  returnable: 0,
  returned: 0,
});
assert.equal(judge(counts(99, 5), counts(300, 200)).kind, "few");
assert.equal(judge(counts(100, 5), counts(100, 25)).kind, "b");
assert.equal(judge(counts(100, 25, 1), counts(100, 5, 3)).savesDisagree, false);
assert.equal(judge(counts(200, 50, 1), counts(200, 10, 9)).savesDisagree, true);
assert.equal(judge(counts(200, 10, 1), counts(200, 50, 9)).savesDisagree, false);
assert.equal(judge(counts(100, 5), counts(100, 12)).kind, "open");
assert.equal(judge(counts(400, 40), counts(400, 44)).kind, "same");
assert.equal(judge(counts(100, 0), counts(100, 0)).kind, "same");

// Two equal screens, looked at after every 20 people: seldom a false winner.
let falseWins = 0;
let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (let i = 0; i < 2000; i++) {
  const a = counts(0, 0);
  const b = counts(0, 0);
  for (let n = 1; n <= 400; n++) {
    for (const side of [a, b]) {
      side.exposed++;
      if (random() < 0.1) side.picked++;
    }
    if (n >= 100 && n % 20 === 0 && /^[ab]$/.test(judge(a, b).kind)) {
      falseWins++;
      break;
    }
  }
}
assert.ok(falseWins / 2000 < 0.05, `false winners: ${falseWins / 20}%`);

let state: ExperimentState = { fixed: "menu", run: null };
const at = (day: number) => new Date(Date.UTC(2027, 0, day));
const act = (action: object, day: number) =>
  (state = applyAction(state, { id: autoCut.id, ...action } as never, at(day)));
assert.throws(() => act({ action: "start", share: 0 }, 1));
act({ action: "start", share: 30 }, 1);
assert.throws(() => act({ action: "start", share: 50 }, 2));
const sent = () => appExperiments({ [autoCut.id]: state, [videoCut.id]: { fixed: "menu", run: null }, [newVideo.id]: { fixed: "album", run: null } });
assert.deepEqual(sent(), [
  { id: "auto_cut_intro", run: 1, a: "album", b: "menu", share: 30 },
  { id: "video_cut_intro", fixed: "menu" },
  { id: "new_video_intro", fixed: "album" },
]);
assert.throws(() => act({ action: "fix", variant: "example" }, 2));
act({ action: "fix", variant: "album" }, 3);
assert.deepEqual(sent()[0], { id: "auto_cut_intro", fixed: "album" });
act({ action: "fix", variant: "menu" }, 5);
assert.equal(state.run?.endedAt, at(3).toISOString());
act({ action: "start", share: 50 }, 6);
assert.equal(state.run?.number, 2);
console.log(`ok (false winners ${falseWins / 20}%)`);
