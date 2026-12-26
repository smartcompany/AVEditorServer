/**
 * Draws a moving effect like the app does (video_effect_paint.dart). Amount,
 * size, colours and motion are the same; where each shape sits differs, since
 * Dart's random numbers cannot be repeated here.
 */

import type { EffectShape, VideoEffectItem } from "@/lib/video-effects";
import { seededRandom } from "@/lib/auto-cut-preview";

const CELL = 128;
const sprites = new Map<string, HTMLCanvasElement>();

/** [seconds] after the effect started. */
export function paintVideoEffect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  effect: VideoEffectItem,
  seconds: number,
) {
  const time = ((seconds * 1000) % effect.loopMs) / effect.loopMs;
  effect.layers.forEach((layer, index) => {
    const random = seededRandom((index + 1) * 1000 + layer.count);
    const [driftX, driftY] = layer.drift;
    const still = driftX === 0 && driftY === 0;
    for (let i = 0; i < layer.count; i++) {
      const phase = random();
      const startX = random() - driftX / 2;
      const startY = random() - driftY / 2;
      const weight = random();
      const angle = random();
      const color = layer.colors[Math.floor(random() * layer.colors.length)];

      const life = (time * layer.cycles + phase) % 1;
      const shown = still
        ? Math.sin(Math.PI * life) ** 2
        : Math.min(1, 5 * Math.min(life, 1 - life));
      const x = startX + driftX * life + layer.sway * Math.sin(2 * Math.PI * (life + phase));
      const y = startY + driftY * life;
      const [smallest, largest] = layer.size;
      const wide =
        (smallest + (largest - smallest) * weight * weight) *
        Math.min(w, h) *
        (layer.shape === "sparkle" ? 0.4 + 0.6 * shown : 1);

      ctx.save();
      ctx.globalAlpha = shown * layer.opacity;
      ctx.translate(x * w, y * h);
      if (layer.spin !== 0) ctx.rotate(2 * Math.PI * (angle + layer.spin * life));
      ctx.drawImage(sprite(layer.shape, color), -wide / 2, -wide / 2, wide, wide);
      ctx.restore();
    }
  });
}

function sprite(shape: EffectShape, color: string): HTMLCanvasElement {
  const key = `${shape} ${color}`;
  let canvas = sprites.get(key);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = CELL;
    canvas.height = CELL;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(CELL / 2, CELL / 2);
    drawShape(ctx, shape);
    // Tints the white drawing and keeps its transparency.
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = color;
    ctx.fillRect(-CELL / 2, -CELL / 2, CELL, CELL);
    sprites.set(key, canvas);
  }
  return canvas;
}

function drawShape(ctx: CanvasRenderingContext2D, shape: EffectShape) {
  const r = CELL / 2 - 3;
  const disc = (radius: number, alphas: number[], stops: number[]) => {
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    alphas.forEach((alpha, i) => fill.addColorStop(stops[i], `rgba(255,255,255,${alpha})`));
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.beginPath();
  switch (shape) {
    case "sparkle":
      disc(r * 0.6, [0.55, 0.16, 0], [0, 0.4, 1]);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(0, -r);
      for (let i = 0; i < 4; i++) {
        const end = (i * Math.PI) / 2;
        const dent = ((i - 0.5) * Math.PI) / 2;
        ctx.quadraticCurveTo(
          Math.cos(dent) * r * 0.1, Math.sin(dent) * r * 0.1,
          Math.cos(end) * r, Math.sin(end) * r,
        );
      }
      ctx.fill();
      disc(r * 0.14, [1, 1], [0, 1]);
      return;
    case "dot":
      disc(r, [1, 0.95, 0.3, 0], [0, 0.35, 0.6, 1]);
      return;
    case "glow":
      disc(r, [1, 0.78, 0.37, 0.1, 0], [0, 0.25, 0.5, 0.75, 1]);
      return;
    case "ring":
      disc(r - 2, [0.35, 0.35], [0, 1]);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
      ctx.stroke();
      return;
    case "heart":
      ctx.moveTo(0, r * 0.85);
      ctx.bezierCurveTo(-r * 1.5, -r * 0.1, -r * 0.75, -r * 1.15, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.75, -r * 1.15, r * 1.5, -r * 0.1, 0, r * 0.85);
      break;
    case "petal":
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 0.95, r * 0.3, -r * 0.6, -r * 0.8, -r * 0.15, -r * 0.85);
      ctx.lineTo(0, -r * 0.62);
      ctx.lineTo(r * 0.15, -r * 0.85);
      ctx.bezierCurveTo(r * 0.6, -r * 0.8, r * 0.95, r * 0.3, 0, r * 0.9);
      break;
    case "paper":
      ctx.rect(-r * 0.4, -r * 0.75, r * 0.8, r * 1.5);
      break;
  }
  ctx.fillStyle = "#fff";
  ctx.fill();
}
