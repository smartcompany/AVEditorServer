"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { Notice } from "@/lib/notices";
import { LocaleTabs, emptyLocale, fillOtherLocales, type Locale } from "./locales";
import { ui } from "./ui";

type Draft = Pick<Notice, "titles" | "bodies"> & { id: string | null };

const newDraft = (): Draft => ({ id: null, titles: emptyLocale(), bodies: emptyLocale() });

const draftOf = ({ id, titles, bodies }: Notice): Draft => ({ id, titles, bodies });

/** The list, one notice to read (`draft` holds it), or the form. */
type View = "list" | "read" | "write";

const when = (iso: string) => new Date(iso).toLocaleString("ko-KR");

const titleOf = (n: Pick<Notice, "titles">) => n.titles.ko || n.titles.en || "제목 없음";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || json.error || `HTTP ${res.status}`);
  return json;
}

/** Notices shown behind the bell on the app's home screen. */
export default function NoticesTab() {
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [view, setView] = useState<View>("list");
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [locale, setLocale] = useState<Locale>("ko");
  const [withPush, setWithPush] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const editing = notices?.find((n) => n.id === draft.id) ?? null;
  const live = Boolean(editing?.publishedAt);
  const saved = editing ? draftOf(editing) : newDraft();
  const unsaved =
    view === "write" &&
    (["titles", "bodies"] as const).some((part) =>
      (["ko", "en", "ja", "zh"] as const).some((l) => draft[part][l] !== saved[part][l]),
    );

  const load = useCallback(async () => {
    setNotices(((await call("/api/notices/admin", "GET")) as { items: Notice[] }).items);
  }, []);

  /** Runs one thing at a time and says how it went. */
  const run = useCallback(async (work: () => Promise<string | null>) => {
    setBusy(true);
    setStatus(null);
    try {
      setStatus(await work());
    } catch (e) {
      setStatus(`실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void run(async () => {
      await load();
      return null;
    });
  }, [load, run]);

  const go = (next: View, notice: Draft) => {
    if (unsaved && !window.confirm("저장하지 않은 글이 있습니다. 버리고 나갈까요?")) return;
    setDraft(notice);
    setView(next);
    setLocale("ko");
    setWithPush(false);
    setStatus(null);
  };

  const push = async (id: string) => {
    const sent = (await call("/api/notices/push", "POST", { id })) as {
      success: number;
      failure: number;
    };
    return `푸시 성공 ${sent.success} / 실패 ${sent.failure}`;
  };

  const save = (published: boolean) =>
    run(async () => {
      const query = draft.id ? `?id=${encodeURIComponent(draft.id)}` : "";
      const { item } = (await call(`/api/notices/admin${query}`, "PUT", {
        titles: draft.titles,
        bodies: draft.bodies,
        published,
      })) as { item: Notice };
      // Saved from here on: a failed push must not add it a second time.
      setDraft(draftOf(item));
      await load();
      setView("read");
      if (!published) return live ? "앱에서 내렸습니다." : "임시 저장했습니다.";
      if (!withPush || item.pushedAt) return "앱에 공개했습니다.";
      try {
        const sent = await push(item.id);
        setWithPush(false);
        return `앱에 공개했습니다. ${sent}`;
      } catch (e) {
        return `앱에는 공개했지만 푸시는 못 보냈습니다: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        await load();
      }
    });

  const publish = () => {
    if (withPush && !window.confirm("공지를 공개하고 사용자에게 푸시를 보낼까요? 푸시는 되돌릴 수 없습니다.")) return;
    void save(true);
  };

  const remove = (notice: Notice) => {
    if (!window.confirm(`"${titleOf(notice)}" 공지를 지울까요?`)) return;
    void run(async () => {
      await call(`/api/notices/admin?id=${encodeURIComponent(notice.id)}`, "DELETE");
      setView("list");
      setDraft(newDraft());
      await load();
      return "지웠습니다.";
    });
  };

  return (
    <div>
      <div style={ui.tabHeader}>
        <div>
          <h2 style={ui.h1}>공지</h2>
          <p style={ui.sub}>
            앱 첫 화면의 종 버튼에 그대로 보입니다. 새 공지를 공개하면 버튼에 빨간 점이 붙습니다.
          </p>
        </div>
        <div style={ui.actions}>
          {view !== "list" && (
            <button
              type="button"
              style={ui.btnGhost}
              disabled={busy}
              onClick={() => go("list", newDraft())}
            >
              ← 목록
            </button>
          )}
          {view === "list" && (
            <button
              type="button"
              style={ui.btnPrimary}
              disabled={busy}
              onClick={() => go("write", newDraft())}
            >
              글쓰기
            </button>
          )}
          {view === "write" && (
            <button
              type="button"
              style={ui.btnGhost}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const next = await fillOtherLocales(locale, draft.titles, draft.bodies);
                  setDraft((d) => ({ ...d, ...next }));
                  return "다른 언어로 번역했습니다. 저장 전에 확인해 주세요.";
                })
              }
            >
              로컬라이징
            </button>
          )}
          {view === "read" && editing && (
            <>
              <button
                type="button"
                style={ui.btnPrimary}
                disabled={busy}
                onClick={() => go("write", draftOf(editing))}
              >
                고치기
              </button>
              <button
                type="button"
                style={ui.btnDanger}
                disabled={busy}
                onClick={() => remove(editing)}
              >
                지우기
              </button>
            </>
          )}
        </div>
      </div>

      {status && <div style={ui.status}>{status}</div>}

      {view === "list" && (
        <NoticeBoard notices={notices} busy={busy} onOpen={(n) => go("read", draftOf(n))} />
      )}

      {view === "read" && editing && (
        <>
          <LocaleTabs value={locale} onChange={setLocale} />
          <article style={styles.article}>
            <h3 style={styles.title}>{editing.titles[locale] || "제목 없음"}</h3>
            <div style={styles.meta}>
              {editing.publishedAt ? `공개 중 · ${when(editing.publishedAt)}` : "임시 저장"}
              {editing.pushedAt ? ` · 푸시 보냄 ${when(editing.pushedAt)}` : ""}
            </div>
            <div style={styles.body}>{editing.bodies[locale] || "본문 없음"}</div>
          </article>
        </>
      )}

      {view === "write" && (
        <>
          <LocaleTabs value={locale} onChange={setLocale} />
          <label style={styles.label}>
            제목 ({locale.toUpperCase()})
            <input
              style={styles.field}
              value={draft.titles[locale]}
              onChange={(e) =>
                setDraft((d) => ({ ...d, titles: { ...d.titles, [locale]: e.target.value } }))
              }
              placeholder="예: 구독이 풀려 보이던 문제를 고쳤어요"
            />
          </label>
          <label style={styles.label}>
            본문 ({locale.toUpperCase()}) — 푸시에는 앞부분만 나가니 중요한 내용을 먼저 써 주세요
            <textarea
              style={{ ...styles.field, minHeight: 260, lineHeight: 1.6, resize: "vertical" }}
              value={draft.bodies[locale]}
              onChange={(e) =>
                setDraft((d) => ({ ...d, bodies: { ...d.bodies, [locale]: e.target.value } }))
              }
              placeholder="예: 앱을 업데이트하면 구독이 다시 보여요. 불편을 드려 죄송해요."
            />
          </label>

          <div style={{ ...ui.actions, marginTop: 12 }}>
            <button type="button" style={ui.btnPrimary} disabled={busy} onClick={publish}>
              {busy ? "처리 중…" : live ? "고친 내용 저장" : "앱에 공개"}
            </button>
            <button type="button" style={ui.btnGhost} disabled={busy} onClick={() => void save(false)}>
              {live ? "앱에서 내리기" : "임시 저장"}
            </button>
            {editing?.pushedAt ? (
              <span style={ui.muted}>푸시 보냄 · {when(editing.pushedAt)}</span>
            ) : (
              <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={withPush}
                  onChange={(e) => setWithPush(e.target.checked)}
                />
                푸시도 보내기 (공지 알림을 켠 사용자)
              </label>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function NoticeBoard({
  notices,
  busy,
  onOpen,
}: {
  notices: Notice[] | null;
  busy: boolean;
  onOpen: (notice: Notice) => void;
}) {
  if (notices === null) {
    return <p style={ui.muted}>{busy ? "불러오는 중…" : "불러오지 못했습니다."}</p>;
  }
  if (notices.length === 0) return <p style={ui.muted}>아직 공지가 없습니다.</p>;
  return (
    <table style={styles.table}>
      <thead>
        <tr>
          <th style={{ ...styles.th, textAlign: "left" }}>제목</th>
          <th style={{ ...styles.th, width: 90 }}>상태</th>
          <th style={{ ...styles.th, width: 70 }}>푸시</th>
          <th style={{ ...styles.th, width: 120 }}>날짜</th>
        </tr>
      </thead>
      <tbody>
        {notices.map((n) => (
          <tr key={n.id}>
            <td style={{ ...styles.td, textAlign: "left" }}>
              <button
                type="button"
                style={styles.open}
                disabled={busy}
                onClick={() => onOpen(n)}
              >
                {titleOf(n)}
              </button>
            </td>
            <td style={{ ...styles.td, color: n.publishedAt ? "#7ddf9a" : "#8b93a7" }}>
              {n.publishedAt ? "공개 중" : "임시 저장"}
            </td>
            <td style={styles.td}>{n.pushedAt ? "보냄" : "-"}</td>
            <td style={styles.td}>
              {new Date(n.publishedAt ?? n.updatedAt).toLocaleDateString("ko-KR")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const styles: Record<string, CSSProperties> = {
  label: { display: "block", fontSize: 12, color: "#8b93a7", margin: "10px 0 6px" },
  field: {
    ...ui.input,
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    marginTop: 6,
    fontFamily: "inherit",
    fontSize: 14,
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14 },
  th: {
    padding: "10px 12px",
    fontSize: 12,
    fontWeight: 600,
    color: "#8b93a7",
    borderBottom: "1px solid #2a3142",
  },
  td: {
    padding: "12px",
    fontSize: 13,
    color: "#b7bfcf",
    textAlign: "center",
    whiteSpace: "nowrap",
    borderBottom: "1px solid #1e2431",
  },
  open: {
    display: "block",
    width: "100%",
    padding: 0,
    border: "none",
    background: "none",
    color: "#f4f6fb",
    font: "inherit",
    fontSize: 14,
    fontWeight: 600,
    textAlign: "left",
    whiteSpace: "normal",
    cursor: "pointer",
  },
  article: { border: "1px solid #2a3142", borderRadius: 12, padding: 20 },
  title: { fontSize: 18, margin: 0 },
  meta: {
    color: "#8b93a7",
    fontSize: 12,
    margin: "8px 0 16px",
    paddingBottom: 16,
    borderBottom: "1px solid #2a3142",
  },
  body: { fontSize: 14, lineHeight: 1.7, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
};
