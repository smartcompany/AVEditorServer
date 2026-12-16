import { NextResponse } from "next/server";

import {
  chargeCredits,
  readMedia,
  recordUsage,
  refundCharge,
} from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import {
  SCENE_API_EVENT,
  SCENE_FEATURE_ID,
  SCENE_MAX_BYTES,
  SCENE_MAX_SECONDS,
  cleanPlace,
  isSceneLanguage,
  isSceneTone,
  writeSceneCaptions,
} from "@/lib/scene-captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["video/mp4"]);

/**
 * POST /api/captions/scene — captions written from what the video shows.
 *
 * Headers: `x-app-key`, `x-video-seconds`, `Content-Type: video/mp4`.
 * Query: `lang` (caption language), `tone` (`info` | `mood` | `fun`),
 * `place` (optional line from the user: where / what was filmed).
 * Body: the small silent video (1 fps, ≤ 60 s). Returns `{ cues }` with
 * times in seconds. `x-pay` works as on /transcribe; credits are refunded
 * whenever no captions come back.
 */
export async function POST(request: Request) {
  const input = await readMedia(request, {
    types: ALLOWED_TYPES,
    secondsHeader: "x-video-seconds",
    maxSeconds: SCENE_MAX_SECONDS,
    maxBytes: SCENE_MAX_BYTES,
  });
  if (input instanceof NextResponse) return input;
  const { media, seconds } = input;
  const query = new URL(request.url).searchParams;
  const language = query.get("lang");
  const tone = query.get("tone");
  if (!isSceneLanguage(language) || !isSceneTone(tone)) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }
  const place = cleanPlace(query.get("place") ?? "");

  const charge = await chargeCredits(request, SCENE_FEATURE_ID);
  if (charge instanceof NextResponse) return charge;

  try {
    const { cues, usage } = await writeSceneCaptions({
      video: media,
      seconds,
      language,
      tone,
      place,
    });
    await recordUsage(request, SCENE_API_EVENT, SCENE_FEATURE_ID, {
      ...usage,
      seconds,
      language,
      results: cues.length,
      paidCredits: charge?.cost ?? 0,
      refundedCredits: 0,
    });
    return NextResponse.json(
      {
        cues,
        ...(charge ? { balance: charge.balance, charged: charge.cost } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (charge) await refundCharge(charge, SCENE_FEATURE_ID);
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[scene] captions failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
