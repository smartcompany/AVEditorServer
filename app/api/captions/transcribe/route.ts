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
import { refundFeature, spendFeature } from "@/lib/credit-accounts";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

const FEATURE_ID = "auto_captions";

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
 *
 * `x-pay`: `ad` (default), `pass` (a saved free run) or `credits`.
 * `x-pay: credits` (+ `x-install-id`, the credit device key) charges the
 * dashboard-set auto captions cost first and refunds it if recognition
 * fails (`refunded`); the response then carries `balance`. When it finds no
 * speech the credits stay charged if the app sends `x-no-speech: pass` (it
 * gives a free run instead, so music can't be re-sent forever at our API
 * cost); older apps without the header still get the refund. 402 `insufficient_credits`
 * with `need` / `balance` when short. Otherwise the app showed an ad.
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

  const payWithCredits = request.headers.get("x-pay") === "credits";
  let charge: { accountId: string; cost: number; balance: number } | null =
    null;
  if (payWithCredits) {
    const deviceKey = request.headers.get("x-install-id")?.trim() ?? "";
    if (!/^[A-Za-z0-9-]{8,64}$/.test(deviceKey) || !hasSupabaseConfig()) {
      return NextResponse.json({ error: "credits_unavailable" }, { status: 400 });
    }
    try {
      const spent = await spendFeature(deviceKey, FEATURE_ID);
      charge = {
        accountId: spent.account.id,
        cost: spent.cost,
        balance: spent.account.balance,
      };
    } catch (e) {
      const err = e as Error & { need?: number; balance?: number };
      if (err.message === "insufficient_credits") {
        return NextResponse.json(
          {
            error: "insufficient_credits",
            need: err.need ?? 0,
            balance: err.balance ?? 0,
          },
          { status: 402 },
        );
      }
      if (err.message === "concurrent_update") {
        return NextResponse.json({ error: "concurrent_update" }, { status: 409 });
      }
      console.error("[captions] credit spend failed:", e);
      return NextResponse.json({ error: "credits_failed" }, { status: 500 });
    }
  }

  try {
    const result = await transcribeAudio({
      audio,
      mimeType: "audio/mp4",
      seconds,
      language,
    });
    // No speech found: older apps get the credits back; newer ones
    // (`x-no-speech: pass`) give the user a free run instead.
    let refunded = 0;
    let balance = charge?.balance;
    const refundNoSpeech = request.headers.get("x-no-speech") !== "pass";
    if (charge && result.cues.length === 0 && refundNoSpeech) {
      try {
        balance =
          (await refundFeature(charge.accountId, charge.cost, FEATURE_ID)) ??
          balance;
        refunded = charge.cost;
      } catch (refundError) {
        console.error("[captions] refund failed:", refundError);
      }
    }
    await recordUsage(request, {
      ...result.usage,
      seconds,
      language,
      cues: result.cues.length,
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
      {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    // Nothing usable came back: give the credits back.
    if (charge) {
      try {
        await refundFeature(charge.accountId, charge.cost, FEATURE_ID);
      } catch (refundError) {
        console.error("[captions] refund failed:", refundError);
      }
    }
    if (e instanceof CaptionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    console.error("[captions] transcribe failed:", e);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

/** How the call was paid: credits, a saved free run (`pass`) or an ad. */
function paidWith(h: Headers, credits: number): "credits" | "pass" | "ad" {
  if (credits > 0) return "credits";
  return h.get("x-pay") === "pass" ? "pass" : "ad";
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
    /** Credits kept for this call (after any refund). */
    paidCredits: number;
    /** Credits given back because no speech was found. */
    refundedCredits: number;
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
          action: FEATURE_ID,
          model: usage.model,
          seconds: Math.round(usage.seconds * 10) / 10,
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cost_usd: Number(usage.costUsd.toFixed(6)),
          language: usage.language ?? "auto",
          cues: usage.cues,
          paid: paidWith(h, usage.paidCredits + usage.refundedCredits),
          credits: usage.paidCredits,
          ...(usage.refundedCredits > 0
            ? { refunded_credits: usage.refundedCredits }
            : {}),
          debug: h.get("x-app-debug") === "1",
        },
      });
    if (error) console.error("[captions] usage insert failed:", error.message);
  } catch (e) {
    console.error("[captions] usage insert failed:", e);
  }
}
