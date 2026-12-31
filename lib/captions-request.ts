/** Request handling shared by the caption routes: upload checks, credit
 * charge / refund and the usage row for the dashboard. */
import { NextResponse } from "next/server";

import { ALL_IN_ONE_API_EVENT } from "@/lib/all-in-one-ai";
import { EVENTS_TABLE } from "@/lib/analytics";
import { isValidAppKey } from "@/lib/captions";
import {
  type FreeRunKind,
  freeRunUsed,
  recordFreeRun,
  refundFeature,
  spendFeature,
} from "@/lib/credit-accounts";
import { featureCost } from "@/lib/credits";
import type { CaptionUsage } from "@/lib/gemini";
import { getPlansConfig } from "@/lib/plans-config-store";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

/** Languages the app is translated into. */
const APP_LANGUAGES = new Set(["ko", "en", "ja", "zh"]);

const INSTALL_ID = /^[A-Za-z0-9-]{8,64}$/;

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

/** Checks key, type, length and size, then reads the body. A `NextResponse`
 * is the error to return. */
export async function readMedia(
  request: Request,
  opts: {
    types: ReadonlySet<string>;
    /** Header carrying the media length in seconds. */
    secondsHeader: string;
    maxSeconds: number;
    maxBytes: number;
  },
): Promise<{ media: Buffer; seconds: number } | NextResponse> {
  if (!isValidAppKey(request.headers.get("x-app-key"))) {
    return fail("unauthorized", 401);
  }
  const mimeType = (request.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (!opts.types.has(mimeType)) return fail("unsupported_type", 415);
  const seconds = Number(request.headers.get(opts.secondsHeader));
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return fail("bad_duration", 400);
  }
  if (seconds > opts.maxSeconds + 1) return fail("too_long", 413);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > opts.maxBytes) return fail("too_large", 413);
  const media = Buffer.from(await request.arrayBuffer());
  if (media.length === 0) return fail("empty", 400);
  if (media.length > opts.maxBytes) return fail("too_large", 413);
  return { media, seconds };
}

/** Times [featureId]'s cost a run of [seconds] takes: one for
 * every started stretch one ad covers (dashboard, 크레딧 · AI tab). An ad pays
 * for a single one, so a longer run paid that way gets 402 `needs_credits`
 * with `units`. A feature not sold for credits has only the ad: no limit. */
export async function unitsForLength(
  request: Request,
  featureId: string,
  seconds: number,
): Promise<number | NextResponse> {
  const config = await getPlansConfig();
  const adSeconds = config.economy.adSeconds[featureId];
  if (!adSeconds || featureCost(featureId, config) === 0) return 1;
  const units = Math.max(1, Math.ceil(seconds / adSeconds));
  if (units > 1 && !["credits", "pass", "free", "run"].includes(request.headers.get("x-pay") ?? "")) {
    return NextResponse.json({ error: "needs_credits", units }, { status: 402 });
  }
  return units;
}

/** As [unitsForLength] for captions, by `x-pay-seconds`: the length the app
 * priced the run by. Apps up to 1.0.19 don't send it and pay once. */
export async function captionUnits(
  request: Request,
  featureId: string,
): Promise<number | NextResponse> {
  const header = request.headers.get("x-pay-seconds");
  if (header === null) return 1;
  const seconds = Number(header);
  if (!Number.isFinite(seconds) || seconds <= 0) return fail("bad_duration", 400);
  return unitsForLength(request, featureId, seconds);
}

export type CreditCharge = { accountId: string; cost: number; balance: number };

/** Charges [featureId] ([units] times its cost) when the app sent `x-pay:
 * credits`; null when paid another way (ad / free run). A `NextResponse`
 * is the error to return. */
export async function chargeCredits(
  request: Request,
  featureId: string,
  units: number,
): Promise<CreditCharge | null | NextResponse> {
  if (request.headers.get("x-pay") !== "credits") return null;
  const deviceKey = request.headers.get("x-install-id")?.trim() ?? "";
  if (!INSTALL_ID.test(deviceKey) || !hasSupabaseConfig()) {
    return fail("credits_unavailable", 400);
  }
  try {
    const spent = await spendFeature(deviceKey, featureId, units);
    return {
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
      return fail("concurrent_update", 409);
    }
    console.error(`[captions] ${featureId} credit spend failed:`, e);
    return fail("credits_failed", 500);
  }
}

/** The device key of a `x-pay: free` run (the phone's first);
 * null when paid another way. */
function freeRunKey(request: Request): string | null {
  if (request.headers.get("x-pay") !== "free" || !hasSupabaseConfig()) {
    return null;
  }
  return request.headers.get("x-install-id")?.trim() ?? "";
}

/** 402 `free_used` when the phone already had its free run of [kind], else
 * null. */
export async function refuseUsedFreeRun(
  request: Request,
  kind: FreeRunKind,
): Promise<NextResponse | null> {
  const key = freeRunKey(request);
  if (key === null) return null;
  if (!INSTALL_ID.test(key)) return fail("bad_install_id", 400);
  try {
    return (await freeRunUsed(key, kind)) ? fail("free_used", 402) : null;
  } catch (e) {
    // Better one free run too many than none for a new user.
    console.error("[captions] free run check failed:", e);
    return null;
  }
}

/** Notes a `x-pay: free` run that reached the AI. */
export async function noteFreeRun(
  request: Request,
  kind: FreeRunKind,
  gaveResult: boolean,
) {
  const key = freeRunKey(request);
  if (key === null) return;
  try {
    await recordFreeRun(key, kind, gaveResult);
  } catch (e) {
    console.error("[captions] free run not noted:", e);
  }
}

/** Gives [charge] back. Returns the new balance, or null when it failed
 * (logged). */
export async function refundCharge(
  charge: CreditCharge,
  featureId: string,
): Promise<{ balance: number } | null> {
  try {
    const balance = await refundFeature(
      charge.accountId,
      charge.cost,
      featureId,
    );
    return { balance: balance ?? charge.balance };
  } catch (e) {
    console.error(`[captions] ${featureId} refund failed:`, e);
    return null;
  }
}

/** How the call was paid: credits, a saved free run (`pass`), an ad,
 * nothing (`free`), or on another call of the same run (`run`). */
function paidWith(h: Headers, credits: number, runPart: boolean): string {
  const pay = h.get("x-pay");
  if (runPart || pay === "run") return "run";
  if (credits > 0) return "credits";
  return pay === "pass" || pay === "free" ? pay : "ad";
}

/** One row per billed Gemini call, for the dashboard. */
export async function recordUsage(
  request: Request,
  event: string,
  action: string,
  usage: CaptionUsage & {
    seconds: number;
    language: string | null;
    /** Result size (cues, place names). */
    results: number;
    /** Credits kept for this call (after any refund). */
    paidCredits: number;
    /** Credits given back because nothing was found. */
    refundedCredits: number;
    /** A later call of a run paid on its first call. */
    runPart?: boolean;
    /** Scene captions: the video was sent with its sound. */
    sound?: boolean;
  },
) {
  if (!hasSupabaseConfig()) return;
  const h = request.headers;
  const rawId = h.get("x-install-id") ?? "";
  try {
    const { error } = await getSupabaseAdmin()
      .from(EVENTS_TABLE)
      .insert({
        install_id: INSTALL_ID.test(rawId) ? rawId : "unknown-install",
        platform: (h.get("x-platform") ?? "").slice(0, 16) || null,
        app_version: (h.get("x-app-version") ?? "").slice(0, 32) || null,
        event,
        props: {
          action,
          model: usage.model,
          seconds: Math.round(usage.seconds * 10) / 10,
          input_tokens: usage.inputTokens,
          output_tokens: usage.outputTokens,
          cost_usd: Number(usage.costUsd.toFixed(6)),
          ...(usage.ms === undefined ? {} : { ms: usage.ms }),
          language: usage.language ?? "auto",
          cues: usage.results,
          paid: paidWith(
            h,
            usage.paidCredits + usage.refundedCredits,
            usage.runPart === true,
          ),
          credits: usage.paidCredits,
          ...(usage.refundedCredits > 0
            ? { refunded_credits: usage.refundedCredits }
            : {}),
          ...(usage.sound === undefined ? {} : { sound: usage.sound }),
          debug: h.get("x-app-debug") === "1",
        },
      });
    if (error) console.error("[captions] usage insert failed:", error.message);
  } catch (e) {
    console.error("[captions] usage insert failed:", e);
  }
}

/** The languages of the app and the phone, for app versions that don't send
 * them with the sound: told when the app was first opened and by earlier AI
 * runs. Empty = not known. */
export async function knownLanguages(request: Request): Promise<string[]> {
  const id = request.headers.get("x-install-id") ?? "";
  if (!hasSupabaseConfig() || !INSTALL_ID.test(id)) return [];
  const latest = async (event: string, prop: string): Promise<string | null> => {
    const { data, error } = await getSupabaseAdmin()
      .from(EVENTS_TABLE)
      .select("props")
      .eq("install_id", id)
      .eq("event", event)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    const code = data?.[0]?.props?.[prop];
    return typeof code === "string" && /^[a-z]{2}$/.test(code) ? code : null;
  };
  try {
    const [phone, app] = await Promise.all([
      latest("first_open", "lang"),
      latest(ALL_IN_ONE_API_EVENT, "language"),
    ]);
    // The app speaks English on a phone in a language it does not have.
    const shown = app ?? (phone && !APP_LANGUAGES.has(phone) ? "en" : null);
    return [...new Set([phone, shown].filter((code) => code !== null))];
  } catch (e) {
    console.error("[captions] languages not read:", e);
    return [];
  }
}
