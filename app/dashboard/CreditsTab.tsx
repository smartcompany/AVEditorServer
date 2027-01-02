"use client";

import { useCallback, useEffect, useState } from "react";

import AiUsageLog from "./AiUsageLog";
import { CaptionsCostPanel, type CaptionsApi } from "./AnalyticsTab";
import SceneSoundPanel from "./SceneSoundPanel";
import { ui } from "./ui";

type Feature = {
  id: string;
  label: string;
  unit: string;
  defaultCost: number;
  cost: number;
  /** Seconds one ad covers and what can be set; null: no length. */
  adLength: { of: string; seconds: number; min: number; max: number } | null;
  /** Runs a day an ad pays for; null: no limit. */
  adRuns: { perDay: number; max: number } | null;
  uses: number;
  spent: number;
  refunded: number;
};

type CreditsData = {
  days: number;
  features: Feature[];
  economy: {
    startingCredits: number;
    adRewardCredits: number;
    monthly: Record<string, number>;
  };
  flow: { reason: string; count: number; credits: number }[];
  balances: {
    outstanding: number;
    tiers: Record<string, { accounts: number; balance: number }>;
  };
  truncated: boolean;
  captionsApi: CaptionsApi;
};

const RANGES = [7, 30, 90] as const;

/** Ledger reasons in plain words. */
const REASON_LABELS: Record<string, string> = {
  bootstrap: "가입 시작 크레딧",
  monthly_grant: "구독 월 지급",
  plan_expired: "한 달이 지나 사라진 크레딧",
  migrate_plan: "기기에서 옮긴 구독 크레딧",
  ad_reward: "광고 보상",
  ad_run: "광고 보고 만들기 (하루 제한)",
  spend_feature: "기능 사용",
  refund_feature: "기능 실패 환불",
  spend_export: "내보내기 사용 (이전 방식)",
  migrate_from_device: "기기 → 계정 이전",
  link_uid: "계정 연결",
};

const TIER_LABELS: Record<string, string> = {
  free: "Free",
  plus: "Plus",
  pro: "Pro",
  studio: "Studio",
};

/**
 * Credits + AI in one place: what each credit feature costs (editable), how
 * credits flow in and out, balances outstanding, and the Gemini bill.
 */
export default function CreditsTab() {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<CreditsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [adDrafts, setAdDrafts] = useState<Record<string, string>>({});
  const [runDrafts, setRunDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/credits/admin?days=${days}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(`${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      const next = json as CreditsData;
      setData(next);
      setDrafts(Object.fromEntries(next.features.map((f) => [f.id, String(f.cost)])));
      setAdDrafts(
        Object.fromEntries(
          next.features.flatMap((f) => (f.adLength ? [[f.id, String(f.adLength.seconds)]] : [])),
        ),
      );
      setRunDrafts(
        Object.fromEntries(
          next.features.flatMap((f) => (f.adRuns ? [[f.id, String(f.adRuns.perDay)]] : [])),
        ),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty =
    data?.features.some(
      (f) =>
        (drafts[f.id] !== undefined && drafts[f.id] !== String(f.cost)) ||
        (f.adLength !== null &&
          adDrafts[f.id] !== undefined &&
          adDrafts[f.id] !== String(f.adLength.seconds)) ||
        (f.adRuns !== null &&
          runDrafts[f.id] !== undefined &&
          runDrafts[f.id] !== String(f.adRuns.perDay)),
    ) ?? false;

  const save = async () => {
    if (!data) return;
    const featureCosts: Record<string, number> = {};
    const adSeconds: Record<string, number> = {};
    const adRunsPerDay: Record<string, number> = {};
    for (const f of data.features) {
      const v = Number(drafts[f.id]);
      if (!Number.isFinite(v) || v < 0 || !Number.isInteger(v)) {
        setNotice(`${f.label}: 0 이상의 정수로 입력해 주세요.`);
        return;
      }
      featureCosts[f.id] = v;
      if (f.adRuns) {
        const draft = runDrafts[f.id]?.trim() ?? "";
        const runs = Number(draft);
        if (draft === "" || !Number.isInteger(runs) || runs < 0 || runs > f.adRuns.max) {
          setNotice(`${f.label}: 하루 광고 횟수는 0~${f.adRuns.max} 사이의 정수로 입력해 주세요.`);
          return;
        }
        adRunsPerDay[f.id] = runs;
      }
      if (!f.adLength) continue;
      const { min, max } = f.adLength;
      const ad = Number(adDrafts[f.id]);
      if (!Number.isInteger(ad) || ad < min || ad > max) {
        setNotice(`${f.label}: 광고 1번 길이는 ${min}~${max}초 사이의 정수로 입력해 주세요.`);
        return;
      }
      adSeconds[f.id] = ad;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/credits/admin", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ featureCosts, adSeconds, adRunsPerDay }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice(`저장 실패: ${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      setNotice("저장했습니다. 앱은 다음 크레딧 갱신 때 새 값을 받습니다.");
      await load();
    } catch (e) {
      setNotice(`저장 실패: ${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <div style={ui.tabHeader}>
      <div>
        <h1 style={ui.h1}>크레딧 · AI</h1>
        <p style={ui.sub}>
          최근 {days}일 · 크레딧으로 쓰는 기능의 가격, 크레딧 흐름, AI 비용을 함께 봅니다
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
          <p style={ui.muted}>불러오기 실패: {error}</p>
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

  const granted = data.flow.filter((f) => f.credits > 0).reduce((s, f) => s + f.credits, 0);
  const spent = -data.flow
    .filter((f) => f.credits < 0 && f.reason !== "plan_expired")
    .reduce((s, f) => s + f.credits, 0);
  const api = data.captionsApi;
  const captions = data.features.find((f) => f.id === "auto_captions");

  return (
    <div>
      {header}

      <div style={ui.cards}>
        <Stat
          label="기간 내 지급 크레딧"
          value={granted.toLocaleString()}
          sub={`월 지급 · 광고 보상 · 시작 크레딧 · 환불 포함`}
        />
        <Stat
          label="기간 내 사용 크레딧"
          value={spent.toLocaleString()}
          sub={`기능 사용 ${data.features.reduce((s, f) => s + f.uses, 0).toLocaleString()}회`}
        />
        <Stat
          label="전체 미사용 잔액"
          value={data.balances.outstanding.toLocaleString()}
          sub={Object.entries(data.balances.tiers)
            .map(([t, v]) => `${TIER_LABELS[t] ?? t} ${v.accounts}명`)
            .join(" · ")}
        />
        <Stat
          label="AI 예상 비용"
          value={usd(api.costUsd)}
          sub={`호출 ${api.calls}회 · 크레딧 결제 ${api.creditCalls} · 광고 ${api.calls - api.creditCalls}`}
        />
      </div>

      <div style={{ ...ui.panel, marginTop: 16 }}>
        <h3 style={{ ...ui.h3, marginTop: 0 }}>크레딧 사용 기능 · 소모 크레딧 · 광고 1번 길이</h3>
        <p style={ui.muted}>
          크레딧이 있으면 플랜과 상관없이 광고 대신 크레딧으로 쓸 수 있습니다. 0으로 두면 크레딧 결제
          없이 광고로만 씁니다(길이 제한 없음). &quot;광고 1번 길이&quot;는 광고 한 번으로 만들 수 있는
          길이입니다. 자막은 영상 길이, AI 음성은 자막을 모두 읽는 데 걸리는 예상 시간으로 셉니다. 더
          길면 크레딧으로만 만들고, 이 길이마다 소모 크레딧이 한 번씩 듭니다. 1.0.20부터의 앱이 이
          값을 따릅니다. 1.0.19까지의 앱은 AI 음성을 90초로 알고 있어서, 90초보다 줄이면 그 앱에서는
          광고를 보고도 음성을 못 만들 수 있습니다. &quot;하루 광고 횟수&quot;는
          한 사람이 하루에 광고를 보고 만들 수 있는 횟수이고, 0이면 광고로는 만들 수 없습니다. 새 기능은 서버의 CREDIT_FEATURES에 추가하면 여기에 나타납니다.
        </p>
        <table style={ui.table}>
          <thead>
            <tr>
              <th style={ui.th}>기능</th>
              <th style={ui.th}>단위</th>
              <th style={ui.th}>소모 크레딧</th>
              <th style={ui.th}>광고 1번 길이(초)</th>
              <th style={ui.th}>하루 광고 횟수</th>
              <th style={ui.th}>기간 내 사용</th>
              <th style={ui.th}>사용 크레딧</th>
              <th style={ui.th}>환불</th>
            </tr>
          </thead>
          <tbody>
            {data.features.map((f) => (
              <tr key={f.id}>
                <td style={ui.td}>
                  {f.label} <span style={ui.listId}>{f.id}</span>
                </td>
                <td style={ui.td}>{f.adLength ? "광고 1번 길이마다" : f.unit}</td>
                <td style={ui.td}>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={drafts[f.id] ?? ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                    style={{ ...ui.input, width: 100 }}
                  />
                </td>
                <td style={ui.td}>
                  {f.adLength ? (
                    <>
                      <input
                        type="number"
                        min={f.adLength.min}
                        max={f.adLength.max}
                        step={1}
                        value={adDrafts[f.id] ?? ""}
                        onChange={(e) => setAdDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                        style={{ ...ui.input, width: 100 }}
                      />{" "}
                      <span style={ui.muted}>
                        {f.adLength.of} {lengthLabel(Number(adDrafts[f.id]))} (최대 {lengthLabel(f.adLength.max)})
                      </span>
                    </>
                  ) : (
                    <span style={ui.muted}>길이와 무관</span>
                  )}
                </td>
                <td style={ui.td}>
                  {f.adRuns ? (
                    <input
                      type="number"
                      min={0}
                      max={f.adRuns.max}
                      step={1}
                      value={runDrafts[f.id] ?? ""}
                      onChange={(e) => setRunDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                      style={{ ...ui.input, width: 80 }}
                    />
                  ) : (
                    <span style={ui.muted}>제한 없음</span>
                  )}
                </td>
                <td style={ui.td}>{f.uses.toLocaleString()}회</td>
                <td style={ui.td}>{f.spent.toLocaleString()}</td>
                <td style={ui.td}>{f.refunded.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ ...ui.actions, marginTop: 12 }}>
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={() => void save()}
            style={dirty ? ui.btnPrimary : ui.btnGhost}
          >
            {saving ? "저장 중…" : "저장"}
          </button>
          {notice && <span style={ui.muted}>{notice}</span>}
        </div>
        {captions && api.creditCalls > 0 && (
          <p style={ui.muted}>
            AI 오디오 자막 크레딧 결제 1회당 AI 비용은 평균 {usd(api.calls ? api.costUsd / api.calls : 0)}{" "}
            입니다. 크레딧 가격을 정할 때 참고하세요.
          </p>
        )}
      </div>

      <SceneSoundPanel />

      <div style={{ ...ui.split, gridTemplateColumns: "1fr 1fr", marginTop: 16 }}>
        <div style={ui.panel}>
          <h3 style={{ ...ui.h3, marginTop: 0 }}>크레딧 흐름 (기간 내)</h3>
          {data.flow.length === 0 ? (
            <p style={ui.muted}>아직 기록이 없습니다.</p>
          ) : (
            <table style={ui.table}>
              <thead>
                <tr>
                  <th style={ui.th}>구분</th>
                  <th style={ui.th}>건수</th>
                  <th style={ui.th}>크레딧</th>
                </tr>
              </thead>
              <tbody>
                {data.flow.map((f) => (
                  <tr key={f.reason}>
                    <td style={ui.td}>
                      {REASON_LABELS[f.reason] ?? f.reason}{" "}
                      <span style={ui.listId}>{f.reason}</span>
                    </td>
                    <td style={ui.td}>{f.count.toLocaleString()}</td>
                    <td
                      style={{
                        ...ui.td,
                        color: f.credits > 0 ? "#7ee0a1" : f.credits < 0 ? "#ff8a8a" : undefined,
                      }}
                    >
                      {f.credits > 0 ? "+" : ""}
                      {f.credits.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div style={ui.panel}>
          <h3 style={{ ...ui.h3, marginTop: 0 }}>지급 기준</h3>
          <table style={ui.table}>
            <tbody>
              <tr>
                <td style={ui.td}>시작 크레딧</td>
                <td style={ui.td}>{data.economy.startingCredits}</td>
              </tr>
              <tr>
                <td style={ui.td}>광고 보상</td>
                <td style={ui.td}>{data.economy.adRewardCredits}</td>
              </tr>
              {Object.entries(data.economy.monthly)
                .filter(([, v]) => v > 0)
                .map(([tier, v]) => (
                  <tr key={tier}>
                    <td style={ui.td}>{TIER_LABELS[tier] ?? tier} 월 지급</td>
                    <td style={ui.td}>{v.toLocaleString()}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p style={ui.muted}>지급 기준은 &quot;구독 플랜&quot; 탭에서 바꿉니다.</p>
        </div>
      </div>

      <CaptionsCostPanel api={api} />
      <AiUsageLog days={days} />
      {data.truncated && (
        <p style={ui.muted}>기록이 많아 최근 5만 건까지만 집계했습니다.</p>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={ui.card}>
      <div style={ui.cardLabel}>{label}</div>
      <div style={ui.cardValue}>{value}</div>
      {sub && <div style={ui.cardSub}>{sub}</div>}
    </div>
  );
}

/** 90 → "1분 30초". */
function lengthLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return [minutes > 0 && `${minutes}분`, rest > 0 && `${rest}초`].filter(Boolean).join(" ");
}

function usd(v: number): string {
  if (v === 0) return "$0";
  if (v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}
