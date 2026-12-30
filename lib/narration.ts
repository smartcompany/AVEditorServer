/**
 * AI narration: the app's text list turns its texts into speech. The TTS
 * model allows few requests a minute, so one Gemini call reads a chunk of
 * texts (one paragraph each) and the audio is cut back into one clip per
 * text at the pauses between them. One run is paid once: the first call is
 * charged and returns a signed token, and the app sends that token with the
 * run's other chunks. Nothing is stored.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { type CaptionUsage, CaptionError, estimateUsage } from "@/lib/gemini";

export const NARRATION_FEATURE_ID = "ai_narration";
/** Server-written event with the cost of each narration call. */
export const NARRATION_API_EVENT = "ai_narration_api";

/** Reads the text exactly as written. This model also reads style
 * instructions aloud, so the tone comes from the voice alone. */
const MODEL = "gemini-3.8-flash-lite-tts";

export const NARRATION_MAX_TEXT_CHARS = 200;
export const NARRATION_MAX_TEXTS = 50;
export const NARRATION_MAX_TOTAL_CHARS = 4000;
/** One call: about 45 s of Korean speech, so its audio stays well under
 * Vercel's 4.5 MB response limit and the call under 60 s. */
export const NARRATION_MAX_CHUNK_TEXTS = 12;
export const NARRATION_MAX_CHUNK_CHARS = 300;
/** How long a paid run's token works for the rest of its texts. */
const TOKEN_TTL_MS = 60 * 60 * 1000;

/** The pause read between two texts of one call. */
const PAUSE_SECONDS = 1;

/** Seconds a letter takes to say, by script (spaces are free). The app
 * estimates the same way (narration_service.dart). */
function letterSeconds(code: number): number {
  if (/\s/.test(String.fromCodePoint(code))) return 0;
  if ((code >= 0xac00 && code <= 0xd7a3) || (code >= 0x1100 && code <= 0x11ff)) {
    return 1 / 6.5;
  }
  if (code >= 0x3040 && code <= 0x30ff) return 1 / 7.5;
  if (code >= 0x4e00 && code <= 0x9fff) return 1 / 4.5;
  return 1 / 13;
}

/** About how long [text] takes to say, without pauses. */
function spokenSeconds(text: string): number {
  let seconds = 0;
  for (const ch of text.trim()) seconds += letterSeconds(ch.codePointAt(0)!);
  return seconds;
}

/** About how long the run's speech is (what it costs): its letters plus a
 * pause per text. */
export function estimateNarrationSeconds(texts: string[]): number {
  let seconds = 0;
  for (const t of texts) seconds += spokenSeconds(t) + PAUSE_SECONDS;
  return seconds;
}

/** Gemini prebuilt voices by `<gender>_<tone>` (the app's voice id). */
const VOICES = {
  female_calm: "Vindemiatrix",
  female_bright: "Zephyr",
  female_warm: "Sulafat",
  female_firm: "Kore",
  male_calm: "Charon",
  male_bright: "Puck",
  male_warm: "Achird",
  male_firm: "Alnilam",
} as const;
export type NarrationVoice = keyof typeof VOICES;

export function isNarrationVoice(v: unknown): v is NarrationVoice {
  return typeof v === "string" && Object.hasOwn(VOICES, v);
}

/** Checks the chunk [from, to) of a run. Returns an error code, or null. */
export function checkNarrationChunk(
  texts: string[],
  from: unknown,
  to: unknown,
): string | null {
  if (
    typeof from !== "number" ||
    typeof to !== "number" ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to > texts.length ||
    to <= from
  ) {
    return "bad_range";
  }
  if (to - from > NARRATION_MAX_CHUNK_TEXTS) return "chunk_too_long";
  const chars = texts.slice(from, to).reduce((n, t) => n + t.length, 0);
  // One text may fill a chunk by itself.
  if (to - from > 1 && chars > NARRATION_MAX_CHUNK_CHARS) return "chunk_too_long";
  return null;
}

/** Checks the run's texts. Returns an error code, or null when fine. */
export function checkNarrationTexts(texts: unknown): string | null {
  if (!Array.isArray(texts) || texts.length === 0) return "no_texts";
  if (texts.length > NARRATION_MAX_TEXTS) return "too_many_texts";
  let total = 0;
  for (const t of texts) {
    if (typeof t !== "string" || t.trim().length === 0) return "bad_text";
    if (t.length > NARRATION_MAX_TEXT_CHARS) return "text_too_long";
    total += t.length;
  }
  return total > NARRATION_MAX_TOTAL_CHARS ? "too_long" : null;
}

function tokenSecret(): Buffer {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new CaptionError("not_configured", 503);
  return createHmac("sha256", key).update("narration-run-token").digest();
}

function runHash(voice: NarrationVoice, texts: string[]): string {
  return createHash("sha256")
    .update(JSON.stringify([voice, texts]))
    .digest("base64url");
}

function sign(payload: string): string {
  return createHmac("sha256", tokenSecret()).update(payload).digest("base64url");
}

/** Token that lets the rest of a paid run's texts through for an hour. */
export function issueRunToken(
  voice: NarrationVoice,
  texts: string[],
  now = Date.now(),
): string {
  const payload = Buffer.from(
    JSON.stringify({ h: runHash(voice, texts), exp: now + TOKEN_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** True when [token] was issued for exactly this voice and these texts, or
 * for texts that hold all of these, and has not expired. */
export function verifyRunToken(
  token: string,
  voice: NarrationVoice,
  texts: string[],
  now = Date.now(),
): boolean {
  const data = readToken(token, now);
  if (!data) return false;
  if (Array.isArray(data.t)) {
    const paid = new Set(data.t);
    return new Set(texts).size === texts.length && texts.every((t) => paid.has(textHash(t)));
  }
  return data.h === runHash(voice, texts);
}

const textHash = (text: string) =>
  createHash("sha256").update(text.trim()).digest("base64url").slice(0, 12);

/** Token that lets [texts], or some of them, be spoken for an hour in any
 * voice: their voice was paid with the run that wrote them. */
export function issueTextsToken(texts: string[], now = Date.now()): string {
  const payload = Buffer.from(
    JSON.stringify({ t: texts.map(textHash), exp: now + TOKEN_TTL_MS }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** What [token] says, or null when it was not issued here or has expired. */
function readToken(token: string, now: number): Record<string, unknown> | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(payload));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof data?.exp === "number" && data.exp > now ? data : null;
  } catch {
    return null;
  }
}

/** Wraps raw 16-bit mono PCM in a WAV header. */
export function pcmToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Gemini answers WAV, or raw PCM (`audio/L16;…;rate=24000`) on some models. */
export function toWav(audio: Buffer, mimeType: string): Buffer {
  if (audio.subarray(0, 4).toString("latin1") === "RIFF") return audio;
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? 24000);
  return pcmToWav(audio, rate);
}

/** Speaks [texts] in one call (a paragraph each) and cuts the audio into
 * one WAV per text. Returns the clips and the call's cost. */
export async function synthesizeNarration(
  texts: string[],
  voice: NarrationVoice,
): Promise<{ clips: Buffer[]; seconds: number; usage: CaptionUsage }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new CaptionError("not_configured", 503);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
  const payload = JSON.stringify({
    contents: [{ parts: [{ text: texts.map((t) => t.trim()).join("\n\n") }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[voice] } },
      },
    },
  });
  // One retry for brief Gemini trouble, like the caption calls. The rate
  // limit (429) is passed on: the app waits and tries again.
  const startedAt = Date.now();
  let res: Response;
  for (let attempt = 1; ; attempt++) {
    const elapsed = Date.now() - startedAt;
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: payload,
      signal: AbortSignal.timeout(Math.max(5_000, 55_000 - elapsed)),
      cache: "no-store",
    });
    if (res.ok) break;
    const detail = (await res.text()).slice(0, 300);
    console.error(`[narration] gemini ${res.status} (try ${attempt}): ${detail}`);
    if (res.status === 429) throw new CaptionError("rate_limited", 429);
    const retryable = res.status >= 500;
    if (!retryable || attempt >= 2 || Date.now() - startedAt > 20_000) {
      throw new CaptionError("upstream_failed", 502);
    }
    await new Promise((r) => setTimeout(r, 1_500));
  }
  const data = (await res.json()) as {
    candidates?: {
      content?: {
        parts?: { inlineData?: { mimeType?: string; data?: string } }[];
      };
    }[];
    usageMetadata?: Record<string, unknown>;
  };
  const inline = data.candidates?.[0]?.content?.parts?.find(
    (p) => p.inlineData?.data,
  )?.inlineData;
  if (!inline?.data) throw new CaptionError("upstream_empty", 502);
  const audio = Buffer.from(inline.data, "base64");
  const wav = parseWav(toWav(audio, inline.mimeType ?? ""));
  if (!wav || wav.pcm.length === 0) {
    throw new CaptionError("upstream_empty", 502);
  }
  const parts = splitSpeech(wav.pcm, wav.sampleRate, texts);
  return {
    clips: parts.map((pcm) => pcmToWav(pcmBytes(pcm), wav.sampleRate)),
    seconds: wav.pcm.length / wav.sampleRate,
    usage: estimateUsage(MODEL, data.usageMetadata),
  };
}

/** 16-bit mono samples of a WAV, or null when it is another format. */
export function parseWav(
  wav: Buffer,
): { pcm: Int16Array; sampleRate: number } | null {
  if (wav.length < 12) return null;
  if (wav.toString("latin1", 0, 4) !== "RIFF") return null;
  if (wav.toString("latin1", 8, 12) !== "WAVE") return null;
  let sampleRate = 0;
  let at = 12;
  while (at + 8 <= wav.length) {
    const id = wav.toString("latin1", at, at + 4);
    let size = wav.readUInt32LE(at + 4);
    if (id === "fmt " && at + 24 <= wav.length) {
      const format = wav.readUInt16LE(at + 8);
      const channels = wav.readUInt16LE(at + 10);
      const bits = wav.readUInt16LE(at + 22);
      if (format !== 1 || channels !== 1 || bits !== 16) return null;
      sampleRate = wav.readUInt32LE(at + 12);
    } else if (id === "data") {
      if (!sampleRate) return null;
      const rest = wav.length - at - 8;
      if (size === 0 || size > rest) size = rest;
      const bytes = wav.subarray(at + 8, at + 8 + size - (size % 2));
      const pcm = new Int16Array(bytes.length / 2);
      for (let i = 0; i < pcm.length; i++) pcm[i] = bytes.readInt16LE(i * 2);
      return { pcm, sampleRate };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

function pcmBytes(pcm: Int16Array): Buffer {
  const out = Buffer.alloc(pcm.length * 2);
  for (let i = 0; i < pcm.length; i++) out.writeInt16LE(pcm[i], i * 2);
  return out;
}

/** Analysis window. */
const FRAME_SECONDS = 0.02;
/** Shortest pause that may sit between texts; the shorter ones are looked at
 * only when there are too few. */
const MIN_PAUSE_SECONDS = [0.14, 0.08, 0.04];
/** Longer than this a pause says no more about being between two texts. */
const LONG_PAUSE_SECONDS = 0.8;
/** Silence kept before and after each clip. */
const PAD_SECONDS = 0.06;
/** What a text costs for being cut to twice (or half) the length its letters
 * say, in seconds of pause. */
const LENGTH_PENALTY = 1;

/**
 * Cuts speech of [texts] read one after another into one clip per text.
 * Cuts go in pauses: long ones (pauses between paragraphs run longer than
 * those inside one) that leave each text about as long as its letters take
 * to say. Each text is measured from its own start, so a slow or fast one
 * early on doesn't shift the cuts after it. Too few pauses: cuts where the
 * letters say. Each clip is trimmed to its speech.
 */
export function splitSpeech(
  pcm: Int16Array,
  sampleRate: number,
  texts: string[],
): Int16Array[] {
  const frame = Math.max(1, Math.round(sampleRate * FRAME_SECONDS));
  const frames = Math.ceil(pcm.length / frame);
  const peaks = new Float32Array(frames);
  let maxPeak = 0;
  for (let f = 0; f < frames; f++) {
    let peak = 0;
    const end = Math.min(pcm.length, (f + 1) * frame);
    for (let i = f * frame; i < end; i++) {
      const v = Math.abs(pcm[i]);
      if (v > peak) peak = v;
    }
    peaks[f] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }
  const threshold = Math.max(500, maxPeak * 0.04);
  const loud = (f: number) => peaks[f] > threshold;
  let first = 0;
  while (first < frames && !loud(first)) first++;
  let last = frames - 1;
  while (last > first && !loud(last)) last--;

  const trim = (from: number, to: number): Int16Array => {
    let a = from;
    while (a < to && !loud(a)) a++;
    let b = to - 1;
    while (b > a && !loud(b)) b--;
    if (a >= to) return pcm.slice(from * frame, Math.min(pcm.length, to * frame));
    const pad = Math.round(PAD_SECONDS / FRAME_SECONDS);
    const s = Math.max(from, a - pad) * frame;
    const e = Math.min(to, b + 1 + pad) * frame;
    return pcm.slice(s, Math.min(pcm.length, e));
  };
  const n = texts.length;
  if (first >= last) throw new CaptionError("upstream_empty", 502);
  if (n <= 1) return [trim(0, frames)];

  // Pauses strictly inside the speech: [start, end) frames.
  const pausesFrom = (minSeconds: number) => {
    const found: { start: number; end: number }[] = [];
    for (let f = first + 1; f < last; ) {
      if (loud(f)) {
        f++;
        continue;
      }
      const start = f;
      while (f < last && !loud(f)) f++;
      if ((f - start) * FRAME_SECONDS >= minSeconds) found.push({ start, end: f });
    }
    return found;
  };
  const pauses =
    MIN_PAUSE_SECONDS.map(pausesFrom).find((found) => found.length >= n - 1) ?? [];

  // How long each text should run, in frames of speech without the pauses.
  const weights = texts.map((t) => Math.max(0.1, spokenSeconds(t)));
  const total = weights.reduce((a, b) => a + b, 0);

  let cuts: number[];
  if (pauses.length < n - 1) {
    let sum = 0;
    cuts = weights.slice(0, -1).map((w) => {
      sum += w;
      return Math.round(first + (sum / total) * (last - first));
    });
  } else {
    // Speech frames before each pause, and before the end of the audio.
    const spokenTo: number[] = [];
    let silent = 0;
    for (const p of pauses) {
      spokenTo.push(p.start - first - silent);
      silent += p.end - p.start;
    }
    const spoken = last + 1 - first - silent;
    const misfit = (frames: number, j: number) =>
      LENGTH_PENALTY * Math.log2(Math.max(1, frames) / ((weights[j] / total) * spoken)) ** 2;
    const gain = (p: { start: number; end: number }) =>
      Math.min(LONG_PAUSE_SECONDS, (p.end - p.start) * FRAME_SECONDS);
    // Best increasing choice of n - 1 pauses (dynamic programming):
    // best[j][i] is the best score with text j ending at pause i.
    const k = n - 1;
    const m = pauses.length;
    const best = Array.from({ length: k }, () => new Float64Array(m).fill(-Infinity));
    const from = Array.from({ length: k }, () => new Int32Array(m).fill(-1));
    for (let i = 0; i < m; i++) best[0][i] = gain(pauses[i]) - misfit(spokenTo[i], 0);
    for (let j = 1; j < k; j++) {
      for (let i = j; i < m; i++) {
        for (let h = j - 1; h < i; h++) {
          const score =
            best[j - 1][h] + gain(pauses[i]) - misfit(spokenTo[i] - spokenTo[h], j);
          if (score > best[j][i]) {
            best[j][i] = score;
            from[j][i] = h;
          }
        }
      }
    }
    let end = k - 1;
    let endScore = -Infinity;
    for (let i = k - 1; i < m; i++) {
      const score = best[k - 1][i] - misfit(spoken - spokenTo[i], n - 1);
      if (score > endScore) {
        endScore = score;
        end = i;
      }
    }
    cuts = new Array<number>(k);
    for (let j = k - 1, i = end; j >= 0; j--) {
      cuts[j] = Math.round((pauses[i].start + pauses[i].end) / 2);
      i = from[j][i];
    }
  }

  const bounds = [0, ...cuts, frames];
  const out: Int16Array[] = [];
  for (let j = 0; j < n; j++) out.push(trim(bounds[j], bounds[j + 1]));
  return out;
}
