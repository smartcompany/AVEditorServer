import { NextResponse } from "next/server";

import {
  CAPTIONS_API_EVENT,
  CAPTION_MAX_BYTES,
  CAPTION_MAX_SECONDS,
  transcribeAudio,
} from "@/lib/captions";
import {
  knownLanguages,
  captionUnits,
  chargeCredits,
  noteFreeRun,
  readMedia,
  recordUsage,
  refundCharge,
  refuseUsedFreeRun,
} from "@/lib/captions-request";
import { CaptionError } from "@/lib/gemini";

const FEATURE_ID = "auto_captions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ALLOWED_TYPES = new Set(["audio/mp4", "audio/m4a", "audio/aac"]);

/**
 * POST /api/captions/transcribe — auto captions for the app.
 *
 * Headers: `x-app-key` (CAPTIONS_APP_KEY), `x-audio-seconds` (audio length),
 * `Content-Type: audio/mp4`. Query: `lang` (`ko`, `en`, … or omitted = auto),
 * `keep` (`ko,en`, for `x-pay: run`: what is said in other languages is left out;
 * older apps don't send it, see [knownLanguages]).
 * Body: the audio bytes (≤ 5 min). Returns `{ language, cues: [{start, end,
 * text}] }` with times in seconds from the start of the audio.
 *
 * `x-pay`: `ad` (default), `pass` (a saved free run), `run` (part of an AI
 * all-in-one run, which is paid on its own route; only clear talk of the people filming or filmed) or `credits`.
 * `x-pay: credits` (+ `x-install-id`, the credit device key) charges the
 * dashboard-set auto captions cost first and refunds it if recognition
 * fails (`refunded`); the response then carries `balance`. When it finds no
 * speech the credits stay charged if the app sends `x-no-speech: pass` (it
 * gives a free run instead, so music can't be re-sent forever at our API
 * cost); older apps without the header still get the refund. 402 `insufficient_credits`
 * with `need` / `balance` when short. Otherwise the app showed an ad.
 *
 * `x-pay-seconds`: the length the run is priced by. One ad covers the length
 * set on the dashboard; longer runs take credits, the cost times the started
 * stretches (402 `needs_credits` with `units` for an ad).
 */
export async function POST(request: Request) {
  const input = await readMedia(request, {
    types: ALLOWED_TYPES,
    secondsHeader: "x-audio-seconds",
    maxSeconds: CAPTION_MAX_SECONDS,
    maxBytes: CAPTION_MAX_BYTES,
  });
  if (input instanceof NextResponse) return input;
  const { media, seconds } = input;
  const query = new URL(request.url).searchParams;
  const langParam = query.get("lang");
  const language =
    langParam && /^[a-z]{2}$/.test(langParam) ? langParam : null;
  // Someone who captions a song wants its words; a finished video does not,
  // nor those of passers-by.
  const talkOnly = request.headers.get("x-pay") === "run";

  const refused = await refuseUsedFreeRun(request, "free_captions");
  if (refused) return refused;
  const units = await captionUnits(request, FEATURE_ID);
  if (units instanceof NextResponse) return units;
  const charge = await chargeCredits(request, FEATURE_ID, units);
  if (charge instanceof NextResponse) return charge;

  const sent = (query.get("keep") ?? "")
    .split(",")
    .filter((code) => /^[a-z]{2}$/.test(code));
  const keepLanguages =
    talkOnly && sent.length === 0 ? await knownLanguages(request) : sent;

  try {
    const result = await transcribeAudio({
      audio: media,
      mimeType: "audio/mp4",
      seconds,
      language,
      talkOnly,
      keepLanguages,
    });
    // No speech found: older apps get the credits back; newer ones
    // (`x-no-speech: pass`) give the user a free run instead.
    let refunded = 0;
    let balance = charge?.balance;
    const refundNoSpeech = request.headers.get("x-no-speech") !== "pass";
    if (charge && result.cues.length === 0 && refundNoSpeech) {
      const back = await refundCharge(charge, FEATURE_ID);
      if (back) {
        balance = back.balance;
        refunded = charge.cost;
      }
    }
    await noteFreeRun(request, "free_captions", result.cues.length > 0);
    await recordUsage(request, CAPTIONS_API_EVENT, FEATURE_ID, {
      ...result.usage,
      seconds,
      language,
      results: result.cues.length,
      paidCredits: (charge?.cost ?? 0) - refunded,
      refundedCredits: refunded,
    });
    return NextResponse.json(
      {
        language: result.language,
        cues: result.cues,
        ...(charge
          ? { balance, charged: charge.cost - refunded, refunded }
          : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    // Nothing usable came back: give the credits back.
    if (charge) await refundCharge(charge, FEATURE_ID);
    await noteFreeRun(request, "free_captions", false);
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[captions] transcribe failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
