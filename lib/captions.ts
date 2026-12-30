/**
 * Cloud auto captions: app audio → Gemini → timed caption cues.
 *
 * The app extracts only the audio track (AAC mono, ~32 kbps, ≤ 5 min) and
 * posts it with the shared app key; nothing is stored.
 */
import { timingSafeEqual } from "node:crypto";

import { type CaptionUsage, generateJson } from "@/lib/gemini";

export const CAPTION_MAX_SECONDS = 300;
/** 5 min at 32 kbps ≈ 1.2 MB; leave room for container overhead. */
export const CAPTION_MAX_BYTES = 3 * 1024 * 1024;

const DEFAULT_MODEL = "gemini-3.1-flash-lite";

export type CaptionCue = { start: number; end: number; text: string };

/** True when [provided] matches CAPTIONS_APP_KEY (constant-time compare). */
export function isValidAppKey(provided: string | null): boolean {
  const expected = process.env.CAPTIONS_APP_KEY?.trim();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided.trim());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const LANGUAGE_NAMES: Record<string, string> = {
  ko: "Korean",
  en: "English",
  ja: "Japanese",
  zh: "Chinese",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  ru: "Russian",
  id: "Indonesian",
  vi: "Vietnamese",
  th: "Thai",
  hi: "Hindi",
  ar: "Arabic",
  tr: "Turkish",
};

function buildPrompt(language: string | null): string {
  const name = language ? LANGUAGE_NAMES[language] : undefined;
  const lang = name
    ? `The speech is in ${name}. Transcribe it in ${name}.`
    : "Transcribe the speech in its original language.";
  return [
    `${lang} Transcribe verbatim; do not translate, summarize or add words.`,
    "Split it into caption cues of at most about 20 Korean/Japanese/Chinese characters or 40 Latin characters, at natural phrase boundaries.",
    "Give each cue's start and end time in seconds (decimals) from the start of the audio.",
    "Omit music, noises and non-speech sounds. If there is no speech, return an empty cues array.",
  ].join(" ");
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    language: { type: "STRING" },
    cues: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          start: { type: "NUMBER" },
          end: { type: "NUMBER" },
          text: { type: "STRING" },
        },
        required: ["start", "end", "text"],
      },
    },
  },
  required: ["cues"],
};

/** Reads `[{start, end, text}]` from a model answer: drops broken rows, keeps
 * times inside [seconds], sorted by start. */
export function parseCues(raw: unknown, seconds: number): CaptionCue[] {
  const cues: CaptionCue[] = [];
  if (!Array.isArray(raw)) return cues;
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    const text = typeof c.text === "string" ? c.text.trim() : "";
    const start = Math.max(0, Number(c.start));
    const end = Math.min(seconds, Number(c.end));
    if (!text || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (start >= seconds || end <= start) continue;
    cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export async function transcribeAudio(opts: {
  audio: Buffer;
  mimeType: string;
  seconds: number;
  language: string | null;
}): Promise<{
  language: string | null;
  cues: CaptionCue[];
  usage: CaptionUsage;
}> {
  const model = process.env.GEMINI_CAPTION_MODEL?.trim() || DEFAULT_MODEL;
  const { json, usage } = await generateJson({
    tag: "captions",
    model,
    media: opts.audio,
    mimeType: opts.mimeType,
    prompt: buildPrompt(opts.language),
    schema: RESPONSE_SCHEMA,
    temperature: 0,
    // Fast speech takes up to ~65 tokens a second. Music and noise can make
    // the model repeat one line until the time is up.
    maxOutputTokens: Math.round(1_000 + opts.seconds * 80),
    firstTryMs: Math.round(15_000 + opts.seconds * 150),
  });
  const cues = parseCues(json.cues, opts.seconds);
  console.log(
    `[captions] ${model} ${opts.seconds.toFixed(1)}s lang=${opts.language ?? "auto"} cues=${cues.length} in=${usage.inputTokens} out=${usage.outputTokens} usd=${usage.costUsd.toFixed(5)}`,
  );
  return {
    language: typeof json.language === "string" ? json.language : null,
    cues,
    usage,
  };
}

/** Server-written event (never accepted from the app) with the call's cost. */
export const CAPTIONS_API_EVENT = "auto_captions_api";
