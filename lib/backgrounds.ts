/**
 * Server-driven timeline background templates (prologue / epilogue stills).
 * Images live under /public/backgrounds and are mirrored into the Flutter bundle.
 */

export type BackgroundLocaleMap = {
  en: string;
  ko: string;
  ja: string;
  zh: string;
};

export type BackgroundCatalogItem = {
  id: string;
  /** Korean name — kept for app builds that predate [titles]. */
  title: string;
  /** Per-language names; new apps prefer these over [title]. */
  titles?: BackgroundLocaleMap;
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

function L(en: string, ko: string, ja: string, zh: string): BackgroundLocaleMap {
  return { en, ko, ja, zh };
}

function bg(
  id: string,
  titles: BackgroundLocaleMap,
  file: string,
  durationMs = DEFAULT_MS,
): BackgroundCatalogItem {
  const imageUrl = `backgrounds/${file}`;
  return {
    id,
    title: titles.ko,
    titles,
    imageUrl,
    previewUrl: imageUrl,
    defaultDurationMs: durationMs,
  };
}

/** Seed list — original procedural art (not iMovie assets). */
export const BACKGROUND_SEED_ITEMS: BackgroundCatalogItem[] = [
  bg("bg_curtain", L("Curtain", "커튼", "カーテン", "窗帘"), "curtain.png"),
  bg("bg_organic", L("Organic", "오가닉", "オーガニック", "有机"), "organic.png"),
  bg("bg_blob", L("Blob", "얼룩", "ブロブ", "斑点"), "blob.png"),
  bg("bg_underwater", L("Underwater", "수중", "水中", "水下"), "underwater.png"),
  bg("bg_gradient", L("Gradient", "그라디언트", "グラデーション", "渐变"), "gradient.png"),
  bg("bg_industrial", L("Industrial", "공업용", "インダストリアル", "工业"), "industrial.png"),
  bg("bg_pinstripe", L("Pinstripe", "핀스트라이프", "ピンストライプ", "细条纹"), "pinstripe.png"),
  bg("bg_stars", L("Stars", "별", "星", "星星"), "stars.png"),
  bg("bg_retro", L("Retro", "복고풍", "レトロ", "复古"), "retro.png"),
  bg("bg_paper", L("Paper", "종이", "紙", "纸张"), "paper.png"),
  bg("bg_silk_orange", L("Silk – Orange", "실크-오렌지", "シルク(オレンジ)", "丝绸-橙色"), "silk_orange.png"),
  bg("bg_silk_beige", L("Silk – Beige", "실크-베이지", "シルク(ベージュ)", "丝绸-米色"), "silk_beige.png"),
  bg("bg_abstract", L("Abstract", "추상", "アブストラクト", "抽象"), "abstract.png"),
  bg("bg_checker", L("Checker", "체커", "チェッカー", "棋盘格"), "checker.png"),
  bg("bg_circles", L("Circles", "원형", "サークル", "圆形"), "circles.png"),
  bg("bg_cubes", L("Cubes", "큐브", "キューブ", "立方体"), "cubes.png"),
  bg("bg_diagonal", L("Diagonal", "대각선", "斜線", "斜线"), "diagonal.png"),
  bg("bg_dots", L("Dots", "점", "ドット", "圆点"), "dots.png"),
  bg("bg_mosaic", L("Mosaic", "모자이크", "モザイク", "马赛克"), "mosaic.png"),
  bg("bg_triangles", L("Triangles", "삼각형", "三角形", "三角形"), "triangles.png"),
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
