/**
 * Text FX engine v1 (server-driven motion v2) — types and the frame
 * evaluator shared by the dashboard preview. Mirrors the Flutter client
 * (`lib/models/text_fx.dart`, `lib/utils/text_fx_eval.dart`): same keys,
 * same seeded random, so particles land in the same places.
 *
 * Distances are × fontSize, angles in degrees, times in ms.
 */

/** Clients send `fx=<engine>`; items needing more are left out for them. */
// 2: `lines`, one line at a time (countdown).
export const TEXT_FX_ENGINE = 2;

export type FxEase =
  | "linear"
  | "in"
  | "out"
  | "inOut"
  | "back"
  | "elastic"
  | "bounce"
  | "step";

export type FxKey = {
  t: number;
  ease?: FxEase;
  opacity?: number;
  dx?: number;
  dy?: number;
  scale?: number;
  sx?: number;
  sy?: number;
  rotation?: number;
  /** Layer blur × fontSize (unit `all`). */
  blur?: number;
  /** Weight of jitter / radial at this key. */
  r?: number;
};

export type FxUnit = "glyph" | "word" | "line" | "all";
export type FxOrder = "forward" | "reverse" | "center" | "edges" | "random";

export type FxMotion = {
  durationMs: number;
  unit?: FxUnit;
  order?: FxOrder;
  /** 0 = one after another, 1 = all at once. Default 0.6. */
  overlap?: number;
  keys: FxKey[];
  jitter?: { dx?: number; dy?: number; rotation?: number; scale?: number };
  /** Push away from the block centre × fontSize (scaled by key r). */
  radial?: number;
};

export type FxHold = {
  periodMs?: number;
  unit?: FxUnit;
  phaseStep?: number;
  dx?: number;
  dy?: number;
  rotation?: number;
  scale?: number;
  opacity?: number;
  shake?: number;
  flicker?: number;
};

export type FxShape =
  | "circle"
  | "spark"
  | "shard"
  | "star"
  | "heart"
  | "confetti"
  | "smoke"
  | "ring"
  | "square"
  | "image";

export type FxOrigin =
  | "center"
  | "glyphs"
  | "box"
  | "top"
  | "bottom"
  | "left"
  | "right";

export type FxEmitter = {
  /** `line`: each line of `lines` as it comes on, except the last. */
  trigger?: "intro" | "hold" | "outro" | "line";
  atMs?: number;
  emitMs?: number;
  repeatMs?: number;
  count?: number;
  shape?: FxShape;
  image?: string;
  colors?: string[];
  /** Adds the text colour to the palette. */
  accent?: boolean;
  origin?: FxOrigin;
  angle?: number;
  spread?: number;
  speed?: number | [number, number];
  gravity?: number;
  drag?: number;
  lifeMs?: number | [number, number];
  size?: number | [number, number];
  grow?: number;
  spin?: number;
  fadeIn?: number;
  z?: "front" | "back";
  blur?: number;
  stretch?: number;
};

export type FxAnchor =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "topLeft"
  | "topRight"
  | "bottomLeft"
  | "bottomRight";

export type FxImageLayer = {
  url: string;
  z?: "front" | "back";
  anchor?: FxAnchor;
  /** × text block width (wins when > 0). */
  width?: number;
  /** × fontSize. */
  widthEm?: number;
  aspect?: number;
  dx?: number;
  dy?: number;
  opacity?: number;
  rotation?: number;
  tint?: boolean;
  intro?: FxMotion;
  outro?: FxMotion;
  hold?: FxHold;
};

/** One line of the text at a time, big in the middle; the last one stays. */
export type FxLines = {
  /** Time per line; shorter when the title is too short for all of them. */
  stepMs: number;
  /** Size of a line × its size in the block. */
  scale?: number;
  lastScale?: number;
  enter: FxMotion;
  exit?: FxMotion;
  /** CSS hex of the last line; default the text colour. */
  lastColor?: string;
};

export type TextFx = {
  engine: number;
  /** Replaces `intro`. Needs engine 2. */
  lines?: FxLines;
  intro?: FxMotion;
  outro?: FxMotion;
  hold?: FxHold;
  particles?: FxEmitter[];
  images?: FxImageLayer[];
};

// ── Seeded random (bit-identical to the Dart client) ────────────────────

export function fxHash32(input: number): number {
  let x = input >>> 0;
  x = ((x ^ 61) ^ (x >>> 16)) >>> 0;
  x = (x + ((x << 3) >>> 0)) >>> 0;
  x = (x ^ (x >>> 4)) >>> 0;
  x = Math.imul(x, 0x27d4eb2d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  return x;
}

export function fxRandom(a: number, b: number, c: number, channel: number): number {
  const seed =
    ((Math.imul(a, 73856093) >>> 0) ^
      (Math.imul(b, 19349663) >>> 0) ^
      (Math.imul(c, 83492791) >>> 0) ^
      (Math.imul(channel, 2654435761) >>> 0)) >>>
    0;
  return fxHash32(seed) / 4294967296;
}

// ── Easing / keys ───────────────────────────────────────────────────────

function bounceOut(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    const u = t - 1.5 / d1;
    return n1 * u * u + 0.75;
  }
  if (t < 2.5 / d1) {
    const u = t - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = t - 2.625 / d1;
  return n1 * u * u + 0.984375;
}

export function fxEase(ease: FxEase | undefined, t: number): number {
  switch (ease) {
    case "in":
      return t * t * t;
    case "out": {
      const u = 1 - t;
      return 1 - u * u * u;
    }
    case "inOut":
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case "back": {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case "elastic": {
      if (t <= 0 || t >= 1) return t;
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    }
    case "bounce":
      return bounceOut(t);
    case "step":
      return t < 1 ? 0 : 1;
    default:
      return t;
  }
}

type Pose = {
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  sx: number;
  sy: number;
  rotation: number;
  blur: number;
  radial: number;
};

const restPose = (): Pose => ({
  opacity: 1,
  dx: 0,
  dy: 0,
  scale: 1,
  sx: 1,
  sy: 1,
  rotation: 0,
  blur: 0,
  radial: 0,
});

type KeyValues = Required<Omit<FxKey, "ease">>;

function keyValues(k: FxKey): KeyValues {
  return {
    t: k.t,
    opacity: k.opacity ?? 1,
    dx: k.dx ?? 0,
    dy: k.dy ?? 0,
    scale: k.scale ?? 1,
    sx: k.sx ?? 1,
    sy: k.sy ?? 1,
    rotation: k.rotation ?? 0,
    blur: k.blur ?? 0,
    r: k.r ?? 0,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function sampleFxKeys(keys: FxKey[], u: number): KeyValues {
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return keyValues({ t: 0 });
  if (u <= sorted[0].t) return keyValues(sorted[0]);
  if (u >= sorted[sorted.length - 1].t) return keyValues(sorted[sorted.length - 1]);
  for (let i = 1; i < sorted.length; i++) {
    const b = sorted[i];
    if (u > b.t) continue;
    const a = sorted[i - 1];
    const span = b.t - a.t;
    const local = span <= 0 ? 1 : (u - a.t) / span;
    const e = fxEase(b.ease, clamp01(local));
    const va = keyValues(a);
    const vb = keyValues(b);
    return {
      t: u,
      opacity: lerp(va.opacity, vb.opacity, e),
      dx: lerp(va.dx, vb.dx, e),
      dy: lerp(va.dy, vb.dy, e),
      scale: lerp(va.scale, vb.scale, e),
      sx: lerp(va.sx, vb.sx, e),
      sy: lerp(va.sy, vb.sy, e),
      rotation: lerp(va.rotation, vb.rotation, e),
      blur: lerp(va.blur, vb.blur, e),
      r: lerp(va.r, vb.r, e),
    };
  }
  return keyValues(sorted[sorted.length - 1]);
}

// ── Units / order ───────────────────────────────────────────────────────

export function fxUnitsOf(
  graphemes: string[],
  unit: FxUnit,
): { units: number[]; count: number } {
  const units = new Array<number>(graphemes.length).fill(0);
  if (unit === "all") return { units, count: 1 };
  let index = -1;
  let line = 0;
  let inWord = false;
  for (let i = 0; i < graphemes.length; i++) {
    const g = graphemes[i];
    const blank = g.trim() === "";
    if (unit === "glyph") {
      if (!blank) index++;
      units[i] = Math.max(0, index);
    } else if (unit === "word") {
      if (!blank && !inWord) index++;
      inWord = !blank;
      units[i] = Math.max(0, index);
    } else {
      units[i] = line;
      if (g === "\n") line++;
    }
  }
  const count = unit === "line" ? line + 1 : Math.max(1, index + 1);
  return { units, count };
}

export function fxRanks(count: number, order: FxOrder): number[] {
  const ids = Array.from({ length: count }, (_, i) => i);
  const mid = (count - 1) / 2;
  if (order === "reverse") ids.sort((a, b) => b - a);
  else if (order === "center")
    ids.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
  else if (order === "edges")
    ids.sort((a, b) => Math.abs(b - mid) - Math.abs(a - mid) || a - b);
  else if (order === "random")
    ids.sort((a, b) => fxRandom(a, 7, 0, 1) - fxRandom(b, 7, 0, 1) || a - b);
  const ranks = new Array<number>(count).fill(0);
  ids.forEach((id, r) => {
    ranks[id] = r;
  });
  return ranks;
}

export function fxUnitProgress(
  t: number,
  rank: number,
  count: number,
  overlap: number,
): number {
  if (count <= 1) return clamp01(t);
  const step = 1 - clamp01(overlap);
  const w = 1 / (1 + (count - 1) * step);
  const start = rank * w * step;
  return clamp01((t - start) / w);
}

// ── Timing ──────────────────────────────────────────────────────────────

export type FxTiming = {
  spanMs: number;
  introMs: number;
  outroMs: number;
  /** Time per line and how many, for `lines`; 0 otherwise. */
  lineMs: number;
  lineCount: number;
};

/** Lines shown one by one: the blank ones are skipped. */
export function fxLinesOf(text: string): string[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines : [""];
}

/** A line comes on within its first 60 % and leaves within its last 40 %. */
const enterMsOf = (lines: FxLines, step: number) =>
  Math.min(lines.enter.durationMs, Math.floor((step * 6) / 10));

/** How long `fx` moves on `text` without a rest: previews add theirs to it. */
export function fxMotionMs(fx: TextFx, text: string): number {
  const intro = fx.lines ? fx.lines.stepMs * fxLinesOf(text).length : (fx.intro?.durationMs ?? 0);
  return intro + (fx.outro?.durationMs ?? 0);
}

export function fxTiming(fx: TextFx, spanMs: number, text: string): FxTiming {
  const span = Math.max(1, Math.round(spanMs));
  if (fx.lines) {
    const count = fxLinesOf(text).length;
    // The last line needs time on screen too, so it counts as a step.
    const outroMs = Math.min(fx.outro?.durationMs ?? 0, Math.floor(span / 4));
    const lineMs = Math.max(1, Math.min(fx.lines.stepMs, Math.floor((span - outroMs) / count)));
    return {
      spanMs: span,
      introMs: lineMs * (count - 1) + enterMsOf(fx.lines, lineMs),
      outroMs,
      lineMs,
      lineCount: count,
    };
  }
  let intro = fx.intro?.durationMs ?? 0;
  let outro = fx.outro?.durationMs ?? 0;
  const budget = span * 0.9;
  if (intro + outro > budget && intro + outro > 0) {
    const k = budget / (intro + outro);
    intro = Math.floor(intro * k);
    outro = Math.floor(outro * k);
  }
  return { spanMs: span, introMs: intro, outroMs: outro, lineMs: 0, lineCount: 0 };
}

// ── Frame ───────────────────────────────────────────────────────────────

export type FxGlyph = {
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  sx: number;
  sy: number;
  rotation: number;
  radial: number;
};

export type FxLayer = {
  dx: number;
  dy: number;
  scale: number;
  sx: number;
  sy: number;
  rotation: number;
  blur: number;
};

export type FxParticle = {
  shape: FxShape;
  image?: string;
  origin: FxOrigin;
  ou: number;
  ov: number;
  glyphPick: number;
  dx: number;
  dy: number;
  size: number;
  rotation: number;
  opacity: number;
  /** CSS colour, or null for the text colour. */
  color: string | null;
  blur: number;
  vx: number;
  vy: number;
  stretch: number;
  z: "front" | "back";
};

export type FxImageSample = {
  layer: FxImageLayer;
  opacity: number;
  dx: number;
  dy: number;
  scale: number;
  sx: number;
  sy: number;
  rotation: number;
};

/** The one line on screen with `lines`, painted in the middle of the block. */
export type FxLine = {
  text: string;
  /** Size × the line's own, before the motion. Painters lower it to fit. */
  size: number;
  opacity: number;
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  color: string | null;
};

export type FxFrame = {
  line?: FxLine;
  glyphs: FxGlyph[];
  /** Whole-block transform (unit `all`); identity otherwise. */
  layer: FxLayer;
  particles: FxParticle[];
  images: FxImageSample[];
};

const range = (v: number | [number, number] | undefined, fallback: [number, number]) =>
  v == null ? fallback : typeof v === "number" ? ([v, v] as [number, number]) : v;

function motionPose(
  motion: FxMotion,
  t: number,
  unit: number,
  rank: number,
  count: number,
  fontSize: number,
): Pose {
  const u = fxUnitProgress(t, rank, count, motion.overlap ?? 0.6);
  const k = sampleFxKeys(motion.keys, u);
  const pose: Pose = {
    opacity: k.opacity,
    dx: k.dx * fontSize,
    dy: k.dy * fontSize,
    scale: k.scale,
    sx: k.sx,
    sy: k.sy,
    rotation: (k.rotation * Math.PI) / 180,
    blur: k.blur * fontSize,
    radial: 0,
  };
  const r = k.r;
  if (r !== 0) {
    const j = motion.jitter ?? {};
    const rv = (ch: number) => fxRandom(unit, count, 3, ch) * 2 - 1;
    if (j.dx || j.dy || j.rotation || j.scale) {
      pose.dx += (j.dx ?? 0) * rv(1) * r * fontSize;
      pose.dy += (j.dy ?? 0) * rv(2) * r * fontSize;
      pose.rotation += ((j.rotation ?? 0) * rv(3) * r * Math.PI) / 180;
      pose.scale += (j.scale ?? 0) * rv(4) * r;
    }
    pose.radial = (motion.radial ?? 0) * r * fontSize;
  }
  return pose;
}

function applyHold(
  pose: Pose,
  hold: FxHold,
  holdMs: number,
  unit: number,
  rank: number,
  fontSize: number,
) {
  const period = Math.max(100, hold.periodMs ?? 1200);
  const phase = holdMs / period + rank * (hold.phaseStep ?? 0);
  const s = Math.sin(2 * Math.PI * phase);
  pose.dx += (hold.dx ?? 0) * s * fontSize;
  pose.dy += (hold.dy ?? 0) * s * fontSize;
  pose.rotation += ((hold.rotation ?? 0) * s * Math.PI) / 180;
  pose.scale *= 1 + (hold.scale ?? 0) * s;
  pose.opacity *= 1 - (hold.opacity ?? 0) * (0.5 + 0.5 * s);
  const shake = hold.shake ?? 0;
  if (shake > 0) {
    const tick = Math.floor(holdMs / 50);
    pose.dx += (fxRandom(tick, unit, 11, 1) * 2 - 1) * shake * fontSize;
    pose.dy += (fxRandom(tick, unit, 11, 2) * 2 - 1) * shake * fontSize;
  }
  const flicker = hold.flicker ?? 0;
  if (flicker > 0) {
    const tick = Math.floor(holdMs / 80);
    if (fxRandom(tick, 0, 13, 1) < flicker) pose.opacity *= 0.3;
  }
}

/** Whether something moves between intro and outro. */
export function fxAnimatesWhileHolding(fx: TextFx): boolean {
  return (
    fx.hold != null ||
    (fx.particles ?? []).some((e) => e.trigger === "hold") ||
    (fx.images ?? []).some((l) => l.hold != null)
  );
}

export function evaluateTextFx(opts: {
  fx: TextFx;
  text: string;
  elapsedMs: number;
  spanMs: number;
  fontSize: number;
  rest?: boolean;
}): FxFrame {
  const { fx, text, fontSize } = opts;
  const timing = fxTiming(fx, opts.spanMs, text);
  const elapsed = opts.rest
    ? timing.introMs
    : Math.max(0, Math.min(timing.spanMs, Math.round(opts.elapsedMs)));
  const graphemes = Array.from(text);

  let motion: FxMotion | undefined;
  let motionT = 1;
  let holdMs = -1;
  const outroStart = timing.spanMs - timing.outroMs;
  if (fx.intro && elapsed < timing.introMs) {
    motion = fx.intro;
    motionT = timing.introMs <= 0 ? 1 : elapsed / timing.introMs;
  } else if (fx.outro && elapsed >= outroStart) {
    motion = fx.outro;
    motionT = timing.outroMs <= 0 ? 1 : (elapsed - outroStart) / timing.outroMs;
  } else {
    holdMs = elapsed - timing.introMs;
  }

  const unitKind: FxUnit = motion?.unit ?? fx.hold?.unit ?? "glyph";
  const split = fxUnitsOf(graphemes, unitKind);
  const ranks = fxRanks(split.count, motion?.order ?? "forward");
  const holdSplit = fx.hold ? fxUnitsOf(graphemes, fx.hold.unit ?? "glyph") : split;

  const poseFor = (unit: number, holdUnit: number): Pose => {
    const pose = motion
      ? motionPose(motion, clamp01(motionT), unit, ranks[unit], split.count, fontSize)
      : restPose();
    if (holdMs >= 0 && fx.hold) applyHold(pose, fx.hold, holdMs, holdUnit, holdUnit, fontSize);
    return pose;
  };

  let line: FxLine | undefined;
  if (fx.lines) {
    // Resting past the end shows the last line, before the start the first.
    const last = timing.lineCount - 1;
    const index = opts.rest
      ? opts.elapsedMs >= timing.spanMs
        ? last
        : 0
      : Math.min(Math.floor(elapsed / timing.lineMs), last);
    const p = opts.rest ? restPose() : linePose(fx, fx.lines, timing, index, elapsed, fontSize);
    const final = index === last && last > 0;
    line = {
      text: fxLinesOf(text)[index],
      size: (final ? fx.lines.lastScale : undefined) ?? fx.lines.scale ?? 1,
      opacity: clamp01(p.opacity),
      dx: p.dx,
      dy: p.dy,
      scaleX: p.scale * p.sx,
      scaleY: p.scale * p.sy,
      rotation: p.rotation,
      color: (final ? fx.lines.lastColor : undefined) ?? null,
    };
  }

  const layerUnit = unitKind === "all" && (!fx.hold || (fx.hold.unit ?? "glyph") === "all");
  let glyphs: FxGlyph[];
  let layer: FxLayer = { dx: 0, dy: 0, scale: 1, sx: 1, sy: 1, rotation: 0, blur: 0 };
  if (layerUnit) {
    const p = poseFor(0, 0);
    const op = clamp01(p.opacity);
    glyphs = graphemes.map(() => ({
      opacity: op,
      dx: 0,
      dy: 0,
      scale: 1,
      sx: 1,
      sy: 1,
      rotation: 0,
      radial: 0,
    }));
    layer = { dx: p.dx, dy: p.dy, scale: p.scale, sx: p.sx, sy: p.sy, rotation: p.rotation, blur: p.blur };
  } else {
    const cache = new Map<number, Pose>();
    glyphs = graphemes.map((_, i) => {
      const unit = split.units[i];
      const holdUnit = holdSplit.units[i];
      const key = unit * 100000 + holdUnit;
      let p = cache.get(key);
      if (!p) {
        p = poseFor(unit, holdUnit);
        cache.set(key, p);
      }
      return {
        opacity: clamp01(p.opacity),
        dx: p.dx,
        dy: p.dy,
        scale: p.scale,
        sx: p.sx,
        sy: p.sy,
        rotation: p.rotation,
        radial: p.radial,
      };
    });
  }

  const particles: FxParticle[] = [];
  if (!opts.rest) {
    (fx.particles ?? []).forEach((e, ei) =>
      sampleEmitter(e, ei, timing, elapsed, fontSize, particles),
    );
  }
  const textGone = motion != null && motion === fx.outro && motionT >= 1;
  const images = (fx.images ?? []).map((l) => sampleImage(l, timing, elapsed, fontSize, textGone));
  return { line, glyphs, layer, particles, images };
}

/** Motion of one line: on, then off again unless it is the last one. */
function linePose(
  fx: TextFx,
  lines: FxLines,
  timing: FxTiming,
  index: number,
  elapsed: number,
  fontSize: number,
): Pose {
  const at = (motion: FxMotion, t: number) => motionPose(motion, clamp01(t), 0, 0, 1, fontSize);
  const local = elapsed - index * timing.lineMs;
  const enterMs = enterMsOf(lines, timing.lineMs);
  if (local < enterMs) return at(lines.enter, local / enterMs);
  if (index < timing.lineCount - 1) {
    if (!lines.exit) return restPose();
    const exitMs = Math.min(lines.exit.durationMs, Math.floor((timing.lineMs * 4) / 10));
    const start = timing.lineMs - exitMs;
    return local < start ? restPose() : at(lines.exit, (local - start) / exitMs);
  }
  const outroStart = timing.spanMs - timing.outroMs;
  if (fx.outro && elapsed >= outroStart) return at(fx.outro, (elapsed - outroStart) / timing.outroMs);
  const pose = restPose();
  if (fx.hold) applyHold(pose, fx.hold, local - enterMs, 0, 0, fontSize);
  return pose;
}

function sampleEmitter(
  e: FxEmitter,
  index: number,
  timing: FxTiming,
  elapsed: number,
  fontSize: number,
  out: FxParticle[],
) {
  const trigger = e.trigger ?? "intro";
  const outroStart = timing.spanMs - timing.outroMs;
  const windowStart = trigger === "hold" ? timing.introMs : trigger === "outro" ? outroStart : 0;
  if (trigger === "line" && timing.lineCount < 2) return;
  const windowEnd =
    trigger === "hold"
      ? outroStart
      : trigger === "line"
        ? timing.lineMs * (timing.lineCount - 1)
        : timing.spanMs;
  const atMs = e.atMs ?? 0;
  const local = elapsed - windowStart - atMs;
  if (local < 0) return;
  const count = Math.max(1, Math.min(160, Math.round(e.count ?? 12)));
  const emitMs = e.emitMs ?? 0;
  const life = range(e.lifeMs, [500, 900]);
  const speedR = range(e.speed, [2, 5]);
  const sizeR = range(e.size, [0.06, 0.14]);
  const tail = emitMs + life[1];
  const repeat = trigger === "hold" ? (e.repeatMs ?? 0) : trigger === "line" ? timing.lineMs : 0;
  let first = 0;
  let last = 0;
  if (repeat > 0) {
    first = Math.max(0, Math.floor((local - tail) / repeat));
    last = Math.floor(local / repeat);
  }
  const colors = e.colors ?? [];
  const palette = colors.length + (e.accent ? 1 : 0);
  for (let cycle = first; cycle <= last; cycle++) {
    const cycleStart = cycle * repeat;
    if (windowStart + atMs + cycleStart >= windowEnd) break;
    for (let i = 0; i < count; i++) {
      const rnd = (ch: number) => fxRandom(index, i, cycle, ch);
      const spawn = count <= 1 ? 0 : emitMs * (i / (count - 1));
      const lifeMs = lerp(life[0], life[1], rnd(1));
      const age = local - cycleStart - spawn;
      if (age < 0 || age > lifeMs) continue;
      const frac = lifeMs <= 0 ? 1 : age / lifeMs;
      const angle = (((e.angle ?? -90) + (rnd(2) - 0.5) * (e.spread ?? 360)) * Math.PI) / 180;
      const speed = lerp(speedR[0], speedR[1], rnd(3)) * fontSize;
      const vx0 = Math.cos(angle) * speed;
      const vy0 = Math.sin(angle) * speed;
      const t = age / 1000;
      const k = Math.max(0, Math.min(30, e.drag ?? 0));
      const travel = k > 0 ? (1 - Math.exp(-k * t)) / k : t;
      const decay = k > 0 ? Math.exp(-k * t) : 1;
      const g = (e.gravity ?? 0) * fontSize;
      const size = lerp(sizeR[0], sizeR[1], rnd(4)) * fontSize * lerp(1, e.grow ?? 1, frac);
      const spinDir = rnd(6) < 0.5 ? -1 : 1;
      const rotation =
        rnd(5) * 2 * Math.PI +
        (spinDir * (e.spin ?? 0) * (0.5 + rnd(7) * 0.5) * t * Math.PI) / 180;
      let opacity = 1;
      const fadeIn = Math.max(0, Math.min(0.9, e.fadeIn ?? 0));
      if (fadeIn > 0 && frac < fadeIn) opacity = frac / fadeIn;
      if (frac > 0.6) opacity *= clamp01(1 - (frac - 0.6) / 0.4);
      let color: string | null = "#ffffff";
      if (palette > 0) {
        const pick = Math.max(0, Math.min(palette - 1, Math.floor(rnd(8) * palette)));
        color = pick < colors.length ? colors[pick] : null;
      }
      const origin = e.origin ?? "center";
      const [ou, ov] =
        origin === "box"
          ? [rnd(9), rnd(10)]
          : origin === "top"
            ? [rnd(9), 0]
            : origin === "bottom"
              ? [rnd(9), 1]
              : origin === "left"
                ? [0, rnd(10)]
                : origin === "right"
                  ? [1, rnd(10)]
                  : [0.5, 0.5];
      out.push({
        shape: e.shape ?? "circle",
        image: e.image,
        origin,
        ou,
        ov,
        glyphPick: rnd(9),
        dx: vx0 * travel,
        dy: vy0 * travel + 0.5 * g * t * t,
        size,
        rotation,
        opacity,
        color,
        blur: (e.blur ?? 0) * fontSize,
        vx: vx0 * decay,
        vy: vy0 * decay + g * t,
        stretch: e.stretch ?? 0,
        z: e.z ?? "front",
      });
    }
  }
}

function sampleImage(
  layer: FxImageLayer,
  timing: FxTiming,
  elapsed: number,
  fontSize: number,
  textGone: boolean,
): FxImageSample {
  let pose = restPose();
  const intro = layer.intro;
  const outro = layer.outro;
  const introMs = intro ? intro.durationMs : 0;
  if (intro && elapsed < introMs) {
    pose = motionPose(intro, introMs <= 0 ? 1 : elapsed / introMs, 0, 0, 1, fontSize);
  } else if (outro) {
    const outroMs = Math.min(outro.durationMs, timing.spanMs);
    const start = timing.spanMs - outroMs;
    if (elapsed >= start) {
      pose = motionPose(outro, outroMs <= 0 ? 1 : (elapsed - start) / outroMs, 0, 0, 1, fontSize);
    }
  }
  if (layer.hold && elapsed >= timing.introMs && elapsed < timing.spanMs - timing.outroMs) {
    applyHold(pose, layer.hold, elapsed - timing.introMs, 0, 0, fontSize);
  }
  if (!outro && textGone) pose.opacity = 0;
  return {
    layer,
    opacity: clamp01(pose.opacity * (layer.opacity ?? 1)),
    dx: pose.dx,
    dy: pose.dy,
    scale: pose.scale,
    sx: pose.sx,
    sy: pose.sy,
    rotation: pose.rotation + ((layer.rotation ?? 0) * Math.PI) / 180,
  };
}

/** Image and sprite paths a template needs (for preloading). */
export function fxImageUrls(fx: TextFx): string[] {
  const urls = (fx.images ?? []).map((l) => l.url);
  for (const e of fx.particles ?? []) {
    if (e.shape === "image" && e.image) urls.push(e.image);
  }
  return urls;
}
