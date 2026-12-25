import settings from "@/app/api/settings/settings.json";
import { getSupabaseAdmin, hasSupabaseConfig, storageBucket } from "@/lib/supabase";

/**
 * Ad settings edited on the dashboard's 수익 tab, kept in Supabase Storage.
 * Served to the app by /api/settings.
 *
 * exportMaxAds: most ads one export asks for, however many Plus effects it
 * uses. settings.json holds the value used until one is saved here.
 */
export type AdsConfig = { exportMaxAds: number; updatedAt?: string };

export const EXPORT_MAX_ADS_MIN = 1;
export const EXPORT_MAX_ADS_MAX = 10;

const OBJECT_KEY = "settings/ads.json";
const READ_TIMEOUT_MS = 2000; // the app waits for /api/settings

export function normalizeExportMaxAds(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= EXPORT_MAX_ADS_MIN &&
    value <= EXPORT_MAX_ADS_MAX
    ? value
    : null;
}

export async function getAdsConfig(): Promise<AdsConfig> {
  const initial: AdsConfig = { exportMaxAds: settings.export_max_ads };
  if (!hasSupabaseConfig()) return initial;
  try {
    const url = process.env.SUPABASE_URL?.trim() ?? "";
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
    const res = await fetch(
      `${url}/storage/v1/object/${storageBucket()}/${OBJECT_KEY}?cb=${Date.now()}`,
      {
        headers: { Authorization: `Bearer ${key}`, apikey: key, "Cache-Control": "no-cache" },
        cache: "no-store",
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      },
    );
    if (!res.ok) return initial; // nothing saved yet
    const raw = (await res.json()) as Record<string, unknown>;
    return {
      exportMaxAds: normalizeExportMaxAds(raw.exportMaxAds) ?? initial.exportMaxAds,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    };
  } catch (error) {
    console.warn("[ads-config] read failed:", error);
    return initial;
  }
}

export async function putAdsConfig(exportMaxAds: number): Promise<AdsConfig> {
  if (!hasSupabaseConfig()) throw new Error("Supabase is not configured");
  const next: AdsConfig = { exportMaxAds, updatedAt: new Date().toISOString() };
  const { error } = await getSupabaseAdmin()
    .storage.from(storageBucket())
    .upload(OBJECT_KEY, `${JSON.stringify(next, null, 2)}\n`, {
      contentType: "application/json; charset=utf-8",
      upsert: true,
      cacheControl: "0",
    });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return next;
}
