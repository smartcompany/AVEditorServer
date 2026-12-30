import { NextResponse } from "next/server";

import { ALL_IN_ONE_API_EVENT, ALL_IN_ONE_FEATURE_ID, pickMoments } from "@/lib/all-in-one-ai";
import { isValidAppKey } from "@/lib/captions";
import { recordUsage } from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import { SCENE_MAX_SECONDS, isSceneFrameSeconds, readSceneFocus } from "@/lib/scene-captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 4.4 * 1024 * 1024;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST /api/captions/all-in-one-overview — the moments of long footage worth
 * a closer look, before /all-in-one. That call is the paid one (`x-pay: run`
 * here).
 *
 * JSON body: `{ video, frameSeconds, pictures, wanted, wish }` — `video` is a
 * small silent mp4 (base64) of `pictures` stills, one per `frameSeconds`.
 * Returns `{ moments }`: indexes of the chosen pictures, in order.
 */
export async function POST(request: Request) {
  if (!isValidAppKey(request.headers.get("x-app-key"))) return fail("unauthorized", 401);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return fail("too_large", 413);
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail("bad_json", 400);
  }
  const frameSeconds = Number(body.frameSeconds);
  const pictures = Number(body.pictures);
  const wanted = Number(body.wanted);
  const video = Buffer.from(typeof body.video === "string" ? body.video : "", "base64");
  if (
    !isSceneFrameSeconds(frameSeconds) ||
    !Number.isInteger(pictures) ||
    pictures < 1 ||
    pictures * frameSeconds > SCENE_MAX_SECONDS ||
    !Number.isInteger(wanted) ||
    wanted < 1 ||
    wanted > pictures ||
    video.length === 0
  ) {
    return fail("bad_options", 400);
  }
  try {
    const { moments, usage } = await pickMoments(video, {
      pictures,
      wanted,
      frameSeconds,
      wish: readSceneFocus(typeof body.wish === "string" ? body.wish : null),
    });
    await recordUsage(request, ALL_IN_ONE_API_EVENT, ALL_IN_ONE_FEATURE_ID, {
      ...usage,
      seconds: pictures * frameSeconds,
      language: null,
      results: moments.length,
      paidCredits: 0,
      refundedCredits: 0,
      runPart: true,
    });
    return NextResponse.json({ moments }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof CaptionError) return fail(e.code, e.status);
    console.error("[all-in-one] overview failed:", e);
    return fail("failed", 500);
  }
}
