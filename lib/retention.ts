import { getAnalyticsConfig, normalizeBaseline } from "@/lib/analytics-config";
/**
 * Retention / drop-off report built from raw `aveditor_events` rows: who
 * installed, how far they got (edit → export → share), whether they came
 * back, where the ones who left stopped, and how ads relate to that.
 *
 * Computed in Node from the raw stream (volumes are small) so it needs no
 * SQL migration; see /api/analytics/retention.
 */

import { EVENTS_TABLE } from "@/lib/analytics";
import { getSupabaseAdmin } from "@/lib/supabase";

export type EventRow = {
  install_id: string;
  platform: string | null;
  app_version: string | null;
  event: string;
  props: Record<string, unknown> | null;
  created_at: string;
};

/**
 * Dashboard "기준일" (YYYY-MM-DD, Korea time midnight) as epoch ms, or null.
 * Lets the user start counting from e.g. the day ads began without deleting
 * older rows.
 */
export function parseBaseline(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00+09:00`);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * The baseline for a request: `?from=YYYY-MM-DD` if given (`?from=none`
 * ignores it), otherwise the one saved on the dashboard.
 */
export async function resolveBaseline(
  url: URL,
): Promise<{ baseline: number | null; from: string | null }> {
  const param = url.searchParams.get("from");
  const from =
    param != null ? normalizeBaseline(param) : (await getAnalyticsConfig()).baseline;
  return { baseline: parseBaseline(from), from: parseBaseline(from) != null ? from : null };
}

/** `?platform=ios|android` of a dashboard request; anything else = all. */
export function platformParam(url: URL): "ios" | "android" | null {
  const value = url.searchParams.get("platform");
  return value === "ios" || value === "android" ? value : null;
}

/** The later of "last [days] days" and the baseline date. */
export function windowStart(days: number, baseline: number | null): number {
  const start = Date.now() - days * 86_400_000;
  return baseline != null && baseline > start ? baseline : start;
}

const PAGE = 1000;
const PAGES_AT_ONCE = 5;
export const MAX_ROWS = 200_000;

/** Raw events since [since] (oldest first), paged past PostgREST's cap. */
export async function fetchEvents(opts: {
  since: string;
  /** Up to and including; none = now. */
  until?: string | null;
  platform?: string | null;
  limit?: number;
  /** Only these event names. */
  events?: readonly string[];
  /** Only this install id. */
  install?: string | null;
}): Promise<{ rows: EventRow[]; truncated: boolean }> {
  const db = getSupabaseAdmin();
  const limit = Math.min(opts.limit ?? MAX_ROWS, MAX_ROWS);
  return readPages(limit, async (from, to) => {
    let q = db
      .from(EVENTS_TABLE)
      .select("install_id, platform, app_version, event, props, created_at")
      .gte("created_at", opts.since)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
    if (opts.until) q = q.lte("created_at", opts.until);
    if (opts.platform) q = q.eq("platform", opts.platform);
    if (opts.events?.length) q = q.in("event", [...opts.events]);
    if (opts.install) q = q.eq("install_id", opts.install);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []) as EventRow[];
  });
}

/**
 * Rows 0…[limit] in order, a few pages at a time; ends at the first page
 * that is not full. [readPage] takes the first and last row number.
 */
export async function readPages<T>(
  limit: number,
  readPage: (from: number, to: number) => Promise<T[]>,
): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = [];
  // The first page alone: most small questions need no second one.
  for (let from = 0, count = 1; from < limit; from += count * PAGE, count = PAGES_AT_ONCE) {
    const starts = Array.from({ length: count }, (_, i) => from + i * PAGE).filter((n) => n < limit);
    const pages = await Promise.all(starts.map((n) => readPage(n, Math.min(n + PAGE, limit) - 1)));
    for (const page of pages) {
      rows.push(...page);
      if (page.length < PAGE) return { rows, truncated: false };
    }
  }
  return { rows, truncated: true };
}

/** `installer` of a real install; the rest are test builds and old versions. */
export function isStoreInstaller(installer: unknown): boolean {
  return installer === "app_store" || installer === "play";
}

/**
 * Only the rows of devices that got the app from a store. The app names its
 * source on `first_open` and `app_open`; the newest one counts, so a device
 * from before that was sent is in once it has updated. [rows] oldest first.
 */
export function storeRows(rows: EventRow[]): EventRow[] {
  const installers = new Map<string, unknown>();
  for (const row of rows) {
    if (row.event !== "first_open" && row.event !== "app_open") continue;
    const installer = row.props?.installer;
    if (installer != null) installers.set(row.install_id, installer);
  }
  return rows.filter((row) => isStoreInstaller(installers.get(row.install_id)));
}

/** Where a finished video went; null = this row is not a share. */
function sharedTo(row: EventRow): "youtube" | "instagram" | "tiktok" | "other" | "saved" | null {
  const p = row.props ?? {};
  switch (row.event) {
    case "youtube_upload_completed":
      return "youtube";
    case "tiktok_post_completed":
      return "tiktok";
    case "album_saved":
      return "saved";
    case "share_more_tap":
      return "other";
    // Another app took the video; what happens there is not known.
    case "share_handoff":
      if (p.opened !== true) return null;
      if (p.target === "file") return "saved";
      return p.target === "instagram" || p.target === "tiktok" ? p.target : "other";
    default:
      return null;
  }
}

/**
 * [rows] plus one `shared_<place>` row per share, and `shared_out` for every
 * share that left the phone (not a saved file).
 */
export function withShares(rows: EventRow[]): EventRow[] {
  return rows.flatMap((row) => {
    const place = sharedTo(row);
    if (!place) return [row];
    const share = { ...row, event: `shared_${place}` };
    return place === "saved" ? [row, share] : [row, share, { ...row, event: "shared_out" }];
  });
}

export type EventTotal = { event: string; events: number; installs: number };

/** Times and devices per event, over the range and per UTC day (as the SQL
 * functions in supabase/aveditor_analytics.sql count them). */
export function countEvents(rows: EventRow[]): {
  totals: EventTotal[];
  daily: (EventTotal & { day: string })[];
} {
  const totals = new Map<string, { event: string; events: number; ids: Set<string> }>();
  const daily = new Map<string, { day: string; event: string; events: number; ids: Set<string> }>();
  for (const { event, install_id, created_at } of rows) {
    const day = new Date(created_at).toISOString().slice(0, 10);
    const total = totals.get(event) ?? { event, events: 0, ids: new Set<string>() };
    const ofDay = daily.get(`${day} ${event}`) ?? { day, event, events: 0, ids: new Set<string>() };
    totals.set(event, total);
    daily.set(`${day} ${event}`, ofDay);
    for (const count of [total, ofDay]) {
      count.events++;
      count.ids.add(install_id);
    }
  }
  return {
    totals: [...totals.values()].map(({ ids, ...t }) => ({ ...t, installs: ids.size })),
    daily: [...daily.values()].map(({ ids, ...d }) => ({ ...d, installs: ids.size })),
  };
}

/** Editing actions: any of these means the user really edited. */
const EDIT_EVENTS = new Set([
  "text_added",
  "text_style_applied",
  "transition_applied",
  "music_added",
  "sticker_added",
  "sticker_replaced",
  "voice_record_committed",
  "timeline_media_appended",
  "timeline_ending_added",
  "split_applied",
  "segment_deleted",
  "canvas_ratio_changed",
  "auto_captions_generated",
  "text_batch_edited",
]);

/** Something left the app: a share hand-off, an upload or a saved file. */
const SHARE_EVENTS = new Set([
  "share_target_tap",
  "share_more_tap",
  "share_handoff",
  "album_saved",
  "youtube_upload_completed",
  "tiktok_post_completed",
]);

/** Background noise that says nothing about where someone stopped. */
const PASSIVE_EVENTS = new Set([
  "app_background",
  "app_foreground",
  "screen_exit",
  "retention_draft_scheduled",
  "retention_share_scheduled",
  "retention_catalog_scheduled",
  "paywall_catalog",
]);

export const FUNNEL = [
  { key: "installed", label: "설치 후 첫 실행" },
  { key: "picked", label: "영상 선택" },
  { key: "editor", label: "편집 화면 진입" },
  { key: "edited", label: "편집 작업 1회 이상" },
  { key: "export_tap", label: "내보내기 시도" },
  { key: "exported", label: "내보내기 완료" },
  { key: "shared", label: "공유 · 업로드 · 저장" },
  { key: "returned", label: "다음 날 이후 재방문" },
] as const;

type FunnelKey = (typeof FUNNEL)[number]["key"];

type InstallTrack = {
  id: string;
  platform: string;
  firstAt: number;
  lastAt: number;
  lastEvent: string;
  lastScreen: string | null;
  steps: Set<FunnelKey>;
  activeDays: Set<number>;
  sessions: Set<string>;
  sawAd: boolean;
  lastAdAt: number | null;
  /** Search Ads source from `install_attribution` (app 1.0.6+). */
  source: { kind: "ad" | "organic" | "unknown" | "none"; campaignId?: string; adGroupId?: string; keywordId?: string };
};

const DAY = 86_400_000;
/** Days after install on the retention curve and cohort grid (Firebase-like). */
export const CURVE_DAYS = 14;
const dayIndex = (ms: number) => Math.floor(ms / DAY);

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function top(map: Map<string, number>, n = 12) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));
}

function bump(map: Map<string, number>, key: string, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** Most crashes listed, and how many actions before each. */
const CRASH_ROWS = 50;
const CRASH_STEPS = 6;

export type CrashReport = {
  total: number;
  /** Those that closed the app; the others were errors nobody caught. */
  closed: number;
  devices: number;
  /** Newest first. */
  list: {
    at: string;
    install: string;
    platform: string | null;
    version: string | null;
    kind: "closed" | "error";
    screen: string | null;
    detail: string | null;
    before: string[];
  }[];
};

/** `app_crash` rows of every install (not only new ones). [rows] oldest first. */
export function buildCrashes(rows: EventRow[]): CrashReport {
  const recent = new Map<string, string[]>();
  const all: CrashReport["list"] = [];
  for (const row of rows) {
    const steps = recent.get(row.install_id) ?? [];
    if (row.event !== "app_crash") {
      if (PASSIVE_EVENTS.has(row.event)) continue;
      steps.push(row.event);
      if (steps.length > CRASH_STEPS) steps.shift();
      recent.set(row.install_id, steps);
      continue;
    }
    const props = row.props ?? {};
    all.push({
      at: row.created_at,
      install: row.install_id,
      platform: row.platform,
      // A crash that closed the app is sent by the next run, maybe a newer app.
      version: str(props.version) ?? row.app_version,
      kind: props.kind === "closed" ? "closed" : "error",
      screen: str(props.scr),
      detail: str(props.msg) ?? str(props.error),
      before: [...steps],
    });
  }
  return {
    total: all.length,
    closed: all.filter((c) => c.kind === "closed").length,
    devices: new Set(all.map((c) => c.install)).size,
    list: all.reverse().slice(0, CRASH_ROWS),
  };
}

export type RetentionReport = ReturnType<typeof buildRetention>;

/**
 * [cohortSince]: installs (first_open) on or after this count as the
 * cohort; earlier rows only feed their activity. [churnDays]: a cohort
 * install idle this long (and installed at least that long ago) has left.
 */
export function buildRetention(
  rows: EventRow[],
  opts: { cohortSince: number; now?: number; churnDays?: number },
) {
  const now = opts.now ?? Date.now();
  const churnMs = (opts.churnDays ?? 3) * DAY;
  const tracks = new Map<string, InstallTrack>();

  // Ads, sessions, editor visits and errors are measured on every row in
  // range (cohort or not), filtered to cohort installs further below.
  const sessionLength = new Map<string, number>();
  const editorExits: { install: string; dur: number; actions: number; exports: number; last: string | null }[] = [];
  const ads = new Map<
    string,
    { install: string; at: number; event: string; watch: number | null; wait: number | null; earned: boolean | null; reason: string | null }[]
  >();
  const errors: { install: string; key: string }[] = [];
  const screenTime: { install: string; screen: string; dur: number }[] = [];

  for (const row of rows) {
    const at = Date.parse(row.created_at);
    const props = row.props ?? {};
    let t = tracks.get(row.install_id);
    if (row.event === "first_open" && !t) {
      t = {
        id: row.install_id,
        platform: row.platform ?? "unknown",
        firstAt: at,
        lastAt: at,
        lastEvent: "first_open",
        lastScreen: null,
        steps: new Set(["installed"]),
        activeDays: new Set([dayIndex(at)]),
        sessions: new Set(),
        sawAd: false,
        lastAdAt: null,
        source: { kind: "none" },
      };
      tracks.set(row.install_id, t);
    }
    if (t) {
      t.lastAt = at;
      t.activeDays.add(dayIndex(at));
      const sid = str(props.sid);
      if (sid) t.sessions.add(sid);
      if (!PASSIVE_EVENTS.has(row.event)) {
        t.lastEvent = row.event;
        t.lastScreen = str(props.scr) ?? (row.event === "screen_view" ? str(props.screen) : t.lastScreen);
      }
      const e = row.event;
      if (e === "media_pick_done" || e === "project_created" || e === "project_opened") t.steps.add("picked");
      // An empty project counts once its first video is there.
      if (e === "editor_open" ? props.empty !== true : e === "editor_loaded" && props.segments !== 0) {
        t.steps.add("editor");
      }
      if (EDIT_EVENTS.has(e)) t.steps.add("edited");
      if (e === "export_tap") t.steps.add("export_tap");
      if (e === "export_completed") t.steps.add("exported");
      if (SHARE_EVENTS.has(e)) t.steps.add("shared");
      if (e === "ad_shown") {
        t.sawAd = true;
      }
      if (e === "ad_closed") t.lastAdAt = at;
      if (e === "install_attribution") {
        const id = (v: unknown) => (v == null || v === "" ? undefined : String(v));
        if (props.status === "ok" && props.ad === true) {
          t.source = {
            kind: "ad",
            campaignId: id(props.campaign_id),
            adGroupId: id(props.ad_group_id),
            keywordId: id(props.keyword_id),
          };
        } else if (props.status === "ok") {
          t.source = { kind: "organic" };
        } else {
          t.source = { kind: "unknown" };
        }
      }
    }

    switch (row.event) {
      case "app_background": {
        const sid = str(props.sid);
        const s = num(props.session_s);
        if (sid && s != null) sessionLength.set(sid, Math.max(sessionLength.get(sid) ?? 0, s));
        break;
      }
      case "editor_exit":
        editorExits.push({
          install: row.install_id,
          dur: num(props.dur_s) ?? 0,
          actions: num(props.actions) ?? 0,
          exports: num(props.exports) ?? 0,
          last: str(props.last),
        });
        break;
      case "ad_shown":
      case "ad_closed":
      case "ad_failed": {
        const placement = str(props.placement) ?? "unknown";
        if (!ads.has(placement)) ads.set(placement, []);
        ads.get(placement)!.push({
          install: row.install_id,
          at,
          event: row.event,
          watch: num(props.watch_s),
          wait: num(props.wait_ms),
          earned: typeof props.earned === "boolean" ? props.earned : null,
          reason: str(props.reason),
        });
        break;
      }
      case "error_shown":
      case "export_failed":
      case "youtube_upload_failed":
      case "youtube_thumbnail_failed":
      case "auto_cut_failed":
      case "video_cut_failed":
      case "auto_cut_themes_failed":
      case "purchase_failed":
      case "restore_failed":
      case "plan_check_failed":
      case "plan_verify_failed":
      case "tiktok_post_failed":
      case "editor_load_failed":
      case "media_pick_failed":
      case "project_create_failed":
      case "auto_captions_failed": {
        // Up to app 1.0.17 a refused camera came in as an error.
        if (props.error === "CameraAccessDenied" || props.code === "camera_access_denied") break;
        const detail = [str(props.reason), str(props.error)].filter(Boolean).join(" ");
        const where = str(props.scr) ?? "";
        errors.push({ install: row.install_id, key: [row.event, detail, where].filter(Boolean).join(" · ") });
        break;
      }
      case "screen_exit": {
        const screen = str(props.screen);
        const dur = num(props.dur_s);
        if (screen && dur != null) screenTime.push({ install: row.install_id, screen, dur });
        break;
      }
    }
  }

  // Cohort: first runs inside the window.
  const cohort = [...tracks.values()].filter((t) => t.firstAt >= opts.cohortSince);
  const inCohort = new Set(cohort.map((t) => t.id));
  for (const t of cohort) {
    const firstDay = dayIndex(t.firstAt);
    if ([...t.activeDays].some((d) => d > firstDay)) t.steps.add("returned");
  }

  const platforms = ["all", "ios", "android"] as const;
  const funnel = Object.fromEntries(
    platforms.map((p) => {
      const group = p === "all" ? cohort : cohort.filter((t) => t.platform === p);
      return [p, Object.fromEntries(FUNNEL.map((s) => [s.key, group.filter((t) => t.steps.has(s.key)).length]))];
    }),
  ) as Record<(typeof platforms)[number], Record<FunnelKey, number>>;

  // Day-N retention: active again exactly N days after the first run day,
  // over installs old enough to have had that day.
  const today = dayIndex(now);
  const retentionFor = (group: InstallTrack[]) =>
    Object.fromEntries(
      [1, 3, 7].map((n) => {
        const eligible = group.filter((t) => dayIndex(t.firstAt) + n <= today);
        const returned = eligible.filter((t) => t.activeDays.has(dayIndex(t.firstAt) + n));
        return [`d${n}`, { eligible: eligible.length, returned: returned.length }];
      }),
    );
  const retention = {
    all: retentionFor(cohort),
    ios: retentionFor(cohort.filter((t) => t.platform === "ios")),
    android: retentionFor(cohort.filter((t) => t.platform === "android")),
  };
  // Firebase-style curve: day 0…CURVE_DAYS, each over installs old enough.
  const curveFor = (group: InstallTrack[]) =>
    Array.from({ length: CURVE_DAYS + 1 }, (_, n) => {
      const eligible = group.filter((t) => dayIndex(t.firstAt) + n <= today);
      const returned = eligible.filter((t) => t.activeDays.has(dayIndex(t.firstAt) + n));
      return { day: n, eligible: eligible.length, returned: returned.length };
    });
  const curve = {
    all: curveFor(cohort),
    ios: curveFor(cohort.filter((t) => t.platform === "ios")),
    android: curveFor(cohort.filter((t) => t.platform === "android")),
  };
  const byDay = new Map<number, InstallTrack[]>();
  for (const t of cohort) {
    const d = dayIndex(t.firstAt);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d)!.push(t);
  }
  const cohorts = [...byDay.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([d, group]) => ({
      day: new Date(d * DAY).toISOString().slice(0, 10),
      installs: group.length,
      ...Object.fromEntries(
        [1, 3, 7].map((n) => [
          `d${n}`,
          d + n <= today ? group.filter((t) => t.activeDays.has(d + n)).length : null,
        ]),
      ),
      // Returned on day 0…CURVE_DAYS after install; null = not reached yet.
      days: Array.from({ length: CURVE_DAYS + 1 }, (_, n) =>
        d + n <= today ? group.filter((t) => t.activeDays.has(d + n)).length : null,
      ),
    }));

  // Who left, and the last thing they did / saw.
  const churned = cohort.filter((t) => now - t.lastAt >= churnMs && now - t.firstAt >= churnMs);
  const lastEvent = new Map<string, number>();
  const lastScreen = new Map<string, number>();
  const furthest = new Map<string, number>();
  let leftRightAfterAd = 0;
  for (const t of churned) {
    bump(lastEvent, t.lastEvent);
    bump(lastScreen, t.lastScreen ?? "(없음)");
    const reached = [...FUNNEL].reverse().find((s) => t.steps.has(s.key));
    bump(furthest, reached?.label ?? "-");
    if (t.lastAdAt != null && t.lastAt - t.lastAdAt <= 5 * 60_000) leftRightAfterAd++;
  }

  // Sessions of cohort installs.
  const sessionsPerInstall = cohort.map((t) => t.sessions.size).filter((n) => n > 0);
  const lengths = [...sessionLength.values()];

  // Ads by placement (cohort installs).
  const adReport = [...ads.entries()].map(([placement, list]) => {
    const mine = list.filter((a) => inCohort.has(a.install));
    const shown = mine.filter((a) => a.event === "ad_shown");
    const closed = mine.filter((a) => a.event === "ad_closed");
    const failed = mine.filter((a) => a.event === "ad_failed");
    const failReasons = new Map<string, number>();
    for (const f of failed) bump(failReasons, f.reason ?? "unknown");
    const viewers = new Set(closed.map((a) => a.install));
    const viewerTracks = cohort.filter((t) => viewers.has(t.id));
    const cameBack = viewerTracks.filter((t) => {
      const lastAd = t.lastAdAt ?? 0;
      return [...t.activeDays].some((d) => d > dayIndex(lastAd));
    }).length;
    return {
      placement,
      shown: shown.length,
      closed: closed.length,
      earned: closed.filter((a) => a.earned).length,
      failed: failed.length,
      failReasons: top(failReasons),
      medianWatchS: median(closed.map((a) => a.watch ?? 0)),
      maxWatchS: Math.max(0, ...closed.map((a) => a.watch ?? 0)),
      medianWaitMs: median(shown.map((a) => a.wait ?? 0)),
      viewers: viewers.size,
      viewersCameBack: cameBack,
    };
  });
  const sawAd = cohort.filter((t) => t.sawAd);
  const noAd = cohort.filter((t) => !t.sawAd);
  const returnedShare = (group: InstallTrack[]) => ({
    installs: group.length,
    returned: group.filter((t) => t.steps.has("returned")).length,
  });

  // Behavior by Search Ads keyword (organic / unknown as their own rows).
  const sourceGroups = new Map<string, { label: string; campaignId?: string; keywordId?: string; tracks: InstallTrack[] }>();
  for (const t of cohort) {
    const s = t.source;
    const key =
      s.kind === "ad" ? `ad:${s.campaignId ?? "?"}:${s.keywordId ?? "search_match"}` : s.kind;
    const label =
      s.kind === "ad"
        ? s.keywordId
          ? `키워드 ${s.keywordId}`
          : "검색 매치 (키워드 없음)"
        : s.kind === "organic"
          ? "광고 아님 (자연 유입)"
          : s.kind === "unknown"
            ? "확인 불가 (토큰 없음 등)"
            : "기록 없음 (이전 버전 · Android)";
    if (!sourceGroups.has(key)) {
      sourceGroups.set(key, { label, campaignId: s.campaignId, keywordId: s.keywordId, tracks: [] });
    }
    sourceGroups.get(key)!.tracks.push(t);
  }
  const bySource = [...sourceGroups.entries()]
    .map(([key, g]) => ({
      key,
      label: g.label,
      campaignId: g.campaignId ?? null,
      keywordId: g.keywordId ?? null,
      installs: g.tracks.length,
      ...Object.fromEntries(
        (["editor", "edited", "exported", "shared", "returned"] as const).map((k) => [
          k,
          g.tracks.filter((t) => t.steps.has(k)).length,
        ]),
      ),
    }))
    .sort((a, b) => b.installs - a.installs) as {
    key: string;
    label: string;
    campaignId: string | null;
    keywordId: string | null;
    installs: number;
    editor: number;
    edited: number;
    exported: number;
    shared: number;
    returned: number;
  }[];

  // Editor visits of cohort installs.
  const visits = editorExits.filter((v) => inCohort.has(v.install));
  const visitLast = new Map<string, number>();
  for (const v of visits) if (!v.exports) bump(visitLast, v.last ?? "(작업 없음)");

  const errorCounts = new Map<string, number>();
  for (const e of errors) if (inCohort.has(e.install)) bump(errorCounts, e.key);

  const screenDur = new Map<string, number[]>();
  for (const s of screenTime) {
    if (!inCohort.has(s.install)) continue;
    if (!screenDur.has(s.screen)) screenDur.set(s.screen, []);
    screenDur.get(s.screen)!.push(s.dur);
  }

  return {
    cohortSize: cohort.length,
    funnel,
    bySource,
    retention,
    cohorts,
    curve,
    churn: {
      days: opts.churnDays ?? 3,
      churned: churned.length,
      lastEvent: top(lastEvent),
      lastScreen: top(lastScreen),
      furthestStep: top(furthest),
      leftRightAfterAd,
    },
    sessions: {
      installsWithSessions: sessionsPerInstall.length,
      medianPerInstall: median(sessionsPerInstall),
      medianLengthS: median(lengths),
      measured: lengths.length,
    },
    ads: {
      placements: adReport,
      sawAd: returnedShare(sawAd),
      noAd: returnedShare(noAd),
    },
    editor: {
      visits: visits.length,
      medianDurS: median(visits.map((v) => v.dur)),
      noAction: visits.filter((v) => v.actions === 0).length,
      noExport: visits.filter((v) => v.exports === 0).length,
      lastActionWithoutExport: top(visitLast),
    },
    errors: top(errorCounts, 15),
    screens: [...screenDur.entries()]
      .map(([screen, durs]) => ({ screen, views: durs.length, medianS: median(durs) }))
      .sort((a, b) => b.views - a.views),
  };
}
