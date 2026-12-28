import { NextResponse } from "next/server";

import {
  captionUnits,
  chargeCredits,
  noteFreeRun,
  readMedia,
  recordUsage,
  refundCharge,
  refuseUsedFreeRun,
} from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import { isValidAppKey } from "@/lib/captions";
import { getSceneConfig } from "@/lib/scene-config";
import {
  SCENE_API_EVENT,
  SCENE_FEATURE_ID,
  SCENE_MAX_BYTES,
  SCENE_MAX_SECONDS,
  isSceneFrameSeconds,
  isSceneLanguage,
  isSceneTone,
  readSceneFocus,
  writeSceneCaptions,
} from "@/lib/scene-captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["video/mp4"]);

/**
 * GET /api/captions/scene — `{ sound }`: whether to send the clips' sound
 * too (dashboard, 크레딧 · AI tab). The app asks before every run and sends
 * pictures only when there is no answer.
 */
export async function GET(request: Request) {
  if (!isValidAppKey(request.headers.get("x-app-key"))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const { sound } = await getSceneConfig();
    return NextResponse.json({ sound }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[scene] config read failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 503 });
  }
}

/**
 * POST /api/captions/scene — captions written from what the video shows.
 *
 * Headers: `x-app-key`, `x-video-seconds`, `Content-Type: video/mp4`, and
 * `x-frame-seconds` (`1` when missing: apps before it sent 1 fps),
 * `x-video-sound: 1` when the video carries the clips' sound.
 * Query: `lang` (caption language), `tone` (`info` | `mood` | `fun`), and
 * optional `focus` (the creator's request, e.g. "focus on the food").
 * Body: the small video (≤ 3 min). Returns `{ cues }` with
 * times in seconds. `x-pay` and `x-pay-seconds` work as on /transcribe; credits are refunded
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
  const focus = readSceneFocus(query.get("focus"));
  const frameSeconds = Number(request.headers.get("x-frame-seconds") ?? "1");
  if (
    !isSceneLanguage(language) ||
    !isSceneTone(tone) ||
    !isSceneFrameSeconds(frameSeconds)
  ) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }

  const sound = request.headers.get("x-video-sound") === "1";

  const refused = await refuseUsedFreeRun(request, "free_captions");
  if (refused) return refused;
  const units = await captionUnits(request, SCENE_FEATURE_ID);
  if (units instanceof NextResponse) return units;
  const charge = await chargeCredits(request, SCENE_FEATURE_ID, units);
  if (charge instanceof NextResponse) return charge;

  try {
    const { cues, usage } = await writeSceneCaptions({
      video: media,
      seconds,
      frameSeconds,
      language,
      tone,
      focus,
      sound,
    });
    await noteFreeRun(request, "free_captions", cues.length > 0);
    await recordUsage(request, SCENE_API_EVENT, SCENE_FEATURE_ID, {
      ...usage,
      seconds,
      language,
      results: cues.length,
      paidCredits: charge?.cost ?? 0,
      refundedCredits: 0,
      sound,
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
    await noteFreeRun(request, "free_captions", false);
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[scene] captions failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
