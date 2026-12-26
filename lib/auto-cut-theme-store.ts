import {
  AUTO_CUT_THEME_SEED,
  autoCutThemeProblem,
  type AutoCutThemeCatalog,
} from "@/lib/auto-cut-themes";
import { getSupabaseAdmin, hasSupabaseConfig, storageBucket } from "@/lib/supabase";

const OBJECT_KEY = "auto-cut/themes.json";

function isCatalogShape(value: unknown): value is AutoCutThemeCatalog {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  return typeof c.version === "number" && Array.isArray(c.items);
}

/**
 * The dashboard's saved list, else the seed. Once saved, the saved list always
 * wins, so themes added or deleted on the dashboard survive later deploys.
 *
 * Throws when storage cannot be read: answering with the seed then would make
 * phones swap their good copy for it.
 */
export async function getAutoCutThemes(): Promise<AutoCutThemeCatalog> {
  if (!hasSupabaseConfig()) return AUTO_CUT_THEME_SEED;
  const url = process.env.SUPABASE_URL?.trim() ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const res = await fetch(
    `${url}/storage/v1/object/${storageBucket()}/${OBJECT_KEY}?cb=${Date.now()}`,
    { headers: { Authorization: `Bearer ${key}`, apikey: key }, cache: "no-store" },
  );
  if (!res.ok) {
    const detail = await res.text();
    // Storage answers a missing object with HTTP 400 and "404" in the body.
    if (res.status === 404 || /not_found|"404"/i.test(detail)) return AUTO_CUT_THEME_SEED;
    throw new Error(`Auto-cut themes read failed: HTTP ${res.status}`);
  }
  const parsed: unknown = await res.json();
  if (!isCatalogShape(parsed)) throw new Error("Auto-cut themes file is damaged");
  return parsed;
}

export async function putAutoCutThemes(value: unknown): Promise<AutoCutThemeCatalog> {
  if (!hasSupabaseConfig()) throw new Error("Supabase is not configured");
  if (!isCatalogShape(value)) throw new Error("version과 items가 필요해요.");
  const problem = autoCutThemeProblem(value.items);
  if (problem) throw new Error(problem);

  // Phones replace their copy when the number changes.
  const current = await getAutoCutThemes();
  const next: AutoCutThemeCatalog = {
    version: Math.max(current.version, AUTO_CUT_THEME_SEED.version) + 1,
    items: value.items,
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
