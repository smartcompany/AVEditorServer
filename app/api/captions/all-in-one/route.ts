import { NextResponse } from "next/server";

import { noteAdRun, refuseUsedAdRun } from "@/lib/ad-runs";
import {
  ALL_IN_ONE_API_EVENT,
  ALL_IN_ONE_FEATURE_ID,
  ALL_IN_ONE_LENGTHS,
  type AllInOneLength,
  planAllInOne,
  readSpeech,
} from "@/lib/all-in-one-ai";
import { readClips } from "@/lib/auto-cut-ai";
import { getAutoCutThemes } from "@/lib/auto-cut-theme-store";
import { isValidAppKey } from "@/lib/captions";
import {
  chargeCredits,
  noteFreeRun,
  recordUsage,
  refundCharge,
  refuseUsedFreeRun,
} from "@/lib/captions-request";
import { getEffectTiers } from "@/lib/effect-tier-store";
import { CaptionError } from "@/lib/gemini";
import { issueTextsToken } from "@/lib/narration";
import {
  SCENE_MAX_SECONDS,
  isSceneFrameSeconds,
  isSceneLanguage,
  readSceneFocus,
} from "@/lib/scene-captions";
import { VIDEO_EFFECTS, type VideoEffectItem } from "@/lib/video-effects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Vercel itself stops at 4.5 MB; the video in it is a third smaller. */
const MAX_BODY_BYTES = 4.4 * 1024 * 1024;
const PAYMENTS = new Set(["credits", "free", "pass", "ad"]);

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The free ones. None when the plans cannot be read: a paid one must not go
 * out as free, and the video is worth having without. */
async function freeEffects(): Promise<VideoEffectItem[]> {
  try {
    const { tiers } = await getEffectTiers();
    return VIDEO_EFFECTS.filter((effect) => !tiers[effect.id]);
  } catch (e) {
    console.error("[all-in-one] effect plans read failed:", e);
    return [];
  }
}

/**
 * POST /api/captions/all-in-one — everything a finished video needs, from the
 * picked files alone.
 *
 * Headers: `x-app-key`, `x-pay` (`credits`, `free`, `pass` or `ad`: only
 * so many a day, by the phone's clock in `x-utc-offset`, minutes).
 * JSON body: `{ video, seconds, frameSeconds, language, clips, themes,
 * length, speech, captions, soundWords, closing, wish }` — `video` is the small silent
 * mp4 (≤ 3 min) as base64, `clips` as on /auto-cut (`v12.4,p4`), `themes` the
 * ids the app has, `length` 30, 60 or 180 seconds or left out (the AI decides,
 * under 3 min), `speech` what
 * /transcribe heard (`x-pay: run`), in seconds of that video.
 * Returns `{ theme, title, titlePack, soundPack, font, shots, captions,
 * soundWords, effects, hits, closing, narrationToken }`, times in seconds of the video.
 * `narrationToken` lets /narration speak the captions and the closing without another
 * payment. Credits are refunded when it fails.
 */
export async function POST(request: Request) {
  if (!isValidAppKey(request.headers.get("x-app-key"))) return fail("unauthorized", 401);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return fail("too_large", 413);
  }
  if (!PAYMENTS.has(request.headers.get("x-pay") ?? "")) return fail("needs_credits", 402);
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("bad_json", 400);
  }
  const seconds = Number(body.seconds);
  if (!(seconds > 0)) return fail("bad_duration", 400);
  if (seconds > SCENE_MAX_SECONDS + 1) return fail("too_long", 413);
  const frameSeconds = Number(body.frameSeconds);
  const language = typeof body.language === "string" ? body.language : null;
  const clips = readClips(typeof body.clips === "string" ? body.clips : null, seconds);
  const length =
    body.length === undefined
      ? null
      : ALL_IN_ONE_LENGTHS.find((l): l is AllInOneLength => l === body.length);
  const video = Buffer.from(typeof body.video === "string" ? body.video : "", "base64");
  if (
    !isSceneLanguage(language) ||
    !isSceneFrameSeconds(frameSeconds) ||
    !clips ||
    length === undefined ||
    video.length === 0
  ) {
    return fail("bad_options", 400);
  }

  const known = new Set(Array.isArray(body.themes) ? body.themes : []);
  let themes;
  try {
    themes = (await getAutoCutThemes()).items.filter((t) => !t.hidden && known.has(t.id));
  } catch (e) {
    console.error("[all-in-one] themes read failed:", e);
    return fail("themes_unavailable", 503);
  }
  if (themes.length === 0) return fail("bad_options", 400);

  const refused = await refuseUsedFreeRun(request, "free_all_in_one");
  if (refused) return refused;
  const usedUp = await refuseUsedAdRun(request, ALL_IN_ONE_FEATURE_ID);
  if (usedUp) return usedUp;
  const charge = await chargeCredits(request, ALL_IN_ONE_FEATURE_ID, 1);
  if (charge instanceof NextResponse) return charge;

  try {
    const { plan, usage } = await planAllInOne(video, {
      seconds,
      frameSeconds,
      language,
      clips,
      themes,
      effects: await freeEffects(),
      length,
      speech: readSpeech(body.speech, seconds),
      captions: body.captions === true,
      soundWords: body.soundWords === true,
      closing: body.closing === true,
      wish: readSceneFocus(typeof body.wish === "string" ? body.wish : null),
    });
    await noteFreeRun(request, "free_all_in_one", true);
    await noteAdRun(request, ALL_IN_ONE_FEATURE_ID);
    await recordUsage(request, ALL_IN_ONE_API_EVENT, ALL_IN_ONE_FEATURE_ID, {
      ...usage,
      seconds,
      language,
      results: plan.captions.length,
      paidCredits: charge?.cost ?? 0,
      refundedCredits: 0,
    });
    return NextResponse.json(
      {
        ...plan,
        narrationToken: issueTextsToken([
          ...plan.captions.map((c) => c.text),
          ...(plan.closing ? [plan.closing.text] : []),
        ]),
        ...(charge ? { balance: charge.balance, charged: charge.cost } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (charge) await refundCharge(charge, ALL_IN_ONE_FEATURE_ID);
    await noteFreeRun(request, "free_all_in_one", false);
    if (e instanceof CaptionError) return fail(e.code, e.status);
    console.error("[all-in-one] plan failed:", e);
    return fail("failed", 500);
  }
}
