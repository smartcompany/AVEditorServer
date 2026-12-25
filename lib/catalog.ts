export type {
  TextCompAlign,
  TextCompDecoration,
  TextCompDecorationKind,
  TextCompSlot,
  TextComposition,
} from "./text-composition";
export {
  compositionEntriesFor,
  compositionPaintedSlotCount,
  compositionSampleText,
  splitTextToSlots,
} from "./text-composition";
export type { TextCompEntry } from "./text-composition";
import type { TextFx } from "./text-fx";
import type { TextComposition } from "./text-composition";
import { compositionSampleText } from "./text-composition";
import { CAPCUT_TEXT_TEMPLATES } from "./capcut-text-templates";
import {
  FX_FEATURED_TEMPLATES,
  FX_OTHER_TEMPLATES,
  FX_PLUS_ITEM_IDS,
} from "./fx-text-templates";

export type TextStyleStroke = {
  widthFactor: number;
  useAccent?: boolean;
  color?: number;
};

export type TextStyleGlow = {
  blurFactor: number;
  widthFactor?: number;
  useAccent?: boolean;
  color?: number;
  opacity?: number;
};

export type TextStyleShadow = {
  dxFactor: number;
  dyFactor: number;
  blurFactor?: number;
  useAccent?: boolean;
  color?: number;
  opacity?: number;
};

export type TextStyleLineShape = "capsule" | "brush";

export type TextStyleLineBackground = {
  useAccent?: boolean;
  color?: number;
  opacity?: number;
  padHFactor?: number;
  padVFactor?: number;
  radiusFactor?: number;
  shape?: TextStyleLineShape;
  shadowOpacity?: number;
  shadowBlurFactor?: number;
  /**
   * Upward text nudge inside the strip as × fontSize.
   * Omit for auto (ascent/descent asymmetry). 0 disables.
   */
  opticalOffsetFactor?: number;
  /** Bundled underlay (`text_packs/journal/paper_a.png`). */
  underlayAsset?: string;
  /** Remote underlay URL (absolute or site-relative). */
  underlayUrl?: string;
  /** Cycle per line for less repetition. */
  underlayVariants?: string[];
  grainAsset?: string;
  /** Normalized nine-slice `{l,t,r,b}` 0…1 of source. */
  nineSlice?: { l?: number; t?: number; r?: number; b?: number };
};

export type TextStyleFillGradient = {
  /** Left → right ARGB stops. */
  colors: number[];
};

export type TextStyleTemplate = {
  id: string;
  label: string;
  fillUseAccent?: boolean;
  fillColor?: number;
  /** Karaoke: color of the words already sung (omit = the text color). */
  highlightColor?: number;
  fillContrastOnAccent?: boolean;
  fillGradient?: TextStyleFillGradient;
  strokes?: TextStyleStroke[];
  glow?: TextStyleGlow;
  shadow?: TextStyleShadow;
  lineBackground?: TextStyleLineBackground;
  /** Flutter OverlayFonts id applied when the user picks this pack. */
  preferredFontId?: string;
  /** Faded vertical flip below the glyphs (Mirror Text). */
  mirrorReflection?: boolean;
  /** Gap between baseline and mirrored copy as × fontSize. */
  mirrorGapFactor?: number;
};

export type TextEntranceAnimationId =
  | "typewriter"
  | "fade"
  | "slide_up"
  | "crawl"
  | "pop"
  | "kinetic"
  | "focus"
  | "staged"
  | "impact"
  | "glitch"
  | "neon"
  | "wave"
  | "blur_slide"
  | "dissolve"
  | "marquee"
  | "karaoke";

export type TextEntranceAnimation = {
  id: TextEntranceAnimationId;
  /** Entrance length, or recommended overlay span for continuous crawl. */
  durationMs?: number;
  /** Typewriter / kinetic — neighbouring glyph window overlap (0…0.95). */
  staggerOverlap?: number;
  /** Typewriter — `glyph` | `line` | `auto`. */
  staggerBy?: "glyph" | "line" | "auto";
  /** Crawl tilt degrees. */
  tiltDeg?: number;
  perspective?: number;
  scrollStartFactor?: number;
  scrollEndFactor?: number;
  /** Pop / impact overshoot past 1.0. */
  bounce?: number;
  /** Shake amplitude as × fontSize. */
  shake?: number;
  /** Starting scale for pop / focus. */
  scaleFrom?: number;
  /** Focus starting blur as × fontSize. */
  blurFrom?: number;
  /** Typewriter caret. */
  cursor?: boolean;
  cursorBlinkHz?: number;
  /** Kinetic per-glyph scale / rotation. */
  kineticAmp?: number;
  kineticRotDeg?: number;
  /** Staged slot sequencing (0…1). */
  slotStagger?: number;
  /** Staged: each slot's local entrance window (0.15…0.6 of progress). */
  slotWindow?: number;
  /** Staged: rise distance as × fontSize (ease-out into place). */
  riseFactor?: number;
  /** Glitch RGB / jitter as × fontSize. */
  glitchAmp?: number;
  /** Neon flicker strength 0…1. */
  neonFlicker?: number;
  /** Impact punch scale above 1.0. */
  punch?: number;
};

/** Defaults mirrored by the Flutter client when fields are omitted. */
export const TYPEWRITER_ANIMATION_DEFAULTS = {
  staggerOverlap: 0.55,
  staggerBy: "auto" as const,
  cursor: false,
  cursorBlinkHz: 2,
};

export const CRAWL_ANIMATION_DEFAULTS = {
  tiltDeg: 54,
  perspective: 0.0012,
  scrollStartFactor: 14,
  scrollEndFactor: -32,
} as const;

/** Flat end-credits scroll — same crawl engine, no 3D tilt. */
export const CREDITS_SCROLL_DEFAULTS = {
  tiltDeg: 0,
  perspective: 0.0012,
  scrollStartFactor: 12,
  scrollEndFactor: -28,
} as const;

export const POP_ANIMATION_DEFAULTS = {
  bounce: 0.18,
  shake: 0,
  scaleFrom: 0.25,
} as const;

export const KINETIC_ANIMATION_DEFAULTS = {
  staggerOverlap: 0.45,
  kineticAmp: 0.55,
  kineticRotDeg: 12,
} as const;

export const FOCUS_ANIMATION_DEFAULTS = {
  scaleFrom: 0.85,
  blurFrom: 0.35,
} as const;

export const STAGED_ANIMATION_DEFAULTS = {
  slotStagger: 0.85,
  slotWindow: 0.32,
  riseFactor: 0.4,
} as const;

export const IMPACT_ANIMATION_DEFAULTS = {
  punch: 0.12,
  shake: 0.06,
  bounce: 0.1,
  scaleFrom: 0.7,
} as const;

export const GLITCH_ANIMATION_DEFAULTS = {
  glitchAmp: 0.08,
} as const;

export const NEON_ANIMATION_DEFAULTS = {
  neonFlicker: 0.35,
} as const;

export const WAVE_ANIMATION_DEFAULTS = {
  staggerOverlap: 0.55,
  kineticAmp: 0.35,
} as const;

export const BLUR_SLIDE_ANIMATION_DEFAULTS = {
  scrollStartFactor: 3.2,
  blurFrom: 0.55,
} as const;

export const DISSOLVE_ANIMATION_DEFAULTS = {
  staggerOverlap: 0.45,
  kineticAmp: 0.55,
} as const;

export const MARQUEE_ANIMATION_DEFAULTS = {
  scrollStartFactor: 8,
  scrollEndFactor: -10,
} as const;

export const KARAOKE_ANIMATION_DEFAULTS = {
  staggerOverlap: 0.35,
} as const;

export const ENTRANCE_ANIMATION_IDS: TextEntranceAnimationId[] = [
  "typewriter",
  "fade",
  "slide_up",
  "crawl",
  "pop",
  "kinetic",
  "focus",
  "staged",
  "impact",
  "glitch",
  "neon",
  "wave",
  "blur_slide",
  "dissolve",
  "marquee",
  "karaoke",
];

/**
 * Pack kinds:
 * - effect: static CapCut-style text look (no motion)
 * - template: effect + entrance animation
 */
export type TextTemplatePackKind = "effect" | "template";

/**
 * Line / block placement hints (spec §6). Renderers must not invent this from
 * animation.staggerBy — stagger controls timing; layout controls geometry.
 */
export type TextPackLayout = {
  /** One underlay / paper strip per line (Journal). false = single block. */
  perLine?: boolean;
  /** Extra gap between lines as a multiple of fontSize. */
  lineGapFactor?: number;
  /** Soft clamp; product prefers scale-down when exceeded. */
  maxLines?: number;
  /** Overlay-box alignment for the text block. */
  align?: "start" | "center" | "end";
};

export type TextTemplatePackItem = {
  id: string;
  title: string;
  kind?: TextTemplatePackKind;
  /** free | plus | pro — effects never cost credits. */
  accessTier?: "free" | "plus" | "pro";
  /** Legacy mirror: true when accessTier is plus or pro. */
  premium?: boolean;
  /** Relative to site origin, e.g. text_packs/lottie/hearts.json */
  lottieUrl?: string;
  previewUrl?: string;
  downloadSizeBytes?: number;
  style: TextStyleTemplate;
  /** Entrance motion; omit for static text effects. */
  animation?: TextEntranceAnimation;
  /**
   * Line geometry (per-line strips, gap, align). Server-driven — app and
   * dashboard must both read this instead of hardcoding Journal behaviour.
   */
  layout?: TextPackLayout;
  /** Optional body text applied when the user picks this pack. */
  sampleText?: string;
  /**
   * CapCut-like multi-slot layout + vector decorations.
   * When set, app/dashboard paint composition instead of a single styled string.
   */
  composition?: TextComposition;
  /**
   * Text FX (engine v1+): intro / hold / outro keyframes, particles and
   * image layers. Served only to clients that request `fx=<engine>`.
   */
  fx?: TextFx;
};

export type TextTemplatePackCategory = {
  id: string;
  title: string;
  items: TextTemplatePackItem[];
};

export type TextTemplatePackCatalog = {
  version: number;
  /** Text FX engine the response was filtered for (0 = no FX items). */
  fxEngine?: number;
  /** Absolute base URL Flutter should resolve relative lottieUrl against. */
  baseUrl: string;
  categories: TextTemplatePackCategory[];
};

/** Default tile / apply sample for static text effects. */
export const DEFAULT_EFFECT_SAMPLE_TEXT = "Aa";
/** Default tile / apply sample for text templates (multi-line). */
export const DEFAULT_TEMPLATE_SAMPLE_TEXT = "Hello\nWorld";


// ---------------------------------------------------------------------------
// Catalog builders. Colors are ARGB (0xAARRGGBB); JSON serializes them as the
// same unsigned integers Flutter's Color(int) expects.
// Only primitives the Flutter preview *and* export raster draw identically:
// fill / gradient / strokes / glow / shadow / line background. No Lottie.
// ---------------------------------------------------------------------------

const WHITE = 0xffffffff;
const BLACK = 0xff000000;
const INK = 0xff111111;

function effect(id: string, title: string, style: Omit<TextStyleTemplate, "id" | "label">): TextTemplatePackItem {
  return {
    id,
    title,
    kind: "effect",
    premium: false,
    downloadSizeBytes: 0,
    style: { id, label: title, fillUseAccent: false, ...style },
    sampleText: DEFAULT_EFFECT_SAMPLE_TEXT,
  };
}

function template(
  id: string,
  title: string,
  animation: TextEntranceAnimation,
  style: Omit<TextStyleTemplate, "id" | "label">,
  extras?: { sampleText?: string },
): TextTemplatePackItem {
  const anim: TextEntranceAnimation =
    animation.id === "typewriter"
      ? {
          ...TYPEWRITER_ANIMATION_DEFAULTS,
          ...animation,
        }
      : animation;
  return {
    id,
    title,
    kind: "template",
    premium: false,
    downloadSizeBytes: 0,
    animation: anim,
    style: { id, label: title, fillUseAccent: false, ...style },
    sampleText: extras?.sampleText?.trim() || DEFAULT_TEMPLATE_SAMPLE_TEXT,
  };
}

const hardShadow = (color: number, dx = 0.06, dy = 0.08, opacity = 0.9): TextStyleShadow => ({
  dxFactor: dx,
  dyFactor: dy,
  blurFactor: 0,
  useAccent: false,
  color,
  opacity,
});

const softShadow = (opacity = 0.6, blur = 0.3): TextStyleShadow => ({
  dxFactor: 0,
  dyFactor: 0.05,
  blurFactor: blur,
  useAccent: false,
  color: BLACK,
  opacity,
});

const capsule = (color: number, opacity = 1, radiusFactor = 0.18): TextStyleLineBackground => ({
  useAccent: false,
  color,
  opacity,
  padHFactor: 0.28,
  padVFactor: 0.16,
  radiusFactor,
  shape: "capsule",
});

const stroke = (widthFactor: number, color: number): TextStyleStroke => ({
  widthFactor,
  useAccent: false,
  color,
});

const glow = (color: number, blurFactor = 0.6, widthFactor = 0.24, opacity = 0.95): TextStyleGlow => ({
  blurFactor,
  widthFactor,
  useAccent: false,
  color,
  opacity,
});

// Shared looks so a template and its static effect stay in sync.
const LOOK = {
  outline: { fillColor: WHITE, preferredFontId: "blackHanSans", strokes: [stroke(0.16, INK)] },
  caption: { fillColor: WHITE, preferredFontId: "notoSansKr", lineBackground: capsule(BLACK, 0.62, 0.14) },
  highlight: { fillColor: INK, preferredFontId: "doHyeon", lineBackground: capsule(0xffffe14d, 1, 0.08) },
  news: { fillColor: WHITE, preferredFontId: "blackHanSans", lineBackground: capsule(0xffe53935, 1, 0.06) },
  neonPink: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, 0xffff4fa3)],
    glow: glow(0xffff4fa3),
  },
  neonBlue: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, 0xff35e0ff)],
    glow: glow(0xff35e0ff),
  },
  gold: {
    fillColor: 0xfff5c542,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xfffff3b0, 0xfff5c542, 0xffc8901e] },
    strokes: [stroke(0.08, 0xff5a3a0a)],
    shadow: softShadow(0.55, 0.2),
  },
  fire: {
    fillColor: 0xffff8a1f,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xffffe066, 0xffff8a1f, 0xffe8261c] },
    strokes: [stroke(0.1, 0xff5c0a00)],
    glow: glow(0xffff6a00, 0.5, 0.18, 0.7),
  },
  ice: {
    fillColor: 0xffbee9ff,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [WHITE, 0xffbee9ff, 0xff5ab8f0] },
    strokes: [stroke(0.08, 0xff1b4f7a)],
    glow: glow(0xffbfeaff, 0.5, 0.2, 0.8),
  },
  retro: {
    fillColor: 0xffffe14d,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, INK)],
    shadow: hardShadow(0xffe53935, 0.08, 0.1, 1),
  },
  comic: {
    fillColor: 0xffffe14d,
    preferredFontId: "doHyeon",
    strokes: [stroke(0.22, INK)],
    shadow: hardShadow(INK, 0.06, 0.08, 1),
  },
  candy: {
    fillColor: 0xffff4fa3,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.28, WHITE), stroke(0.12, 0xffb0126a)],
    shadow: softShadow(0.35, 0.2),
  },
  sunset: {
    fillColor: 0xffff9a3c,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xffff5fa2, 0xffff9a3c, 0xffffe066] },
    shadow: softShadow(0.5, 0.25),
  },
  ocean: {
    fillColor: 0xff2f8cff,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xff2ee6c9, 0xff2f8cff, 0xff4b3bd6] },
    strokes: [stroke(0.1, WHITE)],
  },
  softShadow: { fillColor: WHITE, preferredFontId: "notoSansKr", shadow: softShadow(0.75, 0.4) },
  glow: { fillColor: WHITE, preferredFontId: "notoSansKr", glow: glow(WHITE, 0.6, 0.2, 0.85) },
  colorPop: {
    fillUseAccent: true,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.22, WHITE), stroke(0.1, INK)],
  },
  crawl: {
    fillColor: 0xffffe81f,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.06, 0xff5a4000)],
    shadow: softShadow(0.45, 0.15),
  },
  /** Flat white credits on black (pair with tiltDeg: 0 crawl). */
  credits: {
    fillColor: WHITE,
    preferredFontId: "notoSansKr",
    shadow: softShadow(0.55, 0.2),
  },
  // —— CapCut-style static looks (fill / stroke / glow / capsule only) ——
  neonPurple: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, 0xffb44cff)],
    glow: glow(0xffb44cff, 0.65, 0.26, 0.95),
  },
  neonGreen: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, 0xff39ff14)],
    glow: glow(0xff39ff14, 0.55, 0.22, 0.9),
  },
  neonOrange: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.1, 0xffff6b2c)],
    glow: glow(0xffff6b2c, 0.55, 0.22, 0.9),
  },
  bubble: {
    fillColor: 0xffff4fa3,
    preferredFontId: "gothicA1",
    lineBackground: capsule(WHITE, 0.95, 0.5),
    strokes: [stroke(0.06, 0xffff4fa3)],
  },
  marker: {
    fillColor: INK,
    preferredFontId: "doHyeon",
    lineBackground: capsule(0xfffff176, 0.92, 0.06),
  },
  chalk: {
    fillColor: 0xfff5f5f0,
    preferredFontId: "gaegu",
    lineBackground: capsule(0xff2c3e50, 0.88, 0.1),
    shadow: softShadow(0.35, 0.12),
  },
  graffiti: {
    fillColor: 0xffffe14d,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.26, INK), stroke(0.1, 0xffe53935)],
    shadow: hardShadow(INK, 0.1, 0.12, 1),
  },
  sticker: {
    fillColor: 0xffff5a7a,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.32, WHITE), stroke(0.12, INK)],
    shadow: hardShadow(INK, 0.05, 0.07, 0.85),
  },
  minimal: {
    fillColor: WHITE,
    preferredFontId: "notoSansKr",
    shadow: softShadow(0.4, 0.18),
  },
  cyber: {
    fillColor: 0xff00f0ff,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.12, 0xffff00aa)],
    glow: glow(0xff00f0ff, 0.45, 0.16, 0.85),
  },
  vintage: {
    fillColor: 0xffe8d5b7,
    preferredFontId: "gaegu",
    strokes: [stroke(0.08, 0xff5c4033)],
    shadow: softShadow(0.5, 0.18),
  },
  rainbow: {
    fillColor: 0xffff6b6b,
    preferredFontId: "blackHanSans",
    fillGradient: {
      colors: [0xffff6b6b, 0xffffe066, 0xff51cf66, 0xff339af0, 0xffcc5de8],
    },
    strokes: [stroke(0.1, WHITE)],
  },
  mint: {
    fillColor: 0xffe6fcf5,
    preferredFontId: "gothicA1",
    lineBackground: capsule(0xff12b886, 0.92, 0.16),
  },
  berry: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    lineBackground: capsule(0xff9b2c6b, 0.95, 0.14),
  },
  sky: {
    fillColor: 0xff0b7285,
    preferredFontId: "notoSansKr",
    fillGradient: { colors: [0xffa5d8ff, 0xff74c0fc, 0xff4dabf7] },
    strokes: [stroke(0.08, WHITE)],
  },
  forest: {
    fillColor: 0xffebfbee,
    preferredFontId: "doHyeon",
    lineBackground: capsule(0xff2b8a3e, 0.95, 0.1),
  },
  hotPink: {
    fillColor: 0xffff2d95,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.18, WHITE), stroke(0.08, 0xff9b004d)],
  },
  lilac: {
    fillColor: 0xff5f3dc4,
    preferredFontId: "gothicA1",
    fillGradient: { colors: [0xffe5dbff, 0xffd0bfff, 0xffb197fc] },
  },
  monoBlack: {
    fillColor: BLACK,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.14, WHITE)],
  },
  monoWhite: {
    fillColor: WHITE,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.2, BLACK)],
  },
  infoBar: {
    fillColor: WHITE,
    preferredFontId: "notoSansKr",
    lineBackground: capsule(0xff1c7ed6, 0.92, 0.08),
  },
  warningBar: {
    fillColor: INK,
    preferredFontId: "doHyeon",
    lineBackground: capsule(0xffff922b, 0.95, 0.08),
  },
  successBar: {
    fillColor: WHITE,
    preferredFontId: "notoSansKr",
    lineBackground: capsule(0xff37b24d, 0.95, 0.08),
  },
  karaoke: {
    fillColor: 0xffffe066,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.14, INK)],
    shadow: hardShadow(0xffe67700, 0.04, 0.05, 0.9),
  },
  bubblegum: {
    fillColor: 0xffff8cc8,
    preferredFontId: "gothicA1",
    strokes: [stroke(0.22, WHITE), stroke(0.08, 0xffff4d6d)],
    shadow: softShadow(0.3, 0.15),
  },
  chrome: {
    fillColor: 0xffced4da,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xfff8f9fa, 0xffadb5bd, 0xff868e96, 0xfff1f3f5] },
    strokes: [stroke(0.08, 0xff343a40)],
    shadow: softShadow(0.55, 0.18),
  },
  bronze: {
    fillColor: 0xffd9480f,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xffffc078, 0xffe8590c, 0xff9c2b0e] },
    strokes: [stroke(0.08, 0xff5c1a06)],
  },
  emerald: {
    fillColor: 0xff38d9a9,
    preferredFontId: "blackHanSans",
    fillGradient: { colors: [0xff96f2d7, 0xff20c997, 0xff099268] },
    strokes: [stroke(0.08, 0xff087f5b)],
    glow: glow(0xff38d9a9, 0.35, 0.12, 0.55),
  },
  magentaPop: {
    fillColor: 0xffff00aa,
    preferredFontId: "doHyeon",
    strokes: [stroke(0.24, WHITE), stroke(0.1, INK)],
    shadow: hardShadow(INK, 0.07, 0.09, 1),
  },
  poster: {
    fillColor: 0xffffe066,
    preferredFontId: "blackHanSans",
    strokes: [stroke(0.28, INK)],
    shadow: hardShadow(0xffe03131, 0.09, 0.1, 1),
  },
} satisfies Record<string, Omit<TextStyleTemplate, "id" | "label">>;

/** Shared placeholder for crawl / credits scroll templates. */
const SCROLL_SAMPLE = `Hello

I am making a short film.
This is where the story begins.

Thank you for watching.
See you next time.`;

const MORE_EFFECTS: TextTemplatePackItem[] = [
  effect("effect_outline", "Outline", LOOK.outline),
  effect("effect_caption", "Caption", LOOK.caption),
  effect("effect_highlight", "Highlight", LOOK.highlight),
  effect("effect_news", "News", LOOK.news),
  effect("effect_neon_pink", "Neon Pink", LOOK.neonPink),
  effect("effect_neon_blue", "Neon Blue", LOOK.neonBlue),
  effect("effect_gold", "Gold", LOOK.gold),
  effect("effect_fire", "Fire", LOOK.fire),
  effect("effect_ice", "Ice", LOOK.ice),
  effect("effect_retro", "Retro", LOOK.retro),
  effect("effect_comic", "Comic", LOOK.comic),
  effect("effect_candy", "Candy", LOOK.candy),
  effect("effect_sunset", "Sunset", LOOK.sunset),
  effect("effect_ocean", "Ocean", LOOK.ocean),
  effect("effect_soft_shadow", "Soft Shadow", LOOK.softShadow),
  effect("effect_glow", "Glow", LOOK.glow),
  effect("effect_color_pop", "Color Pop", LOOK.colorPop),
  effect("effect_neon_purple", "Neon Purple", LOOK.neonPurple),
  effect("effect_neon_green", "Neon Green", LOOK.neonGreen),
  effect("effect_neon_orange", "Neon Orange", LOOK.neonOrange),
  effect("effect_bubble", "Bubble", LOOK.bubble),
  effect("effect_marker", "Marker", LOOK.marker),
  effect("effect_chalk", "Chalk", LOOK.chalk),
  effect("effect_graffiti", "Graffiti", LOOK.graffiti),
  effect("effect_sticker", "Sticker", LOOK.sticker),
  effect("effect_minimal", "Minimal", LOOK.minimal),
  effect("effect_cyber", "Cyber", LOOK.cyber),
  effect("effect_vintage", "Vintage", LOOK.vintage),
  effect("effect_rainbow", "Rainbow", LOOK.rainbow),
  effect("effect_mint", "Mint", LOOK.mint),
  effect("effect_berry", "Berry", LOOK.berry),
  effect("effect_sky", "Sky", LOOK.sky),
  effect("effect_forest", "Forest", LOOK.forest),
  effect("effect_hot_pink", "Hot Pink", LOOK.hotPink),
  effect("effect_lilac", "Lilac", LOOK.lilac),
  effect("effect_mono_black", "Mono Black", LOOK.monoBlack),
  effect("effect_mono_white", "Mono White", LOOK.monoWhite),
  effect("effect_info_bar", "Info Bar", LOOK.infoBar),
  effect("effect_warning_bar", "Warning Bar", LOOK.warningBar),
  effect("effect_success_bar", "Success Bar", LOOK.successBar),
  effect("effect_karaoke", "Karaoke", LOOK.karaoke),
  effect("effect_bubblegum", "Bubblegum", LOOK.bubblegum),
  effect("effect_chrome", "Chrome", LOOK.chrome),
  effect("effect_bronze", "Bronze", LOOK.bronze),
  effect("effect_emerald", "Emerald", LOOK.emerald),
  effect("effect_magenta_pop", "Magenta Pop", LOOK.magentaPop),
  effect("effect_poster", "Poster", LOOK.poster),
];

/** Kept crawl templates + CapCut 47 (see capcut-text-templates.ts). */
const KEEP_CRAWL_TEMPLATES: TextTemplatePackItem[] = [
  template(
    "tpl_star_wars_crawl",
    "Star Crawl",
    {
      id: "crawl",
      durationMs: 18000,
      ...CRAWL_ANIMATION_DEFAULTS,
    },
    LOOK.crawl,
    { sampleText: SCROLL_SAMPLE },
  ),
  template(
    "tpl_credits_scroll",
    "Credits Scroll",
    {
      id: "crawl",
      durationMs: 16000,
      ...CREDITS_SCROLL_DEFAULTS,
    },
    LOOK.credits,
    { sampleText: SCROLL_SAMPLE },
  ),
];

/** Crawls sit right after Breaking News (the order the dashboard saved). */
const MORE_TEMPLATES: TextTemplatePackItem[] = CAPCUT_TEXT_TEMPLATES.flatMap(
  (item) =>
    item.id === "tpl_breaking_news"
      ? [item, ...[...KEEP_CRAWL_TEMPLATES].reverse()]
      : [item],
);

/**
 * Effects + templates served to the Flutter client.
 * - effects: static CapCut-style looks
 * - templates: Journal / crawls / CapCut 47
 */
/**
 * Text look access tiers. Credits are AI-only — these never cost credits.
 * Plus unlocks Plus; Pro/Studio unlock Plus + Pro.
 *
 * Policy: about a third is Plus. Everyday / casual looks and simple
 * motion (glow, lower third, ticker, blur / wave / dissolve, big type) are
 * free; neon, metallic, cinematic and specialty packs are Plus.
 */
export const PLUS_PACK_ITEM_IDS = new Set<string>([
  // Effects — neon / metallic / specialty polish
  "effect_candy",
  "effect_neon_pink",
  "effect_neon_blue",
  "effect_neon_purple",
  "effect_neon_green",
  "effect_neon_orange",
  "effect_gold",
  "effect_bronze",
  "effect_chrome",
  "effect_emerald",
  "effect_fire",
  "effect_ice",
  "effect_cyber",
  "effect_graffiti",
  "effect_rainbow",
  "effect_comic",
  "effect_poster",
  // Templates — cinematic / broadcast / advanced motion
  "tpl_kinetic",
  "tpl_glitch",
  "tpl_neon",
  "tpl_star_wars_crawl",
  "tpl_credits_scroll",
  "tpl_newspaper",
  "tpl_breaking_news",
  "tpl_logo_intro",
  "tpl_text_behind",
  "tpl_mirror_text",
  "tpl_3d_extruded",
  "tpl_perspective_text",
  "tpl_karaoke_highlight",
  "tpl_split_compare",
  "tpl_be_in_a_book",
  "tpl_product_launch",
  "tpl_yearly_timeline",
  // Text FX (engine v1) showpieces
  ...FX_PLUS_ITEM_IDS,
]);

export const PRO_PACK_ITEM_IDS = new Set<string>([]);

/** @deprecated Prefer PLUS_ / PRO_PACK_ITEM_IDS. */
export const PREMIUM_PACK_ITEM_IDS = new Set<string>([
  ...PLUS_PACK_ITEM_IDS,
  ...PRO_PACK_ITEM_IDS,
]);

export const PACK_CATEGORIES: TextTemplatePackCategory[] = [
  {
    id: "effects",
    title: "Effects",
    items: [
      {
        id: "effect_pop_green",
        title: "Pop",
        kind: "effect",
        premium: false,
        downloadSizeBytes: 0,
        style: {
          id: "effect_pop_green",
          label: "Pop",
          fillColor: 4286381930, // 0xFF7CFF6A
          fillUseAccent: false,
          preferredFontId: "blackHanSans",
          strokes: [
            // Thick cream outer
            { widthFactor: 0.3, useAccent: false, color: 4294305464 }, // 0xFFF5E6B8
            // Dark green inner
            { widthFactor: 0.14, useAccent: false, color: 4279917600 }, // 0xFF1A5C20
          ],
          shadow: {
            dxFactor: 0.04,
            dyFactor: 0.06,
            blurFactor: 0,
            useAccent: false,
            color: 4278190080,
            opacity: 0.55,
          },
        },
      },
      {
        id: "effect_pastel",
        title: "Pastel",
        kind: "effect",
        premium: false,
        downloadSizeBytes: 0,
        style: {
          id: "effect_pastel",
          label: "Pastel",
          fillColor: 4294287552, // fallback pink
          fillUseAccent: false,
          preferredFontId: "gothicA1",
          fillGradient: {
            colors: [
              4294301550, // yellow 0xFFF5D76E
              4294287552, // pink 0xFFF5A0C0
              4291408117, // lavender 0xFFC9B0F5
            ],
          },
        },
      },
      {
        id: "effect_torn_label",
        title: "Torn",
        kind: "effect",
        premium: false,
        downloadSizeBytes: 0,
        layout: { perLine: true, lineGapFactor: 0.12, align: "center" },
        style: {
          id: "effect_torn_label",
          label: "Torn",
          fillColor: 4279308561, // 0xFF111111
          fillUseAccent: false,
          preferredFontId: "blackHanSans",
          lineBackground: {
            useAccent: false,
            color: 4294967295, // white
            opacity: 1,
            padHFactor: 0.4,
            padVFactor: 0.3,
            radiusFactor: 0.2,
            shape: "brush",
            shadowOpacity: 0.4,
            shadowBlurFactor: 0.2,
          },
        },
      },
      ...MORE_EFFECTS,
    ],
  },
  {
    id: "templates",
    title: "Templates",
    items: [
      // Featured Text FX first so the panel opens on them (fx=1 apps only;
      // older apps get the list without them, order unchanged).
      ...FX_FEATURED_TEMPLATES,
      {
        id: "pack_journal",
        title: "Journal",
        kind: "template",
        premium: false,
        downloadSizeBytes: 0,
        animation: {
          id: "typewriter",
          durationMs: 900,
          staggerBy: "line",
        },
        // Geometry (not timing): keep every line slot from t=0 — matches app.
        layout: { perLine: true, lineGapFactor: 0.12, align: "center" },
        style: {
          id: "pack_journal",
          label: "Journal",
          fillColor: 4280948752, // 0xFF2A1810
          fillUseAccent: false,
          preferredFontId: "gaegu",
          lineBackground: {
            useAccent: false,
            color: 4294108364, // 0xFFF2E4CC
            opacity: 1,
            padHFactor: 0.48,
            padVFactor: 0.38,
            radiusFactor: 0.35,
            shape: "brush",
            shadowOpacity: 0.45,
            shadowBlurFactor: 0.22,
            underlayAsset: "text_packs/journal/paper_a.png",
            underlayUrl: "text_packs/journal/paper_a.png",
            underlayVariants: [
              "text_packs/journal/paper_a.png",
              "text_packs/journal/paper_b.png",
            ],
            grainAsset: "text_packs/journal/grain.png",
            nineSlice: { l: 0.2, t: 0.26, r: 0.2, b: 0.26 },
          },
        },
      },
      ...MORE_TEMPLATES,
      // Text FX (engine v1) — only apps that send fx=1 receive these.
      ...FX_OTHER_TEMPLATES,
    ],
  },
];

for (const category of PACK_CATEGORIES) {
  for (const item of category.items) {
    const accessTier = PRO_PACK_ITEM_IDS.has(item.id)
      ? "pro"
      : PLUS_PACK_ITEM_IDS.has(item.id)
        ? "plus"
        : "free";
    item.accessTier = accessTier;
    item.premium = accessTier !== "free";
  }
}

/** Seed (code) catalog version. Bump when the seed itself changes. */
// 24: above the Storage catalog (23, dashboard-saved order, now in the
// seed) so the lighter Plus list (2026-12-23) reaches production.
// 25: + 50 Text FX templates (engine v1, fx=1 apps only).
// 26: outline / glow colours say `useAccent: false` (see text-catalog-store);
// the bump makes installed apps drop their cached copy.
// 27: Countdown one number at a time (engine 2), karaoke highlight color,
// split compare line, notification card, boarding pass / postcard placement.
export const TEXT_CATALOG_SEED_VERSION = 27;

function withDefaultSampleText(item: TextTemplatePackItem): TextTemplatePackItem {
  if (item.sampleText?.trim()) return item;
  if (item.composition?.slots?.length) {
    return { ...item, sampleText: compositionSampleText(item.composition) };
  }
  return {
    ...item,
    sampleText:
      item.kind === "template"
        ? DEFAULT_TEMPLATE_SAMPLE_TEXT
        : DEFAULT_EFFECT_SAMPLE_TEXT,
  };
}

function withDefaultAnimationParams(
  item: TextTemplatePackItem,
): TextTemplatePackItem {
  const animation = item.animation;
  if (!animation) return item;
  const defaults: Record<string, Record<string, unknown>> = {
    typewriter: TYPEWRITER_ANIMATION_DEFAULTS,
    crawl: CRAWL_ANIMATION_DEFAULTS,
    pop: POP_ANIMATION_DEFAULTS,
    kinetic: KINETIC_ANIMATION_DEFAULTS,
    focus: FOCUS_ANIMATION_DEFAULTS,
    staged: STAGED_ANIMATION_DEFAULTS,
    impact: IMPACT_ANIMATION_DEFAULTS,
    glitch: GLITCH_ANIMATION_DEFAULTS,
    neon: NEON_ANIMATION_DEFAULTS,
    wave: WAVE_ANIMATION_DEFAULTS,
    blur_slide: BLUR_SLIDE_ANIMATION_DEFAULTS,
    dissolve: DISSOLVE_ANIMATION_DEFAULTS,
    marquee: MARQUEE_ANIMATION_DEFAULTS,
    karaoke: KARAOKE_ANIMATION_DEFAULTS,
  };
  const base = defaults[animation.id];
  if (!base) return item;
  return {
    ...item,
    animation: { ...base, ...animation },
  };
}

export function buildCatalog(baseUrl: string): TextTemplatePackCatalog {
  const normalized = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return {
    version: TEXT_CATALOG_SEED_VERSION,
    baseUrl: normalized,
    categories: PACK_CATEGORIES.map((category) => ({
      ...category,
      items: category.items.map((item) =>
        withDefaultAnimationParams(withDefaultSampleText(item)),
      ),
    })),
  };
}

export function originFromRequest(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost) {
    const proto = forwardedProto?.split(",")[0]?.trim() || "https";
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}
