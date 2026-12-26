/**
 * Draws a catalog transition between two real pictures. Follows the app's
 * preview (transition_layer_runtime.dart) with the shared layer maths of
 * transition-layer-runtime.ts. Doorway and puzzle are left out: both are paid,
 * and auto cut only uses free transitions.
 */

import type { TransitionItemDto, TransitionLayerDto } from "@/lib/transitions";
import {
  aShouldPaintOnTop,
  applyNoDip,
  evaluateGridCell,
  evaluateTransitionLayers,
  gridGapOpening,
  gridLayout,
  layerUsesCellPaint,
  resolveNamedPreview,
  rippleField,
  rotationYFace,
  type LayerPose,
} from "@/lib/transition-layer-runtime";

/** Sizes in the catalog (blur, perspective) are for a phone this wide. */
const PHONE_WIDTH = 390;

type Box = { x: number; y: number; w: number; h: number };

function makeCanvas(w: number, h: number, readsPixels = false) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d", { willReadFrequently: readsPixels })!;
  return { canvas, ctx };
}

type Layer = ReturnType<typeof makeCanvas>;

export class TransitionPainter {
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.a = makeCanvas(w, h);
    this.b = makeCanvas(w, h);
    this.posed = makeCanvas(w, h);
    this.soft = makeCanvas(w, h);
    this.small = makeCanvas(w, h);
    this.smallA = makeCanvas(w / 2, h / 2, true);
    this.smallB = makeCanvas(w / 2, h / 2, true);
  }

  readonly w: number;
  readonly h: number;
  /** The leaving and the entering picture: draw them here first. */
  readonly a: Layer;
  readonly b: Layer;
  private readonly posed: Layer;
  private readonly soft: Layer;
  private readonly small: Layer;
  private readonly smallA: Layer;
  private readonly smallB: Layer;

  /** Paints [item] at progress [t] (0 = only a, 1 = only b). */
  paint(ctx: CanvasRenderingContext2D, item: TransitionItemDto, t: number) {
    const { w, h } = this;
    const layers = item.layers ?? [];
    const params: Record<string, number> = {};
    for (const [key, def] of Object.entries(item.parameters ?? {})) params[key] = def.default;

    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);

    const named = resolveNamedPreview(item);
    if (named?.kind === "circleopen" || named?.kind === "circleclose") {
      this.circle(ctx, t, named.kind === "circleopen");
      return;
    }
    if (layerUsesCellPaint(layers)) {
      this.cells(ctx, layers, t, params);
      return;
    }

    const evaluation = applyNoDip(evaluateTransitionLayers(layers, t, params), layers);
    if (layers.some((layer) => layer.property === "ripple")) {
      this.ripple(ctx, evaluation.a.ripple, params.intensity);
      return;
    }
    const { a, b } = evaluation;
    // A dip on both sides is one veil over everything, not two half ones.
    const veil = a.brightness !== 0 && Math.abs(a.brightness - b.brightness) < 0.02;
    const poseA = veil ? { ...a, brightness: 0 } : a;
    const poseB = veil ? { ...b, brightness: 0 } : b;
    if (aShouldPaintOnTop(evaluation, layers)) {
      this.pose(ctx, this.b.canvas, poseB);
      this.pose(ctx, this.a.canvas, poseA);
    } else {
      this.pose(ctx, this.a.canvas, poseA);
      this.pose(ctx, this.b.canvas, poseB);
    }
    if (veil) fillVeil(ctx, a.brightness, w, h);
  }

  private pose(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, pose: LayerPose) {
    if (pose.opacity <= 0.001) return;
    const { w, h } = this;
    const out = this.posed.ctx;
    out.clearRect(0, 0, w, h);
    out.save();
    if (pose.wipe > 0.001) {
      const box = wiped({ x: 0, y: 0, w, h }, pose);
      out.beginPath();
      out.rect(box.x, box.y, box.w, box.h);
      out.clip();
    }
    out.translate(w / 2 + pose.translateX * w, h / 2 + pose.translateY * h);
    out.rotate(pose.rotation * Math.PI * 2);
    out.scale(pose.scale, pose.scale);
    out.drawImage(this.blurred(picture, pose), -w / 2, -h / 2, w, h);
    out.restore();
    if (pose.brightness !== 0) fillVeil(out, pose.brightness, w, h);

    ctx.globalAlpha = Math.min(1, pose.opacity);
    ctx.drawImage(this.posed.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  /** Blur by shrinking and enlarging: Safari has no canvas filter. */
  private blurred(picture: HTMLCanvasElement, pose: LayerPose): HTMLCanvasElement {
    const strength = Math.abs(pose.blur);
    if (strength <= 0.3) return picture;
    const { w, h } = this;
    const zoom = pose.blurMode === "zoom";
    const out = this.soft.ctx;
    out.clearRect(0, 0, w, h);
    out.drawImage(picture, 0, 0);
    if (zoom) {
      const amount = Math.min(1, strength / 18);
      out.globalAlpha = 0.18 * amount;
      for (let i = 1; i <= 3; i++) {
        const grown = 1 + amount * 0.12 * i;
        out.drawImage(picture, (w - w * grown) / 2, (h - h * grown) / 2, w * grown, h * grown);
      }
      out.globalAlpha = 1;
    }
    const sigma = (zoom ? strength * 0.35 : strength) * (w / PHONE_WIDTH);
    // Halving again and again keeps it smooth; one big step would shimmer.
    const small = this.small;
    let factor = 1;
    small.ctx.globalCompositeOperation = "copy";
    small.ctx.drawImage(this.soft.canvas, 0, 0);
    while (factor > 1 / (1 + sigma)) {
      const next = Math.max(factor / 2, 1 / (1 + sigma));
      small.ctx.drawImage(
        small.canvas,
        0, 0, w * factor, h * factor,
        0, 0, w * next, h * next,
      );
      factor = next;
    }
    out.imageSmoothingQuality = "high";
    // Half a pixel in, so the empty rest of the small canvas never shows.
    const sw = Math.max(1, w * factor - 1);
    const sh = Math.max(1, h * factor - 1);
    out.drawImage(small.canvas, 0.5, 0.5, sw, sh, 0, 0, w, h);
    return this.soft.canvas;
  }

  private circle(ctx: CanvasRenderingContext2D, t: number, open: boolean) {
    const { w, h } = this;
    ctx.drawImage(open ? this.a.canvas : this.b.canvas, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, (open ? t : 1 - t) * (Math.hypot(w, h) / 2), 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(open ? this.b.canvas : this.a.canvas, 0, 0);
    ctx.restore();
  }

  private cells(
    ctx: CanvasRenderingContext2D,
    layers: TransitionLayerDto[],
    t: number,
    params: Record<string, number>,
  ) {
    const { columns, rows, gap: widest } = gridLayout(layers);
    const gap = widest * gridGapOpening(t);
    const turning = layers.filter((layer) => layer.property === "rotationY");
    const front = turning.map((layer) => layer.target ?? "A").filter((side) => side !== "both").at(-1);
    const w = this.w / columns;
    const h = this.h / rows;
    for (let index = 0; index < columns * rows; index++) {
      const box = {
        x: (index % columns) * w + w * gap,
        y: Math.floor(index / columns) * h + h * gap,
        w: w * (1 - gap * 2),
        h: h * (1 - gap * 2),
      };
      const evaluation = evaluateGridCell(layers, t, index, params);
      if (turning.length > 0) {
        const face = rotationYFace(
          front === "B" ? evaluation.b.rotationY : evaluation.a.rotationY,
        );
        const showB = front === "B" ? !face.showBack : face.showBack;
        this.cell(ctx, box, showB ? "b" : "a", showB ? evaluation.b : evaluation.a, face.faceRadians);
      } else if (aShouldPaintOnTop(evaluation, layers)) {
        this.cell(ctx, box, "b", evaluation.b, 0);
        this.cell(ctx, box, "a", evaluation.a, 0);
      } else {
        this.cell(ctx, box, "a", evaluation.a, 0);
        this.cell(ctx, box, "b", evaluation.b, 0);
      }
    }
  }

  private cell(
    ctx: CanvasRenderingContext2D,
    box: Box,
    side: "a" | "b",
    pose: LayerPose,
    turn: number,
  ) {
    const part = wiped(box, pose);
    if (pose.opacity <= 0.001 || part.w < 0.5 || part.h < 0.5) return;
    const picture = this[side].canvas;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    ctx.save();
    ctx.globalAlpha = Math.min(1, pose.opacity);
    ctx.translate(cx + pose.translateX * box.w, cy + pose.translateY * box.h);
    if (turn === 0) {
      ctx.rotate(pose.rotation * Math.PI * 2);
      ctx.scale(pose.scale, pose.scale);
      ctx.drawImage(picture, part.x, part.y, part.w, part.h, part.x - cx, part.y - cy, part.w, part.h);
    } else {
      // Upright strips, each as large as its distance makes it look.
      const depth = 0.0014 * (PHONE_WIDTH / this.w);
      const strips = Math.max(8, Math.ceil(part.w / 6));
      const place = (x: number) => {
        const grown = 1 / (1 - depth * x * pose.scale * Math.sin(turn));
        return { x: x * pose.scale * Math.cos(turn) * grown, grown: grown * pose.scale };
      };
      for (let i = 0; i < strips; i++) {
        const sx = part.x + (part.w * i) / strips;
        const from = place(sx - cx);
        const to = place(sx + part.w / strips - cx);
        const grown = (from.grown + to.grown) / 2;
        ctx.drawImage(
          picture,
          sx, part.y, part.w / strips, part.h,
          // A little wider, or thin lines show between the strips.
          from.x, (part.y - cy) * grown, to.x - from.x + 0.6, part.h * grown,
        );
      }
    }
    ctx.restore();
  }

  private ripple(ctx: CanvasRenderingContext2D, progress: number, intensity?: number) {
    const { width: w, height: h } = this.smallA.canvas;
    this.smallA.ctx.drawImage(this.a.canvas, 0, 0, w, h);
    this.smallB.ctx.drawImage(this.b.canvas, 0, 0, w, h);
    const a = this.smallA.ctx.getImageData(0, 0, w, h).data;
    const b = this.smallB.ctx.getImageData(0, 0, w, h).data;
    const out = this.smallA.ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const { dx, dy, mix } = rippleField(x + 0.5, y + 0.5, w, h, progress, intensity);
        const sx = Math.min(w - 1, Math.max(0, Math.round(x - dx)));
        const sy = Math.min(h - 1, Math.max(0, Math.round(y - dy)));
        const from = (sy * w + sx) * 4;
        const to = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          out.data[to + c] = a[from + c] * (1 - mix) + b[from + c] * mix;
        }
        out.data[to + 3] = 255;
      }
    }
    this.smallA.ctx.putImageData(out, 0, 0);
    ctx.drawImage(this.smallA.canvas, 0, 0, this.w, this.h);
  }
}

function fillVeil(ctx: CanvasRenderingContext2D, brightness: number, w: number, h: number) {
  ctx.globalAlpha = Math.min(1, Math.abs(brightness));
  ctx.fillStyle = brightness > 0 ? "#fff" : "#000";
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}

/** What a wipe leaves of [box]. */
function wiped(box: Box, pose: LayerPose): Box {
  const kept = 1 - pose.wipe;
  switch (pose.wipeEdge) {
    case "right":
      return { ...box, w: box.w * kept };
    case "top":
      return { ...box, y: box.y + box.h * pose.wipe, h: box.h * kept };
    case "bottom":
      return { ...box, h: box.h * kept };
    default:
      return { ...box, x: box.x + box.w * pose.wipe, w: box.w * kept };
  }
}
