/**
 * Per-call AI usage log for the dashboard. Each paid AI call writes one
 * server-side event row (never accepted from the app) whose props carry the
 * action, model, tokens, estimated cost and how the user paid.
 *
 * To log a new AI action: add it to AI_ACTIONS and write its rows with
 * `props.action = <id>` under one of AI_USAGE_EVENTS (or a new event name
 * added there).
 */
import { ALL_IN_ONE_API_EVENT, ALL_IN_ONE_FEATURE_ID } from "@/lib/all-in-one-ai";
import { AUTO_CUT_AI_API_EVENT, AUTO_CUT_AI_FEATURE_ID } from "@/lib/auto-cut-ai";
import { CAPTIONS_API_EVENT } from "@/lib/captions";
import { NARRATION_API_EVENT, NARRATION_FEATURE_ID } from "@/lib/narration";
import { SCENE_API_EVENT, SCENE_FEATURE_ID } from "@/lib/scene-captions";

export type AiAction = { id: string; label: string };

/** Every AI action the dashboard knows, in display order. */
export const AI_ACTIONS: AiAction[] = [
  { id: "auto_captions", label: "AI 오디오 자막" },
  { id: SCENE_FEATURE_ID, label: "AI 장면 자막" },
  { id: AUTO_CUT_AI_FEATURE_ID, label: "AI 자동 컷" },
  { id: ALL_IN_ONE_FEATURE_ID, label: "AI 올인원" },
  { id: NARRATION_FEATURE_ID, label: "AI 나레이션" },
];

/** Event names that hold AI usage rows. */
export const AI_USAGE_EVENTS = [
  CAPTIONS_API_EVENT,
  SCENE_API_EVENT,
  AUTO_CUT_AI_API_EVENT,
  ALL_IN_ONE_API_EVENT,
  NARRATION_API_EVENT,
];

/** Rows written before `props.action` existed: action by event name. */
const LEGACY_ACTION_BY_EVENT: Record<string, string> = {
  [CAPTIONS_API_EVENT]: "auto_captions",
};

export type AiUsageEventRow = {
  created_at: string;
  install_id: string;
  platform: string | null;
  app_version: string | null;
  event: string;
  props: Record<string, unknown> | null;
};

/** How the user paid for the call (`free`: the feature costs nothing;
 * `run`: a later call of a run paid on its first call, e.g. narration). */
export type AiPaidWith = "ad" | "credits" | "pass" | "free" | "run";

export type AiUsageCall = {
  at: string;
  installId: string;
  platform: string | null;
  appVersion: string | null;
  action: string;
  model: string | null;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  paid: AiPaidWith;
  credits: number;
  refundedCredits: number;
  /** Result size (captions: number of cues). */
  results: number;
  language: string | null;
  /** Scene captions sent with the video's sound. */
  sound: boolean;
  debug: boolean;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function toAiUsageCall(row: AiUsageEventRow): AiUsageCall {
  const p = row.props ?? {};
  const paid: AiPaidWith =
    p.paid === "credits" ||
    p.paid === "pass" ||
    p.paid === "free" ||
    p.paid === "run"
      ? p.paid
      : "ad";
  return {
    at: row.created_at,
    installId: row.install_id,
    platform: row.platform,
    appVersion: row.app_version,
    action: str(p.action) ?? LEGACY_ACTION_BY_EVENT[row.event] ?? row.event,
    model: str(p.model),
    seconds: num(p.seconds),
    inputTokens: num(p.input_tokens),
    outputTokens: num(p.output_tokens),
    costUsd: num(p.cost_usd),
    paid,
    credits: num(p.credits),
    refundedCredits: num(p.refunded_credits),
    results: num(p.cues),
    language: str(p.language),
    sound: p.sound === true,
    debug: p.debug === true,
  };
}

export type AiUsageUser = {
  installId: string;
  platform: string | null;
  appVersion: string | null;
  calls: number;
  costUsd: number;
  seconds: number;
  credits: number;
  byAction: Record<string, { calls: number; costUsd: number; credits: number }>;
  byPaid: Record<AiPaidWith, number>;
  debug: boolean;
  first: string;
  last: string;
};

/** Per user (install id): totals, per action and per payment. */
export function summarizeByUser(calls: AiUsageCall[]): AiUsageUser[] {
  const users = new Map<string, AiUsageUser>();
  for (const c of calls) {
    let u = users.get(c.installId);
    if (!u) {
      u = {
        installId: c.installId,
        platform: c.platform,
        appVersion: c.appVersion,
        calls: 0,
        costUsd: 0,
        seconds: 0,
        credits: 0,
        byAction: {},
        byPaid: { ad: 0, credits: 0, pass: 0, free: 0, run: 0 },
        debug: false,
        first: c.at,
        last: c.at,
      };
      users.set(c.installId, u);
    }
    u.calls += 1;
    u.costUsd += c.costUsd;
    u.seconds += c.seconds;
    u.credits += c.credits;
    u.byPaid[c.paid] += 1;
    u.debug ||= c.debug;
    const a = (u.byAction[c.action] ??= { calls: 0, costUsd: 0, credits: 0 });
    a.calls += 1;
    a.costUsd += c.costUsd;
    a.credits += c.credits;
    if (c.at < u.first) u.first = c.at;
    if (c.at > u.last) {
      u.last = c.at;
      u.platform = c.platform;
      u.appVersion = c.appVersion;
    }
  }
  return [...users.values()].sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls);
}
