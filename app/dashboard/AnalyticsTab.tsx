"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { SubscriptionStats } from "@/lib/subscription-stats";

import AdSettingsPanel from "./AdSettingsPanel";
import FlowView from "./FlowView";
import type { Usage } from "./FlowUsage";
import { Bar, Card, DailyTable, pct1, type DailyRow, type TotalRow } from "./parts";
import { ui } from "./ui";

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

export type AnalyticsData = {
  days: number;
  platform: string | null;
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

const PLATFORMS = [
  ["", "전체"],
  ["ios", "iOS"],
  ["android", "Android"],
] as const;

const RANGES = [7, 30, 90] as const;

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
  /** Goes up with every "새로고침", so the rest of the tab reads again too. */
  const [reload, setReload] = useState(0);

  // Only the newest request may fill the page (quick iOS/Android switches).
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!fromReady) return; // wait for the saved 기준일
    const request = ++latest.current;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ days: String(days) });
      if (platform) qs.set("platform", platform);
      // How people use the app: no test builds.
      if (mode === "funnel") qs.set("store", "1");
      const res = await fetch(`/api/analytics?${qs}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (request !== latest.current) return;
      if (!res.ok) {
        setError({ code: json.error ?? String(res.status), message: json.message });
        setData(null);
        return;
      }
      setData(json as AnalyticsData);
    } catch (e) {
      if (request === latest.current) setError({ code: "network", message: String(e) });
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [mode, days, platform, from, fromReady, reload]);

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
          최근 {days}일{from ? ` · 기준일 ${from} 이후` : ""} · {PLATFORMS.find(([id]) => id === platform)?.[1]} ·{" "}
          {mode === "funnel"
            ? "스토어에서 설치한 기기만 (테스트 설치 제외)"
            : "디버그 빌드 이벤트는 제외됨"}
        </p>
      </div>
      <div style={ui.actions}>
        {PLATFORMS.map(([id, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={platform === id}
            onClick={() => setPlatform(id)}
            style={platform === id ? ui.btnPrimary : ui.btnGhost}
          >
            {label}
          </button>
        ))}
        <span style={{ width: 1, height: 24, background: "#2a3142" }} />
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
        <button type="button" onClick={() => setReload((n) => n + 1)} style={ui.btnGhost}>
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
                ? `${subs.paidPeople}명 · 환불·회수 ${subs.refunded}건 · 페이월 대비 ${pct1(subs.paid, paywall)} · 테스트 결제 ${subs.test}건 제외`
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
                  {value as number}회 · {pct1(value as number, sheet)}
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

  return (
    <div>
      {header}
      <FlowView data={data} days={days} from={from} platform={platform} reload={reload} loading={loading} />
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
