/** Google Fonts family behind each app font id (Flutter `OverlayFonts`). */
const FAMILIES: Record<string, string> = {
  jua: "Jua",
  blackHanSans: "Black Han Sans",
  bagelFatOne: "Bagel Fat One",
  songMyung: "Song Myung",
  hiMelody: "Hi Melody",
  stylish: "Stylish",
  nanumPenScript: "Nanum Pen Script",
  gasoekOne: "Gasoek One",
  gaegu: "Gaegu",
  doHyeon: "Do Hyeon",
  notoSansKr: "Noto Sans KR",
  gothicA1: "Gothic A1",
  roboto: "Roboto",
};

/** Families that come in weights: 700, and the lines of multi-line templates. */
const WEIGHTS: Record<string, string> = {
  gaegu: "400;700",
  notoSansKr: "400;500;600;700;800;900",
  gothicA1: "400;500;600;700;800;900",
  roboto: "400;500;600;700;800;900",
};

/** The app's own overlay face, used without a font id. */
const DEFAULT_FAMILY = "DM Sans";

export function overlayFontFamily(id: string | undefined): string {
  const family = id ? FAMILIES[id] : undefined;
  return `"${family ?? DEFAULT_FAMILY}", "Noto Sans KR", sans-serif`;
}

export const OVERLAY_FONTS_CSS_URL = `https://fonts.googleapis.com/css2?${[
  `family=${DEFAULT_FAMILY.replace(/ /g, "+")}:wght@700`,
  ...Object.entries(FAMILIES).map(
    ([id, family]) => `family=${family.replace(/ /g, "+")}${WEIGHTS[id] ? `:wght@${WEIGHTS[id]}` : ""}`,
  ),
].join("&")}&display=swap`;
