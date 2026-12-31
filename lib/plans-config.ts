/** Editable subscription / credit plan catalog (dashboard + client source). */

export type PlanTier = "free" | "plus" | "pro" | "studio";

export type LocaleMap = {
  en: string;
  ko: string;
  ja: string;
  zh: string;
};

export type PlanConfigItem = {
  id: PlanTier;
  /** Fallback display name. */
  title: string;
  titles: LocaleMap;
  /** May include `{credits}` placeholder. */
  subtitle: LocaleMap;
  /** Each line may include `{credits}` placeholder. */
  benefits: LocaleMap[];
  editingUnlocked: boolean;
  aiEnabled: boolean;
  /** Credits granted once per calendar month while on this plan. */
  monthlyCredits: number;
  /**
   * When false, the plan is hidden from the app paywall (paid tiers) and
   * treated as unavailable for new purchases. Free is the baseline state
   * for non-subscribers even if other tiers are disabled.
   */
  enabled: boolean;
  /**
   * App Store / Play Product ID for the monthly SKU (ASC 제품 ID).
   * Empty for Free. Example: com.smartcompany.aveditor.plus.monthly
   */
  storeProductIdMonthly: string;
  /** App Store / Play Product ID for the annual SKU. Empty for Free. */
  storeProductIdAnnual: string;
};

export type PlansEconomy = {
  startingCredits: number;
  adRewardCredits: number;
  /**
   * Credits each paid feature costs per use, by feature id (see
   * CREDIT_FEATURES). Edited on the dashboard's credits tab.
   */
  featureCosts: Record<string, number>;
  /**
   * Seconds one ad pays for, by feature id: of video for captions, of
   * expected speech for the AI voice. Longer runs take
   * credits: the feature's cost for every started stretch of this length.
   * Edited on the credits tab.
   */
  adSeconds: Record<string, number>;
  /**
   * Runs a day an ad pays for, by feature id; 0 = none. Features that are not
   * in it have no such limit. Edited on the credits tab.
   */
  adRunsPerDay: Record<string, number>;
};

/** Features that can be paid with credits instead of an ad. Add new ones
 * here; their cost is set on the dashboard. */
export const CREDIT_FEATURES: {
  id: string;
  label: string;
  unit: string;
  defaultCost: number;
  /** What one ad covers; null when a run has no length to go by. [max] is
   * the longest run there is (captions) or the most that can be set. */
  adSeconds: { of: "영상" | "음성"; default: number; max: number } | null;
  /** Runs a day an ad pays for; null = as many as ads are watched. */
  adRuns: { default: number; max: number } | null;
}[] = [
  { id: "auto_captions", label: "AI 오디오 자막", unit: "1회", defaultCost: 30, adSeconds: { of: "영상", default: 300, max: 300 }, adRuns: null },
  { id: "scene_captions", label: "AI 장면 자막", unit: "1회", defaultCost: 30, adSeconds: { of: "영상", default: 180, max: 180 }, adRuns: null },
  { id: "auto_cut_ai", label: "AI 자동 컷", unit: "1회", defaultCost: 30, adSeconds: null, adRuns: null },
  { id: "all_in_one", label: "AI 뚝딱", unit: "1회", defaultCost: 10, adSeconds: null, adRuns: { default: 1, max: 10 } },
  { id: "ai_narration", label: "AI 음성", unit: "1회", defaultCost: 20, adSeconds: { of: "음성", default: 90, max: 3600 }, adRuns: null },
];

export function defaultFeatureCosts(): Record<string, number> {
  return Object.fromEntries(CREDIT_FEATURES.map((f) => [f.id, f.defaultCost]));
}

/** Shortest length one ad can be set to cover. */
export const MIN_AD_SECONDS = 10;

export function defaultAdSeconds(): Record<string, number> {
  return Object.fromEntries(
    CREDIT_FEATURES.flatMap((f) => (f.adSeconds ? [[f.id, f.adSeconds.default]] : [])),
  );
}

export function defaultAdRuns(): Record<string, number> {
  return Object.fromEntries(
    CREDIT_FEATURES.flatMap((f) => (f.adRuns ? [[f.id, f.adRuns.default]] : [])),
  );
}

export type PlansConfig = {
  version: number;
  economy: PlansEconomy;
  plans: PlanConfigItem[];
};

export const PLANS_CONFIG_VERSION = 1;

function L(
  en: string,
  ko: string,
  ja: string,
  zh: string,
): LocaleMap {
  return { en, ko, ja, zh };
}

/** Built-in defaults when Storage has no saved config. */
export function defaultPlansConfig(): PlansConfig {
  return {
    version: PLANS_CONFIG_VERSION,
    economy: {
      startingCredits: 100,
      adRewardCredits: 25,
      featureCosts: defaultFeatureCosts(),
      adSeconds: defaultAdSeconds(),
      adRunsPerDay: defaultAdRuns(),
    },
    plans: [
      {
        id: "free",
        title: "Free",
        titles: L("Free", "Free", "Free", "Free"),
        subtitle: L(
          "Start with ads and a small credit balance.",
          "광고와 소량 크레딧으로 시작하세요.",
          "広告と少量クレジットで始められます。",
          "从广告与少量积分开始。",
        ),
        benefits: [
          L(
            "100 starting credits",
            "시작 크레딧 100",
            "開始クレジット 100",
            "初始积分 100",
          ),
          L(
            "Earn credits by watching ads",
            "광고 시청으로 크레딧 충전",
            "広告視聴でクレジット獲得",
            "看广告获取积分",
          ),
        ],
        editingUnlocked: false,
        aiEnabled: false,
        monthlyCredits: 0,
        enabled: true,
        storeProductIdMonthly: "",
        storeProductIdAnnual: "",
      },
      {
        id: "plus",
        title: "Plus",
        titles: L("Plus", "Plus", "Plus", "Plus"),
        subtitle: L(
          "Unlock Plus transitions and text effects.",
          "Plus 전환·텍스트 효과를 잠금 해제하세요.",
          "Plusの遷移・テキスト効果を解放。",
          "解锁 Plus 转场与文字效果。",
        ),
        benefits: [
          L(
            "All Plus transitions and text effects",
            "모든 Plus 전환·텍스트 효과",
            "すべての Plus 遷移・テキスト効果",
            "全部 Plus 转场与文字效果",
          ),
          L(
            "Export Plus effects with no credit cost",
            "Plus 효과 내보내기 · 크레딧 소모 없음",
            "Plus効果の書き出し · クレジット不要",
            "导出 Plus 效果 · 不消耗积分",
          ),
          L(
            "{credits} credits every month",
            "매월 크레딧 {credits}",
            "毎月クレジット {credits}",
            "每月积分 {credits}",
          ),
        ],
        editingUnlocked: true,
        aiEnabled: false,
        monthlyCredits: 500,
        enabled: true,
        storeProductIdMonthly: "com.smartcompany.aveditor.plus.monthly",
        storeProductIdAnnual: "com.smartcompany.aveditor.plus.annual",
      },
      {
        id: "pro",
        title: "Pro",
        titles: L("Pro", "Pro", "Pro", "Pro"),
        subtitle: L(
          "Plus + Pro effects, with more monthly credits.",
          "Plus·Pro 효과와 더 많은 월간 크레딧.",
          "Plus・Pro効果と、より多い毎月クレジット。",
          "Plus + Pro 效果，更多每月积分。",
        ),
        benefits: [
          L(
            "All Plus and Pro transitions and text effects",
            "모든 Plus·Pro 전환·텍스트 효과",
            "すべての Plus・Pro 遷移・テキスト効果",
            "全部 Plus 与 Pro 转场与文字效果",
          ),
          L(
            "Export paid effects with no credit cost",
            "유료 효과 내보내기 · 크레딧 소모 없음",
            "有料効果の書き出し · クレジット不要",
            "导出付费效果 · 不消耗积分",
          ),
          L(
            "More monthly credits than Plus",
            "Plus보다 많은 월간 크레딧",
            "Plusより多い毎月クレジット",
            "比 Plus 更多的每月积分",
          ),
          L(
            "{credits} credits every month",
            "매월 크레딧 {credits}",
            "毎月クレジット {credits}",
            "每月积分 {credits}",
          ),
        ],
        editingUnlocked: true,
        aiEnabled: false,
        monthlyCredits: 1500,
        enabled: false,
        storeProductIdMonthly: "com.smartcompany.aveditor.pro.monthly",
        storeProductIdAnnual: "com.smartcompany.aveditor.pro.annual",
      },
      {
        id: "studio",
        title: "Studio",
        titles: L("Studio", "Studio", "Studio", "Studio"),
        subtitle: L(
          "Everything in Pro, with the highest credit allotment.",
          "Pro의 모든 기능과 가장 많은 월간 크레딧.",
          "Proのすべてと、最多の毎月クレジット。",
          "包含 Pro 全部功能，最高每月积分。",
        ),
        benefits: [
          L(
            "All Plus and Pro transitions and text effects",
            "모든 Plus·Pro 전환·텍스트 효과",
            "すべての Plus・Pro 遷移・テキスト効果",
            "全部 Plus 与 Pro 转场与文字效果",
          ),
          L(
            "Export paid effects with no credit cost",
            "유료 효과 내보내기 · 크레딧 소모 없음",
            "有料効果の書き出し · クレジット不要",
            "导出付费效果 · 不消耗积分",
          ),
          L(
            "More monthly credits than Plus",
            "Plus보다 많은 월간 크레딧",
            "Plusより多い毎月クレジット",
            "比 Plus 更多的每月积分",
          ),
          L(
            "{credits} credits every month",
            "매월 크레딧 {credits}",
            "毎月クレジット {credits}",
            "每月积分 {credits}",
          ),
          L(
            "Studio creative extras and priority access to new tools",
            "Studio 크리에이티브 추가 기능과 새 도구 우선 이용",
            "Studio向けクリエイティブ機能と新機能の優先アクセス",
            "Studio 创作扩展与新工具优先体验",
          ),
        ],
        editingUnlocked: true,
        aiEnabled: false,
        monthlyCredits: 4000,
        enabled: false,
        storeProductIdMonthly: "com.smartcompany.aveditor.studio.monthly",
        storeProductIdAnnual: "com.smartcompany.aveditor.studio.annual",
      },
    ],
  };
}

/** True if stored plan marketing still advertises non-shipping AI tools. */
export function planCopyMentionsAiTools(plan: PlanConfigItem): boolean {
  const chunks = [
    ...Object.values(plan.subtitle),
    ...plan.benefits.flatMap((b) => Object.values(b)),
  ];
  return chunks.some((t) =>
    /AI tools|AI 도구|AIツール|AI 工具|AI credits|AI 크레딧|AIクレジット|AI 积分/i.test(
      t,
    ),
  );
}

export function monthlyCreditsFromConfig(
  config: PlansConfig,
  tier: string | null | undefined,
): number {
  const plan = config.plans.find((p) => p.id === tier);
  return plan?.monthlyCredits ?? 0;
}

export function planFromConfig(
  config: PlansConfig,
  tier: string | null | undefined,
): PlanConfigItem | undefined {
  return config.plans.find((p) => p.id === tier);
}
