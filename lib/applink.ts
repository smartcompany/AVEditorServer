export const APP_DISPLAY_NAME = "EasyClip";

/**
 * Numeric App Store id (EasyClip, apps.apple.com/app/id6834324336). Empty
 * would send iOS visitors to `/applink/social` (Google Play button only).
 */
export const IOS_APP_STORE_ID = "6834324336";

export const PLAY_STORE_PACKAGE = "com.smartcompany.aveditor";

export const PLAY_STORE_WEB = `https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE}`;

export const PLAY_STORE_MARKET = `market://details?id=${PLAY_STORE_PACKAGE}`;

export const IOS_APP_STORE_WEB = IOS_APP_STORE_ID
  ? `https://apps.apple.com/app/id${IOS_APP_STORE_ID}`
  : "";

export const IOS_APP_STORE_ITMS = IOS_APP_STORE_ID
  ? `itms-apps://apps.apple.com/app/id${IOS_APP_STORE_ID}`
  : "";

/**
 * App Store Connect provider token (`pt`), needed for App Store campaign
 * links to count per channel: App Store Connect → 앱 분석 → 캠페인 →
 * "캠페인 링크 생성" shows it in the generated URL. Empty = `ct` is passed but
 * App Store Connect won't attribute it.
 */
export const IOS_PROVIDER_TOKEN = "";

/** Channel label from `/applink?ct=…` (letters, digits, `_`, `-`). */
export function campaignFrom(value: string | null): string | null {
  const v = value?.trim().toLowerCase() ?? "";
  return /^[a-z0-9_-]{1,40}$/.test(v) ? v : null;
}

/**
 * Store URL tagged with a channel so downloads can be split by where the
 * link was posted: App Store campaign link (`pt` + `ct`, App Store Connect
 * → 앱 분석 → 캠페인) and Google Play install referrer (UTM, Play Console →
 * 획득 보고서).
 */
export function withCampaign(storeUrl: string, campaign: string | null): string {
  if (!campaign) return storeUrl;
  if (storeUrl.startsWith(PLAY_STORE_WEB)) {
    const referrer = `utm_source=${campaign}&utm_medium=applink&utm_campaign=${campaign}`;
    return `${storeUrl}&referrer=${encodeURIComponent(referrer)}`;
  }
  if (IOS_APP_STORE_WEB && storeUrl.startsWith(IOS_APP_STORE_WEB)) {
    const q = new URLSearchParams({ ct: campaign, mt: "8" });
    if (IOS_PROVIDER_TOKEN) q.set("pt", IOS_PROVIDER_TOKEN);
    return `${storeUrl}?${q}`;
  }
  return storeUrl;
}

export const APPLINK_SOCIAL_URL =
  "https://easyclip.coinpang.org/applink/social";

export function hasIosStoreListing(): boolean {
  return IOS_APP_STORE_ID.length > 0;
}

/**
 * Android → Google Play; everything else (iPhone, iPad, Mac, Windows, …) →
 * the App Store page. `/applink/social` only while there is no iOS listing.
 */
export function pickStoreRedirect(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (ua.includes("android")) return PLAY_STORE_WEB;
  if (hasIosStoreListing()) return IOS_APP_STORE_WEB;
  return "/applink/social";
}
