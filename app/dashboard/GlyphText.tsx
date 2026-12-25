"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

type Slot = { left: number; width: number };

/** CSS of a text look, plus the parts one element cannot paint. */
export type GlyphCss = CSSProperties & {
  /** Outlines, widest (backmost) first. */
  strokes?: { width: number; color: string }[];
  /** Blurred outline behind everything. */
  glow?: { width: number; blur: number; color: string };
  /** Letter bodies to the middle of the line box, for text on a background. */
  centerInk?: boolean;
};

/** App's OverlayInkMetrics: letter bodies without descenders or accents. */
const inkSample = (text: string) => (/[\u3131-\ud7a3]/.test(text) ? "가나다" : "HEk0");

/** How far down (px) the letter bodies must move to sit mid line box. */
function useInkShift(el: React.RefObject<HTMLElement | null>, text: string, on: boolean): number {
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const node = el.current;
    if (!on || !node) return;
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(node);
    const font = `${fontWeight} ${fontSize} ${fontFamily}`;
    const sample = inkSample(text);
    const measure = () => {
      const ctx = document.createElement("canvas").getContext("2d");
      if (!ctx) return;
      ctx.font = font;
      const m = ctx.measureText(sample);
      const inkMid = (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
      const boxMid = (m.fontBoundingBoxDescent - m.fontBoundingBoxAscent) / 2;
      setShift(boxMid - inkMid);
    };
    measure();
    let alive = true;
    document.fonts.load(font, sample).then(
      () => alive && measure(),
      (error) => console.warn("text preview font", font, error),
    );
    return () => {
      alive = false;
    };
  }, [el, text, on]);
  return on ? shift : 0;
}

/**
 * Text look painted back to front like the app: glow of the whole text, its
 * shadow, its outlines, then its fill. In one element the browser paints
 * shadows over a gradient fill, and each moving letter's shadow and outline
 * over the letter before it, which looked like doubled letters.
 *
 * [styleOf] moves single letters. A gradient then goes on each letter, cut
 * from the whole text's one, so it moves and fades with the letter.
 */
export function GlyphText({
  text,
  textCss,
  styleOf,
  glyphRef,
  cursorAt,
}: {
  text: string;
  textCss: GlyphCss;
  styleOf?: (index: number) => CSSProperties | undefined;
  glyphRef?: (index: number, el: HTMLSpanElement | null) => void;
  /** Typing cursor after this many letters (only with [styleOf]). */
  cursorAt?: number;
}) {
  const {
    textShadow,
    strokes,
    glow,
    centerInk,
    backgroundImage,
    WebkitBackgroundClip: _clip,
    color,
    ...base
  } = textCss;
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const inkShift = useInkShift(fillRef, text, centerInk ?? false);
  const els = useRef<(HTMLSpanElement | null)[]>([]);
  const [slots, setSlots] = useState<{ width: number; at: (Slot | null)[] }>({ width: 0, at: [] });
  const graphemes = Array.from(text);
  const perGlyph = styleOf != null;

  useLayoutEffect(() => {
    const fill = fillRef.current;
    if (!perGlyph || !backgroundImage || !fill) return;
    const measure = () =>
      setSlots({
        width: fill.offsetWidth,
        at: els.current.map((el) => (el ? { left: el.offsetLeft, width: el.offsetWidth } : null)),
      });
    measure();
    // Letters move apart when the web font lands.
    const observer = new ResizeObserver(measure);
    observer.observe(fill);
    return () => observer.disconnect();
  }, [text, perGlyph, backgroundImage]);

  const gradient: CSSProperties = {
    backgroundImage,
    WebkitBackgroundClip: "text",
    backgroundClip: "text",
    color: "transparent",
  };

  const letters = (fill: boolean) => {
    if (!perGlyph) return text;
    return graphemes.map((g, i) => {
      if (g === "\n") return <br key={i} />;
      const slot = slots.at[i];
      const letter = (
        <span
          key={i}
          ref={
            fill
              ? (el) => {
                  els.current[i] = el;
                  glyphRef?.(i, el);
                }
              : undefined
          }
          style={{
            display: "inline-block",
            whiteSpace: base.whiteSpace ?? "pre",
            ...(fill && backgroundImage
              ? {
                  ...gradient,
                  backgroundRepeat: "no-repeat",
                  backgroundSize: `${slots.width}px 100%`,
                  backgroundPosition: `${-(slot?.left ?? 0)}px 0`,
                }
              : {}),
            ...styleOf(i),
          }}
        >
          {g === " " ? "\u00a0" : g}
        </span>
      );
      if (!fill || cursorAt !== i + 1) return letter;
      return [
        letter,
        <span key="cursor" style={{ position: "absolute", marginLeft: 2, color }}>
          |
        </span>,
      ];
    });
  };

  const under: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
  return (
    <span
      style={{
        ...base,
        // macOS thickens light text otherwise; phones do not.
        WebkitFontSmoothing: "antialiased",
        position: "relative",
        zIndex: 1,
        display: "inline-block",
        whiteSpace: base.whiteSpace ?? "pre",
        transform: inkShift ? `translateY(${inkShift}px)` : undefined,
      }}
    >
      {glow ? (
        <span
          aria-hidden
          style={{
            ...under,
            color: "transparent",
            WebkitTextStroke: `${glow.width}px ${glow.color}`,
            filter: `blur(${glow.blur}px)`,
          }}
        >
          {letters(false)}
        </span>
      ) : null}
      {textShadow ? (
        <span aria-hidden style={{ ...under, color: "transparent", textShadow }}>
          {letters(false)}
        </span>
      ) : null}
      {strokes?.map((stroke, i) => (
        <span
          key={i}
          aria-hidden
          style={{ ...under, color: "transparent", WebkitTextStroke: `${stroke.width}px ${stroke.color}` }}
        >
          {letters(false)}
        </span>
      ))}
      <span
        ref={fillRef}
        style={{ position: "relative", display: "inline-block", color, ...(backgroundImage && !perGlyph ? gradient : {}) }}
      >
        {letters(true)}
      </span>
    </span>
  );
}
