/**
 * 50 more layer transitions (2026-12-23). Built only from layer patterns the
 * existing catalog already uses — opacity / scale / translate / rotation /
 * frame flips / cell grids / ripple / blur / shared brightness / wipe — so
 * the Flutter preview, iOS and Android exports draw them the same way and
 * apps already in stores can use them without an update.
 *
 * Not used on purpose: saturation / contrast (preview-only), per-clip
 * brightness (Android draws one shared veil), easings other than
 * linear / easeIn / easeOut / easeInOut (native exports know only these).
 */
import { DEFAULT_TRANSITION_DURATION_MS } from "./transition-defaults";
import type {
  LocalizedTitles,
  TransitionItemDto,
  TransitionLayerDto,
  TransitionParameterDto,
} from "./transitions";

type Layer = TransitionLayerDto;

const INTENSITY: Record<string, TransitionParameterDto> = {
  intensity: { type: "double", default: 0.7, min: 0, max: 1 },
};

function item(
  id: string,
  titles: LocalizedTitles,
  accent: string,
  ffmpegName: string,
  layers: Layer[],
  opts: { durationMs?: number; parameters?: Record<string, TransitionParameterDto> } = {},
): TransitionItemDto {
  return {
    id,
    version: 1,
    itemVersion: 1,
    title: titles.en,
    name: titles.en,
    titles,
    category: "basic",
    renderer: "primitive",
    effectType: "xfade",
    ffmpegName,
    defaultDurationMs: opts.durationMs ?? DEFAULT_TRANSITION_DURATION_MS,
    minDurationMs: 100,
    maxDurationMs: 3000,
    accent,
    accessTier: "free",
    premium: false,
    thumbnailUrl: `transitions/thumbs/${id}.webp`,
    layers,
    parameters: opts.parameters,
  };
}

const t = (en: string, ko: string, ja: string, zh: string): LocalizedTitles => ({ en, ko, ja, zh });

// ── Layer builders ──────────────────────────────────────────────────────

const solid = (target: "A" | "B"): Layer => ({ property: "opacity", from: 1, to: 1, target });

/** Switch clips at the middle without a visible crossfade. */
const midSwap = (at = 0.5, width = 0.1): Layer[] => [
  { property: "opacity", from: 1, to: 0, target: "A", start: at - width / 2, end: at + width / 2 },
  { property: "opacity", from: 0, to: 1, target: "B", start: at - width / 2, end: at + width / 2 },
];

const crossfade = (easing = "easeInOut"): Layer[] => [
  { property: "opacity", from: 1, to: 0, easing, target: "A" },
  { property: "opacity", from: 0, to: 1, easing, target: "B" },
];

/** Incoming slides over a still outgoing clip. */
const cover = (axis: "translateX" | "translateY", from: number): Layer[] => [
  solid("A"),
  solid("B"),
  { property: axis, from, to: 0, easing: "easeOut", target: "B" },
];

/** Outgoing slides away, uncovering a still incoming clip. */
const reveal = (axis: "translateX" | "translateY", to: number): Layer[] => [
  solid("B"),
  solid("A"),
  { property: axis, from: 0, to, easing: "easeIn", target: "A" },
];

const whip = (axis: "translateX" | "translateY", dir: 1 | -1): Layer[] => [
  { property: axis, from: 0, to: -1.15 * dir, easing: "easeIn", target: "A" },
  { property: "blur", from: 0, to: 14, target: "A", end: 0.7, mode: "zoom", param: "intensity" },
  { property: axis, from: 1.15 * dir, to: 0, easing: "easeOut", target: "B" },
  { property: "blur", from: 14, to: 0, target: "B", start: 0.3, mode: "zoom", param: "intensity" },
  solid("A"),
  solid("B"),
];

const softSlide = (axis: "translateX" | "translateY", dir: 1 | -1): Layer[] => [
  { property: axis, from: 0, to: -0.3 * dir, easing: "easeInOut", target: "A" },
  { property: "opacity", from: 1, to: 0, easing: "easeInOut", target: "A" },
  { property: axis, from: 0.3 * dir, to: 0, easing: "easeInOut", target: "B" },
  { property: "opacity", from: 0, to: 1, easing: "easeInOut", target: "B" },
];

const flipGrid = (columns: number, rows: number, gap: number, stagger: number): Layer[] => [
  {
    property: "rotationY",
    from: 0,
    to: 0.5,
    easing: "easeInOut",
    target: "A",
    grid: { columns, rows, gap, stagger },
  },
];

const fadeGrid = (columns: number, rows: number, gap: number, stagger: number, easing = "easeInOut"): Layer[] => [
  { property: "opacity", from: 1, to: 0, easing, target: "A", grid: { columns, rows, gap, stagger } },
  { property: "opacity", from: 0, to: 1, easing, target: "B", grid: { columns, rows, gap, stagger } },
];

const zoomWipe = (edge: "left" | "right"): Layer[] => [
  { property: "scale", from: 1.18, to: 1, easing: "easeOut", target: "B" },
  { property: "wipe", from: 0, to: 1, easing: "easeInOut", target: "A", mode: edge },
];

const warp = (dir: "in" | "out"): Layer[] => {
  const outTo = dir === "in" ? 1.7 : 0.5;
  const inFrom = dir === "in" ? 0.6 : 1.6;
  return [
    { property: "scale", from: 1, to: outTo, easing: "easeIn", target: "A", end: 0.5, param: "intensity" },
    { property: "blur", from: 0, to: 20, target: "A", end: 0.5, mode: "zoom", param: "intensity" },
    { property: "scale", from: inFrom, to: 1, easing: "easeOut", target: "B", start: 0.5, param: "intensity" },
    { property: "blur", from: 20, to: 0, target: "B", start: 0.5, mode: "zoom", param: "intensity" },
    { property: "brightness", from: 0, to: 0.35, easing: "easeIn", target: "both", start: 0.3, end: 0.5 },
    { property: "brightness", from: 0.35, to: 0, easing: "easeOut", target: "both", start: 0.5, end: 0.75 },
    ...midSwap(0.5, 0.08),
  ];
};

// ── 50 transitions ──────────────────────────────────────────────────────

export const MORE_TRANSITIONS: TransitionItemDto[] = [
  // Directional
  item("whipup", t("Whip Up", "위로 휙", "ホイップ上", "向上急甩"), "#38BDF8", "slideup", whip("translateY", 1), {
    durationMs: 400,
    parameters: INTENSITY,
  }),
  item("whipdown", t("Whip Down", "아래로 휙", "ホイップ下", "向下急甩"), "#38BDF8", "slidedown", whip("translateY", -1), {
    durationMs: 400,
    parameters: INTENSITY,
  }),
  item("coverleft", t("Cover Left", "왼쪽으로 덮기", "カバー左", "向左覆盖"), "#60A5FA", "slideleft", cover("translateX", 1)),
  item("coverright", t("Cover Right", "오른쪽으로 덮기", "カバー右", "向右覆盖"), "#60A5FA", "slideright", cover("translateX", -1)),
  item("revealleft", t("Reveal Left", "왼쪽으로 드러내기", "リビール左", "向左揭示"), "#818CF8", "slideleft", reveal("translateX", -1)),
  item("revealright", t("Reveal Right", "오른쪽으로 드러내기", "リビール右", "向右揭示"), "#818CF8", "slideright", reveal("translateX", 1)),
  item("revealup", t("Reveal Up", "위로 드러내기", "リビール上", "向上揭示"), "#818CF8", "slideup", reveal("translateY", -1)),
  item("revealdown", t("Reveal Down", "아래로 드러내기", "リビール下", "向下揭示"), "#818CF8", "slidedown", reveal("translateY", 1)),
  item("slidebounce", t("Bounce Slide", "통통 슬라이드", "バウンススライド", "弹跳滑动"), "#34D399", "slideleft", [
    { property: "translateX", from: 0, to: -1, easing: "easeIn", target: "A", end: 0.75 },
    { property: "translateX", from: 1, to: -0.06, easing: "easeOut", target: "B", end: 0.75 },
    { property: "translateX", from: -0.06, to: 0, easing: "easeInOut", target: "B", start: 0.75 },
    solid("A"),
    solid("B"),
  ]),
  item("slidediagonal", t("Diagonal Slide", "대각선 슬라이드", "斜めスライド", "对角滑动"), "#34D399", "slideleft", [
    { property: "translateX", from: 0, to: -1, easing: "easeInOut", target: "A" },
    { property: "translateY", from: 0, to: -1, easing: "easeInOut", target: "A" },
    { property: "translateX", from: 1, to: 0, easing: "easeInOut", target: "B" },
    { property: "translateY", from: 1, to: 0, easing: "easeInOut", target: "B" },
    solid("A"),
    solid("B"),
  ]),
  item("zoomslide", t("Zoom Slide", "줌 슬라이드", "ズームスライド", "缩放滑动"), "#2DD4BF", "slideleft", [
    { property: "scale", from: 1, to: 0.8, easing: "easeOut", target: "A", end: 0.3 },
    { property: "translateX", from: 0, to: -1.05, easing: "easeInOut", target: "A", start: 0.3, end: 0.75 },
    { property: "scale", from: 0.8, to: 0.8, target: "B", end: 0.75 },
    // Hold off-screen first; the slide (later layer) takes over from 0.3.
    { property: "translateX", from: 1.05, to: 1.05, target: "B", end: 0.3 },
    { property: "translateX", from: 1.05, to: 0, easing: "easeInOut", target: "B", start: 0.3, end: 0.75 },
    { property: "scale", from: 0.8, to: 1, easing: "easeOut", target: "B", start: 0.75 },
    solid("A"),
    solid("B"),
  ], { durationMs: 900 }),
  item("slidefadeleft", t("Soft Slide Left", "부드럽게 왼쪽", "ソフトスライド左", "柔和左滑"), "#A3E635", "fade", softSlide("translateX", 1)),
  item("slidefaderight", t("Soft Slide Right", "부드럽게 오른쪽", "ソフトスライド右", "柔和右滑"), "#A3E635", "fade", softSlide("translateX", -1)),
  item("slidefadeup", t("Soft Slide Up", "부드럽게 위로", "ソフトスライド上", "柔和上滑"), "#A3E635", "fade", softSlide("translateY", 1)),

  // Zoom / spin
  item("vortex", t("Vortex", "소용돌이", "ボルテックス", "漩涡"), "#C084FC", "circleclose", [
    { property: "rotation", from: 0, to: 0.5, easing: "easeIn", target: "A", end: 0.5 },
    { property: "scale", from: 1, to: 0.05, easing: "easeIn", target: "A", end: 0.5 },
    { property: "rotation", from: -0.5, to: 0, easing: "easeOut", target: "B", start: 0.5 },
    { property: "scale", from: 0.05, to: 1, easing: "easeOut", target: "B", start: 0.5 },
    ...midSwap(0.5, 0.06),
  ], { durationMs: 800 }),
  item("pullaway", t("Pull Away", "멀어지기", "プルアウェイ", "拉远"), "#A78BFA", "circleclose", [
    solid("B"),
    { property: "scale", from: 1, to: 0, easing: "easeIn", target: "A" },
    solid("A"),
  ]),
  item("popin", t("Pop In", "톡 튀어나오기", "ポップイン", "弹出"), "#F472B6", "circleopen", [
    solid("A"),
    { property: "scale", from: 0, to: 1.08, easing: "easeOut", target: "B", end: 0.7 },
    { property: "scale", from: 1.08, to: 1, easing: "easeInOut", target: "B", start: 0.7 },
    solid("B"),
  ], { durationMs: 600 }),
  item("zoomthrough", t("Zoom Through", "뚫고 들어가기", "ズームスルー", "穿越缩放"), "#E879F9", "fade", [
    { property: "scale", from: 1, to: 3, easing: "easeIn", target: "A", end: 0.6, param: "intensity" },
    { property: "opacity", from: 1, to: 0, target: "A", start: 0.4, end: 0.6 },
    { property: "scale", from: 0.6, to: 1, easing: "easeOut", target: "B", start: 0.4, param: "intensity" },
    { property: "opacity", from: 0, to: 1, target: "B", start: 0.4, end: 0.6 },
  ], { durationMs: 800, parameters: INTENSITY }),
  item("warp", t("Warp Speed", "워프", "ワープ", "曲速"), "#22D3EE", "fade", warp("in"), {
    durationMs: 650,
    parameters: INTENSITY,
  }),
  item("warpout", t("Warp Out", "워프 아웃", "ワープアウト", "曲速退出"), "#22D3EE", "fade", warp("out"), {
    durationMs: 650,
    parameters: INTENSITY,
  }),
  item("twirl", t("Twirl", "빙글 흐림", "ツイール", "旋转模糊"), "#F0ABFC", "hblur", [
    { property: "rotation", from: 0, to: 0.5, easing: "easeIn", target: "A", end: 0.5 },
    { property: "blur", from: 0, to: 14, target: "A", end: 0.5, param: "intensity" },
    { property: "rotation", from: -0.5, to: 0, easing: "easeOut", target: "B", start: 0.5 },
    { property: "blur", from: 14, to: 0, target: "B", start: 0.5, param: "intensity" },
    ...midSwap(0.5, 0.12),
  ], { durationMs: 800, parameters: INTENSITY }),
  item("spin360", t("Spin 360", "360도 회전", "360度スピン", "360度旋转"), "#FB7185", "circleopen", [
    { property: "rotation", from: 0, to: 0.5, easing: "easeIn", target: "A", end: 0.5 },
    { property: "scale", from: 1, to: 0.7, easing: "easeIn", target: "A", end: 0.5 },
    { property: "rotation", from: 0.5, to: 1, easing: "easeOut", target: "B", start: 0.5 },
    { property: "scale", from: 0.7, to: 1, easing: "easeOut", target: "B", start: 0.5 },
    ...midSwap(0.5, 0.06),
  ], { durationMs: 800 }),
  item("swirlin", t("Swirl In", "휘감아 들어오기", "スワールイン", "旋入覆盖"), "#F9A8D4", "circleopen", [
    solid("A"),
    { property: "rotation", from: -0.5, to: 0, easing: "easeOut", target: "B" },
    { property: "scale", from: 2, to: 1, easing: "easeOut", target: "B" },
    { property: "opacity", from: 0, to: 1, easing: "easeOut", target: "B", end: 0.5 },
  ]),
  item("slowpush", t("Slow Push", "천천히 밀기", "スロープッシュ", "缓慢推进"), "#94A3B8", "fade", [
    { property: "scale", from: 1, to: 1.3, easing: "easeInOut", target: "A", param: "intensity" },
    { property: "opacity", from: 1, to: 0, easing: "easeInOut", target: "A" },
    { property: "scale", from: 0.85, to: 1, easing: "easeInOut", target: "B", param: "intensity" },
    { property: "opacity", from: 0, to: 1, easing: "easeInOut", target: "B" },
  ], { durationMs: 1000, parameters: INTENSITY }),
  item("punch", t("Punch", "펀치", "パンチ", "冲击"), "#F97316", "fadewhite", [
    { property: "opacity", from: 1, to: 0, target: "A", start: 0.12, end: 0.24 },
    { property: "scale", from: 1.35, to: 1.35, target: "B", end: 0.18 },
    { property: "scale", from: 1.35, to: 1, easing: "easeOut", target: "B", start: 0.18, end: 0.85, param: "intensity" },
    { property: "opacity", from: 0, to: 1, target: "B", start: 0.12, end: 0.24 },
    { property: "brightness", from: 0, to: 0.8, easing: "easeIn", target: "both", end: 0.18 },
    { property: "brightness", from: 0.8, to: 0, easing: "easeOut", target: "both", start: 0.18, end: 0.65 },
  ], { durationMs: 450, parameters: INTENSITY }),
  item("elasticpop", t("Elastic Pop", "탄력 팝", "エラスティックポップ", "弹性弹出"), "#FB923C", "fade", [
    { property: "opacity", from: 1, to: 0, target: "A", end: 0.3 },
    { property: "scale", from: 0.6, to: 1.12, easing: "easeOut", target: "B", end: 0.6 },
    { property: "scale", from: 1.12, to: 1, easing: "easeInOut", target: "B", start: 0.6 },
    { property: "opacity", from: 0, to: 1, target: "B", end: 0.3 },
  ], { durationMs: 650 }),
  item("heartbeat", t("Heartbeat", "두근두근", "ハートビート", "心跳"), "#F43F5E", "fade", [
    { property: "scale", from: 1, to: 1.12, easing: "easeOut", target: "A", end: 0.2 },
    { property: "scale", from: 1.12, to: 1, easing: "easeIn", target: "A", start: 0.2, end: 0.4 },
    { property: "opacity", from: 1, to: 0, target: "A", start: 0.4, end: 0.55 },
    { property: "scale", from: 1.15, to: 1, easing: "easeIn", target: "B", start: 0.4, end: 0.6 },
    { property: "scale", from: 1, to: 1.08, easing: "easeOut", target: "B", start: 0.6, end: 0.78 },
    { property: "scale", from: 1.08, to: 1, easing: "easeIn", target: "B", start: 0.78 },
    { property: "opacity", from: 0, to: 1, target: "B", start: 0.4, end: 0.55 },
  ], { durationMs: 900 }),

  // Fall / rise
  item("dropaway", t("Drop Away", "떨어지기", "ドロップ", "坠落"), "#FBBF24", "slidedown", [
    solid("B"),
    solid("A"),
    { property: "rotation", from: 0, to: 0.04, easing: "easeIn", target: "A" },
    { property: "translateY", from: 0, to: 1.2, easing: "easeIn", target: "A" },
  ]),
  item("tumble", t("Tumble", "굴러 떨어지기", "タンブル", "翻滚坠落"), "#F59E0B", "slidedown", [
    solid("B"),
    solid("A"),
    { property: "scale", from: 1, to: 0.8, easing: "easeIn", target: "A" },
    { property: "rotation", from: 0, to: 0.2, easing: "easeIn", target: "A" },
    { property: "translateY", from: 0, to: 1.3, easing: "easeIn", target: "A" },
  ]),
  item("rise", t("Rise Up", "솟아오르기", "ライズ", "升起"), "#FCD34D", "slideup", [
    solid("A"),
    solid("B"),
    { property: "scale", from: 0.9, to: 1, easing: "easeOut", target: "B" },
    { property: "translateY", from: 1, to: 0, easing: "easeOut", target: "B" },
  ]),

  // Light
  item("dreamblur", t("Dream Blur", "꿈결 흐림", "ドリームブラー", "梦幻模糊"), "#C4B5FD", "dissolve", [
    { property: "blur", from: 0, to: 16, easing: "easeIn", target: "A", end: 0.6, param: "intensity" },
    { property: "opacity", from: 1, to: 0, easing: "easeInOut", target: "A", start: 0.2, end: 0.8 },
    { property: "blur", from: 16, to: 0, easing: "easeOut", target: "B", start: 0.4, param: "intensity" },
    { property: "opacity", from: 0, to: 1, easing: "easeInOut", target: "B", start: 0.2, end: 0.8 },
    { property: "brightness", from: 0, to: 0.25, easing: "easeIn", target: "both", end: 0.5 },
    { property: "brightness", from: 0.25, to: 0, easing: "easeOut", target: "both", start: 0.5 },
  ], { durationMs: 1000, parameters: INTENSITY }),
  item("glow", t("Glow", "빛 번짐", "グロー", "光晕"), "#FDE68A", "fadewhite", [
    { property: "blur", from: 0, to: 8, target: "A", end: 0.5 },
    { property: "blur", from: 8, to: 0, target: "B", start: 0.5 },
    ...crossfade(),
    { property: "brightness", from: 0, to: 0.6, easing: "easeIn", target: "both", end: 0.5, param: "intensity" },
    { property: "brightness", from: 0.6, to: 0, easing: "easeOut", target: "both", start: 0.5, param: "intensity" },
  ], { durationMs: 800, parameters: INTENSITY }),
  item("blackout", t("Blackout", "암전", "ブラックアウト", "黑场"), "#1F2937", "fadeblack", [
    { property: "brightness", from: 0, to: -1, easing: "easeIn", target: "both", end: 0.35 },
    { property: "brightness", from: -1, to: -1, target: "both", start: 0.35, end: 0.65 },
    { property: "brightness", from: -1, to: 0, easing: "easeOut", target: "both", start: 0.65 },
    ...midSwap(0.5, 0.1),
  ], { durationMs: 900 }),
  item("doubleflash", t("Double Flash", "더블 플래시", "ダブルフラッシュ", "双闪"), "#FEF08A", "fadewhite", [
    { property: "brightness", from: 0, to: 1, easing: "easeIn", target: "both", end: 0.2 },
    { property: "brightness", from: 1, to: 0, easing: "easeOut", target: "both", start: 0.2, end: 0.4 },
    { property: "brightness", from: 0, to: 1, easing: "easeIn", target: "both", start: 0.4, end: 0.6 },
    { property: "brightness", from: 1, to: 0, easing: "easeOut", target: "both", start: 0.6 },
    ...midSwap(0.5, 0.1),
  ], { durationMs: 600 }),
  item("shutter", t("Shutter", "셔터", "シャッター", "快门"), "#E5E7EB", "fadeblack", [
    { property: "brightness", from: 0, to: -1, easing: "easeIn", target: "both", end: 0.4 },
    { property: "brightness", from: -1, to: 0, easing: "easeOut", target: "both", start: 0.4 },
    { property: "scale", from: 1, to: 0.96, easing: "easeIn", target: "A", end: 0.4 },
    { property: "scale", from: 1.1, to: 1, easing: "easeOut", target: "B", start: 0.4 },
    ...midSwap(0.4, 0.06),
  ], { durationMs: 450 }),

  // Shake / glitch
  item("shake", t("Shake", "흔들기", "シェイク", "摇晃"), "#EF4444", "pixelize", [
    { property: "translateX", from: 0, to: 0.05, target: "A", end: 0.12 },
    { property: "translateX", from: 0.05, to: -0.06, target: "A", start: 0.12, end: 0.25 },
    { property: "translateX", from: -0.06, to: 0.04, target: "A", start: 0.25, end: 0.38 },
    { property: "translateX", from: 0.04, to: -0.03, target: "A", start: 0.38, end: 0.5 },
    { property: "translateX", from: 0.04, to: -0.04, target: "B", start: 0.5, end: 0.62 },
    { property: "translateX", from: -0.04, to: 0.03, target: "B", start: 0.62, end: 0.75 },
    { property: "translateX", from: 0.03, to: -0.015, target: "B", start: 0.75, end: 0.88 },
    { property: "translateX", from: -0.015, to: 0, target: "B", start: 0.88 },
    ...midSwap(0.5, 0.08),
  ], { durationMs: 550 }),
  item("glitchv", t("Vertical Glitch", "세로 글리치", "縦グリッチ", "垂直故障"), "#A855F7", "pixelize", [
    { property: "translateY", from: 0, to: 0.06, target: "A", end: 0.2, param: "intensity" },
    { property: "translateY", from: 0.06, to: -0.08, target: "A", start: 0.2, end: 0.4, param: "intensity" },
    { property: "brightness", from: 0, to: 0.35, target: "both", start: 0.15, end: 0.4 },
    { property: "brightness", from: 0.35, to: 0, target: "both", start: 0.4, end: 0.7 },
    { property: "opacity", from: 1, to: 0, target: "A", start: 0.35, end: 0.55 },
    { property: "translateY", from: -0.08, to: 0.04, target: "B", start: 0.4, end: 0.65, param: "intensity" },
    { property: "translateY", from: 0.04, to: 0, target: "B", start: 0.65 },
    { property: "opacity", from: 0, to: 1, target: "B", start: 0.4, end: 0.6 },
  ], { durationMs: 500, parameters: INTENSITY }),

  // Water
  item("waterdrop", t("Water Drop", "물방울", "水滴", "水滴"), "#0EA5E9", "hblur", [
    { property: "ripple", from: 0, to: 1, easing: "easeInOut", target: "both" },
  ], { durationMs: 1000, parameters: { intensity: { type: "double", default: 1, min: 0, max: 1 } } }),
  item("softripple", t("Soft Ripple", "잔물결", "ソフトリップル", "柔和涟漪"), "#7DD3FC", "hblur", [
    { property: "ripple", from: 0, to: 1, easing: "easeInOut", target: "both" },
  ], { durationMs: 900, parameters: { intensity: { type: "double", default: 0.35, min: 0, max: 1 } } }),

  // Cells
  item("flipgrid", t("Big Tile Flip", "큰 타일 뒤집기", "ビッグタイルフリップ", "大块翻转"), "#6366F1", "pixelize", flipGrid(2, 2, 0.03, 0.5), {
    durationMs: 800,
  }),
  item("flipcolumns", t("Flip Columns", "세로 줄 뒤집기", "縦フリップ", "竖条翻转"), "#6366F1", "pixelize", flipGrid(6, 1, 0.02, 0.6), {
    durationMs: 800,
  }),
  item("fliprows", t("Flip Rows", "가로 줄 뒤집기", "横フリップ", "横条翻转"), "#6366F1", "pixelize", flipGrid(1, 6, 0.02, 0.6), {
    durationMs: 800,
  }),
  item("flipcascade", t("Flip Cascade", "연쇄 뒤집기", "フリップカスケード", "连锁翻转"), "#4F46E5", "pixelize", flipGrid(6, 6, 0.03, 0.8), {
    durationMs: 900,
  }),
  item("quickflip", t("Quick Flip", "빠른 뒤집기", "クイックフリップ", "快速翻转"), "#818CF8", "slideleft", [
    { property: "rotationY", from: 0, to: 0.5, easing: "easeInOut", target: "A" },
  ], { durationMs: 400 }),
  item("vblinds", t("Vertical Blinds", "세로 블라인드", "縦ブラインド", "竖百叶窗"), "#14B8A6", "pixelize", fadeGrid(8, 1, 0.02, 0.7)),
  item("checker", t("Checkerboard", "체크무늬", "チェッカー", "棋盘格"), "#0D9488", "pixelize", fadeGrid(6, 6, 0.02, 0.8), {
    durationMs: 800,
  }),
  item("pixelfade", t("Pixel Fade", "픽셀 페이드", "ピクセルフェード", "像素淡入"), "#10B981", "pixelize", fadeGrid(8, 8, 0, 0.9, "linear"), {
    durationMs: 800,
  }),
  item("bars", t("Bars", "막대", "バー", "条形"), "#059669", "pixelize", fadeGrid(5, 1, 0, 0.55)),

  // Wipe
  item("zoomwipeleft", t("Zoom Wipe Left", "왼쪽 줌 닦기", "ズームワイプ左", "向左缩放擦除"), "#F87171", "wipeleft", zoomWipe("right")),
  item("zoomwiperight", t("Zoom Wipe Right", "오른쪽 줌 닦기", "ズームワイプ右", "向右缩放擦除"), "#F87171", "wiperight", zoomWipe("left")),
];

/** About a third is Plus (cell flips, warps, glitch-style motion). */
export const MORE_PLUS_TRANSITION_IDS = [
  "vortex",
  "zoomthrough",
  "warp",
  "warpout",
  "twirl",
  "spin360",
  "heartbeat",
  "doubleflash",
  "shake",
  "glitchv",
  "waterdrop",
  "flipgrid",
  "flipcolumns",
  "fliprows",
  "flipcascade",
  "checker",
  "pixelfade",
];

/** Shown right after Cross Dissolve so the panel opens on them. */
export const MORE_FEATURED_TRANSITION_IDS = [
  "popin",
  "warp",
  "glow",
  "slidebounce",
  "dropaway",
  "flipcolumns",
  "zoomslide",
  "doubleflash",
];
