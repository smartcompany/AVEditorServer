"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { Notice } from "@/lib/notices";
import { LocaleTabs, emptyLocale, fillOtherLocales, type Locale } from "./locales";
import { ui } from "./ui";

type Draft = Pick<Notice, "titles" | "bodies"> & { id: string | null };

const newDraft = (): Draft => ({ id: null, titles: emptyLocale(), bodies: emptyLocale() });

const when = (iso: string) => new Date(iso).toLocaleString("ko-KR");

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
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [locale, setLocale] = useState<Locale>("ko");
  const [withPush, setWithPush] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const editing = notices?.find((n) => n.id === draft.id) ?? null;
  const live = Boolean(editing?.publishedAt);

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

  const edit = (next: Draft) => {
    setDraft(next);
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
      setDraft({ id: item.id, titles: item.titles, bodies: item.bodies });
      await load();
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
    if (!window.confirm(`"${notice.titles.ko || notice.titles.en || "제목 없음"}" 공지를 지울까요?`)) return;
    void run(async () => {
      await call(`/api/notices/admin?id=${encodeURIComponent(notice.id)}`, "DELETE");
      if (draft.id === notice.id) setDraft(newDraft());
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
          <button type="button" style={ui.btnGhost} disabled={busy} onClick={() => edit(newDraft())}>
            새 공지 쓰기
          </button>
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
        </div>
      </div>

      {status && <div style={ui.status}>{status}</div>}

      <LocaleTabs value={locale} onChange={setLocale} />
      <label style={styles.label}>
        제목 ({locale.toUpperCase()})
        <input
          style={{ ...ui.input, marginTop: 6 }}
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
          style={{ ...ui.input, marginTop: 6, minHeight: 140, resize: "vertical" }}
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

      <h3 style={ui.h3}>공지 목록</h3>
      {notices === null ? (
        <p style={ui.muted}>{busy ? "불러오는 중…" : "불러오지 못했습니다."}</p>
      ) : notices.length === 0 ? (
        <p style={ui.muted}>아직 공지가 없습니다.</p>
      ) : (
        notices.map((n) => (
          <div
            key={n.id}
            style={{ ...styles.row, borderColor: n.id === draft.id ? "#ff6b6b" : "#2a3142" }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong>{n.titles.ko || n.titles.en || "제목 없음"}</strong>
              <div style={ui.muted}>
                {n.publishedAt ? `공개 중 · ${when(n.publishedAt)}` : "임시 저장"}
                {n.pushedAt ? " · 푸시 보냄" : ""}
              </div>
            </div>
            <button
              type="button"
              style={ui.btnGhost}
              disabled={busy}
              onClick={() => edit({ id: n.id, titles: n.titles, bodies: n.bodies })}
            >
              고치기
            </button>
            <button type="button" style={ui.btnDanger} disabled={busy} onClick={() => remove(n)}>
              지우기
            </button>
          </div>
        ))
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  label: { display: "block", fontSize: 12, color: "#8b93a7", margin: "10px 0 6px" },
  row: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    border: "1px solid",
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
};
