import { NextResponse } from "next/server";

import {
  CAPTION_MAX_BYTES,
  CAPTION_MAX_SECONDS,
  CaptionError,
  isValidAppKey,
  transcribeAudio,
} from "@/lib/captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["audio/mp4", "audio/m4a", "audio/aac"]);

/**
 * POST /api/captions/transcribe — auto captions for the app.
 *
 * Headers: `x-app-key` (CAPTIONS_APP_KEY), `x-audio-seconds` (audio length),
 * `Content-Type: audio/mp4`. Query: `lang` (`ko`, `en`, … or omitted = auto).
 * Body: the audio bytes (≤ 5 min). Returns `{ language, cues: [{start, end,
 * text}] }` with times in seconds from the start of the audio.
 */
export async function POST(request: Request) {
  if (!isValidAppKey(request.headers.get("x-app-key"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const mimeType = (request.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!ALLOWED_TYPES.has(mimeType)) {
    return NextResponse.json({ error: "unsupported_type" }, { status: 415 });
  }
  const seconds = Number(request.headers.get("x-audio-seconds"));
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return NextResponse.json({ error: "bad_duration" }, { status: 400 });
  }
  if (seconds > CAPTION_MAX_SECONDS + 1) {
    return NextResponse.json({ error: "too_long" }, { status: 413 });
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > CAPTION_MAX_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  const audio = Buffer.from(await request.arrayBuffer());
  if (audio.length === 0) {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }
  if (audio.length > CAPTION_MAX_BYTES) {
    return NextResponse.json({ error: "too_large" }, { status: 413 });
  }
  const langParam = new URL(request.url).searchParams.get("lang");
  const language =
    langParam && /^[a-z]{2}$/.test(langParam) ? langParam : null;

  try {
    const result = await transcribeAudio({
      audio,
      mimeType: "audio/mp4",
      seconds,
      language,
    });
    return NextResponse.json(result, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[captions] transcribe failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
