"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { CrashReport } from "@/lib/retention";
import type { VideoCutUsage } from "@/lib/video-cut-usage";

import type { AnalyticsData } from "./AnalyticsTab";
import CrashPanel from "./CrashPanel";
import { ReachPanel, UsagePanels } from "./FlowUsage";
import { Card, CountTable, DailyTable, StepBars, pct1, type Count, type DailyRow } from "./parts";
import { CohortHeatmap, RetentionCurve, type CurvePoint } from "./RetentionCharts";
import { pct, ui } from "./ui";
import VideoCutPanel from "./VideoCutPanel";

type Platform = "all" | "ios" | "android";
type Ret = { eligible: number; returned: number };
export type Report = {
  days: number;
  /** Only this OS was counted; null = all. */
  platform: "ios" | "android" | null;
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
  cohorts: {
    day: string;
    installs: number;
    d1: number | null;
    d3: number | null;
    d7: number | null;
    days?: (number | null)[];
  }[];
  curve: Record<"all" | "ios" | "android", CurvePoint[]>;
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
  crashes: CrashReport;
  videoCut: VideoCutUsage;
  screens: { screen: string; views: number; medianS: number }[];
};

const SECTIONS = [
  ["summary", "요약"],
  ["return", "재방문"],
  ["leave", "이탈"],
  ["features", "기능 사용"],
  ["source", "유입"],
  ["ads", "광고"],
  ["errors", "오류"],
] as const;
export type Section = (typeof SECTIONS)[number][0];

const CHURN_DAYS = [2, 3, 7];

const INSTALL_SOURCE_LABELS: Record<string, string> = {
  app_store: "App Store",
  play: "Google Play",
  testflight: "TestFlight · Xcode",
  simulator: "시뮬레이터",
  sideload: "출처 없음 (adb · Play 테스트 기기)",
  unknown: "이전 버전 (출처 미전송)",
};

const PLACEMENT_LABELS: Record<string, string> = {
  auto_captions: "자동 자막",
  export_premium: "프리미엄 내보내기",
};

const stack = { display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 1fr)" } as const;
const row = { display: "flex", gap: 16, flexWrap: "wrap" } as const;

/**
 * 사용자 흐름: one subject at a time, every number for the filter at the top
 * of the tab ([platform], [days], [from]) and nothing else.
 */
export default function FlowView({
  data,
  days,
  from,
  platform,
  reload,
  loading: dataLoading,
}: {
  data: AnalyticsData;
  days: number;
  from: string;
  /** "" = all. */
  platform: string;
  reload: number;
  loading: boolean;
}) {
  const [section, setSection] = useState<Section>("summary");
  const [churnDays, setChurnDays] = useState(3);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Only the newest request may fill the page (quick iOS/Android switches).
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ days: String(days), churn: String(churnDays) });
      if (platform) qs.set("platform", platform);
      const res = await fetch(`/api/analytics/retention?${qs}`, { cache: "no-store" });
      const json = await res.json();
      if (request !== latest.current) return;
      if (!res.ok) {
        // Old numbers under a new filter would be read as the new ones.
        setReport(null);
        setError(`${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      setReport(json as Report);
    } catch (e) {
      if (request !== latest.current) return;
      setReport(null);
      setError(String(e));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [days, from, platform, churnDays, reload]);

  useEffect(() => {
    void load();
  }, [load]);

  const busy = loading || dataLoading;
  const problems = report ? report.crashes.total + report.errors.reduce((sum, e) => sum + e.count, 0) : 0;
  // The server starts the export at the saved 기준일 when there is one.
  const exportHref = `/api/analytics/export?days=${days}${platform ? `&platform=${platform}` : ""}`;

  return (
    <div>
      <div style={{ ...ui.tabHeader, alignItems: "center" }}>
        <div style={ui.actions}>
          {SECTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={section === id}
              onClick={() => setSection(id)}
              style={{
                ...ui.btnGhost,
                ...(section === id ? { background: "#1e2433", borderColor: "#4cc9f0" } : {}),
              }}
            >
              {label}
              {id === "errors" && problems > 0 ? (
                <span style={{ color: "#ff8a8a", marginLeft: 6 }}>{problems}</span>
              ) : null}
            </button>
          ))}
        </div>
        <a href={exportHref} style={{ ...ui.btnTiny, textDecoration: "none" }} download>
          분석용 원본 내려받기
        </a>
      </div>

      {error ? <p style={ui.muted}>불러오기 실패: {error}</p> : null}
      {!report ? (
        !error ? <p style={ui.muted}>불러오는 중…</p> : null
      ) : (
        <div style={{ opacity: busy ? 0.45 : 1 }} aria-busy={busy}>
          {report.truncated ? <p style={ui.muted}>기록이 많아 일부만 집계했습니다.</p> : null}
          <FlowSection
            section={section}
            data={data}
            report={report}
            churnDays={churnDays}
            onChurnDays={setChurnDays}
          />
        </div>
      )}
    </div>
  );
}

/** The numbers of one subject. */
export function FlowSection({
  section,
  data,
  report,
  churnDays,
  onChurnDays,
}: {
  section: Section;
  data: AnalyticsData;
  report: Report;
  churnDays: number;
  onChurnDays: (days: number) => void;
}) {
  const total = (event: string) => data.totals.find((t) => t.event === event);
  const ev = (event: string) => total(event)?.events ?? 0;
  const inst = (event: string) => total(event)?.installs ?? 0;
  // Already counted for the chosen filter only.
  const { d1, d3, d7 } = report.retention.all;

  switch (section) {
    case "summary":
      return (
        <div style={stack}>
          <div style={{ ...ui.cards, marginBottom: 0 }}>
            <Card label="신규 설치" value={inst("first_open")} sub="기간 안에 처음 실행한 기기" />
            <Card label="활성 사용자" value={inst("app_open")} sub={`앱 실행 ${ev("app_open")}회`} />
            <Card label="편집 진입" value={inst("editor_open")} sub={`${ev("editor_open")}회`} />
            <Card
              label="내보내기 완료"
              value={inst("export_completed")}
              sub={`${ev("export_completed")}회 · 실패 ${ev("export_failed")}회`}
            />
            <Card
              label="공유"
              value={inst("shared_out")}
              sub={`${ev("shared_out")}회 · 앨범 저장 ${inst("shared_saved")}대`}
            />
            <Card label="다음 날 재방문" value={pct1(d1.returned, d1.eligible)} sub={returnedOf(d1)} />
          </div>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>새로 설치한 사람이 어디까지 왔나</h3>
            <StepBars
              steps={report.steps.map((s) => ({ ...s, count: report.funnel.all[s.key] ?? 0 }))}
              base={report.funnel.all.installed ?? 0}
              color="#ff6b6b"
            />
            <p style={ui.muted}>
              신규 설치 대비 비율입니다. 위 카드의 활성 사용자·편집·내보내기는 기존 사용자도 포함합니다.
            </p>
          </div>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>일별 (기기 수)</h3>
            <DailyTable
              useInstalls
              rows={byDay(data.daily)}
              columns={[
                ["first_open", "신규 설치"],
                ["app_open", "활성"],
                ["editor_open", "편집"],
                ["export_tap", "내보내기 시도"],
                ["export_completed", "내보내기 완료"],
                ["shared_out", "공유"],
                ["shared_youtube", "유튜브"],
                ["shared_instagram", "릴스"],
                ["shared_tiktok", "틱톡"],
                ["shared_other", "기타 공유"],
                ["shared_saved", "앨범 저장"],
              ]}
            />
            <p style={ui.muted}>
              공유는 유튜브·릴스·틱톡·기타 중 한 곳이라도 보낸 기기입니다. 유튜브와 틱톡은 올리기를 마친 것만, 릴스는
              인스타그램 앱으로 넘긴 것까지 셉니다 (실제로 올렸는지는 알 수 없습니다). 기타는 페이스북과
              &quot;더보기&quot;입니다.
            </p>
          </div>
        </div>
      );

    case "return":
      return (
        <div style={stack}>
          <div style={{ ...ui.cards, marginBottom: 0 }}>
            <Card label="1일째 재방문" value={pct1(d1.returned, d1.eligible)} sub={returnedOf(d1)} />
            <Card label="3일째 재방문" value={pct1(d3.returned, d3.eligible)} sub={returnedOf(d3)} />
            <Card label="7일째 재방문" value={pct1(d7.returned, d7.eligible)} sub={returnedOf(d7)} />
            <Card label="기기당 방문" value={`${report.sessions.medianPerInstall}회`} sub="중간값" />
            <Card
              label="한 번 사용 시간"
              value={`${Math.round(report.sessions.medianLengthS)}초`}
              sub={`중간값 · ${report.sessions.measured.toLocaleString()}번 측정`}
            />
          </div>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>설치 후 N일째 다시 실행한 비율</h3>
            <RetentionCurve points={report.curve.all} />
          </div>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>설치한 날별 재방문</h3>
            <CohortHeatmap cohorts={report.cohorts} />
          </div>
          {data.usage ? <ReachPanel access={data.usage.notificationAccess} ev={ev} inst={inst} /> : null}
        </div>
      );

    case "leave":
      return (
        <div style={stack}>
          <div style={ui.panel}>
            <div style={{ ...ui.tabHeader, alignItems: "center", marginBottom: 8 }}>
              <h3 style={{ ...ui.h3, margin: 0 }}>떠난 사람</h3>
              <select value={churnDays} onChange={(e) => onChurnDays(Number(e.target.value))} style={ui.input}>
                {CHURN_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}일 동안 안 오면 이탈
                  </option>
                ))}
              </select>
            </div>
            <div style={ui.cardValue}>{report.churn.churned.toLocaleString()}대</div>
            <p style={ui.muted}>
              새로 설치한 {report.cohortSize.toLocaleString()}대 중 {report.churn.days}일 넘게 오지 않은 기기
              · 광고를 본 직후(5분 이내)에 떠난 기기 {report.churn.leftRightAfterAd}대
            </p>
          </div>
          <div style={row}>
            <CountTable title="어느 단계까지 왔다 떠났나" rows={report.churn.furthestStep} />
            <CountTable title="마지막으로 본 화면" rows={report.churn.lastScreen} />
            <CountTable title="마지막 행동" rows={report.churn.lastEvent} />
          </div>
          <div style={ui.panel}>
            <h3 style={{ ...ui.h3, marginTop: 0 }}>편집 화면에서 그냥 나간 경우</h3>
            <p style={ui.muted}>
              편집 화면 방문 {report.editor.visits}회 · 머문 시간 중간값 {Math.round(report.editor.medianDurS)}초
              · 아무 작업 없이 나감 {pct(report.editor.noAction, report.editor.visits)} · 내보내기 없이 나감{" "}
              {pct(report.editor.noExport, report.editor.visits)}
            </p>
          </div>
          <div style={row}>
            <CountTable title="내보내기 없이 나가기 전 마지막 작업" rows={report.editor.lastActionWithoutExport} />
        <div style={{ ...ui.panel, flex: 1, minWidth: 260 }}>
          <h3 style={{ ...ui.h3, marginTop: 0 }}>화면별 머문 시간</h3>
          {report.screens.length === 0 ? (
            <p style={ui.muted}>아직 데이터가 없습니다 (앱 1.0.6부터 기록)</p>
          ) : (
            <table style={ui.table}>
              <tbody>
                {report.screens.map((s) => (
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
        </div>
      );

    case "features":
      return (
        <div style={stack}>
          <VideoCutPanel usage={report.videoCut} />
          {data.usage ? <UsagePanels usage={data.usage} /> : null}
          <div style={{ ...ui.cards, marginBottom: 0 }}>
            <Card
              label="유튜브 업로드"
              value={inst("youtube_upload_completed")}
              sub={`${ev("youtube_upload_completed")}회`}
            />
          </div>
        </div>
      );

    case "source":
      return (
        <div style={stack}>
          <InstallSources sources={data.installSources ?? {}} />
      <div style={ui.panel}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>광고 키워드별 (Apple Search Ads)</h3>
        <p style={ui.muted}>
          키워드 번호는 Search Ads 관리 화면의 키워드 ID와 같습니다. iOS 1.0.6부터 기록됩니다.
        </p>
        {report.bySource.length === 0 ? (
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
              {report.bySource.map((g) => (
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
        </div>
      );

    case "ads":
      return (
    <div style={ui.panel}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>광고</h3>
      <p style={ui.muted}>
        광고를 본 기기 재방문 {pct(report.ads.sawAd.returned, report.ads.sawAd.installs)} (
        {report.ads.sawAd.returned}/{report.ads.sawAd.installs}) · 안 본 기기 재방문{" "}
        {pct(report.ads.noAd.returned, report.ads.noAd.installs)} ({report.ads.noAd.returned}/
        {report.ads.noAd.installs})
      </p>
      {report.ads.placements.length === 0 ? (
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
            {report.ads.placements.map((a) => (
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
      );

    case "errors":
      return (
        <div style={stack}>
          <CrashPanel crashes={report.crashes} />
          <div style={row}>
            <CountTable title="오류 · 실패 (종류 · 화면)" rows={report.errors} empty="기록된 오류 없음" />
          </div>
          <div style={{ ...ui.cards, marginBottom: 0 }}>
            <Card
              label="카메라 권한 거부"
              value={inst("permission_denied")}
              sub={`${ev("permission_denied")}회 · 설정 열기 ${ev("permission_settings_open")}회`}
            />
          </div>
        </div>
      );
  }
}

const returnedOf = (r: Ret) => `${r.eligible.toLocaleString()}대 중 ${r.returned.toLocaleString()}대`;

/** Newest day first. */
function byDay(rows: DailyRow[]): [string, Map<string, DailyRow>][] {
  const days = new Map<string, Map<string, DailyRow>>();
  for (const r of rows) {
    const day = String(r.day).slice(0, 10);
    if (!days.has(day)) days.set(day, new Map());
    days.get(day)!.set(r.event, r);
  }
  return [...days.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
}

function InstallSources({ sources }: { sources: Record<string, number> }) {
  return (
    <div style={ui.panel}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>어디서 설치했나 (첫 실행 기기 수)</h3>
      <table style={ui.table}>
        <tbody>
          {Object.entries(sources)
            .sort((a, b) => b[1] - a[1])
            .map(([source, count]) => (
              <tr key={source}>
                <td style={ui.td}>
                  {INSTALL_SOURCE_LABELS[source] ?? source} <span style={ui.listId}>{source}</span>
                </td>
                <td style={{ ...ui.td, textAlign: "right" }}>{count.toLocaleString()}대</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p style={ui.muted}>
        이 표만 테스트 설치까지 모두 보여 줍니다. 다른 숫자는 모두 App Store · Google Play 설치만 셉니다.
        출처를 보내기 전 버전은 스토어에서 업데이트하면 다른 숫자에도 들어갑니다.
      </p>
    </div>
  );
}
