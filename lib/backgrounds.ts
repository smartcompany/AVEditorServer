/**
 * Server-driven timeline background templates (prologue / epilogue stills).
 * Images live under /public/backgrounds and are mirrored into the Flutter bundle.
 */

export type BackgroundCatalogItem = {
  id: string;
  title: string;
  /** Relative to site origin, e.g. backgrounds/stars.png */
  imageUrl: string;
  previewUrl?: string;
  /** Hold length when inserted as an image clip. */
  defaultDurationMs: number;
};

export type BackgroundCatalog = {
  version: number;
  baseUrl: string;
  items: BackgroundCatalogItem[];
};

const DEFAULT_MS = 5000;

function bg(
  id: string,
  title: string,
  file: string,
  durationMs = DEFAULT_MS,
): BackgroundCatalogItem {
  const imageUrl = `backgrounds/${file}`;
  return {
    id,
    title,
    imageUrl,
    previewUrl: imageUrl,
    defaultDurationMs: durationMs,
  };
}

/** Seed list — original procedural art (not iMovie assets). */
export const BACKGROUND_SEED_ITEMS: BackgroundCatalogItem[] = [
  bg("bg_curtain", "Curtain", "curtain.png"),
  bg("bg_organic", "Organic", "organic.png"),
  bg("bg_blob", "Blob", "blob.png"),
  bg("bg_underwater", "Underwater", "underwater.png"),
  bg("bg_gradient", "Gradient", "gradient.png"),
  bg("bg_industrial", "Industrial", "industrial.png"),
  bg("bg_pinstripe", "Pinstripe", "pinstripe.png"),
  bg("bg_stars", "Stars", "stars.png"),
  bg("bg_retro", "Retro", "retro.png"),
  bg("bg_paper", "Paper", "paper.png"),
  bg("bg_silk_orange", "Silk – Orange", "silk_orange.png"),
  bg("bg_silk_beige", "Silk – Beige", "silk_beige.png"),
  bg("bg_abstract", "Abstract", "abstract.png"),
  bg("bg_checker", "Checker", "checker.png"),
  bg("bg_circles", "Circles", "circles.png"),
  bg("bg_cubes", "Cubes", "cubes.png"),
  bg("bg_diagonal", "Diagonal", "diagonal.png"),
  bg("bg_dots", "Dots", "dots.png"),
  bg("bg_mosaic", "Mosaic", "mosaic.png"),
  bg("bg_triangles", "Triangles", "triangles.png"),
];

export const BACKGROUND_CATALOG_SEED_VERSION = 0;

export function buildBackgroundCatalog(baseUrl: string): BackgroundCatalog {
  const normalized = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return {
    version: BACKGROUND_CATALOG_SEED_VERSION,
    baseUrl: normalized,
    items: BACKGROUND_SEED_ITEMS,
  };
}
