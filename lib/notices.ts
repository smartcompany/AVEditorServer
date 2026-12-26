import { randomUUID } from "node:crypto";

import { PUSH_LOCALES, type LocaleMap } from "@/lib/push-campaigns";
import { readStoredJson, writeStoredJson } from "@/lib/stored-json";

/** A message to all users, written on the dashboard and shown in the app. */
export type Notice = {
  id: string;
  titles: LocaleMap;
  bodies: LocaleMap;
  /** When it went out; null = a draft only the dashboard sees. */
  publishedAt: string | null;
  updatedAt: string;
  /** When a push went out for it. */
  pushedAt: string | null;
};

const OBJECT_KEY = "notices/notices.json";
const TITLE_MAX = 100;
const BODY_MAX = 4000;

/** Newest first; drafts on top. Throws when storage cannot be read. */
export async function getNotices(): Promise<Notice[]> {
  const saved = await readStoredJson(OBJECT_KEY);
  if (saved === null) return [];
  const { items } = saved as { items?: Notice[] };
  if (!Array.isArray(items)) throw new Error("Notices file is damaged");
  return sortNotices(items);
}

export function sortNotices(items: Notice[]): Notice[] {
  const time = (n: Notice) => (n.publishedAt ? Date.parse(n.publishedAt) : Infinity);
  return [...items].sort((a, b) =>
    time(a) === time(b) ? Date.parse(b.updatedAt) - Date.parse(a.updatedAt) : time(b) - time(a),
  );
}

function readTexts(raw: unknown, max: number): LocaleMap {
  const source = (raw ?? {}) as Record<string, unknown>;
  const text = (locale: string) => {
    const value = source[locale];
    if (value !== undefined && typeof value !== "string") throw new Error("글이 잘못됐어요.");
    const trimmed = (value ?? "").trim();
    if (trimmed.length > max) throw new Error(`글이 너무 길어요. ${max}자까지 쓸 수 있어요.`);
    return trimmed;
  };
  return { en: text("en"), ko: text("ko"), ja: text("ja"), zh: text("zh") };
}

/** [before] with what the dashboard sent; throws what is wrong with it. */
export function applyNoticeInput(before: Notice | null, input: unknown, now: Date): Notice {
  if (!input || typeof input !== "object") throw new Error("공지 내용이 필요해요.");
  const { titles: rawTitles, bodies: rawBodies, published } = input as Record<string, unknown>;
  const titles = readTexts(rawTitles, TITLE_MAX);
  const bodies = readTexts(rawBodies, BODY_MAX);
  if (published === true) {
    const missing = PUSH_LOCALES.filter((l) => !titles[l] || !bodies[l]);
    if (missing.length > 0) {
      throw new Error(
        `${missing.map((l) => l.toUpperCase()).join(", ")} 제목과 본문을 채워 주세요. 「로컬라이징」으로 한 번에 채울 수 있어요.`,
      );
    }
  }
  const at = now.toISOString();
  return {
    id: before?.id ?? randomUUID(),
    titles,
    bodies,
    // Correcting a typo must not make it new again.
    publishedAt: published === true ? (before?.publishedAt ?? at) : null,
    updatedAt: at,
    pushedAt: before?.pushedAt ?? null,
  };
}

/** Creates (no [id]) or changes a notice. */
export async function saveNotice(id: string | null, input: unknown): Promise<Notice> {
  const items = await getNotices();
  const before = id ? items.find((n) => n.id === id) : undefined;
  if (id && !before) throw new Error("이미 지워진 공지예요. 새로고침해 주세요.");
  const next = applyNoticeInput(before ?? null, input, new Date());
  await write([next, ...items.filter((n) => n.id !== next.id)]);
  return next;
}

export async function deleteNotice(id: string): Promise<void> {
  await write((await getNotices()).filter((n) => n.id !== id));
}

export async function markNoticePushed(id: string): Promise<void> {
  const at = new Date().toISOString();
  await write((await getNotices()).map((n) => (n.id === id ? { ...n, pushedAt: at } : n)));
}

/** A push may hold 4 KB; the app has the whole text. */
const PUSH_BODY_MAX = 160;

export function pushBodies(bodies: LocaleMap): LocaleMap {
  const short = (text: string) => {
    const line = text.replace(/\s+/g, " ").trim();
    const chars = [...line];
    return chars.length <= PUSH_BODY_MAX ? line : `${chars.slice(0, PUSH_BODY_MAX - 1).join("")}…`;
  };
  return {
    en: short(bodies.en),
    ko: short(bodies.ko),
    ja: short(bodies.ja),
    zh: short(bodies.zh),
  };
}

const write = (items: Notice[]) => writeStoredJson(OBJECT_KEY, { items });
