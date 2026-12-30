import type { EventRow } from "@/lib/retention";

/**
 * Home "미디어 자르기": who opened it, saved something and came back. The
 * editor funnel shows these people as gone after picking a video, so they
 * are counted here on their own. Every device in range counts, not only new
 * installs: people who already had the app use it too.
 */

export const VIDEO_CUT_STEPS = [
  { key: "opened", label: "버튼 누름" },
  { key: "picked", label: "영상 고름" },
  { key: "saved", label: "저장함" },
  { key: "returned", label: "저장한 뒤 다른 날 다시 옴" },
] as const;

/** What was saved; the first three are the app's modes. */
export const VIDEO_CUT_KINDS = [
  { key: "keep", label: "남기기" },
  { key: "remove", label: "빼기" },
  { key: "split", label: "나누기" },
  { key: "sound", label: "음악 추출" },
] as const;

type StepKey = (typeof VIDEO_CUT_STEPS)[number]["key"];
type KindKey = (typeof VIDEO_CUT_KINDS)[number]["key"];

export type VideoCutUsage = {
  /** Devices per step; `fresh` = first run inside the range. */
  steps: Record<"all" | "ios" | "android" | "fresh", Record<StepKey, number>>;
  /** Devices that saved each kind; one device can be in several. */
  kinds: Record<KindKey, number>;
  /** Openers that were also in the editor. */
  alsoEditor: number;
  /** Picked a video and never saved. */
  leftUnsaved: number;
};

type Device = {
  platform: string | null;
  installer: unknown;
  fresh: boolean;
  steps: Set<StepKey>;
  kinds: Set<KindKey>;
  editor: boolean;
  firstSavedDay: number | null;
};

const dayIndex = (iso: string) => Math.floor(Date.parse(iso) / 86_400_000);

/** [rows] oldest first. */
export function buildVideoCutUsage(rows: EventRow[], opts: { storeOnly?: boolean } = {}): VideoCutUsage {
  const devices = new Map<string, Device>();
  for (const row of rows) {
    const p = row.props ?? {};
    let d = devices.get(row.install_id);
    if (!d) {
      d = {
        platform: row.platform,
        installer: null,
        fresh: false,
        steps: new Set(),
        kinds: new Set(),
        editor: false,
        firstSavedDay: null,
      };
      devices.set(row.install_id, d);
    }
    if (d.firstSavedDay != null && dayIndex(row.created_at) > d.firstSavedDay) d.steps.add("returned");
    switch (row.event) {
      case "first_open":
        d.fresh = true;
        d.installer = p.installer;
        break;
      case "app_open":
        d.installer = p.installer;
        break;
      case "editor_open":
      case "editor_loaded":
        d.editor = true;
        break;
      // Since the page opens before a video is picked.
      case "screen_view":
        if (p.screen === "video_cut") d.steps.add("opened");
        break;
      case "media_pick_open":
        if (p.source === "cut") d.steps.add("opened");
        break;
      case "media_pick_done":
        if (p.source === "cut") d.steps.add("opened").add("picked");
        break;
      case "video_cut_saved":
      case "video_cut_cancelled":
      case "video_cut_failed": {
        d.steps.add("opened").add("picked");
        // Stopped halfway through a split: the first files are saved.
        if (row.event !== "video_cut_saved" && !(Number(p.saved) > 0)) break;
        d.steps.add("saved");
        d.firstSavedDay ??= dayIndex(row.created_at);
        const kind = VIDEO_CUT_KINDS.find((k) => k.key === (p.kind === "sound" ? "sound" : p.mode));
        if (kind) d.kinds.add(kind.key);
        break;
      }
    }
  }

  const users = [...devices.values()].filter(
    (d) =>
      d.steps.has("opened") && (!opts.storeOnly || d.installer === "app_store" || d.installer === "play"),
  );
  const stepsOf = (group: Device[]) =>
    Object.fromEntries(
      VIDEO_CUT_STEPS.map((s) => [s.key, group.filter((d) => d.steps.has(s.key)).length]),
    ) as Record<StepKey, number>;

  return {
    steps: {
      all: stepsOf(users),
      ios: stepsOf(users.filter((d) => d.platform === "ios")),
      android: stepsOf(users.filter((d) => d.platform === "android")),
      fresh: stepsOf(users.filter((d) => d.fresh)),
    },
    kinds: Object.fromEntries(
      VIDEO_CUT_KINDS.map((k) => [k.key, users.filter((d) => d.kinds.has(k.key)).length]),
    ) as Record<KindKey, number>,
    alsoEditor: users.filter((d) => d.editor).length,
    leftUnsaved: users.filter((d) => d.steps.has("picked") && !d.steps.has("saved")).length,
  };
}
