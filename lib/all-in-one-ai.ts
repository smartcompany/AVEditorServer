/**
 * AI all-in-one: the app posts one tiny silent video with all the picked
 * clips and photos back to back (1 frame every 2 s, ≤ 512 px, ≤ 3 min) and
 * what is said in them. Gemini decides what stays, where scenes change, the
 * title, the captions, the sound words and the theme; the app builds the
 * finished video from that. Nothing is stored.
 */
import { cleanLine, type SentClip, textLookOf, titleLimit } from "@/lib/auto-cut-ai";
import type { AutoCutThemeItem } from "@/lib/auto-cut-themes";
import { BEAT_HIT_STRENGTHS, type BeatHitKind } from "@/lib/beat-hits";
import type { CaptionCue } from "@/lib/captions";
import { type CaptionUsage, CaptionError, generateJson } from "@/lib/gemini";
import { NARRATION_MAX_TEXTS, NARRATION_MAX_TEXT_CHARS } from "@/lib/narration";
import {
  clockSeconds,
  dropRepeats,
  languageLabel,
  PLACE_LINE,
  SCENE_MODEL,
  type SceneFrameSeconds,
  spokenLength,
  timeCues,
} from "@/lib/scene-captions";
import { SOUND_FEELS, type SoundWordLook, soundLooksOf } from "@/lib/sound-words";
import { PREMIUM_TRANSITION_IDS, TRANSITION_CATALOG } from "@/lib/transitions";
import type { VideoEffectItem } from "@/lib/video-effects";

export const ALL_IN_ONE_FEATURE_ID = "all_in_one";
/** Server-written event with the cost of each call. */
export const ALL_IN_ONE_API_EVENT = "all_in_one_api";

/** Lengths app 1.0.22 offers, in seconds. Later apps send none: the AI decides. */
export const ALL_IN_ONE_LENGTHS = [30, 60, 180] as const;
export type AllInOneLength = (typeof ALL_IN_ONE_LENGTHS)[number];

/** The app cuts nothing shorter. */
const MIN_SHOT_SECONDS = 1;
/** Shots are made no shorter than this to reach the wanted length. */
const SHORT_SHOT_SECONDS = 2;
/** How far the finished video may be from the wanted length. */
const LENGTH_SLACK = 0.15;
/** Footage up to this stays whole when the AI decides the length. */
const WHOLE_SECONDS = 60;
/** The finished video fits Shorts (3 min), closing words included. */
const AUTO_MAX_SECONDS = 170;
/** Less than this of longer footage is a bad answer, not a choice. */
const AUTO_MIN_SECONDS = 30;
/** In place of a transition: the same scene goes on. */
const NO_TRANSITION = "none";
/** Safety limits only, for a runaway answer. */
const MAX_SOUND_WORDS = 20;
const MAX_SPEECH_LINES = 200;
/** Moving effects all over a video tire the eye. */
const MAX_EFFECTS = 3;
/** The app shows nothing shorter; the longest is still an accent. */
const MIN_EFFECT_SECONDS = 1;
const MAX_EFFECT_SECONDS = 6;
const MAX_ZOOMS = 20;
/** Closer together the picture would throb. */
const ZOOM_GAP_SECONDS = 2;
/** This close to a transition a zoom is lost in it. */
const ZOOM_OFF_TRANSITION_SECONDS = 1;
/** The movement (lib/beat-hits.ts) that stresses a moment, at its weakest. */
const ZOOM: BeatHitKind = "zoom";
const ZOOM_STRENGTH = Math.min(...BEAT_HIT_STRENGTHS.map((s) => s.strength));
/** Text that shows on a light background. */
const DARK_TEXT = "#4A2F33";
/**
 * What the closing words may stand on: the moving backgrounds
 * (lib/backgrounds.ts), as the model is told of them. White text shows on all
 * of them but those with a [color].
 */
export const CLOSING_BACKGROUNDS: Record<string, { look: string; color?: string }> = {
  bg_motion_curtain: { look: "붉은 무대 커튼" },
  bg_motion_organic: { look: "은은한 베이지 물결", color: DARK_TEXT },
  bg_motion_blob: { look: "분홍 파스텔", color: DARK_TEXT },
  bg_motion_underwater: { look: "푸른 바닷속" },
  bg_motion_gradient: { look: "보랏빛 밤" },
  bg_motion_stars: { look: "은하수와 별똥별" },
  bg_motion_aurora: { look: "오로라" },
  bg_motion_sunset: { look: "노을 지는 바다" },
  bg_motion_city: { look: "도시의 밤 불빛" },
  bg_motion_gold: { look: "반짝이는 금빛 가루" },
  bg_motion_snow: { look: "눈 내리는 밤" },
  bg_motion_petals: { look: "흩날리는 벚꽃잎" },
  bg_motion_rain: { look: "비 오는 밤의 창가" },
  bg_motion_fireflies: { look: "반딧불이 나는 숲" },
  bg_motion_clouds: { look: "구름이 흐르는 파란 하늘" },
  bg_motion_mountains: { look: "안개 낀 산의 새벽" },
  bg_motion_embers: { look: "모닥불 불씨" },
  bg_motion_neon: { look: "복고풍 네온" },
  bg_motion_silk: { look: "주황빛 비단" },
  bg_motion_confetti: { look: "축하 색종이" },
};
/** Leads softly from the last shot to the closing words. */
const CLOSING_TRANSITION = "dissolve";

export type AllInOneRequest = {
  seconds: number;
  frameSeconds: SceneFrameSeconds;
  language: string;
  clips: SentClip[];
  /** What is said, in seconds of the sent video. */
  speech: CaptionCue[];
  /** The themes the app has, at least one. */
  themes: AutoCutThemeItem[];
  /** Moving effects to choose from: free ones only, or saving would ask for an
   * ad. */
  effects: VideoEffectItem[];
  /** About how long the finished video gets; null = the AI decides. */
  length: AllInOneLength | null;
  captions: boolean;
  soundWords: boolean;
  /** Closing words on a background after the last shot. */
  closing: boolean;
  /** What the person asked for, or "". */
  wish: string;
};

export type AllInOneShot = {
  /** Index into the sent clips. */
  clip: number;
  /** Seconds in the sent video. */
  start: number;
  end: number;
  /** Another place or moment begins here. */
  newScene: boolean;
  /** The theme's transition that leads into it; null = the app takes one. */
  transition: string | null;
};

export type SoundWord = {
  text: string;
  at: number;
  side: "left" | "right";
  look: SoundWordLook;
};

/** A moving effect (lib/video-effects.ts) over a stretch of the video. */
export type EffectSpan = { effect: string; start: number; end: number };

/** A movement of the whole picture. */
export type MovementHit = { kind: BeatHitKind; at: number; strength: number };

/** Words on a background after the last shot. */
export type Closing = {
  text: string;
  background: string;
  transition: string;
  /** #RRGGBB; absent = white. */
  color?: string;
};

export type AllInOnePlan = {
  theme: string;
  title: string;
  titlePack: string;
  soundPack: string;
  font: string | null;
  /** In the order they were filmed or picked. */
  shots: AllInOneShot[];
  /** In seconds of the sent video, like the shots. */
  captions: CaptionCue[];
  soundWords: SoundWord[];
  effects: EffectSpan[];
  hits: MovementHit[];
  closing: Closing | null;
};

/** Free text effect for the sound words in apps up to 1.0.22+21, which know no
 * [SoundWord.look]. */
const SOUND_PACK = "effect_bubblegum";

/** What is said, read from the request; broken lines are left out. */
export function readSpeech(raw: unknown, seconds: number): CaptionCue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c): c is CaptionCue =>
        typeof c?.text === "string" &&
        typeof c.start === "number" &&
        typeof c.end === "number" &&
        c.start >= 0 &&
        c.end > c.start &&
        c.start < seconds,
    )
    .slice(0, MAX_SPEECH_LINES)
    .map((c) => ({
      start: c.start,
      end: Math.min(c.end, seconds),
      text: c.text.replace(/[\s«»]+/g, " ").trim().slice(0, 200),
    }))
    .sort((a, b) => a.start - b.start);
}

const clock = (seconds: number) => {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  return `${String(minutes).padStart(2, "0")}:${((tenths % 600) / 10).toFixed(1).padStart(4, "0")}`;
};

/** Ids of the transitions of [theme], each once and without the paid ones: the
 * app would leave those out. */
export function transitionsOf(theme: AutoCutThemeItem): string[] {
  const ids = theme.timeline
    ? theme.timeline.scenes.flatMap((s) => s.transitionId ?? [])
    : theme.transitionIds;
  return [...new Set(ids)].filter(
    (id) => TRANSITION_CATALOG.items.some((t) => t.id === id) && !PREMIUM_TRANSITION_IDS.has(id),
  );
}

/** Every transition any of [themes] has. */
const transitionsOfAll = (themes: AutoCutThemeItem[]) => [
  ...new Set(themes.flatMap((t) => transitionsOf(t))),
];

/** What a transition does, in the words the app shows for it. */
const transitionName = (id: string) =>
  TRANSITION_CATALOG.items.find((t) => t.id === id)?.titles.ko ?? id;

/** Written in letters twice as wide as Latin ones. */
const isWide = (language: string) => ["ko", "ja", "zh"].includes(language);

/** Two lines of the closing words. */
const closingLimit = (language: string) => (isWide(language) ? 30 : 60);

/** The length may be in the person's own words. */
const asksLength = (opts: AllInOneRequest) => opts.length === null && opts.wish !== "";

/** Everything stays, unless the person asks for less. */
const keepsAll = (opts: AllInOneRequest) => opts.seconds <= (opts.length ?? WHOLE_SECONDS);

function shotsPrompt(opts: AllInOneRequest): string {
  if (keepsAll(opts)) {
    return opts.wish
      ? "shots: 완성된 영상에 남길 구간을 시간 순서대로. 요청에서 빼 달라고 한 부분이 아니면 처음부터 끝까지 전부 남겨줘."
      : "shots: 영상 전체를 처음부터 끝까지 빠짐없이, 장소나 상황이 바뀌는 곳에서 나눈 구간을 시간 순서대로.";
  }
  if (opts.length === null) {
    return "shots: 완성된 영상에 남길 구간을 시간 순서대로. 쇼츠로 올릴 영상이니 볼 만한 장면만 남기고 비슷하거나 지루한 장면은 빼줘. 처음부터 끝까지 이야기가 이어지게 골라줘.";
  }
  return `shots: 완성된 영상에 남길 구간을 시간 순서대로. 남긴 구간을 모두 더해 ${spokenLength(opts.length)} 정도가 되게, 볼 만한 순간을 처음부터 끝까지 고르게 골라줘.`;
}

/** Short on purpose, like the scene caption prompt: a long list of rules made
 * the captions worse. Limits belong in the code below, not here. */
export function buildPrompt(opts: AllInOneRequest): string {
  const wide = isWide(opts.language);
  const language = languageLabel(opts.language);
  return [
    "너는 영상 편집 전문가야. 사람이 고른 사진과 영상만 가지고 바로 올릴 수 있는 완성된 영상을 만들어줘.",
    `원본은 원래 영상 파일인데 전송 용량을 줄이기 위해 ${opts.frameSeconds}초 단위로 화면을 넣어 영상을 보낸다.`,
    `보낸 영상은 고른 파일을 순서대로 이어 붙인 것이고 길이는 ${spokenLength(opts.seconds)}야. 모든 시간은 화면 장수가 아니라 이 영상의 재생 시간으로 적어줘.`,
    "파일별 시간:",
    ...opts.clips.map(
      (c, i) => `${i + 1}. ${c.photo ? "사진" : "영상"} ${clock(c.start)}-${clock(c.end)}`,
    ),
    ...(opts.speech.length > 0
      ? ["영상에서 사람이 하는 말:", ...opts.speech.map((c) => `${clock(c.start)}-${clock(c.end)} «${c.text}»`)]
      : []),
    "",
    "story: 무슨 영상인지 한 문장으로 먼저 정리해줘.",
    `theme: 영상 분위기에 가장 어울리는 것 하나의 id. ${opts.themes.map((t) => `${t.id}(${t.titles.ko}, ${t.musicGenre} 음악, 전환: ${transitionsOf(t).join("·") || NO_TRANSITION})`).join(", ")}`,
    `title: 이 영상을 올릴 때 붙일 제목. 띄어쓰기를 포함해 ${titleLimit(opts.language)}자 이내.`,
    ...(asksLength(opts)
      ? [
          "wishedSeconds: 만든 사람의 요청에 완성 길이가 있으면 몇 초인지. 없으면 0. 0이 아니면 남긴 구간을 모두 더해 그 길이가 되게 해줘.",
        ]
      : []),
    shotsPrompt(opts),
    "말하는 도중에는 자르지 마.",
    "transition: 장소나 상황이 바뀌는 구간은 고른 theme의 전환 중 그 장면으로 넘어갈 때 가장 어울리는 것, 그대로 이어지는 구간은 none.",
    `전환 설명: ${transitionsOfAll(opts.themes).map((id) => `${id}(${transitionName(id)})`).join(", ")}`,
    ...(opts.effects.length > 0
      ? [
          `effects: 화면 위에 까는 움직이는 효과. 대부분의 영상에는 필요 없으니 비워둬. 생일 축하에 색종이처럼 화면 속 일과 효과가 딱 맞는 순간이 있을 때만 그 순간에 몇 초 넣고, 분위기만 내려고 넣지는 마. ${opts.effects.map((e) => `${e.id}(${e.titles.ko})`).join(", ")}`,
        ]
      : []),
    "zooms: 화면을 살짝 확대해 강조할 순간의 시간. 꼭 강조해야 할 순간이 있을 때만 넣고, 없으면 비워둬.",
    ...(opts.captions
      ? [
          "captions: 남긴 구간에 들어갈 나레이션에 해당하는 자막. 장면이 바뀔 때마다 그 장면에 맞는 이야기를 하고, 처음부터 끝까지 나레이션이 자연스럽게 이어지게 해줘. 첫 자막은 보는 사람이 뒷이야기가 궁금해지는 말로 시작해줘.",
          `자막 하나는 띄어쓰기를 포함해 ${wide ? 22 : 48}자 이내로 짧게 쓰고, 긴 문장은 여러 자막으로 나눠줘. 말투는 영상 분위기에 맞게 하나로 정해줘.`,
          PLACE_LINE,
          ...(opts.speech.length > 0 ? ["사람이 말하는 동안에는 자막을 넣지 마."] : []),
        ]
      : []),
    ...(opts.soundWords
      ? [
          "soundWords: 화면에서 소리나 움직임이 느껴지는 순간에 튀어나오는 짧은 의성어·의태어. 정말 어울리는 순간에만 넣고, at은 그 순간의 시간, side는 화면에서 중요한 것을 가리지 않는 쪽(left 또는 right).",
          `feel은 그 말의 느낌: ${Object.entries(SOUND_FEELS).map(([id, { ko }]) => `${id}(${ko})`).join(", ")}`,
        ]
      : []),
    ...(opts.closing
      ? [
          `closing: 영상이 끝난 뒤 배경 화면에 띄울 마무리 말과 그 뒤에 깔 배경. text는 이 영상에서 있었던 일을 돌아보며 끝맺는 한 문장으로, 띄어쓰기를 포함해 ${closingLimit(opts.language)}자 이내. 어느 영상에나 붙일 수 있는 뻔한 인사말은 쓰지 마. background는 ${Object.entries(CLOSING_BACKGROUNDS).map(([id, { look }]) => `${id}(${look})`).join(", ")}`,
        ]
      : []),
    ...(opts.wish ? [`만든 사람의 요청: «${opts.wish}»`] : []),
    `모든 글은 반드시 ${language}로 쓴다. 이모지와 해시태그는 쓰지 않는다.`,
    "",
    '시간은 "분:초"로 적는다. 예: 1분 2초는 "01:02.0"',
  ].join("\n");
}

function planSchema(opts: AllInOneRequest) {
  const text = { type: "STRING" };
  const list = (properties: Record<string, object>) => ({
    type: "ARRAY",
    items: {
      type: "OBJECT",
      properties,
      required: Object.keys(properties),
      propertyOrdering: Object.keys(properties),
    },
  });
  const transitions = [NO_TRANSITION, ...transitionsOfAll(opts.themes)];
  const properties: Record<string, object> = {
    // What it is about is settled before anything is chosen.
    story: text,
    theme: { type: "STRING", enum: opts.themes.map((t) => t.id) },
    title: text,
    ...(asksLength(opts) ? { wishedSeconds: { type: "NUMBER" } } : {}),
    shots: list({ start: text, end: text, transition: { type: "STRING", enum: transitions } }),
    // Words first: with the times first they fall on an even grid.
    ...(opts.captions ? { captions: list({ text, start: text, end: text }) } : {}),
    ...(opts.soundWords
      ? {
          soundWords: list({
            text,
            at: text,
            side: { type: "STRING", enum: ["left", "right"] },
            feel: { type: "STRING", enum: Object.keys(SOUND_FEELS) },
          }),
        }
      : {}),
    ...(opts.effects.length > 0
      ? {
          effects: list({
            effect: { type: "STRING", enum: opts.effects.map((e) => e.id) },
            start: text,
            end: text,
          }),
        }
      : {}),
    zooms: { type: "ARRAY", items: text },
    ...(opts.closing
      ? {
          closing: {
            type: "OBJECT",
            properties: {
              text,
              background: { type: "STRING", enum: Object.keys(CLOSING_BACKGROUNDS) },
            },
            required: ["text", "background"],
            propertyOrdering: ["text", "background"],
          },
        }
      : {}),
  };
  return {
    type: "OBJECT",
    properties,
    required: Object.keys(properties),
    propertyOrdering: Object.keys(properties),
  };
}

const lengthOf = (shots: AllInOneShot[]) => shots.reduce((sum, s) => sum + s.end - s.start, 0);

/** [time] moved off the middle of a sentence: past its end (or before its
 * start) when most of it is kept, otherwise to leave it out. */
function offSpeech(time: number, edge: "start" | "end", speech: CaptionCue[]): number {
  const cut = speech.find((c) => c.start < time && time < c.end);
  if (!cut) return time;
  const kept = edge === "end" ? time - cut.start : cut.end - time;
  const keep = kept >= (cut.end - cut.start) / 2;
  return keep === (edge === "end") ? cut.end : cut.start;
}

/** Where a shot that grows from [from] to [to] ends up: a sentence it gets
 * into comes in whole. */
function wholeSentences(from: number, to: number, speech: CaptionCue[]): number {
  const cut = speech.find((c) => c.start < to && to < c.end);
  if (!cut) return to;
  return to > from ? cut.end : cut.start;
}

/** The usable shots of the model's answer: inside one clip each, in the
 * order of the footage, nothing twice, no sentence cut in two. */
export function readShots(
  raw: unknown,
  clips: SentClip[],
  speech: CaptionCue[],
  /** Of the chosen theme. */
  transitions: string[],
): AllInOneShot[] {
  if (!Array.isArray(raw)) return [];
  const parts: AllInOneShot[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    const from = offSpeech(clockSeconds(item?.start), "start", speech);
    const to = offSpeech(clockSeconds(item?.end), "end", speech);
    if (!(to > from)) continue;
    // One shot over several files is one for each of them.
    let first = true;
    clips.forEach((c, clip) => {
      const start = Math.max(from, c.start);
      const end = Math.min(to, c.end);
      if (end - start < MIN_SHOT_SECONDS) return;
      const picked = first && typeof item.transition === "string" ? item.transition : NO_TRANSITION;
      parts.push({
        clip,
        start,
        end,
        newScene: !first || picked !== NO_TRANSITION,
        transition: transitions.includes(picked) ? picked : null,
      });
      first = false;
    });
  }
  parts.sort((a, b) => a.start - b.start);
  const shots: AllInOneShot[] = [];
  for (const part of parts) {
    const start = Math.max(part.start, shots.at(-1)?.end ?? 0);
    if (part.end - start >= MIN_SHOT_SECONDS) shots.push({ ...part, start });
  }
  return shots;
}

/** All of the footage, cut where [shots] begin: what is no longer than wanted
 * is there to be shown. */
export function wholeFootage(shots: AllInOneShot[], clips: SentClip[]): AllInOneShot[] {
  return clips.flatMap((c, clip) => {
    const own = shots.filter((s) => s.clip === clip);
    if (own.length === 0) {
      return [{ clip, start: c.start, end: c.end, newScene: clip > 0, transition: null }];
    }
    return own.map((s, i) => ({
      ...s,
      start: i === 0 ? c.start : s.start,
      end: own[i + 1]?.start ?? c.end,
    }));
  });
}

/** A shot that is over at once becomes part of the one before it, or of the
 * one after it, where nothing was cut out between them. */
export function joinShort(shots: AllInOneShot[]): AllInOneShot[] {
  const meet = (a: AllInOneShot | undefined, b: AllInOneShot | undefined) =>
    a !== undefined && b !== undefined && a.clip === b.clip && Math.abs(a.end - b.start) < 0.05;
  const joined: AllInOneShot[] = [];
  for (const [i, own] of shots.entries()) {
    const shot = { ...own };
    const last = joined.at(-1);
    // A short one is waiting for this one: it could not go to the one before.
    if (last && meet(last, shot) && last.end - last.start < SHORT_SHOT_SECONDS) {
      last.end = shot.end;
    } else if (last && meet(last, shot) && shot.end - shot.start < SHORT_SHOT_SECONDS) {
      last.end = shots[i].end;
    } else {
      joined.push(shot);
    }
  }
  return joined;
}

/** Lite models add up badly: brings [shots] near [goal] seconds. Too long:
 * shots without speech get shorter, then some are left out all over the
 * video. Too short: shots grow into what was left out next to them. */
export function fitLength(
  shots: AllInOneShot[],
  goal: number,
  clips: SentClip[],
  speech: CaptionCue[],
  { least = goal * (1 - LENGTH_SLACK), most = goal * (1 + LENGTH_SLACK) } = {},
): AllInOneShot[] {
  const speaks = (s: AllInOneShot) => speech.some((c) => c.start < s.end && c.end > s.start);
  let fitted = shots.map((s) => ({ ...s }));
  if (lengthOf(fitted) > most) {
    const spare = (s: AllInOneShot) =>
      speaks(s) ? 0 : Math.max(0, s.end - s.start - SHORT_SHOT_SECONDS);
    const all = fitted.reduce((sum, s) => sum + spare(s), 0);
    const share = all > 0 ? Math.min(1, (lengthOf(fitted) - goal) / all) : 0;
    fitted = fitted.map((s) => ({ ...s, end: s.end - spare(s) * share }));
    while (lengthOf(fitted) > most && fitted.length > 1) {
      // The one closest to its neighbours is missed least; the first and the
      // last stay, they open and close the video.
      const silent = fitted.slice(1).filter((s) => !speaks(s));
      const pool = silent.length > 0 ? silent : fitted.slice(1);
      const gap = (s: AllInOneShot) => {
        const i = fitted.indexOf(s);
        return (fitted[i + 1]?.end ?? Infinity) - fitted[i - 1].start;
      };
      const drop = pool.reduce((a, b) => (gap(b) < gap(a) ? b : a));
      const i = fitted.indexOf(drop);
      const next = fitted[i + 1];
      if (drop.newScene && next && !next.newScene) {
        next.newScene = true;
        next.transition = drop.transition;
      }
      fitted.splice(i, 1);
    }
    // One long talk is all there is.
    if (lengthOf(fitted) > most) fitted[0].end = fitted[0].start + most;
    return fitted;
  }
  // First on into what follows, then back into what came before.
  for (const edge of ["end", "start"] as const) {
    let missing = least - lengthOf(fitted);
    // What one shot has no room for, the others take in the next round.
    while (missing > 0.1) {
      const before = missing;
      for (const [i, shot] of fitted.entries()) {
        const share = missing / (fitted.length - i);
        const clip = clips[shot.clip];
        const old = shot[edge];
        if (edge === "end") {
          const limit = Math.min(clip.end, fitted[i + 1]?.start ?? Infinity);
          shot.end = Math.max(old, Math.min(limit, wholeSentences(old, Math.min(limit, old + share), speech)));
        } else {
          const limit = Math.max(clip.start, fitted[i - 1]?.end ?? 0);
          shot.start = Math.min(old, Math.max(limit, wholeSentences(old, Math.max(limit, old - share), speech)));
        }
        missing -= Math.abs(shot[edge] - old);
        if (missing <= 0) break;
      }
      if (before - missing < 0.01) break;
    }
  }
  return fitted;
}

function readCaptions(raw: unknown, seconds: number): CaptionCue[] {
  if (!Array.isArray(raw)) return [];
  const cues = (raw as Record<string, unknown>[]).flatMap((c) => {
    const text = cleanLine(c?.text, NARRATION_MAX_TEXT_CHARS / 1.5);
    const start = clockSeconds(c?.start);
    const end = clockSeconds(c?.end);
    return text && start < seconds && end > start ? [{ text, start, end }] : [];
  });
  cues.sort((a, b) => a.start - b.start);
  return timeCues(dropRepeats(cues.slice(0, NARRATION_MAX_TEXTS)), seconds).filter(
    (c) => c.end > c.start,
  );
}

function readSoundWords(raw: unknown, seconds: number, language: string): SoundWord[] {
  if (!Array.isArray(raw)) return [];
  const words = (raw as Record<string, unknown>[])
    .flatMap((w) => {
      const text = cleanLine(w?.text, titleLimit(language));
      const at = clockSeconds(w?.at);
      if (!text || !(at < seconds)) return [];
      return [{ text, at, side: w.side === "left" ? "left" as const : "right" as const, feel: w.feel }];
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_SOUND_WORDS);
  const looks = soundLooksOf(words.map((w) => w.feel), language, Math.floor(words[0]?.at ?? 0));
  return words.map(({ text, at, side }, i) => ({ text, at, side, look: looks[i] }));
}

/** Effects one after another, each an accent and not a layer over it all. */
function readEffects(raw: unknown, seconds: number, effects: VideoEffectItem[]): EffectSpan[] {
  if (!Array.isArray(raw)) return [];
  const spans = (raw as Record<string, unknown>[])
    .flatMap((e): EffectSpan[] => {
      const effect = effects.find((known) => known.id === e?.effect)?.id;
      const start = clockSeconds(e?.start);
      const end = Math.min(clockSeconds(e?.end), start + MAX_EFFECT_SECONDS, seconds);
      return effect && end - start >= MIN_EFFECT_SECONDS ? [{ effect, start, end }] : [];
    })
    .sort((a, b) => a.start - b.start);
  const kept: EffectSpan[] = [];
  for (const span of spans) {
    if (span.start >= (kept.at(-1)?.end ?? 0)) kept.push(span);
  }
  return kept.slice(0, MAX_EFFECTS);
}

function readZooms(raw: unknown, seconds: number, shots: AllInOneShot[]): MovementHit[] {
  if (!Array.isArray(raw)) return [];
  const inTransition = (at: number) =>
    shots.some((s, i) =>
      // It leads out of the shot before, whose last moments are elsewhere in
      // the video when something was cut out between them.
      i > 0 && s.newScene &&
      [s.start, shots[i - 1].end].some((cut) => Math.abs(cut - at) < ZOOM_OFF_TRANSITION_SECONDS),
    );
  const times = raw
    .map(clockSeconds)
    .filter((at) => at < seconds && !inTransition(at))
    .sort((a, b) => a - b);
  const kept: number[] = [];
  for (const at of times) {
    if (at - (kept.at(-1) ?? -Infinity) >= ZOOM_GAP_SECONDS) kept.push(at);
  }
  return kept.slice(0, MAX_ZOOMS).map((at) => ({ kind: ZOOM, at, strength: ZOOM_STRENGTH }));
}

/** The chosen shots at a length that suits: the one wanted in [length] or in
 * the person's own words, otherwise what the AI kept, within limits. */
function atLength(
  picked: AllInOneShot[],
  wishedSeconds: unknown,
  opts: AllInOneRequest,
): AllInOneShot[] {
  if (keepsAll(opts) && !opts.wish) return wholeFootage(picked, opts.clips);
  const wished = asksLength(opts) ? Number(wishedSeconds) : 0;
  if (wished > 0) {
    const goal = Math.min(wished, opts.seconds, AUTO_MAX_SECONDS);
    const most = Math.min(goal * (1 + LENGTH_SLACK), AUTO_MAX_SECONDS);
    return fitLength(picked, goal, opts.clips, opts.speech, { most });
  }
  if (opts.length !== null || keepsAll(opts)) {
    const goal = Math.min(opts.length ?? opts.seconds, opts.seconds);
    return fitLength(picked, goal, opts.clips, opts.speech);
  }
  return fitLength(picked, AUTO_MAX_SECONDS, opts.clips, opts.speech, {
    least: AUTO_MIN_SECONDS,
    most: AUTO_MAX_SECONDS,
  });
}

function readClosing(raw: unknown, language: string): Closing | null {
  const { text, background } = (raw ?? {}) as Record<string, unknown>;
  const words = cleanLine(text, closingLimit(language) * 1.5);
  if (!words || typeof background !== "string") return null;
  if (!Object.hasOwn(CLOSING_BACKGROUNDS, background)) return null;
  const { color } = CLOSING_BACKGROUNDS[background];
  return { text: words, background, transition: CLOSING_TRANSITION, ...(color ? { color } : {}) };
}

/** The model's answer as a plan, or null when it has nothing to show. */
export function readPlan(
  json: Record<string, unknown>,
  opts: AllInOneRequest,
): AllInOnePlan | null {
  const theme = opts.themes.find((t) => t.id === json.theme);
  if (!theme) return null;
  const own = transitionsOf(theme);
  const picked = readShots(json.shots, opts.clips, opts.speech, own);
  if (picked.length === 0) return null;
  const shots = joinShort(atLength(picked, json.wishedSeconds, opts));
  return {
    theme: theme.id,
    title: cleanLine(json.title, titleLimit(opts.language)),
    ...textLookOf(theme.id, opts.language),
    soundPack: SOUND_PACK,
    shots,
    captions: opts.captions ? readCaptions(json.captions, opts.seconds) : [],
    soundWords: opts.soundWords ? readSoundWords(json.soundWords, opts.seconds, opts.language) : [],
    effects: readEffects(json.effects, opts.seconds, opts.effects),
    hits: readZooms(json.zooms, opts.seconds, shots),
    closing: opts.closing ? readClosing(json.closing, opts.language) : null,
  };
}

export async function planAllInOne(
  video: Buffer,
  opts: AllInOneRequest,
): Promise<{ plan: AllInOnePlan; usage: CaptionUsage }> {
  const { json, usage } = await generateJson({
    tag: "all-in-one",
    model: SCENE_MODEL,
    media: video,
    mimeType: "video/mp4",
    prompt: buildPrompt(opts),
    schema: planSchema(opts),
    temperature: 0.7,
    thinkingLevel: "low",
    fps: 1 / opts.frameSeconds,
  });
  const plan = readPlan(json, opts);
  console.log(
    `[all-in-one] ${usage.model} ${opts.seconds.toFixed(1)}s goal=${opts.length ?? (json.wishedSeconds || "auto")} clips=${opts.clips.length} speech=${opts.speech.length} lang=${opts.language} theme=${plan?.theme ?? "none"} shots=${plan?.shots.length ?? 0} total=${lengthOf(plan?.shots ?? []).toFixed(1)}s captions=${plan?.captions.length ?? 0} words=${plan?.soundWords.length ?? 0} effects=${plan?.effects.length ?? 0} zooms=${plan?.hits.length ?? 0} closing=${plan?.closing?.background ?? "none"} in=${usage.inputTokens} out=${usage.outputTokens} usd=${usage.costUsd.toFixed(5)}`,
  );
  if (!plan) throw new CaptionError("upstream_empty", 502);
  return { plan, usage };
}

/** Long footage is looked over first: every picture of the sent video (one
 * per 2 s, ≤ 90) stands for a stretch of it. */
export type OverviewRequest = {
  /** Pictures in the video. */
  pictures: number;
  /** How many the app has room for. */
  wanted: number;
  frameSeconds: SceneFrameSeconds;
  wish: string;
};

export function buildOverviewPrompt(opts: OverviewRequest): string {
  return [
    "너는 영상 편집 전문가야. 사람이 찍은 긴 원본에서 완성 영상에 쓸 순간을 골라줘.",
    `보낸 영상은 긴 원본 전체에서 화면을 고른 간격으로 ${opts.pictures}장 뽑아 ${opts.frameSeconds}초에 한 장씩 이어 붙인 것이다.`,
    `moments: 볼 만하고 이야기가 되는 순간 ${opts.wanted}개의 시간. 비슷한 장면은 가장 좋은 것만 고르고, 흔들리거나 어두운 장면은 빼고, 처음부터 끝까지 흐름이 이어지게 골라줘.`,
    ...(opts.wish ? [`만든 사람의 요청: «${opts.wish}»`] : []),
    '시간은 이 영상의 재생 시간을 "분:초"로 적는다. 예: 1분 2초는 "01:02.0"',
  ].join("\n");
}

/** The pictures the model named, as indexes in order, each once. */
export function readMoments(raw: unknown, opts: OverviewRequest): number[] {
  if (!Array.isArray(raw)) return [];
  const found = new Set<number>();
  for (const time of raw) {
    const index = Math.floor(clockSeconds(time) / opts.frameSeconds);
    if (index >= 0 && index < opts.pictures) found.add(index);
    if (found.size === opts.wanted) break;
  }
  return [...found].sort((a, b) => a - b);
}

export async function pickMoments(
  video: Buffer,
  opts: OverviewRequest,
): Promise<{ moments: number[]; usage: CaptionUsage }> {
  const { json, usage } = await generateJson({
    tag: "all-in-one-overview",
    model: SCENE_MODEL,
    media: video,
    mimeType: "video/mp4",
    prompt: buildOverviewPrompt(opts),
    schema: {
      type: "OBJECT",
      properties: { moments: { type: "ARRAY", items: { type: "STRING" } } },
      required: ["moments"],
    },
    temperature: 0.4,
    thinkingLevel: "low",
    fps: 1 / opts.frameSeconds,
  });
  const moments = readMoments(json.moments, opts);
  console.log(
    `[all-in-one] overview ${usage.model} pictures=${opts.pictures} wanted=${opts.wanted} got=${moments.length} in=${usage.inputTokens} out=${usage.outputTokens} usd=${usage.costUsd.toFixed(5)}`,
  );
  if (moments.length === 0) throw new CaptionError("upstream_empty", 502);
  return { moments, usage };
}
