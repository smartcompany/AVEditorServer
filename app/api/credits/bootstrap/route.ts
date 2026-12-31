import { NextRequest, NextResponse } from "next/server";

import { adRunsAnswer } from "@/lib/ad-runs";
import {
  type FreeRunKind,
  bootstrapAccount,
  freeRunUsed,
  linkPhoneId,
} from "@/lib/credit-accounts";
import { costMap } from "@/lib/credits";
import { getPlansConfig } from "@/lib/plans-config-store";
import { hasSupabaseConfig } from "@/lib/supabase";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/**
 * POST /api/credits/bootstrap { deviceKey, phoneId?, utcOffset? }
 *
 * `phoneId`: the Android phone's own id, sent by installs that still have a
 * random `deviceKey`, so the account is found again after a new install.
 * `utcOffset`: minutes its clock is ahead of UTC, for what ads pay for today.
 */
export async function POST(request: NextRequest) {
  if (!hasSupabaseConfig()) {
    return json({ error: "credits_unavailable" }, 503);
  }
  try {
    const body = (await request.json()) as {
      deviceKey?: string;
      phoneId?: string;
      utcOffset?: number;
    };
    const deviceKey = body.deviceKey?.trim();
    if (!deviceKey) return json({ error: "deviceKey_required" }, 400);

    const [account, plansConfig] = await Promise.all([
      bootstrapAccount(deviceKey),
      getPlansConfig(),
    ]);
    // Neither may keep the app from its balance.
    if (typeof body.phoneId === "string") {
      await linkPhoneId(deviceKey, body.phoneId).catch((e) =>
        console.error("[credits bootstrap] phone id:", e),
      );
    }
    const used = (kind: FreeRunKind) =>
      freeRunUsed(deviceKey, kind).catch((e) => {
        console.error(`[credits bootstrap] ${kind}:`, e);
        return false;
      });
    const [freeCaptionsUsed, freeAutoCutUsed, freeAllInOneUsed, adRuns] = await Promise.all([
      used("free_captions"),
      used("free_auto_cut"),
      used("free_all_in_one"),
      adRunsAnswer(deviceKey, plansConfig, body.utcOffset),
    ]);
    return json({
      freeCaptionsUsed,
      freeAutoCutUsed,
      freeAllInOneUsed,
      ...adRuns,
      balance: account.balance,
      planTier: account.plan_tier,
      economy: costMap(plansConfig),
      plans: plansConfig.plans,
      plansVersion: plansConfig.version,
    });
  } catch (e) {
    console.error("[credits bootstrap]", e);
    return json({ error: "credits_failed" }, 500);
  }
}
