"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  evaluateTextFx,
  fxImageUrls,
  fxMotionMs,
  fxTiming,
  type FxAnchor,
  type FxFrame,
  type FxLine,
  type FxParticle,
  type TextFx,
} from "@/lib/text-fx";
import { GlyphText, type GlyphCss } from "./GlyphText";

/** Rest between intro and outro in the dashboard loop. */
const REST_MS = 1500;
/** Empty beat before the loop starts again. */
const GAP_MS = 500;

const ANCHORS: Record<FxAnchor, [number, number]> = {
  center: [0, 0],
  top: [0, -1],
  bottom: [0, 1],
  left: [-1, 0],
  right: [1, 0],
  topLeft: [-1, -1],
  topRight: [1, -1],
  bottomLeft: [-1, 1],
  bottomRight: [1, 1],
};

/** Catalog-relative picture path → URL on this site. */
const assetUrl = (url: string) =>
  url.startsWith("http://") || url.startsWith("https://") ? url : `/${url.replace(/^\/+/, "")}`;

type Geometry = {
  /** Block rect inside the stage. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Glyph centres relative to the block, by grapheme index. */
  centers: ({ x: number; y: number } | null)[];
};

/**
 * Text FX template preview for the dashboard: plays intro → rest → outro in
 * a loop with the same evaluator as the app (particles land in the same
 * places). [textCss] / [boxCss] are the look from the text tab's previewCss.
 */
export function FxTextPreview({
  fx,
  text,
  fontPx,
  accent,
  textCss,
  boxCss,
  stageStyle,
  playKey,
}: {
  fx: TextFx;
  text: string;
  fontPx: number;
  accent: string;
  textCss: GlyphCss;
  boxCss: CSSProperties;
  stageStyle: CSSProperties;
  /** Changing it restarts the loop from the intro. */
  playKey: number;
}) {
  const timing = fxTiming(fx, fxMotionMs(fx, text) + REST_MS, text);
  const loopMs = timing.spanMs + GAP_MS;
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const blockRef = useRef<HTMLSpanElement | null>(null);
  const glyphRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const backRef = useRef<HTMLCanvasElement | null>(null);
  const frontRef = useRef<HTMLCanvasElement | null>(null);
  const [geometry, setGeometry] = useState<Geometry | null>(null);
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});

  // Loop clock.
  useEffect(() => {
    setElapsed(0);
    setPaused(false);
  }, [playKey, fx]);
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (ts: number) => {
      if (last != null) {
        const dt = ts - last;
        setElapsed((e) => (e + dt) % loopMs);
      }
      last = ts;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, loopMs]);

  // Pictures and sprites.
  useEffect(() => {
    let alive = true;
    for (const url of fxImageUrls(fx)) {
      const img = new Image();
      img.onload = () => {
        if (alive) setImages((prev) => ({ ...prev, [url]: img }));
      };
      img.src = assetUrl(url);
    }
    return () => {
      alive = false;
    };
  }, [fx]);

  // Resting geometry (offsets ignore CSS transforms).
  useLayoutEffect(() => {
    const block = blockRef.current;
    if (!block) return;
    setGeometry({
      left: block.offsetLeft,
      top: block.offsetTop,
      width: block.offsetWidth,
      height: block.offsetHeight,
      centers: glyphRefs.current.map((el) =>
        el ? { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 } : null,
      ),
    });
  }, [text, fontPx, textCss, boxCss]);

  const frame: FxFrame = evaluateTextFx({
    fx,
    text,
    elapsedMs: Math.min(elapsed, timing.spanMs),
    spanMs: timing.spanMs,
    fontSize: fontPx,
  });

  // Particles on two canvases (behind / in front of the text).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !geometry) return;
    for (const [ref, z] of [
      [backRef, "back"],
      [frontRef, "front"],
    ] as const) {
      const canvas = ref.current;
      if (!canvas) continue;
      const dpr = window.devicePixelRatio || 1;
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
      if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const p of frame.particles) {
        if (p.z !== z) continue;
        drawParticle(ctx, p, geometry, accent, images);
      }
    }
  });

  const blockCx = (geometry?.width ?? 0) / 2;
  const blockCy = (geometry?.height ?? 0) / 2;
  const layer = frame.layer;

  const imageEls = frame.images.map((sample, i) => {
    const layerDef = sample.layer;
    if (!geometry || sample.opacity <= 0.01) return null;
    const img = images[layerDef.url];
    const width =
      (layerDef.width ?? 0) > 0
        ? layerDef.width! * geometry.width
        : (layerDef.widthEm ?? 0) > 0
          ? layerDef.widthEm! * fontPx
          : geometry.width;
    const aspect = img && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : (layerDef.aspect ?? 1);
    const [ax, ay] = ANCHORS[layerDef.anchor ?? "center"];
    const cx =
      geometry.left + geometry.width / 2 + (ax * geometry.width) / 2 + (layerDef.dx ?? 0) * fontPx + sample.dx;
    const cy =
      geometry.top + geometry.height / 2 + (ay * geometry.height) / 2 + (layerDef.dy ?? 0) * fontPx + sample.dy;
    const common: CSSProperties = {
      position: "absolute",
      left: cx,
      top: cy,
      width,
      height: width * aspect,
      opacity: sample.opacity,
      transform: `translate(-50%, -50%) rotate(${sample.rotation}rad) scale(${sample.scale * sample.sx}, ${sample.scale * sample.sy})`,
      zIndex: (layerDef.z ?? "back") === "back" ? 1 : 4,
      pointerEvents: "none",
    };
    if (layerDef.tint) {
      const mask = `url(${assetUrl(layerDef.url)}) center / 100% 100% no-repeat`;
      return (
        <div
          key={i}
          style={{ ...common, background: accent, mask, WebkitMask: mask }}
        />
      );
    }
    // eslint-disable-next-line @next/next/no-img-element
    return <img key={i} src={assetUrl(layerDef.url)} alt="" style={common} />;
  });

  return (
    <div>
      <div ref={stageRef} style={{ ...stageStyle, position: "relative" }}>
        <canvas
          ref={backRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 2, pointerEvents: "none" }}
        />
        {imageEls}
        <span
          ref={blockRef}
          style={{
            ...boxCss,
            position: "relative",
            zIndex: 3,
            whiteSpace: "pre",
            textAlign: "center",
            transform: `translate(${layer.dx}px, ${layer.dy}px) rotate(${layer.rotation}rad) scale(${layer.scale * layer.sx}, ${layer.scale * layer.sy})`,
            visibility: frame.line ? "hidden" : undefined,
            filter: layer.blur > 0.5 ? `blur(${layer.blur}px)` : undefined,
          }}
        >
          <GlyphText
            text={text}
            textCss={textCss}
            glyphRef={(i, el) => {
              glyphRefs.current[i] = el;
            }}
            styleOf={(i) => {
              const glyph = frame.glyphs[i];
              if (!glyph) return undefined;
              let rx = 0;
              let ry = 0;
              const c = geometry?.centers[i];
              if (glyph.radial !== 0 && c) {
                const vx = c.x - blockCx;
                const vy = c.y - blockCy;
                const len = Math.hypot(vx, vy);
                if (len < 0.5) ry = -glyph.radial;
                else {
                  rx = (vx / len) * glyph.radial;
                  ry = (vy / len) * glyph.radial;
                }
              }
              return {
                opacity: glyph.opacity,
                transformOrigin: "50% 50%",
                transform: `translate(${glyph.dx + rx}px, ${glyph.dy + ry}px) rotate(${glyph.rotation}rad) scale(${glyph.scale * glyph.sx}, ${glyph.scale * glyph.sy})`,
              };
            }}
          />
        </span>
        {frame.line && geometry ? (
          <FxLineText line={frame.line} geometry={geometry} textCss={textCss} fontPx={fontPx} />
        ) : null}
        <canvas
          ref={frontRef}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 5, pointerEvents: "none" }}
        />
      </div>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 10 }}>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          style={{
            padding: "6px 12px",
            borderRadius: 8,
            border: "1px solid #444",
            background: "#222",
            color: "#fff",
            cursor: "pointer",
          }}
        >
          {paused ? "▶ 재생" : "❚❚ 일시정지"}
        </button>
        <label style={{ flex: 1, fontSize: 12, color: "#aaa" }}>
          FX · 등장 {timing.introMs}ms · 퇴장 {timing.outroMs}ms · {Math.round(Math.min(elapsed, timing.spanMs))}ms
          <input
            type="range"
            min={0}
            max={loopMs}
            step={10}
            value={elapsed}
            style={{ width: "100%" }}
            onChange={(e) => {
              setPaused(true);
              setElapsed(Number(e.target.value));
            }}
          />
        </label>
      </div>
    </div>
  );
}

/** The one line on screen, big in the middle of the text block. */
function FxLineText({
  line,
  geometry,
  textCss,
  fontPx,
}: {
  line: FxLine;
  geometry: Geometry;
  textCss: GlyphCss;
  fontPx: number;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [size, setSize] = useState({ w: fontPx, h: fontPx });
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setSize({ w: Math.max(1, el.offsetWidth), h: Math.max(1, el.offsetHeight) });
  }, [line.text, fontPx, textCss]);
  // Same limits as the app: no taller than the block, long lines not much
  // wider than they already are in it.
  const fit = Math.min(
    line.size,
    Math.max(1, geometry.height / size.h),
    Math.max(1, Math.max(geometry.width, geometry.height * 1.2) / size.w),
  );
  return (
    <span
      ref={ref}
      style={{
        position: "absolute",
        zIndex: 3,
        whiteSpace: "pre",
        left: geometry.left + geometry.width / 2 - size.w / 2,
        top: geometry.top + geometry.height / 2 - size.h / 2,
        opacity: line.opacity,
        transform: `translate(${line.dx}px, ${line.dy}px) rotate(${line.rotation}rad) scale(${fit * line.scaleX}, ${fit * line.scaleY})`,
      }}
    >
      <GlyphText text={line.text} textCss={line.color ? { ...textCss, color: line.color } : textCss} />
    </span>
  );
}

function drawParticle(
  ctx: CanvasRenderingContext2D,
  p: FxParticle,
  g: Geometry,
  accent: string,
  images: Record<string, HTMLImageElement>,
) {
  if (p.opacity <= 0.01 || p.size <= 0.2) return;
  let ox = g.left + g.width * p.ou;
  let oy = g.top + g.height * p.ov;
  if (p.origin === "glyphs") {
    const centers = g.centers.filter((c): c is { x: number; y: number } => c != null);
    if (centers.length > 0) {
      const c = centers[Math.max(0, Math.min(centers.length - 1, Math.floor(p.glyphPick * centers.length)))];
      ox = g.left + c.x;
      oy = g.top + c.y;
    }
  }
  const x = ox + p.dx;
  const y = oy + p.dy;
  ctx.save();
  ctx.globalAlpha = p.opacity;
  const color = p.color ?? accent;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.filter = p.blur > 0.3 ? `blur(${p.blur}px)` : "none";
  switch (p.shape) {
    case "spark": {
      const speed = Math.hypot(p.vx, p.vy);
      const len = p.size + speed * p.stretch;
      const dx = speed < 1 ? 1 : p.vx / speed;
      const dy = speed < 1 ? 0 : p.vy / speed;
      ctx.lineWidth = Math.max(1, p.size * 0.35);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - dx * len, y - dy * len);
      ctx.lineTo(x, y);
      ctx.stroke();
      break;
    }
    case "smoke":
      ctx.globalAlpha = p.opacity * 0.55;
      ctx.filter = `blur(${Math.max(p.blur, p.size * 0.3)}px)`;
      ctx.beginPath();
      ctx.arc(x, y, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "circle":
      ctx.beginPath();
      ctx.arc(x, y, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "ring":
      ctx.lineWidth = Math.max(1, p.size * 0.12);
      ctx.beginPath();
      ctx.arc(x, y, p.size / 2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "image": {
      const img = p.image ? images[p.image] : undefined;
      if (!img || img.naturalWidth === 0) break;
      const h = (p.size * img.naturalHeight) / img.naturalWidth;
      ctx.translate(x, y);
      ctx.rotate(p.rotation);
      ctx.drawImage(img, -p.size / 2, -h / 2, p.size, h);
      break;
    }
    default: {
      ctx.translate(x, y);
      ctx.rotate(p.rotation);
      ctx.scale(p.size, p.size);
      ctx.beginPath();
      if (p.shape === "confetti") {
        const flip = Math.abs(Math.cos(p.rotation * 1.7)) * 0.5 + 0.08;
        ctx.rect(-0.5, -flip / 2, 1, flip);
      } else if (p.shape === "shard") {
        ctx.moveTo(-0.5, -0.32);
        ctx.lineTo(0.42, -0.5);
        ctx.lineTo(0.18, 0.5);
        ctx.closePath();
      } else if (p.shape === "star") {
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 0.5 : 0.21;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
      } else if (p.shape === "heart") {
        ctx.moveTo(0, 0.42);
        ctx.bezierCurveTo(-0.55, 0.05, -0.5, -0.45, 0, -0.18);
        ctx.bezierCurveTo(0.5, -0.45, 0.55, 0.05, 0, 0.42);
        ctx.closePath();
      } else {
        ctx.rect(-0.5, -0.5, 1, 1);
      }
      ctx.fill();
    }
  }
  ctx.restore();
}
