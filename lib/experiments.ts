import { MIN_PEOPLE } from "@/lib/experiment-rules";
import { fetchEvents, type EventRow } from "@/lib/retention";
import { readStoredJson, writeStoredJson } from "@/lib/stored-json";

/**
 * A/B tests: which of two screens the app shows. The app has both screens;
 * the dashboard says who sees which, so nothing here needs an app update.
 *
 * The app puts a device in A or B by its install id and the run number, and
 * logs `ab_exposure` {test, run, variant, installer} when the button is
 * tapped. A run's split cannot change while it goes on: that would move
 * people from one screen to the other.
 */

const KST = 9 * 3_600_000;
const DAY = 86_400_000;
const OBJECT_KEY = "experiments/state.json";

type Variant = { key: string; label: string };

type Experiment = {
  id: string;
  title: string;
  question: string;
  a: Variant;
  b: Variant;
  /** Shown to everyone until the dashboard says otherwise. */
  initial: string;
  picked: (row: EventRow) => boolean;
  saved: (row: EventRow) => boolean;
};

const pickedFrom = (source: string) => (row: EventRow) =>
  row.event === "media_pick_done" && row.props?.source === source;

export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: "auto_cut_intro",
    title: "자동 컷",
    question: "버튼을 누르면 무엇이 먼저 나올까?",
    a: { key: "album", label: "앨범 바로 열기" },
    b: { key: "menu", label: "자동 컷 화면 먼저 보기" },
    initial: "menu",
    picked: pickedFrom("auto_cut"),
    saved: (row) => row.event === "export_completed" && typeof row.props?.auto_cut === "string",
  },
  {
    id: "video_cut_intro",
    title: "영상 자르기",
    question: "버튼을 누르면 무엇이 먼저 나올까?",
    a: { key: "album", label: "앨범 바로 열기" },
    b: { key: "menu", label: "메뉴 화면 먼저 보기" },
    initial: "menu",
    picked: pickedFrom("cut"),
    // Stopped halfway through a split: the first files are saved.
    saved: (row) =>
      row.event === "video_cut_saved" ||
      (/^video_cut_(cancelled|failed)$/.test(row.event) && Number(row.props?.saved) > 0),
  },
  {
    id: "new_video_intro",
    title: "새 영상",
    question: "버튼을 누르면 무엇이 먼저 나올까?",
    a: { key: "album", label: "앨범 바로 열기" },
    b: { key: "empty", label: "빈 프로젝트 먼저 열기" },
    initial: "album",
    // Also logged when the first video is added in the empty project.
    picked: pickedFrom("gallery"),
    saved: (row) => row.event === "export_completed" && typeof row.props?.auto_cut !== "string",
  },
];

const EVENTS = [
  "ab_exposure",
  "first_open",
  "app_open",
  "session_start",
  "media_pick_done",
  "export_completed",
  "video_cut_saved",
  "video_cut_cancelled",
  "video_cut_failed",
] as const;

/** [fixed]: everyone sees this one; null while a run goes on. */
export type ExperimentState = {
  fixed: string | null;
  /** The run going on, else the last one; null before the first. */
  run: { number: number; share: number; startedAt: string; endedAt: string | null } | null;
};

type States = Record<string, ExperimentState>;

const initialState = (e: Experiment): ExperimentState => ({ fixed: e.initial, run: null });

/** Throws when storage cannot be read. */
export async function getStates(): Promise<States> {
  const saved = ((await readStoredJson(OBJECT_KEY)) ?? {}) as States;
  return Object.fromEntries(
    EXPERIMENTS.map((e) => {
      const state = saved[e.id];
      // A screen that is no longer one of the two counts as never set.
      const known = state && [null, e.a.key, e.b.key].includes(state.fixed);
      return [e.id, known ? state : initialState(e)];
    }),
  );
}

/** What the app gets. [share]: percent of people who see [b]. */
export function appExperiments(states: States) {
  return EXPERIMENTS.map((e) => {
    const { fixed, run } = states[e.id];
    return fixed === null && run
      ? { id: e.id, run: run.number, a: e.a.key, b: e.b.key, share: run.share }
      : { id: e.id, fixed };
  });
}

export type ExperimentAction =
  | { id: string; action: "start"; share: number }
  | { id: string; action: "fix"; variant: string };

/** The state after [action]; throws with a message for the dashboard. */
export function applyAction(state: ExperimentState, action: ExperimentAction, now: Date): ExperimentState {
  const experiment = EXPERIMENTS.find((e) => e.id === action.id);
  if (!experiment) throw new Error("없는 테스트예요. 새로고침해 주세요.");
  if (action.action === "start") {
    if (state.fixed === null) throw new Error("이미 진행 중이에요. 새로고침해 주세요.");
    const { share } = action;
    if (!Number.isInteger(share) || share < 1 || share > 99) {
      throw new Error("B를 볼 사람은 1~99%로 정해 주세요.");
    }
    return {
      fixed: null,
      run: { number: (state.run?.number ?? 0) + 1, share, startedAt: now.toISOString(), endedAt: null },
    };
  }
  if (action.action !== "fix") throw new Error("알 수 없는 요청이에요.");
  if (action.variant !== experiment.a.key && action.variant !== experiment.b.key) {
    throw new Error("없는 화면이에요. 새로고침해 주세요.");
  }
  const run = state.run && { ...state.run, endedAt: state.run.endedAt ?? now.toISOString() };
  return { fixed: action.variant, run };
}

export async function saveAction(action: ExperimentAction): Promise<void> {
  const states = await getStates();
  const current = states[action.id];
  if (!current) throw new Error("없는 테스트예요. 새로고침해 주세요.");
  await writeStoredJson(OBJECT_KEY, { ...states, [action.id]: applyAction(current, action, new Date()) });
}

/** People, not taps. [returned] is out of [returnable]: their next day is over. */
export type Counts = {
  exposed: number;
  picked: number;
  saved: number;
  returnable: number;
  returned: number;
};

export type Verdict = {
  kind: "few" | "a" | "b" | "same" | "open";
  /** The better one at picking was the clearly worse one at saving. */
  savesDisagree: boolean;
};

export type GroupResult = { a: Counts; b: Counts; verdict: Verdict };
export type ExperimentResult = { all: GroupResult; fresh: GroupResult };

/** 99%: the numbers are looked at again and again, which 95% does not allow for. */
const Z = 2.576;
/** Enough for a word of caution, not for a verdict. */
const Z_HINT = 1.645;
/** Differences below this many points are called no difference. */
const SAME_WITHIN = 0.1;

/** How sure it is that [b]'s share differs from [a]'s; above 0 = b is higher. */
function certainty(a: number, ofA: number, b: number, ofB: number): number {
  const inverse = 1 / ofA + 1 / ofB;
  const pooled = (a + b) / (ofA + ofB);
  const error = Math.sqrt(pooled * (1 - pooled) * inverse);
  if (error === 0) return 0;
  const diff = b / ofB - a / ofA;
  // Yates: half a person less, as people come in whole numbers.
  return (Math.sign(diff) * Math.max(0, Math.abs(diff) - inverse / 2)) / error;
}

export function judge(a: Counts, b: Counts): Verdict {
  const none = { savesDisagree: false };
  if (Math.min(a.exposed, b.exposed) < MIN_PEOPLE) return { kind: "few", ...none };
  const picks = certainty(a.picked, a.exposed, b.picked, b.exposed);
  if (Math.abs(picks) > Z) {
    const saves = certainty(a.saved, a.exposed, b.saved, b.exposed);
    return { kind: picks > 0 ? "b" : "a", savesDisagree: saves * Math.sign(picks) < -Z_HINT };
  }
  const pa = a.picked / a.exposed;
  const pb = b.picked / b.exposed;
  const spread = Math.sqrt((pa * (1 - pa)) / a.exposed + (pb * (1 - pb)) / b.exposed);
  return { kind: Math.abs(pb - pa) + Z * spread < SAME_WITHIN ? "same" : "open", ...none };
}

type Device = {
  variant: string;
  exposedDay: number;
  picked: boolean;
  saved: boolean;
  returned: boolean;
};

const koreanDay = (ms: number) => Math.floor((ms + KST) / DAY);

/** [rows] oldest first, from the run's start on. */
export function buildResult(
  experiment: Experiment,
  run: NonNullable<ExperimentState["run"]>,
  rows: EventRow[],
  now: number,
): ExperimentResult {
  const end = run.endedAt ? Date.parse(run.endedAt) : Infinity;
  const devices = new Map<string, Device>();
  const fresh = new Set<string>();
  for (const row of rows) {
    const at = Date.parse(row.created_at);
    const p = row.props ?? {};
    if (row.event === "first_open" && p.reinstall !== true && at <= end) fresh.add(row.install_id);
    const device = devices.get(row.install_id);
    if (!device) {
      const counts =
        row.event === "ab_exposure" &&
        p.test === experiment.id &&
        p.run === run.number &&
        (p.installer === "app_store" || p.installer === "play") &&
        at <= end;
      if (counts) {
        devices.set(row.install_id, {
          variant: String(p.variant),
          exposedDay: koreanDay(at),
          picked: false,
          saved: false,
          returned: false,
        });
      }
      continue;
    }
    if (koreanDay(at) === device.exposedDay + 1 && (row.event === "app_open" || row.event === "session_start")) {
      device.returned = true;
    }
    // Afterwards everyone sees the same screen.
    if (at > end) continue;
    if (experiment.picked(row)) device.picked = true;
    if (experiment.saved(row)) device.saved = true;
  }

  const today = koreanDay(now);
  const count = (variant: string, only?: Set<string>): Counts => {
    const group = [...devices].filter(([id, d]) => d.variant === variant && (!only || only.has(id))).map(([, d]) => d);
    const returnable = group.filter((d) => today > d.exposedDay + 1);
    return {
      exposed: group.length,
      picked: group.filter((d) => d.picked).length,
      saved: group.filter((d) => d.saved).length,
      returnable: returnable.length,
      returned: returnable.filter((d) => d.returned).length,
    };
  };
  const compare = (only?: Set<string>): GroupResult => {
    const a = count(experiment.a.key, only);
    const b = count(experiment.b.key, only);
    return { a, b, verdict: judge(a, b) };
  };
  return { all: compare(), fresh: compare(fresh) };
}

export type ExperimentView = {
  id: string;
  title: string;
  question: string;
  a: Variant;
  b: Variant;
  state: ExperimentState;
  /** Null before the first run. */
  result: ExperimentResult | null;
  /** Too many records to read them all: the numbers are too low. */
  truncated: boolean;
};

export async function getExperimentViews(): Promise<ExperimentView[]> {
  const states = await getStates();
  return Promise.all(
    EXPERIMENTS.map(async (e) => {
      const { id, title, question, a, b } = e;
      const state = states[id];
      const view = { id, title, question, a, b, state };
      if (!state.run) return { ...view, result: null, truncated: false };
      const { startedAt, endedAt } = state.run;
      const { rows, truncated } = await fetchEvents({
        since: startedAt,
        // The day after the last one counts for coming back.
        until: endedAt ? new Date(Date.parse(endedAt) + 2 * DAY).toISOString() : null,
        events: EVENTS,
      });
      return { ...view, result: buildResult(e, state.run, rows, Date.now()), truncated };
    }),
  );
}
