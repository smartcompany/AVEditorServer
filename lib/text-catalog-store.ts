import {
  buildCatalog,
  TEXT_CATALOG_SEED_VERSION,
  type TextTemplatePackCatalog,
  type TextTemplatePackItem,
  type TextStyleTemplate,
} from "@/lib/catalog";
import { OLDER_APP_TEMPLATES } from "@/lib/capcut-text-templates";
import { getSupabaseAdmin, hasSupabaseConfig, storageBucket } from "@/lib/supabase";
import { TEXT_FX_ENGINE } from "@/lib/text-fx";

export const TEXT_CATALOG_OBJECT_KEY = "text_packs/catalog.json";

function isCatalogShape(value: unknown): value is TextTemplatePackCatalog {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  return typeof c.version === "number" && Array.isArray(c.categories);
}

function withBaseUrl(
  catalog: TextTemplatePackCatalog,
  origin: string,
): TextTemplatePackCatalog {
  const baseUrl = origin.endsWith("/") ? origin : `${origin}/`;
  return { ...catalog, baseUrl };
}

/**
 * Merge seed items missing from a saved catalog so code-side templates
 * (e.g. Star Crawl) still appear after a dashboard save, without wiping edits.
 * Storage item wins on id collision. Seed also fills empty sampleText.
 */
export function mergeSeedIntoCatalog(
  stored: TextTemplatePackCatalog,
  seed: TextTemplatePackCatalog,
): TextTemplatePackCatalog {
  const seedById = new Map<string, TextTemplatePackItem>();
  for (const category of seed.categories) {
    for (const item of category.items) seedById.set(item.id, item);
  }

  const storedIds = new Set<string>();
  const categories = stored.categories.map((category) => ({
    ...category,
    items: category.items.map((item) => {
      storedIds.add(item.id);
      const seedItem = seedById.get(item.id);
      let next = item;
      if (!next.sampleText?.trim() && seedItem?.sampleText?.trim()) {
        next = { ...next, sampleText: seedItem.sampleText };
      }
      // Fill typewriter stagger from seed when the saved item lacks it.
      if (
        next.animation?.id === "typewriter" &&
        next.animation.staggerOverlap == null &&
        seedItem?.animation?.staggerOverlap != null
      ) {
        next = {
          ...next,
          animation: {
            ...next.animation,
            staggerOverlap: seedItem.animation.staggerOverlap,
          },
        };
      }
      // Pull newer composition structure from seed (e.g. Chat Message
      // repeatSlots + 2-slot blue/grey cycle replacing a fixed 3-slot stack).
      if (
        seedItem?.composition?.repeatSlots &&
        (!next.composition?.repeatSlots ||
          next.composition.slots.length !== seedItem.composition.slots.length)
      ) {
        next = {
          ...next,
          composition: seedItem.composition,
          sampleText: seedItem.sampleText ?? next.sampleText,
        };
      }
      return next;
    }),
  }));

  for (const seedCategory of seed.categories) {
    const missing = seedCategory.items.filter((item) => !storedIds.has(item.id));
    if (missing.length === 0) continue;
    const idx = categories.findIndex((c) => c.id === seedCategory.id);
    if (idx >= 0) {
      categories[idx] = {
        ...categories[idx],
        items: [...categories[idx].items, ...missing],
      };
    } else {
      categories.push({ ...seedCategory, items: [...missing] });
    }
    for (const item of missing) storedIds.add(item.id);
  }

  return {
    ...stored,
    categories,
    // Keep stored version for dashboard save churn; seed merge is additive.
    version: Math.max(stored.version, seed.version),
  };
}

/**
 * Text effects + templates for Flutter and the dashboard.
 *
 * Supabase Storage (`text_packs/catalog.json`) wins when its version is ≥ the
 * code seed (dashboard edits stick). Missing seed ids are still merged in so
 * new code-side templates appear without wiping Storage edits. Seed alone is
 * used when Storage is empty, unreachable, or older than the seed.
 */
export async function getTextPackCatalog(
  origin: string,
): Promise<TextTemplatePackCatalog> {
  const seed = buildCatalog(origin);
  if (!hasSupabaseConfig()) return seed;

  try {
    const url = process.env.SUPABASE_URL?.trim() ?? "";
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
    const res = await fetch(
      `${url}/storage/v1/object/${storageBucket()}/${TEXT_CATALOG_OBJECT_KEY}?cb=${Date.now()}`,
      {
        headers: { Authorization: `Bearer ${key}`, apikey: key },
        cache: "no-store",
      },
    );
    if (!res.ok) return seed;
    const parsed: unknown = await res.json();
    if (!isCatalogShape(parsed)) return seed;
    if (parsed.version < TEXT_CATALOG_SEED_VERSION) return seed;
    return mergeSeedIntoCatalog(withBaseUrl(parsed, origin), seed);
  } catch (error) {
    console.warn("[text-packs] Storage read failed, using seed:", error);
    return seed;
  }
}

export async function putTextPackCatalog(
  catalog: TextTemplatePackCatalog,
): Promise<TextTemplatePackCatalog> {
  if (!hasSupabaseConfig()) {
    throw new Error("Supabase is not configured");
  }
  const next: TextTemplatePackCatalog = {
    ...catalog,
    // Always above the seed so clients prefer the saved catalog.
    version: Math.max(
      Math.floor(Number(catalog.version) || 0) + 1,
      TEXT_CATALOG_SEED_VERSION + 1,
    ),
  };
  const body = `${JSON.stringify(next, null, 2)}\n`;
  const { error } = await getSupabaseAdmin()
    .storage.from(storageBucket())
    .upload(TEXT_CATALOG_OBJECT_KEY, body, {
      contentType: "application/json; charset=utf-8",
      upsert: true,
      cacheControl: "0",
    });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
  return next;
}

/**
 * Says outright that a part naming its own colour does not follow the text
 * colour. App versions up to 1.0.17 follow it when `useAccent` is missing, so
 * the outline came out in the fill colour there.
 */
function withExplicitAccent(style: TextStyleTemplate): TextStyleTemplate {
  const own = <T extends { useAccent?: boolean; color?: number }>(part: T): T =>
    part.useAccent == null && part.color != null ? { ...part, useAccent: false } : part;
  return {
    ...style,
    ...(style.strokes && { strokes: style.strokes.map(own) }),
    ...(style.glow && { glow: own(style.glow) }),
    ...(style.lineBackground && { lineBackground: own(style.lineBackground) }),
  };
}

/**
 * Leaves out text FX items needing a newer engine than [engine] (old apps
 * send none → 0 → no FX items) and stamps the engine on the response.
 */
export function filterCatalogForFx(
  catalog: TextTemplatePackCatalog,
  engine: number,
): TextTemplatePackCatalog {
  const level = Number.isFinite(engine) ? Math.max(0, Math.floor(engine)) : 0;
  return {
    ...catalog,
    fxEngine: Math.min(level, TEXT_FX_ENGINE),
    categories: catalog.categories.map((category) => ({
      ...category,
      items: category.items
        .flatMap((item) => {
          if (!item.fx || (item.fx.engine ?? 1) <= level) return [item];
          const older = OLDER_APP_TEMPLATES[item.id];
          return older ? [{ ...older, premium: item.premium, accessTier: item.accessTier }] : [];
        })
        .map((item) => ({ ...item, style: withExplicitAccent(item.style) })),
    })),
  };
}

export function assertTextCatalogWritable(
  value: unknown,
): asserts value is TextTemplatePackCatalog {
  if (!isCatalogShape(value)) {
    throw new Error("Catalog must include version and categories[]");
  }
  const seen = new Set<string>();
  for (const category of value.categories) {
    if (!category?.id || !Array.isArray(category.items)) {
      throw new Error("Each category needs an id and items[]");
    }
    for (const item of category.items as TextTemplatePackItem[]) {
      if (!item?.id || typeof item.id !== "string") {
        throw new Error("Each item needs a string id");
      }
      if (seen.has(item.id)) throw new Error(`Duplicate item id: ${item.id}`);
      seen.add(item.id);
      if (!item.title || typeof item.title !== "string") {
        throw new Error(`Item ${item.id} needs a title`);
      }
      if (!item.style || typeof item.style !== "object") {
        throw new Error(`Item ${item.id} needs a style object`);
      }
    }
  }
}
