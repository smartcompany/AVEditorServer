/**
 * Server-driven timeline background templates (prologue / epilogue stills).
 * Square masters live under /public/backgrounds (rendered by
 * client/tool/make_backgrounds.py and make_motion_backgrounds.py).
 */

export type BackgroundCatalogItem = {
  id: string;
  title: string;
  /**
   * 1920x1920 square master, relative to site origin (e.g.
   * backgrounds/stars.jpg). The app center-crops it to the project frame.
   */
  imageUrl: string;
  previewUrl?: string;
  /** Hold length for stills; starting clip length for motion. */
  defaultDurationMs: number;
  /** Motion background: imageUrl is a seamless 10 s MP4 loop. */
  animated?: boolean;
};

export type BackgroundCatalog = {
  version: number;
  baseUrl: string;
  items: BackgroundCatalogItem[];
};

const DEFAULT_MS = 5000;
/** Length of every motion MP4 (make_motion_backgrounds.py SECONDS). */
const MOTION_LOOP_MS = 10000;

/** Still: <name>.jpg master + <name>_preview.jpg (client/tool/make_backgrounds.py). */
function bg(id: string, title: string, name: string): BackgroundCatalogItem {
  return {
    id,
    title,
    imageUrl: `backgrounds/${name}.jpg`,
    previewUrl: `backgrounds/${name}_preview.jpg`,
    defaultDurationMs: DEFAULT_MS,
  };
}

/** Motion: motion_<name>.mp4 master + animated WebP preview
 *  (client/tool/make_motion_backgrounds.py). */
function motion(id: string, title: string, name: string): BackgroundCatalogItem {
  return {
    id,
    title,
    imageUrl: `backgrounds/motion_${name}.mp4`,
    previewUrl: `backgrounds/motion_${name}_preview.webp`,
    // The whole seamless loop: back-to-back copies join without a jump.
    defaultDurationMs: MOTION_LOOP_MS,
    animated: true,
  };
}

/** Seed list — original procedural art (not iMovie assets). */
export const BACKGROUND_SEED_ITEMS: BackgroundCatalogItem[] = [
  motion("bg_motion_curtain", "Curtain (Motion)", "curtain"),
  motion("bg_motion_organic", "Organic (Motion)", "organic"),
  motion("bg_motion_blob", "Blob (Motion)", "blob"),
  motion("bg_motion_underwater", "Underwater (Motion)", "underwater"),
  motion("bg_motion_gradient", "Gradient (Motion)", "gradient"),
  motion("bg_motion_stars", "Stars (Motion)", "stars"),
  motion("bg_motion_aurora", "Aurora (Motion)", "aurora"),
  motion("bg_motion_sunset", "Sunset (Motion)", "sunset"),
  motion("bg_motion_city", "City Lights (Motion)", "city"),
  motion("bg_motion_gold", "Gold Dust (Motion)", "gold"),
  motion("bg_motion_snow", "Snow (Motion)", "snow"),
  motion("bg_motion_petals", "Petals (Motion)", "petals"),
  motion("bg_motion_rain", "Rain (Motion)", "rain"),
  motion("bg_motion_fireflies", "Fireflies (Motion)", "fireflies"),
  motion("bg_motion_clouds", "Clouds (Motion)", "clouds"),
  motion("bg_motion_mountains", "Mountains (Motion)", "mountains"),
  motion("bg_motion_embers", "Embers (Motion)", "embers"),
  motion("bg_motion_neon", "Neon Grid (Motion)", "neon"),
  motion("bg_motion_silk", "Silk (Motion)", "silk"),
  motion("bg_motion_confetti", "Confetti (Motion)", "confetti"),
  bg("bg_curtain", "Curtain", "curtain"),
  bg("bg_organic", "Organic", "organic"),
  bg("bg_blob", "Blob", "blob"),
  bg("bg_underwater", "Underwater", "underwater"),
  bg("bg_gradient", "Gradient", "gradient"),
  bg("bg_industrial", "Industrial", "industrial"),
  bg("bg_pinstripe", "Pinstripe", "pinstripe"),
  bg("bg_stars", "Stars", "stars"),
  bg("bg_retro", "Retro", "retro"),
  bg("bg_paper", "Paper", "paper"),
  bg("bg_silk_orange", "Silk – Orange", "silk_orange"),
  bg("bg_silk_beige", "Silk – Beige", "silk_beige"),
  bg("bg_abstract", "Abstract", "abstract"),
  bg("bg_checker", "Checker", "checker"),
  bg("bg_circles", "Circles", "circles"),
  bg("bg_cubes", "Cubes", "cubes"),
  bg("bg_diagonal", "Diagonal", "diagonal"),
  bg("bg_dots", "Dots", "dots"),
  bg("bg_mosaic", "Mosaic", "mosaic"),
  bg("bg_triangles", "Triangles", "triangles"),
];

export const BACKGROUND_CATALOG_SEED_VERSION = 3;

export function buildBackgroundCatalog(baseUrl: string): BackgroundCatalog {
  const normalized = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return {
    version: BACKGROUND_CATALOG_SEED_VERSION,
    baseUrl: normalized,
    items: BACKGROUND_SEED_ITEMS,
  };
}
