"use client";

import { useCallback, useEffect, useState } from "react";
import { ui } from "./ui";

type Count = { key: string; count: number };
type Ret = { eligible: number; returned: number };
type Report = {
  days: number;
  storeOnly: boolean;
  truncated: boolean;
  rows: number;
  steps: { key: string; label: string }[];
  cohortSize: number;
  funnel: Record<"all" | "ios" | "android", Record<string, number>>;
  bySource: {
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
  retention: Record<"all" | "ios" | "android", Record<"d1" | "d3" | "d7", Ret>>;
  cohorts: { day: string; installs: number; d1: number | null; d3: number | null; d7: number | null }[];
  churn: {
    days: number;
    churned: number;
    lastEvent: Count[];
    lastScreen: Count[];
    furthestStep: Count[];
    leftRightAfterAd: number;
  };
  sessions: { installsWithSessions: number; medianPerInstall: number; medianLengthS: number; measured: number };
  ads: {
    placements: {
      placement: string;
      shown: number;
      closed: number;
      earned: number;
      failed: number;
      failReasons: Count[];
      medianWatchS: number;
      maxWatchS: number;
      medianWaitMs: number;
      viewers: number;
      viewersCameBack: number;
    }[];
    sawAd: { installs: number; returned: number };
    noAd: { installs: number; returned: number };
  };
  editor: {
    visits: number;
    medianDurS: number;
    noAction: number;
    noExport: number;
    lastActionWithoutExport: Count[];
  };
  errors: Count[];
  screens: { screen: string; views: number; medianS: number }[];
};

const PLACEMENT_LABELS: Record<string, string> = {
  auto_captions: "자동 자막",
  export_premium: "프리미엄 내보내기",
};

function pct(part: number, whole: number): string {
  if (!whole) return "–";
  return `${Math.round((part / whole) * 100)}%`;
}

function ret(r: Ret | undefined): string {
  if (!r || !r.eligible) return "–";
  return `${pct(r.returned, r.eligible)} (${r.returned}/${r.eligible})`;
}

function CountTable({ title, rows, empty }: { title: string; rows: Count[]; empty?: string }) {
  return (
    <div style={{ ...ui.panel, flex: 1, minWidth: 260 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>{title}</h3>
      {rows.length === 0 ? (
        <p style={ui.muted}>{empty ?? "아직 데이터가 없습니다"}</p>
      ) : (
        <table style={ui.table}>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td style={ui.td}>{r.key}</td>
                <td style={{ ...ui.td, textAlign: "right", width: 60 }}>{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Funnel by OS, D1/3/7 retention, drop-off, ads vs return (사용자 흐름 tab). */
export default function RetentionPanel({ days, from }: { days: number; from: string }) {
  const [storeOnly, setStoreOnly] = useState(false);
  const [churnDays, setChurnDays] = useState(3);
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        days: String(Math.min(days, 90)),
        churn: String(churnDays),
      });
      if (storeOnly) qs.set("store", "1");
      const res = await fetch(`/api/analytics/retention?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(`${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      setData(json as Report);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [days, from, storeOnly, churnDays]);

  useEffect(() => {
    void load();
  }, [load]);

  // The server starts the export at the saved 기준일 when there is one.
  const exportHref = `/api/analytics/export?days=${Math.min(days, 180)}`;

  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ ...ui.tabHeader, marginBottom: 12 }}>
        <div>
          <h2 style={{ ...ui.h3, margin: 0, fontSize: 18 }}>리텐션 · 이탈</h2>
          <p style={ui.sub}>
            {from ? `기준일 ${from} 이후` : `최근 ${Math.min(days, 90)}일 안에`} 처음 실행한 기기 기준
            {data ? ` · ${data.cohortSize}대 · 이벤트 ${data.rows.toLocaleString()}건` : ""}
            {data?.truncated ? " · 일부만 집계됨" : ""}
          </p>
        </div>
        <div style={ui.actions}>
          <label style={{ ...ui.checkRow, marginBottom: 0 }}>
            <input type="checkbox" checked={storeOnly} onChange={(e) => setStoreOnly(e.target.checked)} />
            스토어 설치만
          </label>
          <select value={churnDays} onChange={(e) => setChurnDays(Number(e.target.value))} style={ui.input}>
            {[2, 3, 7].map((d) => (
              <option key={d} value={d}>
                {d}일 미접속 = 이탈
              </option>
            ))}
          </select>
          <a href={exportHref} style={{ ...ui.btnGhost, textDecoration: "none" }} download>
            분석용 원본 내려받기
          </a>
          <button type="button" onClick={() => void load()} style={ui.btnGhost}>
            {loading ? "불러오는 중…" : "새로고침"}
          </button>
        </div>
      </div>

      {error ? <p style={ui.muted}>불러오기 실패: {error}</p> : null}
      {!data ? (
        !error ? <p style={ui.muted}>불러오는 중…</p> : null
      ) : (
        <>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>단계별 도달 (기기 수 · 첫 실행 대비)</h3>
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>단계</th>
                  <th style={{ ...ui.th, textAlign: "right" }}>전체</th>
                  <th style={{ ...ui.th, textAlign: "right" }}>iOS</th>
                  <th style={{ ...ui.th, textAlign: "right" }}>Android</th>
                </tr>
              </thead>
              <tbody>
                {data.steps.map((s) => (
                  <tr key={s.key}>
                    <td style={ui.td}>{s.label}</td>
                    {(["all", "ios", "android"] as const).map((p) => (
                      <td key={p} style={{ ...ui.td, textAlign: "right" }}>
                        {data.funnel[p][s.key] ?? 0}{" "}
                        <span style={ui.muted}>{pct(data.funnel[p][s.key] ?? 0, data.funnel[p].installed ?? 0)}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>유입 경로별 (Apple Search Ads 키워드)</h3>
            <p style={ui.muted}>
              키워드 번호는 Search Ads 관리 화면의 키워드 ID와 같습니다. iOS 1.0.6부터 기록됩니다.
            </p>
            {data.bySource.length === 0 ? (
              <p style={ui.muted}>아직 데이터가 없습니다</p>
            ) : (
              <table style={ui.table}>
                <thead>
                  <tr>
                    <th style={ui.th}>경로</th>
                    <th style={ui.th}>캠페인</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>설치</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>편집 진입</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>편집 작업</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>내보내기</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>공유</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>재방문</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bySource.map((g) => (
                    <tr key={g.key}>
                      <td style={ui.td}>{g.label}</td>
                      <td style={ui.td}>{g.campaignId ?? "–"}</td>
                      <td style={{ ...ui.td, textAlign: "right" }}>{g.installs}</td>
                      {([g.editor, g.edited, g.exported, g.shared, g.returned] as number[]).map((v, i) => (
                        <td key={i} style={{ ...ui.td, textAlign: "right" }}>
                          {v} <span style={ui.muted}>{pct(v, g.installs)}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>재방문 (N일째 다시 실행)</h3>
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}></th>
                  <th style={{ ...ui.th, textAlign: "right" }}>1일째</th>
                  <th style={{ ...ui.th, textAlign: "right" }}>3일째</th>
                  <th style={{ ...ui.th, textAlign: "right" }}>7일째</th>
                </tr>
              </thead>
              <tbody>
                {(["all", "ios", "android"] as const).map((p) => (
                  <tr key={p}>
                    <td style={ui.td}>{p === "all" ? "전체" : p === "ios" ? "iOS" : "Android"}</td>
                    <td style={{ ...ui.td, textAlign: "right" }}>{ret(data.retention[p].d1)}</td>
                    <td style={{ ...ui.td, textAlign: "right" }}>{ret(data.retention[p].d3)}</td>
                    <td style={{ ...ui.td, textAlign: "right" }}>{ret(data.retention[p].d7)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={ui.muted}>
              세션: 기기당 중간값 {data.sessions.medianPerInstall}회 · 한 번 사용 시간 중간값{" "}
              {Math.round(data.sessions.medianLengthS)}초 ({data.sessions.measured}세션 측정)
            </p>
            {data.cohorts.length > 0 ? (
              <table style={{ ...ui.table, marginTop: 8 }}>
                <thead>
                  <tr>
                    <th style={ui.th}>설치일 (UTC)</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>설치</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>1일째</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>3일째</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>7일째</th>
                  </tr>
                </thead>
                <tbody>
                  {data.cohorts.map((c) => (
                    <tr key={c.day}>
                      <td style={ui.td}>{c.day}</td>
                      <td style={{ ...ui.td, textAlign: "right" }}>{c.installs}</td>
                      {([c.d1, c.d3, c.d7] as (number | null)[]).map((v, i) => (
                        <td key={i} style={{ ...ui.td, textAlign: "right" }}>
                          {v == null ? "–" : `${v} (${pct(v, c.installs)})`}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>

          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>
              이탈 ({data.churn.days}일 이상 미접속) · {data.churn.churned}대
            </h3>
            <p style={ui.muted}>
              마지막 행동이 광고 시청 직후(5분 이내)였던 이탈: {data.churn.leftRightAfterAd}대
            </p>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <CountTable title="이탈자가 도달한 마지막 단계" rows={data.churn.furthestStep} />
            <CountTable title="이탈자의 마지막 행동" rows={data.churn.lastEvent} />
            <CountTable title="이탈자의 마지막 화면" rows={data.churn.lastScreen} />
          </div>

          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>광고</h3>
            <p style={ui.muted}>
              광고를 본 기기 재방문 {pct(data.ads.sawAd.returned, data.ads.sawAd.installs)} (
              {data.ads.sawAd.returned}/{data.ads.sawAd.installs}) · 안 본 기기 재방문{" "}
              {pct(data.ads.noAd.returned, data.ads.noAd.installs)} ({data.ads.noAd.returned}/
              {data.ads.noAd.installs})
            </p>
            {data.ads.placements.length === 0 ? (
              <p style={ui.muted}>아직 광고 기록이 없습니다 (앱 1.0.6부터 기록)</p>
            ) : (
              <table style={ui.table}>
                <thead>
                  <tr>
                    <th style={ui.th}>위치</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>노출</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>끝까지(보상)</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>실패</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>시청 중간값 / 최대</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>뜨기까지 대기</th>
                    <th style={{ ...ui.th, textAlign: "right" }}>시청 후 다른 날 재방문</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ads.placements.map((a) => (
                    <tr key={a.placement}>
                      <td style={ui.td}>{PLACEMENT_LABELS[a.placement] ?? a.placement}</td>
                      <td style={{ ...ui.td, textAlign: "right" }}>{a.shown}</td>
                      <td style={{ ...ui.td, textAlign: "right" }}>
                        {a.earned} <span style={ui.muted}>{pct(a.earned, a.closed)}</span>
                      </td>
                      <td style={{ ...ui.td, textAlign: "right" }}>
                        {a.failed}
                        {a.failReasons.length ? (
                          <span style={ui.muted}> ({a.failReasons.map((r) => `${r.key} ${r.count}`).join(", ")})</span>
                        ) : null}
                      </td>
                      <td style={{ ...ui.td, textAlign: "right" }}>
                        {Math.round(a.medianWatchS)}초 / {a.maxWatchS}초
                      </td>
                      <td style={{ ...ui.td, textAlign: "right" }}>{(a.medianWaitMs / 1000).toFixed(1)}초</td>
                      <td style={{ ...ui.td, textAlign: "right" }}>
                        {pct(a.viewersCameBack, a.viewers)} ({a.viewersCameBack}/{a.viewers})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>편집 화면 방문</h3>
            <p style={ui.muted}>
              방문 {data.editor.visits}회 · 머문 시간 중간값 {Math.round(data.editor.medianDurS)}초 · 아무 작업
              없이 나감 {pct(data.editor.noAction, data.editor.visits)} · 내보내기 없이 나감{" "}
              {pct(data.editor.noExport, data.editor.visits)}
            </p>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <CountTable title="내보내기 없이 나간 방문의 마지막 작업" rows={data.editor.lastActionWithoutExport} />
            <CountTable title="오류 · 실패 (종류 · 화면)" rows={data.errors} empty="기록된 오류 없음" />
            <div style={{ ...ui.panel, flex: 1, minWidth: 260 }}>
              <h3 style={{ ...ui.h3, marginTop: 0 }}>화면별 머문 시간</h3>
              {data.screens.length === 0 ? (
                <p style={ui.muted}>아직 데이터가 없습니다 (앱 1.0.6부터 기록)</p>
              ) : (
                <table style={ui.table}>
                  <tbody>
                    {data.screens.map((s) => (
                      <tr key={s.screen}>
                        <td style={ui.td}>{s.screen}</td>
                        <td style={{ ...ui.td, textAlign: "right" }}>{s.views}회</td>
                        <td style={{ ...ui.td, textAlign: "right" }}>{Math.round(s.medianS)}초</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
