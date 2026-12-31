/**
 * AI scene captions: the app posts a tiny video (1 frame every 1 or 2
 * seconds, ≤ 512 px, ≤ 3 min; with the clips' sound only while the dashboard
 * allows it, see lib/scene-config.ts) and Gemini writes on-screen captions from what it shows.
 * Nothing is stored.
 */
import { type CaptionCue, LANGUAGE_NAMES, parseCues } from "@/lib/captions";
import { type CaptionUsage, CaptionError, generateJson } from "@/lib/gemini";

export const SCENE_FEATURE_ID = "scene_captions";
/** Server-written event with the cost of each scene call. */
export const SCENE_API_EVENT = "scene_captions_api";

export const SCENE_MAX_SECONDS = 180;
/** Usually under 2 MB; Vercel itself stops at 4.5 MB. */
export const SCENE_MAX_BYTES = 4 * 1024 * 1024;
/** Safety limit only, for a runaway answer. The prompt names no number of
 * captions and no length for one: the model should follow the story, not
 * fill a quota (with one, a 115 s video got captions for its first minute). */
const MAX_CUES = 45;
/** Captions sharing this much of their letter pairs say the same thing. */
const REPEAT_SIMILARITY = 0.7;

/** A lite model: gemini-3.8-flash named places better but doubles in price
 * on 2027-01-01. */
export const SCENE_MODEL = "gemini-3.5-flash-lite";

/** Seconds between frames: newer apps send one every 2 s, older ones 1 s. */
export const SCENE_FRAME_SECONDS = [1, 2] as const;
export type SceneFrameSeconds = (typeof SCENE_FRAME_SECONDS)[number];

export function isSceneFrameSeconds(v: number): v is SceneFrameSeconds {
  return (SCENE_FRAME_SECONDS as readonly number[]).includes(v);
}

const TONES = {
  info: "유용한 정보를 알려 주는 말투",
  mood: "따뜻하고 감성적인 말투",
  fun: "재치 있고 재미있는 말투",
} as const;
export type SceneTone = keyof typeof TONES;

export function isSceneTone(v: unknown): v is SceneTone {
  return typeof v === "string" && Object.hasOwn(TONES, v);
}

/** Longest creator request kept (characters). */
export const SCENE_MAX_FOCUS_CHARS = 100;

/** The creator's optional "focus on…" request as one plain line, or "" when
 * missing. Longer text is cut, so an old or odd client never fails. */
export function readSceneFocus(v: string | null): string {
  if (!v) return "";
  return Array.from(v.replace(/[\u0000-\u001f\u007f«»]+/g, " ").replace(/\s+/g, " ").trim())
    .slice(0, SCENE_MAX_FOCUS_CHARS)
    .join("")
    .trim();
}

/** True for a language captions can be written in (ISO 639-1). */
export function isSceneLanguage(v: string | null): v is string {
  return v !== null && Object.hasOwn(LANGUAGE_NAMES, v);
}

function letterPairs(text: string): Set<string> {
  const letters = Array.from(text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  if (letters.length < 2) return new Set(letters);
  return new Set(letters.slice(1).map((c, i) => letters[i] + c));
}

/** Leaves out captions that nearly repeat an earlier one. */
export function dropRepeats(cues: CaptionCue[]): CaptionCue[] {
  const kept: { cue: CaptionCue; pairs: Set<string> }[] = [];
  for (const cue of cues) {
    const pairs = letterPairs(cue.text);
    const repeats = kept.some((k) => {
      const shared = [...pairs].filter((x) => k.pairs.has(x)).length;
      const total = pairs.size + k.pairs.size;
      return total > 0 && (2 * shared) / total >= REPEAT_SIMILARITY;
    });
    if (!repeats) kept.push({ cue, pairs });
  }
  return kept.map((k) => k.cue);
}

/** Seconds to notice a caption, before reading starts. */
const NOTICE_SECONDS = 1.2;
/** Unhurried reading: Hangul, kana and Chinese characters carry more each. */
const SECONDS_PER_WIDE_LETTER = 0.13;
const SECONDS_PER_LETTER = 0.065;
function readingSeconds(text: string): number {
  let seconds = NOTICE_SECONDS;
  for (const c of text) {
    seconds += /[\p{sc=Hangul}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u.test(c)
      ? SECONDS_PER_WIDE_LETTER
      : SECONDS_PER_LETTER;
  }
  return seconds;
}

/** Each caption starts when the model says. Its end times often run on long
 * after the caption has been read, so it stays as long as reading takes, or
 * until the next one starts. None is left out for coming early. */
export function timeCues(cues: CaptionCue[], seconds: number): CaptionCue[] {
  const round = (v: number) => Math.round(v * 10) / 10;
  return cues.map((cue, i) => {
    const next = cues[i + 1]?.start ?? seconds;
    const end = Math.min(cue.start + readingSeconds(cue.text), next, seconds);
    return { ...cue, start: round(cue.start), end: round(end) };
  });
}

const KOREAN_NAMES = new Intl.DisplayNames(["ko"], { type: "language" });

/** The caption language as the Korean prompt names it, e.g. "영어(English)". */
export function languageLabel(code: string): string {
  const own = code === "zh" ? "Simplified Chinese, 简体" : LANGUAGE_NAMES[code];
  return `${KOREAN_NAMES.of(code)}(${own})`;
}

/** "1분 57초", or "48초" under a minute. */
export function spokenLength(seconds: number): string {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  return minutes > 0 ? `${minutes}분 ${total % 60}초` : `${total}초`;
}

/** "01:02.5" → 62.5; NaN when it isn't a time. Asked for plain seconds, the
 * model often wrote 1:02 as 102, which lost every caption past a minute. */
export function clockSeconds(v: unknown): number {
  if (typeof v !== "string" || !/^\d+(:\d+){1,2}(\.\d+)?$/.test(v.trim())) return NaN;
  return v.trim().split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/** The model's answer with its clock times as seconds. */
function readSceneCues(raw: unknown, seconds: number): CaptionCue[] {
  if (!Array.isArray(raw)) return [];
  return parseCues(
    raw.map((c) => ({ ...c, start: clockSeconds(c?.start), end: clockSeconds(c?.end) })),
    seconds,
  );
}

/** Shared with the all-in-one prompt. */
export const PLACE_LINE =
  "화면에 나온 곳이 어디인지 확실히 알 수 있으면 자막에 그 이름을 자연스럽게 넣어줘. 확실하지 않으면 이름을 쓰지 마.";

/** Short on purpose (the user's own words): a long list of rules made the
 * captions worse. Limits belong in the code below, not here. */
function buildPrompt(opts: {
  seconds: number;
  frameSeconds: SceneFrameSeconds;
  language: string;
  tone: SceneTone;
  focus: string;
}): string {
  // Hangul, kana and Chinese characters are wider and carry more each.
  const maxChars = ["ko", "ja", "zh"].includes(opts.language) ? 22 : 48;
  const lines = [
    "너는 영상에 들어갈 나레이션에 해당하는 자막을 만드는 전문가야.",
    `원본은 원래 영상 파일인데 전송 용량을 줄이기 위해 ${opts.frameSeconds}초 단위로 화면을 넣어 영상을 보낸다.`,
    `보낸 영상의 길이는 ${spokenLength(opts.seconds)}로 원본과 같다. 시작 시간과 끝나는 시간은 화면 장수가 아니라 이 영상의 재생 시간으로 적어줘.`,
    "이 영상에 들어갈 나레이션에 해당하는 자막을 만들어줘.",
    "장면이 바뀔 때마다 그 장면에 맞는 이야기를 하고, 한 장면이 길면 새로운 이야기를 더해서, 영상 처음부터 끝까지 나레이션이 자연스럽게 이어지게 해줘.",
    "장면이 바뀌는 순간에는 반드시 그 장면의 새 자막이 시작되게 해줘.",
    "같은 장면이 이어지는 동안에도 말이 오래 끊기지 않게 자막을 계속 이어줘.",
    "오디오 트랙이 있으면 오디오 트랙도 참고해서 판단해줘.",
    PLACE_LINE,
    `자막 하나는 띄어쓰기를 포함해 ${maxChars}자 이내로 짧게 쓰고, 긴 문장은 여러 자막으로 나눠줘.`,
    "자막에는 시작 시간과 끝나는 시간을 표시해줘.",
    `말투: ${TONES[opts.tone]}`,
    ...(opts.focus ? [`만든 사람의 요청: «${opts.focus}»`] : []),
    `모든 자막은 반드시 ${languageLabel(opts.language)}로 쓴다.`,
    "",
    "아래 JSON 형식으로 답해줘. start와 end는 영상 시작부터의 시간이고 \"분:초\"로 적는다. 예: 1분 2초는 \"01:02.0\"",
    '{"cues": [{"text": "자막", "start": "분:초", "end": "분:초"}]}',
  ];
  return lines.join("\n");
}

const CUES_SCHEMA = {
  type: "OBJECT",
  properties: {
    cues: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          text: { type: "STRING" },
          start: { type: "STRING" },
          end: { type: "STRING" },
        },
        required: ["text", "start", "end"],
        // Words first: with the times first they fall on an even grid.
        propertyOrdering: ["text", "start", "end"],
      },
    },
  },
  required: ["cues"],
};

export async function writeSceneCaptions(opts: {
  video: Buffer;
  seconds: number;
  frameSeconds: SceneFrameSeconds;
  language: string;
  tone: SceneTone;
  focus: string;
  /** The video carries the clips' sound. */
  sound: boolean;
}): Promise<{ cues: CaptionCue[]; usage: CaptionUsage }> {
  const { json, usage } = await generateJson({
    tag: "scene",
    model: SCENE_MODEL,
    media: opts.video,
    mimeType: "video/mp4",
    prompt: buildPrompt(opts),
    schema: CUES_SCHEMA,
    temperature: 0.7,
    thinkingLevel: "low",
    // Without it Gemini reads every frame of a 2 s clip twice.
    fps: 1 / opts.frameSeconds,
  });
  const written = readSceneCues(json.cues, opts.seconds).slice(0, MAX_CUES);
  const cues = dropRepeats(written);
  const shown = timeCues(cues, opts.seconds).filter((c) => c.end > c.start);
  console.log(
    `[scene] ${usage.model} ${opts.seconds.toFixed(1)}s every=${opts.frameSeconds}s lang=${opts.language} tone=${opts.tone} focus=${opts.focus ? "yes" : "no"} sound=${opts.sound ? "yes" : "no"} cues=${shown.length} repeats=${written.length - cues.length} in=${usage.inputTokens} out=${usage.outputTokens} usd=${usage.costUsd.toFixed(5)}`,
  );
  if (shown.length === 0) throw new CaptionError("upstream_empty", 502);
  return { cues: shown, usage };
}
