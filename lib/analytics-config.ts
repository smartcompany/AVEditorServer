import { getSupabaseAdmin, hasSupabaseConfig, storageBucket } from "@/lib/supabase";

/**
 * Dashboard analytics settings, kept in Supabase Storage next to the plans
 * config so every browser (and the raw export) sees the same values.
 *
 * baseline: "기준일" YYYY-MM-DD (Korea time). Stats and exports count only
 * from this date — e.g. the day ads started — without deleting older rows.
 */
export type AnalyticsConfig = { baseline: string | null; updatedAt?: string };

const OBJECT_KEY = "analytics/config.json";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeBaseline(value: unknown): string | null {
  return typeof value === "string" && DATE_RE.test(value) ? value : null;
}

export async function getAnalyticsConfig(): Promise<AnalyticsConfig> {
  if (!hasSupabaseConfig()) return { baseline: null };
  try {
    const url = process.env.SUPABASE_URL?.trim() ?? "";
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
    const res = await fetch(
      `${url}/storage/v1/object/${storageBucket()}/${OBJECT_KEY}?cb=${Date.now()}`,
      {
        headers: { Authorization: `Bearer ${key}`, apikey: key, "Cache-Control": "no-cache" },
        cache: "no-store",
      },
    );
    if (!res.ok) return { baseline: null };
    const raw = (await res.json()) as Record<string, unknown>;
    return {
      baseline: normalizeBaseline(raw.baseline),
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    };
  } catch (error) {
    console.warn("[analytics-config] read failed:", error);
    return { baseline: null };
  }
}

export async function putAnalyticsConfig(baseline: string | null): Promise<AnalyticsConfig> {
  if (!hasSupabaseConfig()) throw new Error("Supabase is not configured");
  const next: AnalyticsConfig = {
    baseline: normalizeBaseline(baseline),
    updatedAt: new Date().toISOString(),
  };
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
