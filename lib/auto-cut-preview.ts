/**
 * The app's auto cut, for the dashboard preview: where the cuts fall, on which
 * beat, and which transition joins them. Mirrors auto_cut_plan.dart,
 * auto_cut_service.dart and beat_grid.dart in the client, minus picking the
 * best-looking parts (the preview does not look at the pictures).
 */

import type { AutoCutThemeItem, AutoCutTimeline } from "@/lib/auto-cut-themes";

/** Steady pulse of a track, in seconds. */
export type Beats = { first: number; period: number };

export type PreviewClip = {
  /** Place on the finished video, in seconds. */
  at: number;
  length: number;
  /** Start in the source video, in seconds. */
  from: number;
  /** Transition into the next clip; null = hard cut. */
  transitionId: string | null;
  /** Length of that transition, centred on the cut. */
  transitionLength: number;
};

const TARGET = 30;
const LONGEST = 60;
const MIN_CLIP = 1;
const MOST_SHOWINGS = 6;

export type CutTiming = Pick<
  AutoCutThemeItem,
  "clipMs" | "transitionIds" | "transitionMs" | "transitionEvery" | "repeatToMs"
>;

/** [timing] must have passed `autoCutThemeProblem`. */
export function planPreview(
  timing: CutTiming,
  sourceLength: number,
  beat: number | null,
  seed: number,
): PreviewClip[] {
  if (!(sourceLength >= MIN_CLIP)) return [];
  const slot = timing.clipMs / 1000;
  const grid = beat === null ? null : cutGrid(slot, beat);
  const random = seededRandom(seed + 1);

  const starts = pickStarts(slot, sourceLength, seed === 0 ? null : random);
  const parts: { from: number; length: number }[] = [];
  let cursor = 0;
  let ideal = 0; // the same if no cut had to wait for a beat
  let free = 0;
  starts.forEach((start, index) => {
    const limit = starts[index + 1] ?? sourceLength;
    const available = limit - free;
    ideal += Math.min(slot, available);
    const length = lengthOnBeat(cursor, ideal, available, grid);
    // A clip that had to grow to reach the beat starts a little earlier.
    const from = Math.max(free, Math.min(start, limit - length));
    parts.push({ from, length });
    free = from + length;
    cursor += length;
  });

  if (timing.repeatToMs !== undefined) {
    const until = Math.min(timing.repeatToMs / 1000, LONGEST);
    const once = [...parts];
    for (let showing = 1; showing < MOST_SHOWINGS && cursor < until; showing++) {
      const round = shuffled(once, random);
      if (round.length > 1 && round[0].from === parts[parts.length - 1].from) {
        round.push(round.shift()!);
      }
      for (const part of round) {
        if (cursor >= until) break;
        const length = lengthOnBeat(cursor, cursor + part.length, part.length, grid);
        parts.push({ from: part.from, length });
        cursor += length;
      }
    }
  }

  let at = 0;
  return parts.map((part, index) => {
    const next = parts[index + 1];
    const { transitionEvery: every, transitionIds: ids } = timing;
    const joined = next !== undefined && ids.length > 0 && (index + 1) % every === 0;
    const shorter = next ? Math.min(part.length, next.length) : 0;
    const clip: PreviewClip = {
      at,
      ...part,
      transitionId: joined ? ids[(Math.floor(index / every) + seed) % ids.length] : null,
      transitionLength: joined ? Math.min(timing.transitionMs / 1000, shorter - 0.05) : 0,
    };
    at += part.length;
    return clip;
  });
}

/**
 * [timeline] filled with one video: its scenes in time order while there is
 * new footage, then moments shown before (scene_filler.dart in the client).
 */
export function fillTimeline(
  timeline: AutoCutTimeline,
  sourceLength: number,
  seed: number,
): PreviewClip[] {
  const { scenes } = timeline;
  const lengths = scenes.map((scene) => scene.ms / 1000);
  const random = seededRandom(seed + 1);
  let fresh = 0;
  let used = 0;
  while (fresh < lengths.length && used + lengths[fresh] <= sourceLength) used += lengths[fresh++];
  fresh = Math.max(1, fresh);
  const spare = Math.max(0, sourceLength - used) / (fresh + 1);

  let at = 0;
  let free = 0;
  const starts: number[] = [];
  return scenes.map((scene, index) => {
    const length = lengths[index];
    let from: number;
    if (index < fresh) {
      from = free + spare * (seed === 0 ? 1 : random());
      free = from + length;
    } else {
      const others = starts.slice(0, fresh).filter((start) => start !== starts[index - 1]);
      from = others.length > 0 ? others[Math.floor(random() * others.length)] : starts[0];
    }
    from = Math.max(0, Math.min(from, sourceLength - length));
    starts.push(from);
    const next = lengths[index + 1];
    const joined = next !== undefined && scene.transitionId !== undefined;
    const clip: PreviewClip = {
      at,
      length,
      from,
      transitionId: joined ? scene.transitionId! : null,
      transitionLength: joined
        ? Math.min((scene.transitionMs ?? 0) / 1000, Math.min(length, next) - 0.05)
        : 0,
    };
    at += length;
    return clip;
  });
}

export function planLength(clips: PreviewClip[]): number {
  const last = clips[clips.length - 1];
  return last ? last.at + last.length : 0;
}

/** Cuts fall on every second beat, or on every beat for fast themes. */
function cutGrid(slot: number, beat: number): number {
  return beat * 2 < MIN_CLIP && slot < beat * 4 ? beat : beat * 2;
}

function lengthOnBeat(
  cursor: number,
  end: number,
  available: number,
  beat: number | null,
): number {
  if (available < MIN_CLIP) return available;
  const exact = Math.min(available, Math.max(MIN_CLIP, end - cursor));
  if (beat === null) return exact;
  let cut = Math.round(end / beat);
  while (cut * beat - cursor < MIN_CLIP - 1e-6) cut++;
  while (cut * beat - cursor > available + 1e-6) cut--;
  const length = cut * beat - cursor;
  return length >= MIN_CLIP - 1e-6 ? length : exact;
}

/** Parts spread over the video, never touching, in time order. */
function pickStarts(slot: number, length: number, noise: (() => number) | null): number[] {
  const last = length - slot;
  if (last <= 0) return [0];
  const step = Math.max(0.2, last / 400);
  const options: { start: number; score: number }[] = [];
  for (let start = 0; start <= last; start += step) {
    options.push({
      start,
      score: (-0.1 * Math.abs(start - last / 2)) / last + (noise ? noise() * 0.4 : 0),
    });
  }
  const best = options.reduce((a, b) => (b.score > a.score ? b : a));
  const picked = [best.start];
  const wanted = Math.floor(TARGET / slot);
  const roomy = length / (wanted + 1);
  while (picked.length < wanted) {
    let next: { start: number; score: number } | null = null;
    for (const option of options) {
      const nearest = Math.min(...picked.map((start) => Math.abs(option.start - start))) - slot;
      // Two parts that touch would play on as one clip.
      if (nearest < slot / 4) continue;
      const score = option.score + 0.3 * Math.min(1, nearest / roomy);
      if (!next || score > next.score) next = { start: option.start, score };
    }
    if (!next) break;
    picked.push(next.start);
  }
  return picked.sort((a, b) => a - b);
}

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const HOP = 0.01;

/** Beats of decoded music, or null when it has no steady one. */
export function detectBeats(channels: Float32Array[], sampleRate: number): Beats | null {
  const envelope = loudness(channels, sampleRate);
  if (envelope.length < 1000) return null;
  const onsets = noteStarts(envelope);
  const start = musicStart(envelope);
  const part = onsets.subarray(start, Math.min(onsets.length, start + 6000));
  if (part.length < 800) return null;
  const mean = part.reduce((sum, v) => sum + v, 0) / part.length;
  if (mean <= 0) return null;

  let bestValue = 0;
  let bestScore = 0;
  let period = 0;
  let phase = 0;
  for (let p = 40; p < 91; p += 0.03) {
    // Listeners tap closest to ~115 bpm; breaks ties with half/double time.
    const octaves = Math.log2(p / 52) / 0.9;
    const weight = Math.exp(-0.5 * octaves * octaves);
    for (let from = 0; from < p; from++) {
      let sum = 0;
      let count = 0;
      for (let at = from; at < part.length - 1; at += p) {
        sum += part[Math.round(at)];
        count++;
      }
      const score = sum / count;
      if (score * weight <= bestValue) continue;
      bestValue = score * weight;
      bestScore = score;
      period = p;
      phase = from;
    }
  }
  if (bestScore < mean * 2.5) return null;
  return {
    first: (start + phase + strongBeat(part, phase, period) * period) * HOP,
    period: period * HOP,
  };
}

/** Loudest moment of every hop, 0–1 against the loudest of the track. */
function loudness(channels: Float32Array[], sampleRate: number): Float64Array {
  const hop = sampleRate * HOP;
  const out = new Float64Array(Math.floor(channels[0].length / hop));
  let tallest = 0;
  for (let i = 0; i < out.length; i++) {
    const end = Math.floor((i + 1) * hop);
    for (let s = Math.floor(i * hop); s < end; s++) {
      let level = 0;
      for (const channel of channels) level += Math.abs(channel[s]);
      if (level > out[i]) out[i] = level;
    }
    tallest = Math.max(tallest, out[i]);
  }
  return tallest > 0 ? out.map((v) => v / tallest) : out;
}

function strongBeat(onsets: Float64Array, phase: number, period: number): number {
  const sums = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  let beat = 0;
  for (let at = phase; at < onsets.length - 1; at += period) {
    sums[beat % 4] += onsets[Math.round(at)];
    counts[beat % 4]++;
    beat++;
  }
  const means = sums.map((sum, i) => sum / counts[i]);
  return means.indexOf(Math.max(...means));
}

/** How much louder each moment is than just before it. */
function noteStarts(envelope: Float64Array): Float64Array {
  const n = envelope.length;
  const log = envelope.map((v) => Math.log(v + 0.03));
  const rise = new Float64Array(n);
  for (let i = 4; i < n; i++) {
    rise[i] = Math.max(0, log[i] - (log[i - 4] + log[i - 3] + log[i - 2]) / 3);
  }
  const sums = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) sums[i + 1] = sums[i] + rise[i];
  const sharp = rise.map((v, i) => {
    const from = Math.max(0, i - 75);
    const to = Math.min(n, i + 76);
    return Math.max(0, v - (sums[to] - sums[from]) / (to - from));
  });
  const out = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    out[i] = 0.5 * sharp[i - 1] + sharp[i] + 0.5 * sharp[i + 1];
  }
  return out;
}

/** Skips a quiet intro, at most a third of the track. */
function musicStart(envelope: Float64Array): number {
  const seconds: number[] = [];
  for (let i = 0; i + 100 <= envelope.length; i += 100) {
    seconds.push(envelope.subarray(i, i + 100).reduce((sum, v) => sum + v, 0) / 100);
  }
  const usual = [...seconds].sort((a, b) => a - b)[Math.floor(seconds.length / 2)];
  const at = seconds.findIndex((v) => v >= usual * 0.7);
  return Math.min(at, Math.floor(seconds.length / 3)) * 100;
}
