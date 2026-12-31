/** Public site info used by the landing, privacy and terms pages. */
export const SITE = {
  appName: "EasyCut",
  /** Full listing name (App Store, TikTok developer portal); the legal pages name it. */
  appFullName: "EasyCut - Easy Shorts Editor",
  /** Shown as the contact on the policy pages and in Google OAuth review. */
  supportEmail: "gunnylove@gmail.com",
  /** Last update of the privacy policy / terms (YYYY-MM-DD). */
  policyDate: "2026-12-23",
  privacyDate: "2026-12-31",
  playStoreUrl: "https://play.google.com/store/apps/details?id=com.smartcompany.aveditor",
  appStoreUrl: "https://apps.apple.com/app/id6834324336",
  /**
   * Google Play listing is public. False while the app is in closed testing
   * (the Play page 404s): the homepage shows "coming soon" instead of a link.
   */
  playStoreLive: false,
  /** One link for both stores: Android → Play, everything else → App Store. */
  downloadUrl: "https://easyclip.coinpang.org/applink",
  /**
   * Absolute origin for public policy / Facebook callback links.
   * Override with SITE_ORIGIN on Vercel if the host changes.
   */
  origin: "https://easyclip.coinpang.org",
};
