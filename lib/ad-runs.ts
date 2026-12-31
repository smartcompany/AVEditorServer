/** AI features an ad pays for only so many times a day (dashboard, 크레딧 · AI
 * tab). Counted here, so that deleting the app brings none back. */
import { NextResponse } from "next/server";

import { countAdRuns, recordAdRun } from "@/lib/credit-accounts";
import type { PlansConfig } from "@/lib/plans-config";
import { getPlansConfig } from "@/lib/plans-config-store";
import { hasSupabaseConfig } from "@/lib/supabase";

const INSTALL_ID = /^[A-Za-z0-9-]{8,64}$/;

/** Clocks on earth: UTC-12 to UTC+14, in minutes. */
const MIN_OFFSET = -12 * 60;
const MAX_OFFSET = 14 * 60;

/** Minutes the phone's clock is ahead of UTC; null when it did not say. */
export function readUtcOffset(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const minutes = Number(raw);
  return Number.isInteger(minutes) && minutes >= MIN_OFFSET && minutes <= MAX_OFFSET
    ? minutes
    : null;
}

/** When the phone's day began. */
export function dayStart(utcOffset: number, now = Date.now()): Date {
  const DAY = 86_400_000;
  const shift = utcOffset * 60_000;
  return new Date(Math.floor((now + shift) / DAY) * DAY - shift);
}

export type AdRuns = Record<string, { perDay: number; left: number }>;

/** What an ad still pays for today, by feature id; features without a daily
 * limit are not in it. */
export async function adRunsOf(
  deviceKey: string,
  config: PlansConfig,
  utcOffset: number,
): Promise<AdRuns> {
  const since = dayStart(utcOffset);
  return Object.fromEntries(
    await Promise.all(
      Object.entries(config.economy.adRunsPerDay).map(async ([id, perDay]) => {
        const used = perDay > 0 ? await countAdRuns(deviceKey, id, since) : 0;
        return [id, { perDay, left: Math.max(0, perDay - used) }] as const;
      }),
    ),
  );
}

/** `{ adRuns }` for the app's credit answers; empty when the app did not send
 * its clock or it can not be told: the balance matters more. */
export async function adRunsAnswer(
  deviceKey: string,
  config: PlansConfig,
  rawOffset: unknown,
): Promise<{ adRuns?: AdRuns }> {
  const utcOffset = readUtcOffset(rawOffset);
  if (utcOffset === null) return {};
  try {
    return { adRuns: await adRunsOf(deviceKey, config, utcOffset) };
  } catch (e) {
    console.error("[ad runs] not counted:", e);
    return {};
  }
}

/** For a `x-pay: ad` run of [featureId]: the error to return when today's are
 * used up, else null. */
export async function refuseUsedAdRun(
  request: Request,
  featureId: string,
): Promise<NextResponse | null> {
  if (request.headers.get("x-pay") !== "ad" || !hasSupabaseConfig()) return null;
  const key = request.headers.get("x-install-id")?.trim() ?? "";
  const utcOffset = readUtcOffset(request.headers.get("x-utc-offset"));
  if (!INSTALL_ID.test(key) || utcOffset === null) {
    return NextResponse.json({ error: "bad_options" }, { status: 400 });
  }
  try {
    const runs = await adRunsOf(key, await getPlansConfig(), utcOffset);
    return runs[featureId]?.left === 0
      ? NextResponse.json({ error: "ad_used_today" }, { status: 402 })
      : null;
  } catch (e) {
    // The ad was watched already.
    console.error("[ad runs] check failed:", e);
    return null;
  }
}

/** Notes a `x-pay: ad` run that gave a result. */
export async function noteAdRun(request: Request, featureId: string) {
  if (request.headers.get("x-pay") !== "ad" || !hasSupabaseConfig()) return;
  try {
    await recordAdRun(request.headers.get("x-install-id")?.trim() ?? "", featureId);
  } catch (e) {
    console.error("[ad runs] not noted:", e);
  }
}
