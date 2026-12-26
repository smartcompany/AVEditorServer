import type { EventRow } from "@/lib/retention";

/**
 * Which looks people try in a panel vs. keep in the videos they export.
 * Tries: one row per tap (`*_applied`, `*_changed`, `music_added`).
 * Kept: lists on `export_completed` (app 1.0.14+), one count per video.
 */

export type UsageRow = {
  id: string;
  premium: boolean;
  /** Taps in the panel and the devices that tapped. */
  taps: number;
  tappers: number;
  /** Exported videos holding it and the devices that exported them. */
  exports: number;
  exporters: number;
};

export type FeatureUsage = {
  transitions: UsageRow[];
  text: UsageRow[];
  ratio: UsageRow[];
  speed: UsageRow[];
  music: UsageRow[];
  effects: UsageRow[];
  looks: UsageRow[];
  /** Auto cut themes: chosen vs. the theme of the exported video. */
  autoCut: UsageRow[];
  /** Devices by what they last allowed (`allowed`, `quiet`, `denied`,
   * `undecided`); the app logs it when it changes. */
  notificationAccess: Record<string, number>;
  /** Exports that carry the lists (1.0.14+) out of all exports. */
  exportsWithLists: number;
  exportsTotal: number;
  /** Exported videos with stickers / any text. */
  withStickers: number;
  withText: number;
};

export const FEATURE_USAGE_EVENTS = [
  "transition_applied",
  "text_style_applied",
  "canvas_ratio_changed",
  "clip_speed_changed",
  "music_added",
  "effect_picked",
  "look_picked",
  "auto_cut_created",
  "auto_cut_theme",
  "export_completed",
  "notification_permission",
] as const;

type Kind = "transitions" | "text" | "ratio" | "speed" | "music" | "effects" | "looks" | "autoCut";

/** Tap event → the kind and the id it names. */
function tapOf(row: EventRow): { kind: Kind; id: string } | null {
  const p = row.props ?? {};
  const s = (v: unknown) => (v == null || v === "" ? null : String(v));
  switch (row.event) {
    case "transition_applied": {
      const id = s(p.id);
      return id ? { kind: "transitions", id } : null;
    }
    case "text_style_applied": {
      const id = s(p.id);
      return id ? { kind: "text", id } : null;
    }
    case "canvas_ratio_changed": {
      const id = s(p.ratio);
      return id ? { kind: "ratio", id } : null;
    }
    case "clip_speed_changed": {
      const n = Number(p.speed);
      return Number.isFinite(n) ? { kind: "speed", id: `${n.toFixed(1)}x` } : null;
    }
    case "effect_picked": {
      // No id: the effect was taken off.
      const id = s(p.id);
      return id ? { kind: "effects", id } : null;
    }
    case "look_picked": {
      const id = s(p.id);
      return id ? { kind: "looks", id } : null;
    }
    case "auto_cut_created":
    case "auto_cut_theme": {
      const id = s(p.theme);
      return id ? { kind: "autoCut", id } : null;
    }
    case "music_added": {
      // Catalog tracks carry source + id; local files only "local" (no names).
      const source = s(p.source);
      if (!source) return { kind: "music", id: "unknown" };
      const id = s(p.id);
      return { kind: "music", id: source === "local" || !id ? "local" : `${source}:${id}` };
    }
  }
  return null;
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];

export function buildFeatureUsage(rows: EventRow[]): FeatureUsage {
  type Acc = { premium: boolean; taps: number; tappers: Set<string>; exports: number; exporters: Set<string> };
  const acc: Record<Kind, Map<string, Acc>> = {
    transitions: new Map(),
    text: new Map(),
    ratio: new Map(),
    speed: new Map(),
    music: new Map(),
    effects: new Map(),
    looks: new Map(),
    autoCut: new Map(),
  };
  const get = (kind: Kind, id: string) => {
    let a = acc[kind].get(id);
    if (!a) {
      a = { premium: false, taps: 0, tappers: new Set(), exports: 0, exporters: new Set() };
      acc[kind].set(id, a);
    }
    return a;
  };

  let exportsWithLists = 0;
  let exportsTotal = 0;
  let withStickers = 0;
  let withText = 0;
  const access = new Map<string, { state: string; at: string }>();
  for (const row of rows) {
    if (row.event === "notification_permission") {
      const state = row.props?.state;
      const last = access.get(row.install_id);
      if (typeof state === "string" && (!last || row.created_at > last.at)) {
        access.set(row.install_id, { state, at: row.created_at });
      }
      continue;
    }
    if (row.event === "export_completed") {
      exportsTotal++;
      const p = row.props ?? {};
      if (!Array.isArray(p.transitions)) continue;
      exportsWithLists++;
      if (Number(p.stickers) > 0) withStickers++;
      if (Number(p.texts) > 0) withText++;
      const kept: [Kind, string[]][] = [
        ["transitions", strings(p.transitions)],
        ["text", strings(p.text_looks)],
        ["ratio", typeof p.ratio === "string" ? [p.ratio] : []],
        // App sends "2.0x"; normal speed is not listed.
        ["speed", strings(p.speeds)],
        ["music", strings(p.music)],
        ["effects", strings(p.effects)],
        ["looks", typeof p.look === "string" ? [p.look] : []],
        ["autoCut", typeof p.auto_cut === "string" ? [p.auto_cut] : []],
      ];
      for (const [kind, ids] of kept) {
        for (const id of ids) {
          const a = get(kind, id);
          a.exports++;
          a.exporters.add(row.install_id);
        }
      }
      continue;
    }
    const tap = tapOf(row);
    if (!tap) continue;
    const a = get(tap.kind, tap.id);
    a.taps++;
    a.tappers.add(row.install_id);
    if (row.props?.premium === true) a.premium = true;
  }

  const rowsOf = (kind: Kind): UsageRow[] =>
    [...acc[kind].entries()]
      .map(([id, a]) => ({
        id,
        premium: a.premium,
        taps: a.taps,
        tappers: a.tappers.size,
        exports: a.exports,
        exporters: a.exporters.size,
      }))
      // People, not taps: one device tapping 100 times must not top the list.
      .sort((x, y) => y.exporters - x.exporters || y.tappers - x.tappers || y.exports - x.exports)
      .slice(0, 20);

  const notificationAccess: Record<string, number> = {};
  for (const { state } of access.values()) {
    notificationAccess[state] = (notificationAccess[state] ?? 0) + 1;
  }

  return {
    notificationAccess,
    transitions: rowsOf("transitions"),
    text: rowsOf("text"),
    ratio: rowsOf("ratio"),
    speed: rowsOf("speed"),
    music: rowsOf("music"),
    effects: rowsOf("effects"),
    looks: rowsOf("looks"),
    autoCut: rowsOf("autoCut"),
    exportsWithLists,
    exportsTotal,
    withStickers,
    withText,
  };
}
