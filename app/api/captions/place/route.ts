import { NextResponse } from "next/server";

import { readMedia, recordUsage } from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import {
  SCENE_API_EVENT,
  SCENE_MAX_BYTES,
  SCENE_MAX_SECONDS,
  SCENE_PLACE_ACTION,
  guessPlace,
  isSceneLanguage,
} from "@/lib/scene-captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["video/mp4"]);

/**
 * POST /api/captions/place — guesses where the video was filmed.
 *
 * Same small video and headers as /scene, `lang` for the language of the
 * name. Free for the user (well under a cent each). Returns `{ place }`,
 * null when nothing distinctive is visible.
 */
export async function POST(request: Request) {
  const input = await readMedia(request, {
    types: ALLOWED_TYPES,
    secondsHeader: "x-video-seconds",
    maxSeconds: SCENE_MAX_SECONDS,
    maxBytes: SCENE_MAX_BYTES,
  });
  if (input instanceof NextResponse) return input;
  const language = new URL(request.url).searchParams.get("lang");
  if (!isSceneLanguage(language)) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }
  try {
    const { place, usage } = await guessPlace({ video: input.media, language });
    await recordUsage(request, SCENE_API_EVENT, SCENE_PLACE_ACTION, {
      ...usage,
      seconds: input.seconds,
      language,
      results: place ? 1 : 0,
      paidCredits: 0,
      refundedCredits: 0,
    });
    return NextResponse.json(
      { place },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[scene-place] failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
