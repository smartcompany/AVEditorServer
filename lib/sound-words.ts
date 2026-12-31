/** How the sound words of AI 뚝딱 look and move: the AI picks what each one
 * feels like, the rest is taken from here. */
import { FONT_LANGUAGES } from "@/lib/auto-cut-ai";

/** What the app draws a sound word with. */
export type SoundWordLook = {
  /** Text effect (id in the text pack catalog); a free one. */
  pack: string;
  /** Absent: the app's own font, for letters these do not have. */
  font?: string;
  /** Entrance (id in the app) and how long it takes. */
  animation: string;
  animationMs: number;
  /** 1 = normal size. */
  size: number;
  /** Middle of it, -1 (top) to 1 (bottom). */
  y: number;
  /** Radians, leaning towards its side. */
  tilt: number;
};

type Feel = {
  /** For the prompt. */
  ko: string;
  looks: { pack: string; font: string }[];
  animation: string;
  animationMs: number;
  size: number;
};

export const SOUND_FEELS: Record<string, Feel> = {
  loud: {
    ko: "크고 강한 소리",
    looks: [
      { pack: "effect_retro", font: "blackHanSans" },
      { pack: "effect_outline", font: "blackHanSans" },
      { pack: "effect_sunset", font: "blackHanSans" },
    ],
    animation: "impact",
    animationMs: 450,
    size: 1.3,
  },
  cute: {
    ko: "작고 귀여움",
    looks: [
      { pack: "effect_bubblegum", font: "jua" },
      { pack: "effect_sticker", font: "jua" },
    ],
    animation: "pop",
    animationMs: 600,
    size: 1,
  },
  flutter: {
    ko: "두근거림·설렘",
    looks: [
      { pack: "effect_hot_pink", font: "jua" },
      { pack: "effect_magenta_pop", font: "doHyeon" },
    ],
    animation: "focus",
    animationMs: 600,
    size: 1.05,
  },
  fresh: {
    ko: "바람·물·자연",
    looks: [
      { pack: "effect_ocean", font: "jua" },
      { pack: "effect_sky", font: "doHyeon" },
    ],
    animation: "wave",
    animationMs: 1500,
    size: 1.05,
  },
  fun: {
    ko: "신남·웃김",
    looks: [
      { pack: "effect_pop_green", font: "blackHanSans" },
      { pack: "effect_karaoke", font: "jua" },
    ],
    animation: "kinetic",
    animationMs: 700,
    size: 1.15,
  },
  calm: {
    ko: "조용하고 느림",
    looks: [
      { pack: "effect_minimal", font: "nanumPenScript" },
      { pack: "effect_vintage", font: "gaegu" },
    ],
    animation: "fade",
    animationMs: 700,
    size: 1.3,
  },
};

/** For an answer without one. */
const OTHER_FEEL = "cute";

/** Beside the middle, never twice in a row at the same height and angle. */
const PLACES = [
  { y: -0.3, tilt: 0.12 },
  { y: -0.2, tilt: 0.06 },
  { y: -0.38, tilt: 0.16 },
];

/** One look per word, in their order: words that feel the same take turns
 * through the looks of that feeling. [seed] is where they begin, so that not
 * every video has the same first one. */
export function soundLooksOf(feels: unknown[], language: string, seed: number): SoundWordLook[] {
  const used = new Map<string, number>();
  return feels.map((raw, i) => {
    const id = typeof raw === "string" && Object.hasOwn(SOUND_FEELS, raw) ? raw : OTHER_FEEL;
    const feel = SOUND_FEELS[id];
    const turn = used.get(id) ?? seed;
    used.set(id, turn + 1);
    const { pack, font } = feel.looks[turn % feel.looks.length];
    return {
      pack,
      ...(FONT_LANGUAGES.includes(language) ? { font } : {}),
      animation: feel.animation,
      animationMs: feel.animationMs,
      size: feel.size,
      ...PLACES[(seed + i) % PLACES.length],
    };
  });
}
