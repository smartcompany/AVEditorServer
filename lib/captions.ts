/**
 * Cloud auto captions: app audio → Gemini → timed caption cues.
 *
 * The app extracts only the audio track (AAC mono, ~32 kbps, ≤ 5 min) and
 * posts it with the shared app key; nothing is stored.
 */
import { timingSafeEqual } from "node:crypto";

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

const LANGUAGE_NAMES: Record<string, string> = {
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

export class CaptionError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

export async function transcribeAudio(opts: {
  audio: Buffer;
  mimeType: string;
  seconds: number;
  language: string | null;
}): Promise<{ language: string | null; cues: CaptionCue[] }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new CaptionError("not_configured", 503);
  const model = process.env.GEMINI_CAPTION_MODEL?.trim() || DEFAULT_MODEL;

  const body = {
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: opts.mimeType,
              data: opts.audio.toString("base64"),
            },
          },
          { text: buildPrompt(opts.language) },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0,
    },
  };

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(55_000),
      cache: "no-store",
    },
  );
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    console.error(`[captions] gemini ${res.status}: ${detail}`);
    throw new CaptionError("upstream_failed", 502);
  }
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: Record<string, number>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new CaptionError("upstream_empty", 502);

  let parsed: { language?: unknown; cues?: unknown };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new CaptionError("upstream_bad_json", 502);
  }
  const cues: CaptionCue[] = [];
  if (Array.isArray(parsed.cues)) {
    for (const raw of parsed.cues) {
      if (!raw || typeof raw !== "object") continue;
      const c = raw as Record<string, unknown>;
      const t = typeof c.text === "string" ? c.text.trim() : "";
      let start = Number(c.start);
      let end = Number(c.end);
      if (!t || !Number.isFinite(start) || !Number.isFinite(end)) continue;
      start = Math.max(0, start);
      end = Math.min(opts.seconds, end);
      if (start >= opts.seconds || end <= start) continue;
      cues.push({ start, end, text: t });
    }
  }
  cues.sort((a, b) => a.start - b.start);
  const u = data.usageMetadata ?? {};
  console.log(
    `[captions] ${model} ${opts.seconds.toFixed(1)}s lang=${opts.language ?? "auto"} cues=${cues.length} in=${u.promptTokenCount ?? "?"} out=${u.candidatesTokenCount ?? "?"}`,
  );
  return {
    language: typeof parsed.language === "string" ? parsed.language : null,
    cues,
  };
}
