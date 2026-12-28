/**
 * What the whole picture does on a beat of a hand-made auto cut. The app has
 * no movements of its own: it gets [BEAT_MOTIONS] with the themes and draws
 * them, so a changed or new one here needs no app update.
 */

/** Names one of [BEAT_HIT_KINDS]. */
export type BeatHitKind = string;

/** One hit, at a moment of the finished video. */
export type BeatHit = { atMs: number; kind: BeatHitKind; /** 1 = normal. */ strength: number };

/** Shift to the right and down in frame widths and heights; white 0–1. */
export type BeatPose = { scale: number; dx: number; dy: number; white: number };

const STILL: BeatPose = { scale: 1, dx: 0, dy: 0, white: 0 };

type Kind = {
  kind: BeatHitKind;
  /** For the dashboard. */
  name: string;
  sign: string;
  color: string;
  ms: number;
  /**
   * The picture [t] seconds after the hit, with 1 → 0 of it [left]. A shift
   * needs twice as much extra scale, or an edge would show (the app stops it).
   */
  pose: (t: number, left: number) => Partial<BeatPose>;
};

const wave = (hz: number, t: number, phase = 0) => Math.sin(2 * Math.PI * hz * t + phase);

/** Keys 1, 2, 3 … on the dashboard, in this order. */
export const BEAT_HIT_KINDS: Kind[] = [
  {
    kind: "zoom",
    name: "확대",
    sign: "⤢",
    color: "#4cc9f0",
    ms: 380,
    pose: (t, left) => ({ scale: 1 + 0.14 * Math.min(1, t / 0.05) * left ** 2 }),
  },
  {
    kind: "flash",
    name: "번쩍임",
    sign: "⚡",
    color: "#fff3b0",
    ms: 300,
    pose: (_, left) => ({ white: 0.8 * left ** 2 }),
  },
  {
    kind: "shake",
    name: "흔들림",
    sign: "≈",
    color: "#ff9f6b",
    ms: 420,
    pose: (t, left) => ({
      scale: 1 + 0.06 * left,
      dx: 0.022 * left * wave(11, t),
      dy: 0.016 * left * wave(13, t, 1.3),
    }),
  },
];

/** Raise with every change to a movement: phones keep theirs otherwise. */
export const BEAT_MOTIONS_VERSION = 1;

/** `[ms, scale, dx, dy, white]` at strength 1; straight lines in between. */
export type BeatMotion = { kind: BeatHitKind; frames: number[][] };

const FRAME_MS = 10;

/** The movements as the app gets them. */
export const BEAT_MOTIONS: BeatMotion[] = BEAT_HIT_KINDS.map(({ kind, ms, pose }) => {
  const at = (time: number) => {
    const { scale, dx, dy, white } = { ...STILL, ...pose(time / 1000, 1 - time / ms) };
    return [time, ...[scale, dx, dy, white].map((value) => Number(value.toFixed(5)))];
  };
  const steps = Math.ceil(ms / FRAME_MS);
  return { kind, frames: Array.from({ length: steps + 1 }, (_, i) => at(Math.min(ms, i * FRAME_MS))) };
});

export const BEAT_HIT_STRENGTHS = [
  { strength: 0.6, name: "약하게" },
  { strength: 1, name: "보통" },
  { strength: 1.5, name: "강하게" },
] as const;

/** The app drops stronger ones. */
const STRONGEST = 2;
/** More than three flashes a second can harm people with epilepsy. */
export const FLASH_GAP_MS = 340;

/** What [hits] together do at [atMs], as in the app (client: beat_hit.dart). */
export function beatPose(hits: BeatHit[], atMs: number): BeatPose {
  const pose = { ...STILL };
  for (const { atMs: start, kind, strength } of hits) {
    const frames = BEAT_MOTIONS.find((motion) => motion.kind === kind)?.frames;
    const since = atMs - start;
    const next = frames?.findIndex(([ms]) => ms > since) ?? -1;
    if (!frames || next < 1) continue;
    const [from, to] = [frames[next - 1], frames[next]];
    const share = (since - from[0]) / (to[0] - from[0]);
    const [, scale, dx, dy, white] = from.map((value, i) => value + (to[i] - value) * share);
    pose.scale *= 1 + (scale - 1) * strength;
    pose.dx += dx * strength;
    pose.dy += dy * strength;
    pose.white = Math.max(pose.white, Math.min(1, white * strength));
  }
  const spare = (pose.scale - 1) / 2;
  const within = (value: number) => Math.min(spare, Math.max(-spare, value));
  return { ...pose, dx: within(pose.dx), dy: within(pose.dy) };
}

/** First problem with [hits] in a video of [length] ms, for the dashboard. */
export function beatHitProblem(hits: BeatHit[], length: number): string | null {
  const sound = (hit: BeatHit) =>
    hit.atMs >= 0 &&
    hit.atMs < length &&
    hit.strength > 0 &&
    hit.strength <= STRONGEST &&
    BEAT_HIT_KINDS.some(({ kind }) => kind === hit.kind);
  if (!Array.isArray(hits) || !hits.every(sound)) return "타임라인의 박자 효과를 다시 확인해 주세요.";
  const flashes = hits.filter(({ kind }) => kind === "flash").map(({ atMs }) => atMs);
  flashes.sort((a, b) => a - b);
  const close = flashes.find((at, i) => i > 0 && at - flashes[i - 1] < FLASH_GAP_MS);
  return close === undefined
    ? null
    : `${(close / 1000).toFixed(1)}초의 번쩍임이 앞의 것과 너무 붙어 있어요. 너무 빠른 번쩍임은 눈에 위험할 수 있어요.`;
}
