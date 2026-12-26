import {
  AUTO_CUT_THEME_SEED,
  autoCutThemeProblem,
  type AutoCutThemeCatalog,
} from "@/lib/auto-cut-themes";
import { readStoredJson, writeStoredJson } from "@/lib/stored-json";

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
  const saved = await readStoredJson(OBJECT_KEY);
  if (saved === null) return AUTO_CUT_THEME_SEED;
  if (!isCatalogShape(saved)) throw new Error("Auto-cut themes file is damaged");
  return saved;
}

export async function putAutoCutThemes(value: unknown): Promise<AutoCutThemeCatalog> {
  if (!isCatalogShape(value)) throw new Error("version과 items가 필요해요.");
  const problem = autoCutThemeProblem(value.items);
  if (problem) throw new Error(problem);

  // Phones replace their copy when the number changes.
  const current = await getAutoCutThemes();
  const next: AutoCutThemeCatalog = {
    version: Math.max(current.version, AUTO_CUT_THEME_SEED.version) + 1,
    items: value.items,
  };
  await writeStoredJson(OBJECT_KEY, next);
  return next;
}
