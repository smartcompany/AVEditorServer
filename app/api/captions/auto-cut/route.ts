import { NextResponse } from "next/server";

import {
  AUTO_CUT_AI_API_EVENT,
  AUTO_CUT_AI_FEATURE_ID,
  planAutoCut,
  readClips,
} from "@/lib/auto-cut-ai";
import { getAutoCutThemes } from "@/lib/auto-cut-theme-store";
import {
  chargeCredits,
  noteFreeRun,
  readMedia,
  recordUsage,
  refundCharge,
  refuseUsedFreeRun,
} from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import {
  SCENE_MAX_BYTES,
  SCENE_MAX_SECONDS,
  isSceneFrameSeconds,
  isSceneLanguage,
  readSceneFocus,
} from "@/lib/scene-captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["video/mp4"]);

/**
 * POST /api/captions/auto-cut — which moments, theme, title and texts make a
 * good video of the picked files.
 *
 * Headers: `x-app-key`, `x-video-seconds`, `x-frame-seconds`,
 * `Content-Type: video/mp4`; `x-pay` works as on /scene.
 * Query: `lang`, `clips` (`v12.4,p2`: the files in the video, see
 * [readClips]), `themes` (ids the app has, comma separated) and, for another
 * version, `previous_theme` and `previous_title`.
 * Body: the small silent video (≤ 3 min). Returns `{ theme, title,
 * titleAt, titlePack, font, shots }`, times in seconds of that video. Credits are refunded when it fails.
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
  const frameSeconds = Number(request.headers.get("x-frame-seconds"));
  const clips = readClips(query.get("clips"), seconds);
  if (!isSceneLanguage(language) || !isSceneFrameSeconds(frameSeconds) || !clips) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }

  const known = new Set(query.get("themes")?.split(","));
  let themes;
  try {
    themes = (await getAutoCutThemes()).items.filter((t) => !t.hidden && known.has(t.id));
  } catch (e) {
    console.error("[auto-cut] themes read failed:", e);
    return NextResponse.json({ error: "themes_unavailable" }, { status: 503 });
  }
  if (themes.length === 0) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }
  const previousTheme = themes.find((t) => t.id === query.get("previous_theme"));

  const refused = await refuseUsedFreeRun(request, "free_auto_cut");
  if (refused) return refused;
  const charge = await chargeCredits(request, AUTO_CUT_AI_FEATURE_ID, 1);
  if (charge instanceof NextResponse) return charge;

  try {
    const { plan, usage } = await planAutoCut(media, {
      seconds,
      frameSeconds,
      language,
      clips,
      themes,
      previous: previousTheme
        ? { theme: previousTheme.id, title: readSceneFocus(query.get("previous_title")) }
        : null,
    });
    await noteFreeRun(request, "free_auto_cut", true);
    await recordUsage(request, AUTO_CUT_AI_API_EVENT, AUTO_CUT_AI_FEATURE_ID, {
      ...usage,
      seconds,
      language,
      results: plan.shots.length,
      paidCredits: charge?.cost ?? 0,
      refundedCredits: 0,
    });
    return NextResponse.json(
      { ...plan, ...(charge ? { balance: charge.balance, charged: charge.cost } : {}) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (charge) await refundCharge(charge, AUTO_CUT_AI_FEATURE_ID);
    await noteFreeRun(request, "free_auto_cut", false);
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[auto-cut] plan failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
