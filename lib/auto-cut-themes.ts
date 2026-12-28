/**
 * Server-driven auto-cut themes. The app ships none of its own: it fetches
 * this list at launch, keeps the last one on the phone, and hides auto cut
 * while it has neither. Adding an item here (or on the dashboard) is all it
 * takes for a new theme to show up in the app.
 */

import { AUTO_CUT_DRAFTS } from "@/lib/auto-cut-drafts";
import { beatHitProblem, type BeatHit } from "@/lib/beat-hits";
import { VIDEO_EFFECTS, VIDEO_LOOKS } from "@/lib/video-effects";

export const THEME_LANGUAGES = ["ko", "en", "ja", "zh"] as const;
export type ThemeLanguage = (typeof THEME_LANGUAGES)[number];

/** One place in the edit that a part of the user's footage fills. */
export type AutoCutScene = {
  ms: number;
  /** Free transition into the next scene, centred on the cut; absent = none. */
  transitionId?: string;
  transitionMs?: number;
};

/** A moving effect over a stretch of the edit. */
export type AutoCutEffectSpan = { effectId: string; startMs: number; endMs: number };

/**
 * An edit made by hand to one song: where it cuts, what joins the scenes and
 * when effects come and go. The app only puts the user's footage into it.
 */
export type AutoCutTimeline = {
  music: {
    /** Catalog track (lib/music.ts), always the same one. */
    id: string;
    title: string;
    artist: string;
    /** Where in the song the video begins. */
    startMs: number;
  };
  scenes: AutoCutScene[];
  effects: AutoCutEffectSpan[];
  /** Zooms, flashes and shakes on the beat. App versions without them ignore it. */
  hits?: BeatHit[];
};

export const timelineLength = (timeline: AutoCutTimeline) =>
  timeline.scenes.reduce((sum, scene) => sum + scene.ms, 0);

export type AutoCutThemeItem = {
  id: string;
  /** Name under the tile, per app language. */
  titles: Record<ThemeLanguage, string>;
  emoji: string;
  /** Tile gradient, top left to bottom right (#RRGGBB). */
  colors: [string, string];
  /** Genre query of the music catalog (MUSIC_GENRES in lib/music.ts). */
  musicGenre: string;
  /** Wanted time on screen per clip; the app snaps it to the music's beat. */
  clipMs: number;
  /**
   * Transition catalog ids, used in turn. The app skips ids it does not know
   * and paid ones, so an auto cut never asks for an ad by itself.
   */
  transitionIds: string[];
  transitionMs: number;
  /** Every Nth cut gets a transition, the others are hard cuts. */
  transitionEvery: number;
  /**
   * Short footage is shown again until the video is this long. Absent = never.
   * App versions without it ignore this.
   */
  repeatToMs?: number;
  /**
   * Colour look and effect that come with it (lib/video-effects.ts). Absent =
   * none. With an effect that needs a plan, the app asks for
   * it or an ad when the video is saved.
   */
  lookId?: string;
  effectId?: string;
  /**
   * With it the app follows this edit; music genre, clip, transition, repeat
   * and effect settings above are then only for app versions without it.
   */
  timeline?: AutoCutTimeline;
  /** Kept on the dashboard but not sent to the app. */
  hidden?: boolean;
};

export type AutoCutThemeCatalog = {
  version: number;
  items: AutoCutThemeItem[];
};

/**
 * Used until the dashboard saves a list of its own. Raise [version] with every
 * change here: phones keep their copy while the number stays the same.
 */
export const AUTO_CUT_THEME_SEED: AutoCutThemeCatalog = {
  version: 5,
  items: withDrafts([
    {
      id: "travel",
      titles: { ko: "여행 일기", en: "Travel diary", ja: "旅日記", zh: "旅行日记" },
      emoji: "✈️",
      colors: ["#4FACFE", "#0B5FB8"],
      musicGenre: "travel",
      clipMs: 2400,
      transitionIds: ["slowpush", "crosszoom", "slidefadeleft", "softzoom"],
      transitionMs: 800,
      transitionEvery: 1,
      lookId: "clear",
      effectId: "light_leak",
      repeatToMs: 15000,
    },
    {
      id: "daily",
      titles: { ko: "일상 브이로그", en: "Daily vlog", ja: "日常Vlog", zh: "日常Vlog" },
      emoji: "☕",
      colors: ["#D9A679", "#8A5A3C"],
      musicGenre: "chillout",
      clipMs: 3200,
      transitionIds: ["dissolve", "crossblur", "filmfade"],
      transitionMs: 800,
      transitionEvery: 1,
      lookId: "warm_film",
      effectId: "bokeh",
      repeatToMs: 15000,
    },
    {
      id: "upbeat",
      titles: { ko: "신나는 하루", en: "Good vibes", ja: "ハッピーな一日", zh: "活力一天" },
      emoji: "⚡",
      colors: ["#FFB300", "#F4511E"],
      musicGenre: "energetic",
      clipMs: 1400,
      transitionIds: ["whipleft", "punch", "zoomin", "whipup"],
      transitionMs: 300,
      transitionEvery: 2,
      lookId: "vivid",
      effectId: "confetti",
      repeatToMs: 15000,
    },
    {
      id: "cinematic",
      titles: { ko: "영화처럼", en: "Cinematic", ja: "映画風", zh: "电影感" },
      emoji: "🎬",
      colors: ["#46566B", "#141A24"],
      musicGenre: "cinematic",
      clipMs: 4000,
      transitionIds: ["fadeblack", "filmfade", "slowpush"],
      transitionMs: 800,
      transitionEvery: 1,
      lookId: "movie",
      effectId: "golden_dust",
      repeatToMs: 15000,
    },
    {
      id: "romantic",
      titles: { ko: "설레는 순간", en: "Romance", ja: "ときめき", zh: "心动时刻" },
      emoji: "💕",
      colors: ["#FF8FB1", "#C2185B"],
      musicGenre: "romantic",
      clipMs: 3400,
      transitionIds: ["dreamblur", "dissolve", "softzoom"],
      transitionMs: 700,
      transitionEvery: 1,
      lookId: "rosy",
      effectId: "hearts",
      repeatToMs: 15000,
    },
    {
      id: "nature",
      titles: { ko: "자연 속으로", en: "Into nature", ja: "自然の中へ", zh: "走进自然" },
      emoji: "🌿",
      colors: ["#66BB6A", "#1B5E20"],
      musicGenre: "nature",
      clipMs: 3600,
      transitionIds: ["softripple", "dissolve", "slidefadeup"],
      transitionMs: 700,
      transitionEvery: 1,
      lookId: "fresh_green",
      effectId: "fireflies",
      repeatToMs: 15000,
    },
    {
      id: "party",
      titles: { ko: "파티 타임", en: "Party time", ja: "パーティー", zh: "派对时光" },
      emoji: "🎉",
      colors: ["#B65CFF", "#5B2BD9"],
      musicGenre: "happy",
      clipMs: 1700,
      transitionIds: ["elasticpop", "bounce", "flash", "zoomout"],
      transitionMs: 350,
      transitionEvery: 2,
      lookId: "vivid",
      effectId: "gold_glitter",
      repeatToMs: 15000,
    },
    {
      id: "food",
      titles: { ko: "맛집 기록", en: "Food diary", ja: "グルメ記録", zh: "美食记录" },
      emoji: "🍜",
      colors: ["#FF8A65", "#BF360C"],
      musicGenre: "cooking",
      clipMs: 2200,
      transitionIds: ["slideup", "circleopen", "softzoom"],
      transitionMs: 600,
      transitionEvery: 1,
      lookId: "tasty",
      effectId: "light_leak",
      repeatToMs: 15000,
    },
    {
      id: "sports",
      titles: { ko: "스포츠 명장면", en: "Sports reel", ja: "スポーツ名場面", zh: "运动高光" },
      emoji: "🏆",
      colors: ["#26C6DA", "#00607A"],
      musicGenre: "sports",
      clipMs: 1200,
      transitionIds: ["whipleft", "flash", "whipright", "punch"],
      transitionMs: 250,
      transitionEvery: 2,
      lookId: "vivid",
      effectId: "neon_lights",
      repeatToMs: 15000,
    },
    {
      id: "lookbook",
      titles: { ko: "패션 룩북", en: "Lookbook", ja: "ルックブック", zh: "时尚穿搭" },
      emoji: "👗",
      colors: ["#F06292", "#6A1B4D"],
      musicGenre: "fashion",
      clipMs: 1900,
      transitionIds: ["vblinds", "coverleft", "revealright", "blinds"],
      transitionMs: 400,
      transitionEvery: 1,
      lookId: "warm_film",
      effectId: "silver_sparkle",
      repeatToMs: 15000,
    },
    {
      id: "street",
      titles: { ko: "힙한 무드", en: "Street mood", ja: "ストリート", zh: "街头风" },
      emoji: "🎧",
      colors: ["#7E57C2", "#1F1240"],
      musicGenre: "hip-hop",
      clipMs: 1600,
      transitionIds: ["quickflip", "shutter", "whipdown", "blackout"],
      transitionMs: 300,
      transitionEvery: 2,
      lookId: "city_night",
      effectId: "neon_lights",
      repeatToMs: 15000,
    },
    {
      id: "kids",
      titles: { ko: "우리 아이", en: "Little ones", ja: "こどもの記録", zh: "宝贝成长" },
      emoji: "🧸",
      colors: ["#FFD54F", "#F48FB1"],
      musicGenre: "children",
      clipMs: 2600,
      transitionIds: ["bounce", "circleopen", "popin", "swirlin"],
      transitionMs: 450,
      transitionEvery: 1,
      lookId: "bright",
      effectId: "bubbles",
      repeatToMs: 15000,
    },
    {
      id: "pet",
      titles: { ko: "댕냥이 일기", en: "Pet diary", ja: "うちの子日記", zh: "萌宠日记" },
      emoji: "🐾",
      colors: ["#FFB74D", "#8D5524"],
      musicGenre: "children",
      clipMs: 2000,
      transitionIds: ["popin", "bounce", "slideup"],
      transitionMs: 500,
      transitionEvery: 1,
      lookId: "bright",
      effectId: "bubbles",
      repeatToMs: 15000,
    },
    {
      id: "birthday",
      titles: { ko: "생일 축하", en: "Birthday", ja: "お誕生日", zh: "生日快乐" },
      emoji: "🎂",
      colors: ["#FF80AB", "#7C4DFF"],
      musicGenre: "happy",
      clipMs: 1800,
      transitionIds: ["popin", "elasticpop", "circleopen"],
      transitionMs: 400,
      transitionEvery: 1,
      lookId: "vivid",
      effectId: "confetti",
      repeatToMs: 15000,
    },
    {
      id: "winter",
      titles: { ko: "겨울 이야기", en: "Winter story", ja: "冬の物語", zh: "冬日故事" },
      emoji: "❄️",
      colors: ["#A7D8F5", "#3F6FA8"],
      musicGenre: "romantic",
      clipMs: 3400,
      transitionIds: ["dissolve", "fadewhite", "slowpush"],
      transitionMs: 800,
      transitionEvery: 1,
      lookId: "clear",
      effectId: "snow",
      repeatToMs: 15000,
    },
    {
      id: "memories",
      titles: { ko: "추억 앨범", en: "Memories", ja: "思い出アルバム", zh: "回忆相册" },
      emoji: "📷",
      colors: ["#C9A27E", "#5D4037"],
      musicGenre: "romantic",
      clipMs: 3400,
      transitionIds: ["filmfade", "dissolve", "softzoom"],
      transitionMs: 800,
      transitionEvery: 1,
      lookId: "warm_film",
      effectId: "golden_dust",
      repeatToMs: 15000,
    },
    {
      id: "night",
      titles: { ko: "도시의 밤", en: "City nights", ja: "夜の街", zh: "城市之夜" },
      emoji: "🌃",
      colors: ["#3949AB", "#0D1033"],
      musicGenre: "fashion",
      clipMs: 2200,
      transitionIds: ["crosszoom", "blackout", "slowpush"],
      transitionMs: 500,
      transitionEvery: 1,
      lookId: "city_night",
      effectId: "bokeh",
      repeatToMs: 15000,
    },
    {
      id: "workout",
      titles: { ko: "오늘의 운동", en: "Workout log", ja: "ワークアウト", zh: "健身打卡" },
      emoji: "💪",
      colors: ["#EF5350", "#5C1010"],
      musicGenre: "energetic",
      clipMs: 1500,
      transitionIds: ["punch", "whipup", "shutter"],
      transitionMs: 300,
      transitionEvery: 2,
      lookId: "vivid",
      effectId: "neon_lights",
      repeatToMs: 15000,
    },
    {
      id: "retro",
      titles: { ko: "레트로 감성", en: "Retro", ja: "レトロ", zh: "复古风" },
      emoji: "📼",
      colors: ["#FF7043", "#00897B"],
      musicGenre: "pop",
      clipMs: 1700,
      transitionIds: ["zoomwipeleft", "quickflip", "bars"],
      transitionMs: 400,
      transitionEvery: 1,
      lookId: "warm_film",
      effectId: "gold_glitter",
      repeatToMs: 15000,
    },
    {
      id: "beach",
      titles: { ko: "여름 바다", en: "Beach day", ja: "夏の海", zh: "夏日海边" },
      emoji: "🏖️",
      colors: ["#4DD0E1", "#F6C667"],
      musicGenre: "travel",
      clipMs: 2200,
      transitionIds: ["slidefadeleft", "softripple", "crosszoom"],
      transitionMs: 600,
      transitionEvery: 1,
      lookId: "clear",
      effectId: "light_leak",
      repeatToMs: 15000,
    },
  ]),
};

function withDrafts(items: AutoCutThemeItem[]): AutoCutThemeItem[] {
  return items.map((item) => ({ ...item, timeline: AUTO_CUT_DRAFTS[item.id] }));
}

/** Limits of a [AutoCutTimeline]. */
export const SCENE_MS_RANGE = { min: 500, max: 8000 } as const;
export const TIMELINE_MS_RANGE = { min: 5000, max: 60000 } as const;
export const EFFECT_SPAN_MIN_MS = 500;

/** The app cuts nothing shorter, and one clip must not fill the whole video. */
export const CLIP_MS_RANGE = { min: 1000, max: 8000 } as const;
export const TRANSITION_MS_RANGE = { min: 100, max: 2000 } as const;
/** An auto cut is never longer than a minute. */
export const REPEAT_TO_MS_RANGE = { min: 5000, max: 60000 } as const;

/** First problem with a theme list, in words for the dashboard; null = fine. */
export function autoCutThemeProblem(items: AutoCutThemeItem[]): string | null {
  const ids = new Set<string>();
  for (const item of items) {
    const name = item.titles?.ko || item.id || "이름 없는 테마";
    if (!/^[a-z0-9_-]+$/.test(item.id ?? "")) {
      return `${name}: id는 영문 소문자, 숫자, -, _ 만 쓸 수 있어요.`;
    }
    if (ids.has(item.id)) return `${name}: id "${item.id}"가 겹쳐요.`;
    ids.add(item.id);
    for (const lang of THEME_LANGUAGES) {
      if (!item.titles?.[lang]?.trim()) return `${name}: ${lang} 이름을 넣어 주세요.`;
    }
    if (!item.emoji?.trim()) return `${name}: 이모지를 넣어 주세요.`;
    if (
      !Array.isArray(item.colors) ||
      item.colors.length !== 2 ||
      !item.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))
    ) {
      return `${name}: 색 2개를 골라 주세요.`;
    }
    if (!item.musicGenre?.trim()) return `${name}: 음악 장르를 골라 주세요.`;
    if (!inRange(item.clipMs, CLIP_MS_RANGE)) {
      return `${name}: 장면 길이는 ${CLIP_MS_RANGE.min}~${CLIP_MS_RANGE.max}ms로 넣어 주세요.`;
    }
    if (
      !Array.isArray(item.transitionIds) ||
      !item.transitionIds.every((id) => typeof id === "string" && id)
    ) {
      return `${name}: 전환 효과를 다시 골라 주세요.`;
    }
    if (!inRange(item.transitionMs, TRANSITION_MS_RANGE)) {
      return `${name}: 전환 길이는 ${TRANSITION_MS_RANGE.min}~${TRANSITION_MS_RANGE.max}ms로 넣어 주세요.`;
    }
    if (!Number.isInteger(item.transitionEvery) || item.transitionEvery < 1) {
      return `${name}: 전환 간격은 1 이상의 정수로 넣어 주세요.`;
    }
    if (item.repeatToMs !== undefined && !inRange(item.repeatToMs, REPEAT_TO_MS_RANGE)) {
      return `${name}: 반복해서 채울 길이는 ${REPEAT_TO_MS_RANGE.min}~${REPEAT_TO_MS_RANGE.max}ms로 넣어 주세요.`;
    }
    if (item.lookId !== undefined && !VIDEO_LOOKS.some((look) => look.id === item.lookId)) {
      return `${name}: 색감을 다시 골라 주세요.`;
    }
    if (
      item.effectId !== undefined &&
      !VIDEO_EFFECTS.some((effect) => effect.id === item.effectId)
    ) {
      return `${name}: 동영상 효과를 다시 골라 주세요.`;
    }
    const problem = item.timeline && timelineProblem(item.timeline);
    if (problem) return `${name}: ${problem}`;
  }
  return null;
}

function timelineProblem({ music, scenes, effects, hits = [] }: AutoCutTimeline): string | null {
  if (!/^(mixkit|pixabay)-\d+$/.test(music?.id ?? "") || !(music.startMs >= 0)) {
    return "타임라인의 음악을 다시 골라 주세요.";
  }
  if (!Array.isArray(scenes) || !Array.isArray(effects)) return "타임라인이 비어 있어요.";
  for (const [index, scene] of scenes.entries()) {
    if (!inRange(scene.ms, SCENE_MS_RANGE)) {
      return `${index + 1}번째 장면은 ${SCENE_MS_RANGE.min / 1000}~${SCENE_MS_RANGE.max / 1000}초여야 해요.`;
    }
    if (scene.transitionId !== undefined && !inRange(scene.transitionMs, TRANSITION_MS_RANGE)) {
      return `${index + 1}번째 장면의 전환 길이는 ${TRANSITION_MS_RANGE.min}~${TRANSITION_MS_RANGE.max}ms로 넣어 주세요.`;
    }
  }
  const length = scenes.reduce((sum, scene) => sum + scene.ms, 0);
  if (!inRange(length, TIMELINE_MS_RANGE)) {
    return `타임라인 전체는 ${TIMELINE_MS_RANGE.min / 1000}~${TIMELINE_MS_RANGE.max / 1000}초여야 해요.`;
  }
  for (const { effectId, startMs, endMs } of effects) {
    if (
      !VIDEO_EFFECTS.some((effect) => effect.id === effectId) ||
      !(startMs >= 0 && endMs - startMs >= EFFECT_SPAN_MIN_MS && endMs <= length)
    ) {
      return "타임라인의 효과를 다시 확인해 주세요.";
    }
  }
  return beatHitProblem(hits, length);
}

function inRange(value: unknown, range: { min: number; max: number }): boolean {
  return typeof value === "number" && value >= range.min && value <= range.max;
}
