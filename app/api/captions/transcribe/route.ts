import { NextResponse } from "next/server";

import { EVENTS_TABLE } from "@/lib/analytics";
import {
  CAPTIONS_API_EVENT,
  CAPTION_MAX_BYTES,
  CAPTION_MAX_SECONDS,
  CaptionError,
  isValidAppKey,
  transcribeAudio,
} from "@/lib/captions";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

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
    await recordUsage(request, {
      ...result.usage,
      seconds,
      language,
      cues: result.cues.length,
    });
    return NextResponse.json(
      { language: result.language, cues: result.cues },
      {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[captions] transcribe failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

/** One `auto_captions_api` row per billed Gemini call, for the dashboard. */
async function recordUsage(
  request: Request,
  usage: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    seconds: number;
    language: string | null;
    cues: number;
  },
) {
  if (!hasSupabaseConfig()) return;
  const h = request.headers;
  const rawId = h.get("x-install-id") ?? "";
  const installId = /^[A-Za-z0-9-]{8,64}$/.test(rawId)
    ? rawId
    : "unknown-install";
  const platform = (h.get("x-platform") ?? "").slice(0, 16) || null;
  const appVersion = (h.get("x-app-version") ?? "").slice(0, 32) || null;
  try {
    const { error } = await getSupabaseAdmin()
      .from(EVENTS_TABLE)
      .insert({
        install_id: installId,
        platform,
        app_version: appVersion,
        event: CAPTIONS_API_EVENT,
        props: {
          model: usage.model,
          seconds: Math.round(usage.seconds * 10) / 10,
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cost_usd: Number(usage.costUsd.toFixed(6)),
          language: usage.language ?? "auto",
          cues: usage.cues,
          debug: h.get("x-app-debug") === "1",
        },
      });
    if (error) console.error("[captions] usage insert failed:", error.message);
  } catch (e) {
    console.error("[captions] usage insert failed:", e);
  }
}
