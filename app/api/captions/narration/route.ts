import { NextResponse } from "next/server";

import { isValidAppKey } from "@/lib/captions";
import {
  chargeCredits,
  recordUsage,
  refundCharge,
  unitsForLength,
} from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";
import {
  NARRATION_API_EVENT,
  NARRATION_FEATURE_ID,
  checkNarrationChunk,
  checkNarrationTexts,
  estimateNarrationSeconds,
  isNarrationVoice,
  issueRunToken,
  synthesizeNarration,
  verifyRunToken,
} from "@/lib/narration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/**
 * POST /api/captions/narration — AI narration for the app's text list.
 *
 * Headers: `x-app-key` (CAPTIONS_APP_KEY). JSON body: `{ voice, texts,
 * from, to, token? }` — `voice` is `<female|male>_<calm|bright|warm|firm>`,
 * `texts` every text of the run (≤ 50, ≤ 200 chars each, ≤ 4000 in all),
 * `[from, to)` the chunk to speak (≤ 12 texts, ≤ 300 chars unless one
 * text). Returns `{ clips }`: one base64 WAV (24 kHz mono) per text of the
 * chunk, trimmed to its speech.
 *
 * A run is paid once, by its expected speech length: units of the length one
 * ad covers, set on the dashboard. The call without `token` is the paid one: `x-pay:
 * credits` (+ `x-install-id`) charges the dashboard-set narration cost
 * times the units and refunds it if speech fails; otherwise the app
 * showed an ad, which covers one unit only (402 `needs_credits` with
 * `units` when longer). Its answer
 * adds `token` (valid 1 h for these texts and this voice) and, with
 * credits, `balance` / `charged`. Calls with `token` speak the run's other
 * chunks without a charge. 402 `insufficient_credits` with `need` /
 * `balance` when short; 403 `bad_token`; 429 `rate_limited` when the TTS
 * model's per-minute limit is reached (try again shortly).
 */
export async function POST(request: Request) {
  if (!isValidAppKey(request.headers.get("x-app-key"))) {
    return fail("unauthorized", 401);
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return fail("too_large", 413);
  let body: {
    voice?: unknown;
    texts?: unknown;
    from?: unknown;
    to?: unknown;
    token?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return fail("bad_json", 400);
  }
  const { voice, texts, from, to, token } = body;
  if (!isNarrationVoice(voice)) return fail("bad_voice", 400);
  const textError = checkNarrationTexts(texts);
  if (textError) {
    const tooLong = textError === "text_too_long" || textError.startsWith("too");
    return fail(textError, tooLong ? 413 : 400);
  }
  const list = texts as string[];
  const chunkError = checkNarrationChunk(list, from, to);
  if (chunkError) return fail(chunkError, 400);
  const chunk = list.slice(from as number, to as number);

  let charge = null;
  if (token !== undefined) {
    if (typeof token !== "string" || !verifyRunToken(token, voice, list)) {
      return fail("bad_token", 403);
    }
  } else {
    const units = await unitsForLength(
      request,
      NARRATION_FEATURE_ID,
      estimateNarrationSeconds(list),
    );
    if (units instanceof NextResponse) return units;
    const charged = await chargeCredits(request, NARRATION_FEATURE_ID, units);
    if (charged instanceof NextResponse) return charged;
    charge = charged;
  }

  try {
    const { clips, seconds, usage } = await synthesizeNarration(chunk, voice);
    await recordUsage(request, NARRATION_API_EVENT, NARRATION_FEATURE_ID, {
      ...usage,
      seconds,
      language: null,
      results: clips.length,
      paidCredits: charge?.cost ?? 0,
      refundedCredits: 0,
      runPart: token !== undefined,
    });
    return NextResponse.json(
      {
        clips: clips.map((c) => c.toString("base64")),
        ...(token === undefined ? { token: issueRunToken(voice, list) } : {}),
        ...(charge ? { balance: charge.balance, charged: charge.cost } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (charge) await refundCharge(charge, NARRATION_FEATURE_ID);
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[narration] synthesize failed:", e);
    return fail("failed", 500);
  }
}
