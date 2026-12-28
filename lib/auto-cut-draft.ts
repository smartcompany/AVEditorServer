/**
 * First version of an auto-cut edit, from a song's beat and loudness: it opens
 * a few seconds before the song gets big, cuts slowly until then, hits that
 * moment with the strongest transition and goes on faster, moving on the beat
 * within the scenes too. Made to be finished by hand on the dashboard.
 */

import type { Beats } from "@/lib/auto-cut-preview";
import type { BeatHit, BeatHitKind } from "@/lib/beat-hits";
import {
  SCENE_MS_RANGE,
  type AutoCutEffectSpan,
  type AutoCutScene,
  type AutoCutThemeItem,
  type AutoCutTimeline,
} from "@/lib/auto-cut-themes";

/** What a draft is made of. Transitions must be free ones. */
export type DraftStyle = {
  /** Usual time per scene. */
  clipMs: number;
  /** Before the song gets big, and for the last cut. */
  soft: string[];
  /** After it. */
  strong: string[];
  /** Into the big moment. */
  peak: string;
  /** From the big moment to the end. */
  effect?: string;
  /** Only around the big moment. */
  burst?: string;
};

const LENGTH = 17;
const BEFORE_PEAK = 4.5;
const SOFT_MS = 700;
const STRONG_MS = 400;
/** A louder stretch counts as the big moment from this much on (0–1). */
const RISE = 0.12;
/** Themes with longer scenes than this move gently, and less often. */
const CALM_CLIP_MS = 3000;
/** Themes with shorter ones move the most. */
const FAST_CLIP_MS = 1700;
/** Slower beats than this, in seconds, are felt as two. */
const SLOW_BEAT = 0.76;
/** Quicker cuts than this cannot be followed. */
const SHORTEST = 0.6;

/** Works for any theme, also one made on the dashboard. */
export function styleOf(theme: AutoCutThemeItem): DraftStyle {
  const ids = theme.transitionIds.length > 0 ? theme.transitionIds : ["dissolve"];
  return { clipMs: theme.clipMs, soft: ids, strong: ids, peak: "flash", effect: theme.effectId };
}

export function draftTimeline(
  track: { id: string; title: string; artist: string },
  channels: Float32Array[],
  sampleRate: number,
  beats: Beats,
  style: DraftStyle,
): AutoCutTimeline {
  const bar = beats.period * 4;
  const origin = originOf(beats);
  const levels = beatLevels(channels, sampleRate, origin, beats.period);
  const before = Math.max(1, Math.round(BEFORE_PEAK / bar));
  const peak = biggestRise(levels, before * 4, (Math.ceil(LENGTH / bar) - before) * 4);
  // Without one it opens where the music is properly going.
  const startBeat =
    peak === null ? Math.round((beats.first - origin) / beats.period) : peak - before * 4;
  const bars = Math.min(Math.floor((levels.length - startBeat) / 4), Math.round(LENGTH / bar));

  // Lengths in beats, so nothing drifts off the music.
  const lengths: number[] = [];
  const calmBars = Math.max(1, Math.round(style.clipMs / 1000 / bar));
  for (let i = 0; i < before; ) {
    const take = Math.min(calmBars, before - i);
    lengths.push(...barCuts(take * bar, style.clipMs, take * 4, false));
    i += take;
  }
  const peakScene = lengths.length;
  const after = bars - before - 1; // the last bar is one calm scene
  for (let i = 0; i < after; i++) {
    const quick = i % 4 < 2;
    lengths.push(...barCuts(bar, style.clipMs * (quick ? 0.5 : 0.85), 4, i % 2 === 1));
  }
  lengths.push(4);

  let beat = 0;
  const at = (beatsIn: number) => Math.round(beatsIn * beats.period * 1000);
  const edges = [0, ...lengths.map((length) => at((beat += length)))];
  const scenes: AutoCutScene[] = lengths.map((_, i) => ({ ms: edges[i + 1] - edges[i] }));
  let [soft, strong] = [0, 0];
  scenes.slice(0, -1).forEach((scene, i) => {
    const next = i + 1;
    const calm = next < peakScene || next === scenes.length - 1;
    const isPeak = next === peakScene;
    scene.transitionId = isPeak
      ? style.peak
      : calm
        ? style.soft[soft++ % style.soft.length]
        : style.strong[strong++ % style.strong.length];
    const wanted = calm && !isPeak ? SOFT_MS : STRONG_MS;
    scene.transitionMs = Math.min(
      wanted,
      Math.round((Math.min(scene.ms, scenes[next].ms) * 0.6) / 10) * 10,
    );
  });

  const end = edges[edges.length - 1];
  const big = edges[peakScene];
  const effects: AutoCutEffectSpan[] = [];
  if (style.effect) effects.push({ effectId: style.effect, startMs: big, endMs: end });
  if (style.burst) {
    effects.push({ effectId: style.burst, startMs: big, endMs: Math.min(end, big + at(8)) });
  }
  const startMs = Math.round((origin + startBeat * beats.period) * 1000);
  return {
    music: { id: track.id, title: track.title, artist: track.artist, startMs },
    scenes,
    effects,
    hits: draftHits(
      { scenes, startMs, clipMs: style.clipMs, peakScene: peak === null ? undefined : peakScene },
      channels,
      sampleRate,
      beats,
    ),
  };
}

/**
 * Hits for scenes that are already cut: a shake where the song gets big, then
 * one on the loudest beat inside each scene. The cuts themselves have their
 * transitions. Calm themes only move a little, in every other scene.
 */
export function draftHits(
  edit: {
    scenes: AutoCutScene[];
    startMs: number;
    clipMs: number;
    /** The one the song gets big with; found by loudness when not given. */
    peakScene?: number;
  },
  channels: Float32Array[],
  sampleRate: number,
  beats: Beats,
): BeatHit[] {
  const { scenes, startMs, clipMs } = edit;
  const calm = clipMs >= CALM_CLIP_MS;
  const turns: BeatHitKind[] =
    clipMs <= FAST_CLIP_MS ? ["zoom", "shake", "zoom", "flash"] : ["zoom"];
  const origin = originOf(beats);
  const [period, bar] = beats.period > SLOW_BEAT ? [beats.period / 2, 8] : [beats.period, 4];
  const levels = beatLevels(channels, sampleRate, origin, period);
  const inVideo = (beat: number) => Math.round((origin + beat * period) * 1000) - startMs;

  let edge = 0;
  const edges = [0, ...scenes.map((scene) => (edge += scene.ms))];
  const beatAt = (ms: number) => Math.round(((ms + startMs) / 1000 - origin) / period);
  let peakScene = edit.peakScene ?? 0;
  let most = RISE;
  for (let i = 1; edit.peakScene === undefined && i < scenes.length; i++) {
    const beat = beatAt(edges[i]);
    const rise = mean(levels, beat, beat + bar) - mean(levels, beat - bar, beat);
    if (rise > most) [most, peakScene] = [rise, i];
  }

  const hits: BeatHit[] = [];
  if (peakScene > 0 && !calm) hits.push({ atMs: edges[peakScene], kind: "shake", strength: 1.5 });
  let turn = 0;
  // The last scene lets the video end quietly.
  for (let i = peakScene; i < scenes.length - 1; i++) {
    if (calm && (i - peakScene) % 2 === 1) continue;
    const from = edges[i] + (scenes[i - 1]?.transitionMs ?? 0) / 2;
    const to = edges[i + 1] - (scenes[i].transitionMs ?? 0) / 2;
    let best: number | null = null;
    for (let beat = beatAt(edges[i]) + 1; inVideo(beat) <= to; beat++) {
      if (inVideo(beat) < from) continue;
      if (best === null || levels[beat] > levels[best]) best = beat;
    }
    if (best === null) continue;
    hits.push({
      atMs: inVideo(best),
      kind: turns[turn++ % turns.length],
      strength: calm ? 0.6 : 1,
    });
  }
  return hits;
}

/** First beat of the song, in seconds. */
const originOf = ({ first, period }: Beats) => first - Math.floor(first / period) * period;

function mean(levels: number[], from: number, to: number): number {
  const part = levels.slice(Math.max(0, from), to);
  return part.length > 0 ? part.reduce((sum, level) => sum + level, 0) / part.length : 0;
}

/** Splits [length] seconds of [beats] beats into scenes of about [clipMs]. */
function barCuts(length: number, clipMs: number, beats: number, uneven: boolean): number[] {
  const longest = SCENE_MS_RANGE.max / 1000;
  const halves = [1, 2, 4].filter((n) => length / n >= SHORTEST && length / n <= longest);
  const wanted = length / (clipMs / 1000);
  const count = halves.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a), halves[0]);
  // Two short, one long: four equal ones bar after bar feel mechanical.
  if (count === 4 && uneven) return [beats / 4, beats / 4, beats / 2];
  return Array.from({ length: count }, () => beats / count);
}

/** Loudness of every beat, 0–1 against the loudest. */
function beatLevels(
  channels: Float32Array[],
  sampleRate: number,
  origin: number,
  beat: number,
): number[] {
  const count = Math.floor((channels[0].length / sampleRate - origin) / beat);
  const levels = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((origin + i * beat) * sampleRate);
    const to = Math.floor((origin + (i + 1) * beat) * sampleRate);
    let sum = 0;
    for (const channel of channels) for (let s = from; s < to; s++) sum += channel[s] ** 2;
    return Math.sqrt(sum / ((to - from) * channels.length));
  });
  const loudest = Math.max(...levels);
  return levels.map((level) => (loudest > 0 ? level / loudest : 0));
}

/**
 * Beat on which the song gets much louder and stays so for [after] beats. Not
 * bound to the bars [detectBeats] found: those can be off by a beat or two.
 */
function biggestRise(levels: number[], before: number, after: number): number | null {
  let best: number | null = null;
  let most = 0;
  for (let beat = before; beat + after <= levels.length; beat++) {
    const rise = mean(levels, beat, beat + after) - mean(levels, beat - before, beat);
    if (rise < RISE) continue;
    // The step itself has to be there, not a slow climb around it.
    const score = rise + mean(levels, beat, beat + 4) - mean(levels, beat - 4, beat);
    if (score > most) {
      most = score;
      best = beat;
    }
  }
  return best;
}
