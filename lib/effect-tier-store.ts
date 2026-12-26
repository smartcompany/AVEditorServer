import { readStoredJson, writeStoredJson } from "@/lib/stored-json";
import { VIDEO_EFFECTS, type EffectTiers, type SavedEffectTiers } from "@/lib/video-effects";

const OBJECT_KEY = "video-effects/tiers.json";

/**
 * Plans set on the dashboard; none yet = every effect is free. Throws when
 * storage cannot be read: paid effects must not go out as free ones.
 */
export async function getEffectTiers(): Promise<SavedEffectTiers> {
  const saved = await readStoredJson(OBJECT_KEY);
  if (saved === null) return { version: 0, tiers: {} };
  const { version, tiers } = saved as Partial<SavedEffectTiers>;
  if (typeof version !== "number" || !tiers || typeof tiers !== "object") {
    throw new Error("Effect tiers file is damaged");
  }
  return { version, tiers };
}

export async function putEffectTiers(value: unknown): Promise<SavedEffectTiers> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("효과별 구독 레벨이 필요해요.");
  }
  const tiers: EffectTiers = {};
  for (const [id, tier] of Object.entries(value)) {
    if (!VIDEO_EFFECTS.some((effect) => effect.id === id)) {
      throw new Error(`"${id}"는 없는 효과예요. 새로고침해 주세요.`);
    }
    if (tier !== "plus" && tier !== "pro") throw new Error(`"${id}"의 구독 레벨이 잘못됐어요.`);
    tiers[id] = tier;
  }
  // Phones replace their copy when the number changes.
  const next = { version: (await getEffectTiers()).version + 1, tiers };
  await writeStoredJson(OBJECT_KEY, next);
  return next;
}
