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
