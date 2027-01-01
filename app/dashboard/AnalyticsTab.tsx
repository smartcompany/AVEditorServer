"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import type { SubscriptionStats } from "@/lib/subscription-stats";

import AdSettingsPanel from "./AdSettingsPanel";
import RetentionPanel from "./RetentionPanel";
import { ui } from "./ui";

type TotalRow = { event: string; events: number; installs: number };
type DailyRow = { day: string; event: string; events: number; installs: number };
type UsageRow = {
  id: string;
  premium: boolean;
  taps: number;
  tappers: number;
  exports: number;
  exporters: number;
};
type Usage = {
  notificationAccess: Record<string, number>;
  transitions: UsageRow[];
  text: UsageRow[];
  ratio: UsageRow[];
  speed: UsageRow[];
  music: UsageRow[];
  effects: UsageRow[];
  looks: UsageRow[];
  autoCut: UsageRow[];
  exportsWithLists: number;
  exportsTotal: number;
  withStickers: number;
  withText: number;
  truncated: boolean;
  error: string | null;
};
type Funnel = { event: string; label: string }[];
export type CaptionBucket = {
  calls: number;
  seconds: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  credits: number;
  creditCalls: number;
};
export type CaptionsApi = CaptionBucket & {
  installs: number;
  debug: CaptionBucket;
  truncated: boolean;
  daily: (CaptionBucket & { day: string })[];
};

const INSTALL_SOURCE_LABELS: Record<string, string> = {
  app_store: "App Store",
  play: "Google Play",
  testflight: "TestFlight · Xcode",
  simulator: "시뮬레이터",
  sideload: "출처 없음 (adb · Play 테스트 기기)",
  unknown: "이전 버전 (출처 미전송)",
};

type AnalyticsData = {
  days: number;
  platform: string | null;
  funnel: Funnel;
  totals: TotalRow[];
  daily: DailyRow[];
  usage?: Usage;
  /** New installs by source (`app_store`, `play`, `testflight`, …). */
  installSources?: Record<string, number>;
  /** Store-checked subscriptions without test purchases; null = not read. */
  subscriptions: SubscriptionStats | null;
};

type Props = {
  mode: "revenue" | "funnel";
};

/** Row of the paid subscriptions in the daily table. */
const PAID_SUBSCRIPTION = "paid_subscription";

const RANGES = [7, 30, 90] as const;

function pct(part: number, whole: number): string {
  if (!whole) return "–";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const width = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div style={{ background: "#0b0d12", borderRadius: 6, height: 10, width: "100%" }}>
      <div style={{ width: `${width}%`, height: "100%", borderRadius: 6, background: color }} />
    </div>
  );
}

export default function AnalyticsTab({ mode }: Props) {
  const [days, setDays] = useState<number>(30);
  const [platform, setPlatform] = useState<string>("");
  // "기준일": count only from this date (e.g. when ads started). Saved on
  // the server so the raw export and every browser use the same date.
  const [from, setFrom] = useState<string>("");
  const [fromReady, setFromReady] = useState(false);
  const [fromSaving, setFromSaving] = useState(false);
  useEffect(() => {
    void fetch("/api/analytics/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: { baseline?: string | null } | null) => setFrom(c?.baseline ?? ""))
      .catch(() => undefined)
      .finally(() => setFromReady(true));
  }, []);
  const changeFrom = async (value: string) => {
    setFromSaving(true);
    try {
      const r = await fetch("/api/analytics/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseline: value || null }),
      });
      if (!r.ok) throw new Error(String(r.status));
      // Only after it is saved: the views reload and the server reads it.
      setFrom(value);
    } catch (e) {
      window.alert(`기준일 저장 실패: ${String(e)}`);
    } finally {
      setFromSaving(false);
    }
  };
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<{ code: string; message?: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!fromReady) return; // wait for the saved 기준일
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ days: String(days) });
      if (platform) qs.set("platform", platform);
      const res = await fetch(`/api/analytics?${qs}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError({ code: json.error ?? String(res.status), message: json.message });
        setData(null);
        return;
      }
      setData(json as AnalyticsData);
    } catch (e) {
      setError({ code: "network", message: String(e) });
    } finally {
      setLoading(false);
    }
  }, [days, platform, from, fromReady]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    const map = new Map<string, TotalRow>();
    for (const row of data?.totals ?? []) map.set(row.event, row);
    return map;
  }, [data]);
  const ev = (name: string) => Number(totals.get(name)?.events ?? 0);
  const inst = (name: string) => Number(totals.get(name)?.installs ?? 0);

  const dailyBy = useMemo(() => {
    const byDay = new Map<string, Map<string, DailyRow>>();
    for (const row of data?.daily ?? []) {
      const day = String(row.day).slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, new Map());
      byDay.get(day)!.set(row.event, row);
    }
    for (const { day, count, people } of data?.subscriptions?.daily ?? []) {
      if (!byDay.has(day)) byDay.set(day, new Map());
      byDay.get(day)!.set(PAID_SUBSCRIPTION, {
        day,
        event: PAID_SUBSCRIPTION,
        events: count,
        installs: people,
      });
    }
    return [...byDay.entries()].sort(([a], [b]) => (a < b ? 1 : -1));
  }, [data]);

  const header = (
    <div style={ui.tabHeader}>
      <div>
        <h1 style={ui.h1}>{mode === "revenue" ? "수익 (구독 · 광고)" : "사용자 흐름"}</h1>
        <p style={ui.sub}>
          최근 {days}일{from ? ` · 기준일 ${from} 이후` : ""} · {platform || "전체 플랫폼"} · 디버그
          빌드 이벤트는 제외됨
        </p>
      </div>
      <div style={ui.actions}>
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setDays(r)}
            style={days === r ? ui.btnPrimary : ui.btnGhost}
          >
            {r}일
          </button>
        ))}
        <div style={{ ...ui.checkRow, marginBottom: 0 }} title="이 날짜(한국 시간 0시)부터만 집계 · 이전 기록은 삭제되지 않음">
          <span>기준일</span>
          <input
            type="date"
            value={from}
            max={new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}
            disabled={!fromReady || fromSaving}
            onChange={(e) => void changeFrom(e.target.value)}
            // Open the calendar on any click, not only on the (tiny) icon.
            onClick={(e) => {
              try {
                e.currentTarget.showPicker();
              } catch {
                /* older browsers: typing still works */
              }
            }}
            style={{ ...ui.input, colorScheme: "dark", cursor: "pointer", minWidth: 140 }}
          />
          {from ? (
            <button
              type="button"
              disabled={fromSaving}
              onClick={() => void changeFrom("")}
              style={ui.btnTiny}
            >
              해제
            </button>
          ) : null}
        </div>
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} style={ui.input}>
          <option value="">전체</option>
          <option value="ios">iOS</option>
          <option value="android">Android</option>
        </select>
        <button type="button" onClick={() => void load()} style={ui.btnGhost}>
          {loading ? "불러오는 중…" : "새로고침"}
        </button>
      </div>
    </div>
  );

  if (error) {
    return (
      <div>
        {header}
        <div style={ui.panel}>
          {error.code === "schema_missing" ? (
            <>
              <h3 style={{ ...ui.h3, marginTop: 0 }}>집계 테이블이 아직 없습니다</h3>
              <p style={ui.muted}>
                Supabase → SQL Editor 에서 <code>server/supabase/aveditor_analytics.sql</code> 내용을
                한 번 실행하면 <code>aveditor_events</code> 테이블과 집계 함수가 만들어집니다.
              </p>
            </>
          ) : error.code === "unauthorized" ? (
            <p style={ui.muted}>
              로그인이 끝났습니다. 페이지를 새로고침해 다시 로그인해 주세요.
            </p>
          ) : (
            <p style={ui.muted}>
              불러오기 실패: {error.code} {error.message ?? ""}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        {header}
        <p style={ui.muted}>불러오는 중…</p>
      </div>
    );
  }

  if (mode === "revenue") {
    const sheet = ev("premium_sheet_shown");
    const choicePro = ev("premium_choice_pro");
    const choiceAd = ev("premium_choice_ad");
    const choiceStrip = ev("premium_choice_strip");
    const paywall = ev("paywall_open");
    const subs = data.subscriptions;
    const adOk = ev("ad_unlock_success");
    const adFail = ev("ad_unlock_failed");
    const choiceClose = ev("premium_choice_close");
    const choiceMax = Math.max(choicePro, choiceAd, choiceStrip, choiceClose, 1);

    return (
      <div>
        {header}
        <AdSettingsPanel />
        <div style={ui.cards}>
          <Card
            label="구독 (실제 결제)"
            value={subs?.paid ?? "–"}
            sub={
              subs
                ? `${subs.paidPeople}명 · 환불·회수 ${subs.refunded}건 · 페이월 대비 ${pct(subs.paid, paywall)} · 테스트 결제 ${subs.test}건 제외`
                : "구독 기록을 불러오지 못했습니다"
            }
          />
          <Card label="광고로 잠금 해제" value={adOk} sub={`${inst("ad_unlock_success")}명 · 실패/스킵 ${adFail}`} />
          <Card label="Pro 선택 화면 노출" value={sheet} sub={`${inst("premium_sheet_shown")}명`} />
          <Card label="페이월 열림" value={paywall} sub={`${inst("paywall_open")}명`} />
          <Card
            label="결제 창 닫음 / 실패"
            value={ev("purchase_cancelled") + ev("purchase_failed")}
            sub={`닫음 ${ev("purchase_cancelled")}회 (${inst("purchase_cancelled")}명) · 실패 ${ev("purchase_failed")}회 (${inst("purchase_failed")}명)`}
          />
          <Card label="구매 복원" value={ev("restore_success")} sub={`${inst("restore_success")}명 · 실패 ${ev("restore_failed")}회 (${inst("restore_failed")}명)`} />
          <Card
            label="구독 확인 실패"
            value={ev("plan_check_failed") + ev("plan_verify_failed")}
            sub={`상태 확인 ${ev("plan_check_failed")}회 (${inst("plan_check_failed")}명) · 영수증 확인 ${ev("plan_verify_failed")}회 (${inst("plan_verify_failed")}명)`}
          />
        </div>

        <div style={ui.panel}>
          <h3 style={{ ...ui.h3, marginTop: 0 }}>Pro 효과가 든 영상을 내보낼 때의 선택</h3>
          {[
            ["Pro로 저장 (구독 화면으로)", choicePro, "#ff6b6b"],
            ["광고 보고 이번만 저장", choiceAd, "#4cc9f0"],
            ["Pro 효과 빼고 저장", choiceStrip, "#8b93a7"],
            ["고르지 않고 닫음", choiceClose, "#5a6275"],
          ].map(([label, value, color]) => (
            <div key={label as string} style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span>{label as string}</span>
                <span>
                  {value as number}회 · {pct(value as number, sheet)}
                </span>
              </div>
              <Bar value={value as number} max={choiceMax} color={color as string} />
            </div>
          ))}
          <p style={ui.muted}>
            빼고 저장이 많으면 Pro 효과의 매력이나 광고 부담을, 광고가 압도적이면 구독 가격·혜택을
            점검할 신호입니다.
          </p>
        </div>

        <div style={{ ...ui.panel, marginTop: 16 }}>
          <h3 style={{ ...ui.h3, marginTop: 0 }}>일별</h3>
          <DailyTable
            rows={dailyBy}
            columns={[
              ["premium_sheet_shown", "선택 화면"],
              ["premium_choice_pro", "Pro 선택"],
              ["premium_choice_ad", "광고 선택"],
              ["premium_choice_strip", "빼고 저장"],
              ["ad_unlock_success", "광고 완료"],
              ["paywall_open", "페이월"],
              [PAID_SUBSCRIPTION, "구독 (실제)"],
            ]}
          />
        </div>
      </div>
    );
  }

  // Store installs only (App Store / Play); test builds etc. counted apart.
  const sources = data.installSources ?? {};
  const storeInstalls = (sources.app_store ?? 0) + (sources.play ?? 0);

  // funnel
  const steps = data.funnel.map((step) => ({ ...step, installs: inst(step.event) }));
  const base = steps[0]?.installs || Math.max(...steps.map((s) => s.installs), 0);
  const maxStep = Math.max(base, ...steps.map((s) => s.installs), 1);

  return (
    <div>
      {header}
      {fromReady ? <RetentionPanel days={days} from={from} /> : null}
      <div style={ui.cards}>
        <Card
          label="신규 설치 (스토어)"
          value={storeInstalls}
          sub={`첫 실행 전체 ${inst("first_open")}대 · 테스트·기타 ${inst("first_open") - storeInstalls}`}
        />
        <Card label="활성 사용자" value={inst("app_open")} sub={`앱 실행 ${ev("app_open")}회`} />
        <Card label="편집 진입" value={inst("editor_open")} sub={`${ev("editor_open")}회`} />
        <Card label="내보내기 완료" value={inst("export_completed")} sub={`${ev("export_completed")}회 · 실패 ${ev("export_failed")}`} />
        <Card
          label="카메라 권한 거부"
          value={inst("permission_denied")}
          sub={`${ev("permission_denied")}회 · 설정 열기 ${ev("permission_settings_open")}회 · 다음 앱 버전부터`}
        />
        <Card label="유튜브 업로드" value={inst("youtube_upload_completed")} sub={`${ev("youtube_upload_completed")}회`} />
      </div>

      <div style={ui.panel}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>어디까지 썼나 (기기 수 기준)</h3>
        {steps.map((step, index) => (
          <div key={step.event} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>
                {index + 1}. {step.label} <span style={ui.listId}>{step.event}</span>
              </span>
              <span>
                {step.installs}명 · {pct(step.installs, base)}
              </span>
            </div>
            <Bar value={step.installs} max={maxStep} color="#ff6b6b" />
          </div>
        ))}
        <p style={ui.muted}>
          첫 실행 대비 비율입니다. 기간 안에 첫 실행이 없던 기존 사용자도 이후 단계에는 잡히므로
          100%를 넘을 수 있습니다.
        </p>
      </div>

      <div style={{ ...ui.panel, marginTop: 16 }}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>신규 설치 출처 (첫 실행 기기 수)</h3>
        <table style={ui.table}>
          <tbody>
            {Object.entries(sources)
              .sort((a, b) => b[1] - a[1])
              .map(([source, count]) => (
                <tr key={source}>
                  <td style={ui.td}>
                    {INSTALL_SOURCE_LABELS[source] ?? source}{" "}
                    <span style={ui.listId}>{source}</span>
                  </td>
                  <td style={ui.td}>{count.toLocaleString()}대</td>
                </tr>
              ))}
          </tbody>
        </table>
        <p style={ui.muted}>
          스토어 설치(App Store · Google Play)만 위 &quot;신규 설치&quot;에 셉니다. TestFlight에는
          Xcode로 직접 설치한 빌드도 포함되고, 출처 없음(sideload)은 adb 설치나 Play 사전 출시 테스트
          기기입니다. 출처를 보내기 전 버전의 설치는 &quot;이전 버전&quot;으로 나옵니다.
        </p>
      </div>

      {data.usage ? (
        <>
          <ReachPanel access={data.usage.notificationAccess} ev={ev} inst={inst} />
          <UsagePanels usage={data.usage} />
        </>
      ) : null}

      <div style={{ ...ui.panel, marginTop: 16 }}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>일별 (기기 수)</h3>
        <DailyTable
          useInstalls
          rows={dailyBy}
          columns={[
            ["first_open", "신규 설치"],
            ["app_open", "활성"],
            ["editor_open", "편집"],
            ["export_tap", "내보내기 시도"],
            ["export_completed", "내보내기 완료"],
          ]}
        />
      </div>
    </div>
  );
}

function Card({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div style={ui.card}>
      <div style={ui.cardLabel}>{label}</div>
      <div style={ui.cardValue}>{value.toLocaleString()}</div>
      {sub && <div style={ui.cardSub}>{sub}</div>}
    </div>
  );
}

function DailyTable({
  rows,
  columns,
  useInstalls = false,
}: {
  rows: [string, Map<string, DailyRow>][];
  columns: [string, string][];
  useInstalls?: boolean;
}) {
  if (rows.length === 0) return <p style={ui.muted}>아직 데이터가 없습니다.</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={ui.table}>
        <thead>
          <tr>
            <th style={ui.th}>날짜(UTC)</th>
            {columns.map(([, label]) => (
              <th key={label} style={ui.th}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([day, byEvent]) => (
            <tr key={day}>
              <td style={ui.td}>{day}</td>
              {columns.map(([event]) => {
                const row = byEvent.get(event);
                const value = row ? Number(useInstalls ? row.installs : row.events) : 0;
                return (
                  <td key={event} style={{ ...ui.td, color: value ? "#f4f6fb" : "#4b5366" }}>
                    {value}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const RATIO_LABELS: Record<string, string> = {
  original: "원본",
  vertical: "9:16 세로",
  portrait: "4:5",
  square: "1:1",
  wide: "16:9 가로",
};

/** Looks people tried vs. kept in exported videos — counted by devices. */
function UsagePanels({ usage }: { usage: Usage }) {
  const kept = usage.exportsWithLists;
  return (
    <>
      <div style={{ ...ui.panel, marginTop: 16 }}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>기능 사용 (눌러 본 것 vs 영상에 넣은 것)</h3>
        <p style={ui.muted}>
          &quot;눌러 봄&quot;은 패널에서 누른 기기 수(누른 횟수), &quot;영상에 넣음&quot;은 내보낸 영상에 실제로
          들어간 영상 수(기기 수)예요. 한 사람이 여러 번 눌러도 순위가 흔들리지 않게 기기 수로 줄을 세워요.
        </p>
        <p style={ui.muted}>
          영상에 넣은 기록은 앱 1.0.14부터 남아요: 내보내기 {usage.exportsTotal}건 중 {kept}건
          {kept > 0
            ? ` · 글자 들어간 영상 ${usage.withText}건 (${Math.round((usage.withText / kept) * 100)}%) · 스티커 ${usage.withStickers}건`
            : ""}
          {usage.truncated ? " · 기간이 길어 일부만 집계됐어요" : ""}
          {usage.error ? ` · 집계 실패: ${usage.error}` : ""}
        </p>
      </div>
      <div style={{ ...ui.split, gridTemplateColumns: "1fr 1fr", marginTop: 16 }}>
        <UsageTable title="전환 효과" rows={usage.transitions} />
        <UsageTable title="텍스트 효과·템플릿" rows={usage.text} />
      </div>
      <div style={{ ...ui.split, gridTemplateColumns: "1fr 1fr 1fr", marginTop: 16 }}>
        <UsageTable
          title="자동 컷 테마"
          rows={usage.autoCut}
          note="처음 보여 준 테마도 눌러 봄에 들어가요. 영상에 넣음은 다음 앱 버전부터 남아요."
        />
        <UsageTable title="동영상 효과" rows={usage.effects} />
        <UsageTable title="색감" rows={usage.looks} />
      </div>
      <div style={{ ...ui.split, gridTemplateColumns: "1fr 1fr 1fr", marginTop: 16 }}>
        <UsageTable title="화면 비율" rows={usage.ratio} labels={RATIO_LABELS} />
        <UsageTable title="배속" rows={usage.speed} />
        <UsageTable title="음악" rows={usage.music} note="local = 내 파일 (곡 이름은 남기지 않아요)" />
      </div>
    </>
  );
}

/** Notices, reminders and the cut of recent videos: who can be reached, who came. */
const ACCESS_LABELS: [string, string][] = [
  ["allowed", "허용"],
  ["quiet", "조용히 (iPhone 알림 센터에만)"],
  ["denied", "거부"],
  ["undecided", "아직 안 정함"],
];

function ReachPanel({
  access,
  ev,
  inst,
}: {
  access: Record<string, number>;
  ev: (name: string) => number;
  inst: (name: string) => number;
}) {
  const total = Object.values(access).reduce((sum, n) => sum + n, 0);
  return (
    <div style={{ ...ui.panel, marginTop: 16 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>알림 허용 상태 (기기 수)</h3>
      {total === 0 ? (
        <p style={ui.muted}>아직 데이터가 없습니다. 다음 앱 버전부터 남아요.</p>
      ) : (
        ACCESS_LABELS.map(([state, label]) => (
          <div key={state} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>{label}</span>
              <span>
                {access[state] ?? 0}대 · {pct(access[state] ?? 0, total)}
              </span>
            </div>
            <Bar value={access[state] ?? 0} max={total} color="#4cc9f0" />
          </div>
        ))
      )}
      <p style={ui.muted}>
        만들다 만 영상 알림 예약 {inst("retention_draft_scheduled")}명 · 알림 누름{" "}
        {inst("retention_push_tap")}명 · 공지 열어 봄 {inst("notices_open")}명 (
        {ev("notices_open")}회)
      </p>
      <p style={ui.muted}>
        최근 영상 자동 컷: 만듦 {inst("auto_cut_suggest_made")}명 · 봄{" "}
        {inst("auto_cut_suggest_shown")}명 · 열어 봄 {inst("auto_cut_suggest_open")}명 · 숨김{" "}
        {inst("auto_cut_suggest_hide")}명 · 실패 {inst("auto_cut_suggest_failed")}명
      </p>
    </div>
  );
}

function UsageTable({
  title,
  rows,
  labels,
  note,
}: {
  title: string;
  rows: UsageRow[];
  labels?: Record<string, string>;
  note?: string;
}) {
  const right = { ...ui.td, textAlign: "right" as const };
  return (
    <div style={ui.panel}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>{title}</h3>
      {rows.length === 0 ? (
        <p style={ui.muted}>아직 데이터가 없습니다.</p>
      ) : (
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>id</th>
              <th style={{ ...ui.th, textAlign: "right" }}>눌러 봄</th>
              <th style={{ ...ui.th, textAlign: "right" }}>영상에 넣음</th>
              <th style={{ ...ui.th, textAlign: "right" }}>넣은 비율</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td style={ui.td}>
                  {labels?.[row.id] ?? row.id}
                  {row.premium ? <span style={ui.proBadge}>PRO</span> : null}
                </td>
                <td style={right}>
                  {row.tappers}대 <span style={ui.muted}>({row.taps}회)</span>
                </td>
                <td style={right}>
                  {row.exports}개 <span style={ui.muted}>({row.exporters}대)</span>
                </td>
                <td style={right}>
                  {row.tappers > 0 ? `${Math.round((row.exporters / row.tappers) * 100)}%` : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note ? <p style={ui.muted}>{note}</p> : null}
    </div>
  );
}

function usd(v: number): string {
  if (v === 0) return "$0";
  if (v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

/** Estimated Gemini cost of auto captions (server-recorded per call). */
export function CaptionsCostPanel({ api }: { api: CaptionsApi }) {
  const minutes = api.seconds / 60;
  const perCall = api.calls ? api.costUsd / api.calls : 0;
  const perMinute = minutes ? api.costUsd / minutes : 0;
  return (
    <div style={{ ...ui.panel, marginTop: 16 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>AI 오디오 자막 API 비용 (예상)</h3>
      <div style={ui.cards}>
        <div style={ui.card}>
          <div style={ui.cardLabel}>예상 비용</div>
          <div style={ui.cardValue}>{usd(api.costUsd)}</div>
          <div style={ui.cardSub}>
            호출당 {usd(perCall)} · 분당 {usd(perMinute)}
            {api.debug.calls > 0 ? ` · 디버그 ${usd(api.debug.costUsd)} 포함` : ""}
          </div>
        </div>
        <Card
          label="API 호출"
          value={api.calls}
          sub={`${api.installs}명${api.debug.calls > 0 ? ` · 디버그 ${api.debug.calls}회 포함` : ""}`}
        />
        <div style={ui.card}>
          <div style={ui.cardLabel}>처리한 오디오</div>
          <div style={ui.cardValue}>{minutes.toFixed(1)}분</div>
          <div style={ui.cardSub}>
            토큰 입력 {api.inputTokens.toLocaleString()} · 출력{" "}
            {api.outputTokens.toLocaleString()}
          </div>
        </div>
      </div>
      {api.daily.length > 0 && (
        <div style={{ overflowX: "auto", marginTop: 12 }}>
          <table style={ui.table}>
            <thead>
              <tr>
                <th style={ui.th}>날짜(UTC)</th>
                <th style={ui.th}>호출</th>
                <th style={ui.th}>오디오(분)</th>
                <th style={ui.th}>입력 토큰</th>
                <th style={ui.th}>출력 토큰</th>
                <th style={ui.th}>예상 비용</th>
              </tr>
            </thead>
            <tbody>
              {api.daily.map((d) => (
                <tr key={d.day}>
                  <td style={ui.td}>{d.day}</td>
                  <td style={ui.td}>{d.calls}</td>
                  <td style={ui.td}>{(d.seconds / 60).toFixed(1)}</td>
                  <td style={ui.td}>{d.inputTokens.toLocaleString()}</td>
                  <td style={ui.td}>{d.outputTokens.toLocaleString()}</td>
                  <td style={ui.td}>{usd(d.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={ui.muted}>
        서버가 Gemini 응답의 실제 토큰 수로 호출마다 계산합니다 (gemini-3.1-flash-lite, 입력 $0.50 ·
        출력 $1.50 / 100만 토큰, 입력은 오디오 단가로 넉넉히 계산). 디버그
        빌드(개발 테스트) 호출도 실제 비용이 나가므로 합계와 날짜별 표에 포함합니다
        {api.debug.calls > 0
          ? ` (디버그 ${api.debug.calls}회 · ${usd(api.debug.costUsd)})`
          : ""}
        .{api.truncated ? " 기간 내 호출이 2만 건을 넘어 최근 2만 건만 집계했습니다." : ""}
      </p>
    </div>
  );
}
