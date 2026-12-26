/**
 * Moving effects (gold glitter, snow, …) and colour looks for the app: used by
 * auto-cut themes and picked by hand in the editor. The app has none of its
 * own and gets them together with the auto-cut themes. Adding an entry here is
 * all it takes for it to show up; older apps skip shapes they do not know.
 *
 * Videos keep a copy of what they use, so changing or deleting an entry never
 * changes a finished project.
 */

/** Raise with every change below: phones keep their copy while it stays. */
export const VIDEO_EFFECTS_VERSION = 1;

/**
 * Plan an effect needs, set on the dashboard; free ones are not listed. Paid
 * ones carry a badge in the app and, like paid transitions, ask for an ad or
 * the plan when saving, also when an auto-cut theme brought them.
 * Videos made while an effect was free keep it for free.
 *
 * App versions from before this treat every effect as free.
 */
export type PaidTier = "plus" | "pro";
export const TIER_LABELS: Record<PaidTier, string> = { plus: "Plus", pro: "Pro" };
export type EffectTiers = Record<string, PaidTier>;
export type SavedEffectTiers = { version: number; tiers: EffectTiers };

type Titles = { ko: string; en: string; ja: string; zh: string };

/** Drawn by the app (EffectShape in lib/models/video_effect.dart). */
export type EffectShape = "sparkle" | "dot" | "glow" | "ring" | "heart" | "petal" | "paper";

export type EffectLayer = {
  shape: EffectShape;
  /** #RRGGBB, one picked per shape. */
  colors: string[];
  /** 1–400. */
  count: number;
  /** Smallest and largest, as part of the frame's short side. */
  size: [number, number];
  /** 0–1. */
  opacity: number;
  /** How often each shape appears and fades within one loop (whole number). */
  cycles: number;
  /** Way travelled while visible, in frame widths and heights. */
  drift: [number, number];
  /** Side-to-side swing, in frame widths. */
  sway: number;
  /** Turns while visible. */
  spin: number;
};

export type VideoEffectItem = {
  id: string;
  titles: Titles;
  /** Tile gradient behind the effect. */
  colors: [string, string];
  /** 1000–10000. The export draws one loop, so shorter is quicker. */
  loopMs: number;
  layers: EffectLayer[];
};

export type VideoLookItem = {
  id: string;
  titles: Titles;
  /** 4×5 colour matrix, offsets 0–255. */
  matrix: number[];
};

const STILL = { drift: [0, 0] as [number, number], sway: 0, spin: 0 };

export const VIDEO_EFFECTS: VideoEffectItem[] = [
  {
    id: "gold_glitter",
    titles: { ko: "골든 글리터", en: "Gold glitter", ja: "ゴールドグリッター", zh: "金色闪粉" },
    colors: ["#5A3E12", "#1C1206"],
    loopMs: 3000,
    layers: [
      { shape: "glow", colors: ["#FFC861"], count: 7, size: [0.25, 0.6], opacity: 0.16, cycles: 1, ...STILL },
      { shape: "dot", colors: ["#FFE7A3", "#FFC94D", "#F2A93B"], count: 230, size: [0.008, 0.024], opacity: 0.95, cycles: 2, drift: [0, 0.06], sway: 0.01, spin: 0 },
      { shape: "sparkle", colors: ["#FFF6D6", "#FFDD80"], count: 44, size: [0.05, 0.16], opacity: 1, cycles: 2, ...STILL },
    ],
  },
  {
    id: "silver_sparkle",
    titles: { ko: "은빛 반짝임", en: "Silver sparkle", ja: "シルバーきらめき", zh: "银色闪光" },
    colors: ["#5B6B86", "#161C28"],
    loopMs: 3000,
    layers: [
      { shape: "dot", colors: ["#FFFFFF", "#D9E6FF"], count: 90, size: [0.004, 0.012], opacity: 0.9, cycles: 3, ...STILL },
      { shape: "sparkle", colors: ["#FFFFFF", "#E3EDFF"], count: 26, size: [0.05, 0.15], opacity: 1, cycles: 2, ...STILL },
    ],
  },
  {
    id: "golden_dust",
    titles: { ko: "금빛 먼지", en: "Golden dust", ja: "金色の塵", zh: "金色微尘" },
    colors: ["#4A3416", "#0F0B06"],
    loopMs: 5000,
    layers: [
      { shape: "glow", colors: ["#FFC46B", "#FF9E3D"], count: 5, size: [0.35, 0.8], opacity: 0.16, cycles: 1, drift: [0.1, -0.04], sway: 0, spin: 0 },
      { shape: "glow", colors: ["#FFD98F", "#FFBE5C"], count: 26, size: [0.03, 0.1], opacity: 0.6, cycles: 1, drift: [0.06, -0.12], sway: 0.02, spin: 0 },
      { shape: "dot", colors: ["#FFE9BD", "#FFD07A"], count: 70, size: [0.005, 0.014], opacity: 0.85, cycles: 1, drift: [0.05, -0.1], sway: 0.02, spin: 0 },
    ],
  },
  {
    id: "bokeh",
    titles: { ko: "빛망울", en: "Bokeh", ja: "玉ボケ", zh: "光斑" },
    colors: ["#6B3F5E", "#1A1226"],
    loopMs: 4000,
    layers: [
      { shape: "ring", colors: ["#FFD9A0", "#FFB6C9", "#FFF0D2"], count: 26, size: [0.05, 0.2], opacity: 0.34, cycles: 1, drift: [0.03, -0.08], sway: 0.01, spin: 0 },
      { shape: "glow", colors: ["#FFCF8F", "#FF9FB8"], count: 10, size: [0.15, 0.45], opacity: 0.22, cycles: 1, ...STILL },
    ],
  },
  {
    id: "light_leak",
    titles: { ko: "햇살 번짐", en: "Light leak", ja: "光漏れ", zh: "漏光" },
    colors: ["#F08A3C", "#6E2A16"],
    loopMs: 4000,
    layers: [
      { shape: "glow", colors: ["#FF8A3D", "#FFB45E", "#FF5F4A"], count: 6, size: [0.8, 1.7], opacity: 0.3, cycles: 1, drift: [0.35, -0.1], sway: 0, spin: 0 },
      { shape: "glow", colors: ["#FFF0C4"], count: 3, size: [0.4, 0.8], opacity: 0.24, cycles: 1, drift: [0.25, 0.05], sway: 0, spin: 0 },
    ],
  },
  {
    id: "neon_lights",
    titles: { ko: "네온 조명", en: "Neon lights", ja: "ネオンライト", zh: "霓虹灯光" },
    colors: ["#3A2BFF", "#FF2E93"],
    loopMs: 3000,
    layers: [
      { shape: "glow", colors: ["#3D5BFF", "#FF2E93", "#8A3DFF"], count: 7, size: [0.8, 1.6], opacity: 0.34, cycles: 2, drift: [0.3, 0], sway: 0, spin: 0 },
      { shape: "glow", colors: ["#6FE3FF", "#FF8AD1"], count: 5, size: [0.3, 0.7], opacity: 0.26, cycles: 3, ...STILL },
    ],
  },
  {
    id: "hearts",
    titles: { ko: "하트", en: "Hearts", ja: "ハート", zh: "爱心" },
    colors: ["#FF8FB1", "#8E2450"],
    loopMs: 4000,
    layers: [
      { shape: "heart", colors: ["#FF6F9C", "#FF9DBB", "#FFFFFF"], count: 22, size: [0.025, 0.08], opacity: 0.88, cycles: 1, drift: [0, -0.45], sway: 0.025, spin: 0 },
      { shape: "glow", colors: ["#FF9DBB"], count: 6, size: [0.2, 0.5], opacity: 0.16, cycles: 1, ...STILL },
    ],
  },
  {
    id: "petals",
    titles: { ko: "벚꽃잎", en: "Petals", ja: "花びら", zh: "花瓣" },
    colors: ["#F7B9CB", "#8C5A73"],
    loopMs: 5000,
    layers: [
      { shape: "petal", colors: ["#FFD3E0", "#FFB9CE", "#FFF1F5"], count: 34, size: [0.02, 0.055], opacity: 0.92, cycles: 1, drift: [0.2, 0.6], sway: 0.04, spin: 1 },
    ],
  },
  {
    id: "snow",
    titles: { ko: "눈", en: "Snow", ja: "雪", zh: "雪花" },
    colors: ["#8FB3D9", "#27405E"],
    loopMs: 5000,
    layers: [
      { shape: "dot", colors: ["#FFFFFF"], count: 150, size: [0.006, 0.022], opacity: 0.9, cycles: 1, drift: [0.04, 0.55], sway: 0.02, spin: 0 },
      { shape: "glow", colors: ["#FFFFFF"], count: 18, size: [0.04, 0.09], opacity: 0.5, cycles: 1, drift: [0.06, 0.8], sway: 0.03, spin: 0 },
    ],
  },
  {
    id: "confetti",
    titles: { ko: "색종이", en: "Confetti", ja: "紙吹雪", zh: "彩纸" },
    colors: ["#7C4DFF", "#25105C"],
    loopMs: 4000,
    layers: [
      { shape: "paper", colors: ["#FF5C8A", "#FFD23F", "#3BCEAC", "#4D9DE0", "#B388FF"], count: 75, size: [0.014, 0.034], opacity: 1, cycles: 1, drift: [0.03, 0.75], sway: 0.03, spin: 2 },
    ],
  },
  {
    id: "bubbles",
    titles: { ko: "비눗방울", en: "Bubbles", ja: "シャボン玉", zh: "泡泡" },
    colors: ["#7FD3E8", "#2C6E8F"],
    loopMs: 5000,
    layers: [
      { shape: "ring", colors: ["#FFFFFF", "#D6F6FF", "#FFE3F4"], count: 24, size: [0.03, 0.12], opacity: 0.6, cycles: 1, drift: [0.03, -0.5], sway: 0.03, spin: 0 },
    ],
  },
  {
    id: "fireflies",
    titles: { ko: "반딧불", en: "Fireflies", ja: "ホタル", zh: "萤火虫" },
    colors: ["#2F5D3A", "#0A1A12"],
    loopMs: 5000,
    layers: [
      { shape: "glow", colors: ["#E6FF8A", "#FFE98A"], count: 34, size: [0.02, 0.06], opacity: 0.95, cycles: 1, drift: [0.06, -0.08], sway: 0.03, spin: 0 },
    ],
  },
];

/**
 * Colour matrix in the order an editor app applies it: channel gains, then
 * saturation, then contrast around mid-grey, then [lift] on the blacks (0–255).
 */
function grade({
  gain = [1, 1, 1],
  saturation = 1,
  contrast = 1,
  lift = 0,
}: {
  gain?: [number, number, number];
  saturation?: number;
  contrast?: number;
  lift?: number;
}): number[] {
  const luma = [0.2126, 0.7152, 0.0722];
  // Lifted blacks must not push white over the top.
  const scale = contrast * (1 - lift / 255);
  const offset = 127.5 * (1 - contrast) * (1 - lift / 255) + lift;
  const rows = [0, 1, 2].map((row) => [
    ...[0, 1, 2].map((col) => {
      const mixed = luma[col] * (1 - saturation) + (row === col ? saturation : 0);
      return mixed * gain[col] * scale;
    }),
    0,
    offset,
  ]);
  return [...rows.flat(), 0, 0, 0, 1, 0].map((value) => Math.round(value * 10000) / 10000);
}

export const VIDEO_LOOKS: VideoLookItem[] = [
  {
    id: "clear",
    titles: { ko: "맑은 하늘", en: "Clear sky", ja: "青空", zh: "晴空" },
    matrix: grade({ gain: [1, 1.02, 1.06], saturation: 1.18, contrast: 1.06 }),
  },
  {
    id: "warm_film",
    titles: { ko: "따뜻한 필름", en: "Warm film", ja: "暖かいフィルム", zh: "暖色胶片" },
    matrix: grade({ gain: [1.08, 1.01, 0.88], saturation: 0.88, contrast: 0.96, lift: 14 }),
  },
  {
    id: "vivid",
    titles: { ko: "선명하게", en: "Vivid", ja: "あざやか", zh: "鲜艳" },
    matrix: grade({ saturation: 1.35, contrast: 1.1 }),
  },
  {
    id: "movie",
    titles: { ko: "영화 톤", en: "Movie tone", ja: "シネマ", zh: "电影色调" },
    matrix: grade({ gain: [1.04, 0.99, 0.96], saturation: 0.74, contrast: 1.18 }),
  },
  {
    id: "rosy",
    titles: { ko: "로즈 핑크", en: "Rosy", ja: "ローズ", zh: "玫瑰粉" },
    matrix: grade({ gain: [1.08, 0.97, 1.03], saturation: 0.95, contrast: 0.95, lift: 12 }),
  },
  {
    id: "fresh_green",
    titles: { ko: "싱그러운 초록", en: "Fresh green", ja: "みずみずしい緑", zh: "清新绿" },
    matrix: grade({ gain: [0.97, 1.05, 0.97], saturation: 1.15, contrast: 1.03 }),
  },
  {
    id: "golden_hour",
    titles: { ko: "노을빛", en: "Golden hour", ja: "夕焼け", zh: "落日" },
    matrix: grade({ gain: [1.14, 1, 0.8], saturation: 1.08, contrast: 1.04 }),
  },
  {
    id: "tasty",
    titles: { ko: "맛있는 색", en: "Tasty", ja: "おいしい色", zh: "美味" },
    matrix: grade({ gain: [1.1, 1.03, 0.92], saturation: 1.25, contrast: 1.05 }),
  },
  {
    id: "city_night",
    titles: { ko: "도시의 밤", en: "City night", ja: "夜の街", zh: "城市夜色" },
    matrix: grade({ gain: [0.94, 0.98, 1.14], saturation: 0.9, contrast: 1.16 }),
  },
  {
    id: "bright",
    titles: { ko: "화사하게", en: "Bright", ja: "明るく", zh: "明亮" },
    matrix: grade({ gain: [1.1, 1.09, 1.07], saturation: 1.05, contrast: 0.97 }),
  },
  {
    id: "mono",
    titles: { ko: "흑백", en: "Black & white", ja: "モノクロ", zh: "黑白" },
    matrix: grade({ saturation: 0, contrast: 1.1 }),
  },
];
