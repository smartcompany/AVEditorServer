import type { CSSProperties } from "react";
import type { TransitionLayerDto } from "@/lib/transitions";

export type LayerPose = {
  opacity: number;
  scale: number;
  translateX: number;
  translateY: number;
  rotation: number;
  /** Turns around Y. The back face is the other clip. */
  rotationY: number;
  /** Concentric wave progress. 0 = A, 1 = B. */
  ripple: number;
  blur: number;
  brightness: number;
  blurMode: string;
  /** 0 = full, 1 = fully wiped away. */
  wipe: number;
  /** Edge erased first: left | right | top | bottom. */
  wipeEdge: string;
};

export type LayerEvaluation = {
  a: LayerPose;
  b: LayerPose;
};

const identityPose = (): LayerPose => ({
  opacity: 1,
  scale: 1,
  translateX: 0,
  translateY: 0,
  rotation: 0,
  rotationY: 0,
  ripple: 0,
  blur: 0,
  brightness: 0,
  blurMode: "",
  wipe: 0,
  wipeEdge: "left",
});

function ease(easing: string | undefined, t: number): number {
  const u = Math.min(1, Math.max(0, t));
  switch ((easing ?? "linear").toLowerCase()) {
    case "easein":
      return u * u;
    case "easeout":
      return 1 - (1 - u) * (1 - u);
    case "easeinout":
      return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    default:
      return u;
  }
}

function propertyIdentity(property: string): number {
  if (property === "opacity" || property === "scale") return 1;
  return 0;
}

function resolveEndpoint(
  authored: number,
  layer: TransitionLayerDto,
  parameters: Record<string, number>,
): number {
  const key = layer.param;
  if (!key) return authored;
  const amount = Math.min(1, Math.max(0, parameters[key] ?? 1));
  const id = propertyIdentity(layer.property);
  return id + (authored - id) * amount;
}

function applyProperty(
  pose: LayerPose,
  layer: TransitionLayerDto,
  value: number,
): LayerPose {
  switch (layer.property) {
    case "opacity":
      return { ...pose, opacity: Math.min(1, Math.max(0, value)) };
    case "scale":
      return { ...pose, scale: value };
    case "translateX":
      return { ...pose, translateX: value };
    case "translateY":
      return { ...pose, translateY: value };
    case "rotation":
      return { ...pose, rotation: value };
    case "rotationY":
      return { ...pose, rotationY: value };
    case "ripple":
      return { ...pose, ripple: Math.min(1, Math.max(0, value)) };
    case "blur":
      return {
        ...pose,
        blur: value,
        blurMode: (layer.mode ?? pose.blurMode).toLowerCase(),
      };
    case "brightness":
      return { ...pose, brightness: value };
    case "wipe":
      return {
        ...pose,
        wipe: Math.min(1, Math.max(0, value)),
        wipeEdge: (layer.mode ?? pose.wipeEdge ?? "left").toLowerCase(),
      };
    default:
      return pose;
  }
}

const HELD_BEFORE_START = new Set<string>([
  "scale",
  "rotation",
  "translateX",
  "translateY",
  "blur",
]);

/** Mirrors Flutter `evaluateTransitionLayers` for dashboard preview. */
export function evaluateTransitionLayers(
  layers: TransitionLayerDto[],
  t: number,
  parameters: Record<string, number> = {},
): LayerEvaluation {
  const progress = Math.min(1, Math.max(0, t));
  const frameLayers = layers.filter((layer) => !layer.grid);
  if (frameLayers.length === 0 && layers.some((layer) => layer.grid)) {
    return { a: identityPose(), b: identityPose() };
  }
  let a = identityPose();
  let b = { ...identityPose(), opacity: 0 };

  const hasOpacity = frameLayers.some((l) => l.property === "opacity");
  let aOpacitySet = false;
  let bOpacitySet = false;

  // The incoming clip can already show before one of its moves starts; it
  // waits at that move's first value instead of flashing full size.
  const written = new Set<string>();
  for (const layer of frameLayers) {
    const target = layer.target ?? "A";
    if (target === "A" || written.has(layer.property)) continue;
    written.add(layer.property);
    if (target !== "B" || progress >= Math.min(1, Math.max(0, layer.start ?? 0))) continue;
    if (!HELD_BEFORE_START.has(layer.property)) continue;
    b = applyProperty(b, layer, resolveEndpoint(layer.from, layer, parameters));
  }
  // Only a side with no opacity layer at all mirrors the other.
  const authorsOpacity = (side: "A" | "B") =>
    frameLayers.some(
      (l) => l.property === "opacity" && ["both", side].includes(l.target ?? "A"),
    );

  for (const layer of frameLayers) {
    const windowStart = Math.min(1, Math.max(0, layer.start ?? 0));
    if (progress < windowStart) continue;

    const start = windowStart;
    const endRaw = layer.end ?? 1;
    const end = endRaw < start ? start : Math.min(1, Math.max(0, endRaw));
    const from = resolveEndpoint(layer.from, layer, parameters);
    const to = resolveEndpoint(layer.to, layer, parameters);
    let value: number;
    if (progress <= start) value = from;
    else if (progress >= end || end <= start) value = to;
    else {
      const local = (progress - start) / (end - start);
      value = from + (to - from) * ease(layer.easing, local);
    }

    const target = layer.target ?? "A";
    if (target === "A" || target === "both") {
      a = applyProperty(a, layer, value);
      if (layer.property === "opacity") aOpacitySet = true;
    }
    if (target === "B" || target === "both") {
      b = applyProperty(b, layer, value);
      if (layer.property === "opacity") bOpacitySet = true;
    }
  }

  if (!hasOpacity) {
    const solid = frameLayers.some(
      (l) =>
        l.property === "translateX" ||
        l.property === "translateY" ||
        l.property === "rotation" ||
        l.property === "rotationY" ||
        l.property === "ripple" ||
        l.property === "wipe",
    );
    if (solid) {
      a = { ...a, opacity: 1 };
      b = { ...b, opacity: 1 };
    } else {
      a = { ...a, opacity: 1 - progress };
      b = { ...b, opacity: progress };
    }
  } else if (aOpacitySet && !authorsOpacity("B")) {
    b = {
      ...b,
      opacity: Math.min(1, Math.max(0, 1 - a.opacity)),
    };
  } else if (bOpacitySet && !authorsOpacity("A")) {
    a = {
      ...a,
      opacity: Math.min(1, Math.max(0, 1 - b.opacity)),
    };
  }

  return { a, b };
}

function layerValue(
  layer: TransitionLayerDto,
  t: number,
  parameters: Record<string, number>,
): number | null {
  const progress = Math.min(1, Math.max(0, t));
  const start = Math.min(1, Math.max(0, layer.start ?? 0));
  if (progress < start) return null;
  const endRaw = layer.end ?? 1;
  const end = endRaw < start ? start : Math.min(1, Math.max(0, endRaw));
  const from = resolveEndpoint(layer.from, layer, parameters);
  const to = resolveEndpoint(layer.to, layer, parameters);
  if (progress <= start) return from;
  if (progress >= end || end <= start) return to;
  const local = (progress - start) / (end - start);
  return from + (to - from) * ease(layer.easing, local);
}

function applyLayerOnto(
  evaluation: LayerEvaluation,
  layer: TransitionLayerDto,
  t: number,
  parameters: Record<string, number>,
): LayerEvaluation {
  const value = layerValue(layer, t, parameters);
  if (value == null) return evaluation;
  const target = layer.target ?? "A";
  return {
    a:
      target === "A" || target === "both"
        ? applyProperty(evaluation.a, layer, value)
        : evaluation.a,
    b:
      target === "B" || target === "both"
        ? applyProperty(evaluation.b, layer, value)
        : evaluation.b,
  };
}

/** 0…0.95. Share of the timeline used to spread cell start times. */
export function gridCellProgress(
  index: number,
  t: number,
  stagger: number,
): number {
  const progress = Math.min(1, Math.max(0, t));
  const spread = Math.min(0.95, Math.max(0, stagger));
  if (spread <= 0.0001) return progress;
  const phase = (index * 0.618033988749895) % 1;
  const start = phase * spread;
  return Math.min(1, Math.max(0, (progress - start) / (1 - spread)));
}

/** Past a quarter turn the other clip faces the camera. */
export function rotationYFace(turns: number): {
  showBack: boolean;
  faceRadians: number;
} {
  const angle = turns * Math.PI * 2;
  const showBack = Math.cos(angle) < 0;
  const face = showBack ? (angle > 0 ? angle - Math.PI : angle + Math.PI) : angle;
  return { showBack, faceRadians: face };
}

export function layerUsesCellPaint(layers: TransitionLayerDto[]): boolean {
  return layers.some((layer) => layer.grid || layer.property === "rotationY");
}

/** One cell of a gridded (or whole-frame rotationY) transition. */
export function evaluateGridCell(
  layers: TransitionLayerDto[],
  t: number,
  index: number,
  parameters: Record<string, number> = {},
): LayerEvaluation {
  const gridLayers = layers.filter((layer) => layer.grid);
  const cellLayers = gridLayers.length
    ? gridLayers
    : layers.filter((layer) => layer.property === "rotationY");
  const baseLayers = layers.filter((layer) => !cellLayers.includes(layer));
  let evaluation = baseLayers.length
    ? evaluateTransitionLayers(baseLayers, t, parameters)
    : { a: identityPose(), b: identityPose() };
  for (const layer of cellLayers) {
    const cellT = gridCellProgress(index, t, layer.grid?.stagger ?? 0);
    evaluation = applyLayerOnto(evaluation, layer, cellT, parameters);
  }
  return evaluation;
}

/** Grid gaps open from 0 and close again (Flutter `gridGapOpening`). */
export function gridGapOpening(t: number): number {
  const x = Math.min(1, Math.max(0, Math.min(t, 1 - t) / 0.2));
  return x * x * (3 - 2 * x);
}

export function gridLayout(layers: TransitionLayerDto[]): {
  columns: number;
  rows: number;
  gap: number;
} {
  const grid = layers.find((layer) => layer.grid)?.grid;
  const axis = (raw: number | undefined, fallback: number) => {
    const n = raw == null ? fallback : Math.round(raw);
    return Math.min(8, Math.max(1, n));
  };
  if (!grid) return { columns: 1, rows: 1, gap: 0 };
  return {
    columns: axis(grid.columns, 4),
    rows: axis(grid.rows, 4),
    gap: Math.min(0.4, Math.max(0, grid.gap ?? 0)),
  };
}

function isActivelyTransformed(pose: LayerPose): boolean {
  return (
    Math.abs(pose.rotation) > 0.001 ||
    Math.abs(pose.rotationY) > 0.001 ||
    Math.abs(pose.scale - 1) > 0.01 ||
    Math.abs(pose.translateX) > 0.01 ||
    Math.abs(pose.translateY) > 0.01 ||
    pose.wipe > 0.001
  );
}

/**
 * Paint order from catalog: last layer with `target` `A` or `B` is on top
 * (`both` does not change order). Put the mover last. Identity layers on the
 * other clip document the backdrop without needing client inference.
 */
export function aShouldPaintOnTop(
  evalResult: LayerEvaluation,
  layers: TransitionLayerDto[] = [],
): boolean {
  if (layers.length > 0) {
    let top: "A" | "B" | null = null;
    for (const layer of layers) {
      const t = layer.target ?? "A";
      if (t === "A" || t === "B") top = t;
    }
    if (top == null) return false;
    return top === "A";
  }
  return (
    isActivelyTransformed(evalResult.a) && !isActivelyTransformed(evalResult.b)
  );
}

/** CSS inset for wipe: amount 0 = full, 1 = gone. Edge = side erased first. */
export function wipeClipPath(wipe: number, edge: string): string | undefined {
  const w = Math.min(1, Math.max(0, wipe));
  if (w <= 0.001) return undefined;
  const pct = `${(w * 100).toFixed(2)}%`;
  switch ((edge || "left").toLowerCase()) {
    case "right":
      return `inset(0 ${pct} 0 0)`;
    case "top":
      return `inset(${pct} 0 0 0)`;
    case "bottom":
      return `inset(0 0 ${pct} 0)`;
    case "left":
    default:
      return `inset(0 0 0 ${pct})`;
  }
}

export function poseToCss(pose: LayerPose): CSSProperties {
  const blur =
    pose.blurMode === "zoom"
      ? Math.abs(pose.blur) * 0.35
      : Math.abs(pose.blur);
  const zoomExtra =
    pose.blurMode === "zoom" ? 1 + Math.min(1, Math.abs(pose.blur) / 18) * 0.08 : 1;
  return {
    opacity: pose.opacity,
    transform: [
      `translate(${pose.translateX * 100}%, ${pose.translateY * 100}%)`,
      `rotate(${pose.rotation * 360}deg)`,
      `rotateY(${pose.rotationY * 360}deg)`,
      `scale(${pose.scale * zoomExtra})`,
    ].join(" "),
    filter: blur > 0.3 ? `blur(${blur}px)` : undefined,
    clipPath: wipeClipPath(pose.wipe, pose.wipeEdge),
  };
}

/** Matches Flutter Curves.easeInOutCubic. */
export function easeInOutCubic(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

/** Matches Flutter Curves.easeOutCubic. */
export function easeOutCubic(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - u, 3);
}

/**
 * CSS circle() % radius covers corners at 70.71% (half-diagonal vs
 * sqrt(w²+h²)/√2). Matches Flutter iris maxR = half diagonal.
 */
export function circleClipRadiusPct(t: number): number {
  return Math.min(1, Math.max(0, t)) * 70.71;
}

export type NamedPreview =
  | {
      kind: "circleopen" | "circleclose";
    }
  | {
      kind: "doorway";
      incomingScaleFrom: number;
      incomingScaleTo: number;
    }
  | {
      kind: "puzzle";
      reverse: boolean;
    };

/**
 * Dashboard preview for effects that are not fully described by layers
 * (circle xfade names, doorway / puzzle role compositors). Prefer
 * `effect.kind` / `customId`; fall back to ffmpegName only when layers
 * are empty so spinin/spinout (ffmpeg circle* + layers) stay layer-driven.
 */
export function resolveNamedPreview(item: {
  id?: string;
  ffmpegName?: string;
  customId?: string;
  effect?: Record<string, unknown> | null;
  layers?: unknown[] | null;
}): NamedPreview | null {
  const effect = item.effect ?? undefined;
  const effectKind =
    typeof effect?.kind === "string" ? effect.kind.toLowerCase() : "";
  const custom = (item.customId ?? "").toLowerCase();

  if (effectKind === "doorway" || custom === "doorway") {
    const from =
      typeof effect?.incomingScaleFrom === "number"
        ? effect.incomingScaleFrom
        : 0.84;
    const to =
      typeof effect?.incomingScaleTo === "number"
        ? effect.incomingScaleTo
        : 1;
    return { kind: "doorway", incomingScaleFrom: from, incomingScaleTo: to };
  }
  if (effectKind === "puzzle" || custom === "puzzle") {
    return { kind: "puzzle", reverse: Boolean(effect?.reverse) };
  }

  const layers = item.layers ?? [];
  if (layers.length > 0) return null;

  const token = `${item.id ?? ""} ${item.ffmpegName ?? ""}`.toLowerCase();
  if (token.includes("circleclose")) return { kind: "circleclose" };
  if (
    token.includes("circleopen") ||
    token.includes("radial") ||
    /\bcircle\b/.test(token)
  ) {
    return { kind: "circleopen" };
  }
  return null;
}

/**
 * Ripple field at pixel (x, y) of a w×h frame — identical to the app's
 * renderers (iOS composeRipple, Android blend shader mode 6):
 *  - wave front = progress × diagonal × 0.62, ring width = shorter side × 0.16
 *  - three decaying crests displace pixels radially (bend), strength
 *    = shorter side × 0.09 × (intensity / 0.7)
 *  - inside the front the incoming clip shows, with a linear edge from
 *    front − 0.9·ring to front + 0.2·ring.
 * Returns the sample offset (sample at x − dx, y − dy) and the B mix.
 */
export function rippleField(
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  intensity = 0.7,
): { dx: number; dy: number; mix: number } {
  const p = Math.min(1, Math.max(0, progress));
  const side = Math.min(w, h);
  const front = p * Math.hypot(w, h) * 0.62;
  const ring = side * 0.16;
  const sigma = Math.max(ring * 0.42, 1);
  const env = Math.sin(p * Math.PI);
  const px = x - w / 2;
  const py = y - h / 2;
  const r = Math.hypot(px, py);
  let mag = 0;
  if (r > 0.5) {
    for (let k = 0; k < 3; k++) {
      const crest = front - k * ring * 0.72;
      const dist = r - crest;
      const band = Math.exp(-(dist * dist) / (sigma * sigma));
      const wave = Math.sin((dist / Math.max(ring, 1)) * Math.PI * 2);
      mag += wave * band * env * (k === 0 ? 1 : 0.45);
    }
    mag = Math.min(1, Math.max(-1, mag));
  }
  const shift = mag * side * 0.09 * (intensity / 0.7);
  const dx = r > 0.5 ? (px / r) * shift : 0;
  const dy = r > 0.5 ? (py / r) * shift : 0;
  const inner = front - ring * 0.9;
  const outer = front + ring * 0.2;
  const mix = Math.min(1, Math.max(0, (outer - r) / Math.max(outer - inner, 0.5)));
  return { dx, dy, mix };
}

/**
 * Same as the app's `transitionLayersOverlap`: both clips stay stacked on the
 * same frame (no slide, wipe, flip, ripple or grid).
 */
export function layersOverlap(layers: TransitionLayerDto[] = []): boolean {
  if (topSpinsPastFade(layers)) return false;
  return !layers.some(
    (l) =>
      Boolean(l.grid) ||
      l.property === "translateX" ||
      l.property === "translateY" ||
      l.property === "wipe" ||
      l.property === "rotationY" ||
      l.property === "ripple",
  );
}

/**
 * The top clip still turns after the clip under it has faded out. It does not
 * cover the frame then, so the faded clip must really be gone.
 */
function topSpinsPastFade(layers: TransitionLayerDto[]): boolean {
  const target = (l: TransitionLayerDto) => l.target ?? "A";
  const top = layers.map(target).filter((t) => t !== "both").at(-1);
  if (!top) return false;
  const fade = layers
    .filter(
      (l) =>
        l.property === "opacity" &&
        target(l) !== top &&
        target(l) !== "both" &&
        l.to <= 0,
    )
    .at(-1);
  if (!fade) return false;
  return layers.some(
    (l) =>
      l.property === "rotation" &&
      target(l) === top &&
      l.from !== l.to &&
      (l.end ?? 1) > (fade.end ?? 1),
  );
}

/**
 * App no-dip rule (spec §4.4b): when the clips overlap, the bottom clip is
 * drawn at min(1, bottom + top) opacity so a cross-fade never dims toward
 * black mid-way. The app (preview + export) does this; the dashboard must too.
 */
export function applyNoDip(
  evaluation: LayerEvaluation,
  layers: TransitionLayerDto[] = [],
): LayerEvaluation {
  if (layers.length === 0 || !layersOverlap(layers)) return evaluation;
  if (aShouldPaintOnTop(evaluation, layers)) {
    return {
      ...evaluation,
      b: { ...evaluation.b, opacity: Math.min(1, evaluation.b.opacity + evaluation.a.opacity) },
    };
  }
  return {
    ...evaluation,
    a: { ...evaluation.a, opacity: Math.min(1, evaluation.a.opacity + evaluation.b.opacity) },
  };
}
