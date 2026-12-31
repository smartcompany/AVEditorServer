/**
 * AI auto cut: the app posts one tiny silent video with all the picked clips
 * and photos back to back (1 frame every 2 s, ≤ 512 px, ≤ 3 min). Gemini
 * picks the moments and their order, the theme, a title and a few short
 * texts; the app builds the timeline from that. Nothing is stored.
 */
import type { AutoCutThemeItem } from "@/lib/auto-cut-themes";
import { LANGUAGE_NAMES } from "@/lib/captions";
import { type CaptionUsage, CaptionError, generateJson } from "@/lib/gemini";
import type { SceneFrameSeconds } from "@/lib/scene-captions";

export const AUTO_CUT_AI_FEATURE_ID = "auto_cut_ai";
/** Server-written event with the cost of each call. */
export const AUTO_CUT_AI_API_EVENT = "auto_cut_ai_api";

const MODEL = "gemini-3.5-flash-lite";

/** The finished video, unless there is less footage than that. */
const TARGET_SECONDS = 30;
/** Part of short footage that ends up in the video. */
const KEEP_SHARE = 0.7;
/** Shorter footage is kept nearly whole: cutting it leaves nothing to watch. */
const SHORT_SECONDS = 12;
const SHORT_KEEP_SHARE = 0.9;
const MAX_TOTAL_SECONDS = 45;
/** The app cuts nothing shorter. */
const MIN_SHOT_SECONDS = 1;
const MAX_SHOT_SECONDS = 7;
/** A shot sharing more of its time with an earlier one shows it again. */
const MAX_REPEAT_SHARE = 0.25;
const MAX_CLIPS = 200;

/** One picked file, or a part of a long one, as it lies in the sent video. */
export type SentClip = { photo: boolean; start: number; end: number };

/** Reads `v12.4,p2` (videos and photos with their seconds, in order); null
 * when malformed or not as long as the video ([seconds]). */
export function readClips(raw: string | null, seconds: number): SentClip[] | null {
  const parts = raw?.split(",") ?? [];
  if (parts.length === 0 || parts.length > MAX_CLIPS) return null;
  const clips: SentClip[] = [];
  let at = 0;
  for (const part of parts) {
    const match = /^([vp])(\d+(?:\.\d+)?)$/.exec(part);
    const length = match ? Number(match[2]) : 0;
    if (!match || !(length > 0)) return null;
    clips.push({ photo: match[1] === "p", start: at, end: at + length });
    at += length;
  }
  return Math.abs(at - seconds) <= 1 ? clips : null;
}

export type AutoCutShot = {
  /** Index into the sent clips. */
  clip: number;
  /** Seconds in the sent video. */
  start: number;
  end: number;
  /** Shown while the shot plays; "" = none. */
  text: string;
  /** Where the text covers nothing that matters. */
  textAt: "top" | "bottom";
};

const TITLE_PLACES = ["top", "center", "bottom"] as const;

export type AutoCutPlan = {
  theme: string;
  title: string;
  titleAt: (typeof TITLE_PLACES)[number];
  titlePack: string;
  /** Null: the app's own font, which has every letter. */
  font: string | null;
  shots: AutoCutShot[];
};

/** How the words look: a free text effect for the title (id in the text pack
 * catalog) and the app's font for all of them. */
export type TextLook = { titlePack: string; font: string | null };

const TEXT_LOOKS: Record<string, { titlePack: string; font: string }> = {
  travel: { titlePack: "effect_soft_shadow", font: "jua" },
  daily: { titlePack: "effect_soft_shadow", font: "nanumPenScript" },
  upbeat: { titlePack: "effect_mono_white", font: "jua" },
  cinematic: { titlePack: "effect_soft_shadow", font: "songMyung" },
  romantic: { titlePack: "effect_minimal", font: "nanumPenScript" },
  nature: { titlePack: "effect_soft_shadow", font: "songMyung" },
  party: { titlePack: "effect_sticker", font: "blackHanSans" },
  food: { titlePack: "effect_color_pop", font: "doHyeon" },
  sports: { titlePack: "effect_outline", font: "blackHanSans" },
  lookbook: { titlePack: "effect_minimal", font: "songMyung" },
  street: { titlePack: "effect_mono_white", font: "doHyeon" },
  kids: { titlePack: "effect_bubblegum", font: "jua" },
};
/** For themes added on the dashboard. */
const PLAIN_LOOK = { titlePack: "effect_soft_shadow", font: "jua" };
/** The fonts have Hangul and Latin letters only. */
export const FONT_LANGUAGES = ["ko", "en"];

/** [font] is null where the app's own font is needed for its letters. */
export function textLookOf(themeId: string, language: string): TextLook {
  const look = TEXT_LOOKS[themeId] ?? PLAIN_LOOK;
  return {
    titlePack: look.titlePack,
    font: FONT_LANGUAGES.includes(language) ? look.font : null,
  };
}

const CJK = ["ko", "ja", "zh"];
export const titleLimit = (language: string) => (CJK.includes(language) ? 14 : 28);
const textLimit = (language: string) => (CJK.includes(language) ? 16 : 34);

function targetSeconds(seconds: number): number {
  const share = seconds <= SHORT_SECONDS ? SHORT_KEEP_SHARE : KEEP_SHARE;
  return Math.max(1, Math.round(Math.min(TARGET_SECONDS, seconds * share)));
}

export type AutoCutRequest = {
  seconds: number;
  frameSeconds: SceneFrameSeconds;
  language: string;
  clips: SentClip[];
  /** The themes the app has, at least one. */
  themes: AutoCutThemeItem[];
  /** Title and theme id of the version the user wants to be different from. */
  previous: { theme: string; title: string } | null;
};

export function buildPrompt(opts: AutoCutRequest): string {
  const language = LANGUAGE_NAMES[opts.language];
  const every = opts.frameSeconds === 1 ? "second" : `${opts.frameSeconds} seconds`;
  const clips = opts.clips
    .map((c, i) => `${i + 1}. ${c.photo ? "photo" : "video"} ${c.start.toFixed(1)}-${c.end.toFixed(1)}`)
    .join("\n");
  const themes = opts.themes
    .map((t) => {
      const shots = t.timeline
        ? `its ${t.timeline.scenes.length} shots last ${t.timeline.scenes.map((s) => (s.ms / 1000).toFixed(1)).join(", ")} s`
        : `shots of about ${(t.clipMs / 1000).toFixed(1)} s`;
      return `- ${t.id}: ${t.titles.en}, ${t.musicGenre} music, ${shots}`;
    })
    .join("\n");
  const previous = opts.previous
    ? `
They already have a version with theme "${opts.previous.theme}" and title «${opts.previous.title}» and want another one: open with a different shot, tell it from another angle and write a different title. Keep the theme only if no other fits.
`
    : "";
  return `You are a video editor. Someone picked the clips below and wants one short video of them that they are proud to post.
You get all of the footage as one silent video, ${opts.seconds.toFixed(1)} s long, the clips one after another. One picture was captured every ${every}, so each stands for the ${every} around it; the original moves smoothly in between.
The clips, with their seconds in this video:
${clips}
${previous}
First fill "story": in one sentence, what this footage is about and what is special in it.
Then "theme", the id of the one that fits the footage and its mood best:
${themes}
Then "title", in ${language}: what the person would call this video themselves. Specific to this footage, natural and warm, at most ${titleLimit(opts.language)} characters including spaces.
Then "shots", in the order they play:
- Open with the moment that makes people stop scrolling, let the middle develop, close on a calm or happy ending. Keep the real order where the footage tells something that happens step by step.
- Choose moments where something is worth seeing: a face lighting up, an action at its peak, the food arriving, the view opening up. Leave out what is blurred, dark, blocked, shaky or nothing but waiting.
- "start" and "end" are seconds in this video. Each shot stays inside one clip and is about as long as the theme says; a moment that needs time may take longer, never over ${MAX_SHOT_SECONDS} s, never under ${MIN_SHOT_SECONDS} s.
- Never show the same moment twice, and do not put two shots next to each other that look the same. Use as many different clips as the length allows.
- A theme that lists the length of each shot is cut to its music: give one shot for each, in that order, as long as listed (${MIN_SHOT_SECONDS} s for shorter ones), as far as the footage has enough good moments. With any other theme the shots last about ${targetSeconds(opts.seconds)} s together: add up their lengths, and while they are shorter, add more good moments.
- "text", in ${language}: a short line shown on that shot, at most ${textLimit(opts.language)} characters, or an empty string. Only about one shot in three gets one, never the first (the title is there), and only shots of 2 s or longer. Write what the person would say to a friend about it: a feeling, a small joke, a detail. Do not describe what everyone sees.
- "textAt": "top" or "bottom", where the text covers no face, food or whatever the shot is about.
Last "titleAt": "top", "center" or "bottom", where a big title covers nothing that matters in the first shot.
For title and text: one speech style throughout, natural native phrasing, no emoji, hashtags, quotation marks or line breaks. Name a place only when the picture makes you certain. Never make up things that happened, and do not comment on people's identity or looks.`;
}

const PLAN_SCHEMA = {
  type: "OBJECT",
  properties: {
    story: { type: "STRING" },
    theme: { type: "STRING" },
    title: { type: "STRING" },
    shots: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          start: { type: "NUMBER" },
          end: { type: "NUMBER" },
          text: { type: "STRING" },
          textAt: { type: "STRING", enum: ["top", "bottom"] },
        },
        required: ["start", "end", "text", "textAt"],
        propertyOrdering: ["start", "end", "text", "textAt"],
      },
    },
    titleAt: { type: "STRING", enum: [...TITLE_PLACES] },
  },
  required: ["story", "theme", "title", "shots", "titleAt"],
  // What it is about is settled before anything is chosen.
  propertyOrdering: ["story", "theme", "title", "shots", "titleAt"],
};

/** One plain line, or "" when it is missing or far too long to show. */
export function cleanLine(raw: unknown, limit: number): string {
  if (typeof raw !== "string") return "";
  const line = raw
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
    .replace(/["“”«»]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(line).length <= limit * 1.5 ? line : "";
}

const shared = (a: AutoCutShot, b: AutoCutShot) =>
  Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/** The usable shots of the model's answer, in its order: inside one clip,
 * long enough, no moment twice, not too long together. */
export function readShots(raw: unknown, clips: SentClip[], language: string): AutoCutShot[] {
  if (!Array.isArray(raw)) return [];
  const shots: AutoCutShot[] = [];
  let total = 0;
  for (const item of raw as Record<string, unknown>[]) {
    const from = item?.start;
    const to = item?.end;
    if (typeof from !== "number" || typeof to !== "number" || !(to > from)) continue;
    // A shot over a clip's edge belongs to the clip it shows most of.
    let clip = -1;
    let most = 0;
    clips.forEach((c, i) => {
      const inside = Math.min(to, c.end) - Math.max(from, c.start);
      if (inside > most) {
        most = inside;
        clip = i;
      }
    });
    if (clip < 0) continue;
    const { start: first, end: last } = clips[clip];
    const start = Math.max(from, first);
    let end = Math.min(to, last, start + MAX_SHOT_SECONDS);
    if (end - start < MIN_SHOT_SECONDS) end = Math.min(last, start + MIN_SHOT_SECONDS);
    if (end - start < MIN_SHOT_SECONDS - 0.01) continue;
    const shot: AutoCutShot = {
      clip,
      start,
      end,
      text: shots.length === 0 ? "" : cleanLine(item.text, textLimit(language)),
      textAt: item.textAt === "top" ? "top" : "bottom",
    };
    const length = end - start;
    // A photo may not come back at all: it is the same picture.
    if (shots.some((s) => (clips[clip].photo && s.clip === clip) || shared(s, shot) > length * MAX_REPEAT_SHARE)) {
      continue;
    }
    if (total + length > MAX_TOTAL_SECONDS) break;
    total += length;
    shots.push(shot);
  }
  return shots;
}

export async function planAutoCut(
  video: Buffer,
  opts: AutoCutRequest,
): Promise<{ plan: AutoCutPlan; usage: CaptionUsage }> {
  const { json, usage } = await generateJson({
    tag: "auto-cut",
    model: MODEL,
    media: video,
    mimeType: "video/mp4",
    prompt: buildPrompt(opts),
    schema: PLAN_SCHEMA,
    temperature: 0.7,
    thinkingLevel: "low",
    fps: 1 / opts.frameSeconds,
  });
  const shots = readShots(json.shots, opts.clips, opts.language);
  const theme = opts.themes.find((t) => t.id === json.theme);
  const total = shots.reduce((sum, s) => sum + s.end - s.start, 0);
  console.log(
    `[auto-cut] ${usage.model} ${opts.seconds.toFixed(1)}s clips=${opts.clips.length} lang=${opts.language} theme=${theme?.id ?? "unknown"} shots=${shots.length} total=${total.toFixed(1)}s texts=${shots.filter((s) => s.text).length} in=${usage.inputTokens} out=${usage.outputTokens} usd=${usage.costUsd.toFixed(5)}`,
  );
  // A few seconds out of a long recording is no video.
  if (!theme || total < Math.min(5, opts.seconds / 2)) {
    throw new CaptionError("upstream_empty", 502);
  }
  return {
    plan: {
      theme: theme.id,
      title: cleanLine(json.title, titleLimit(opts.language)),
      titleAt: TITLE_PLACES.find((place) => place === json.titleAt) ?? "center",
      ...textLookOf(theme.id, opts.language),
      shots,
    },
    usage,
  };
}
