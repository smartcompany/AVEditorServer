"use client";

import { useCallback, useEffect, useState } from "react";

import type { AdProfit } from "@/lib/ad-profit";

import AdProfitPanel, { profitColor } from "./AdProfitPanel";
import { signedUsd, usd } from "./money";
import { ui } from "./ui";

type Paid = "ad" | "credits" | "pass" | "free" | "run";

type Call = {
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
  paid: Paid;
  credits: number;
  refundedCredits: number;
  results: number;
  language: string | null;
  sound: boolean;
  debug: boolean;
};

type User = {
  installId: string;
  platform: string | null;
  appVersion: string | null;
  calls: number;
  costUsd: number;
  seconds: number;
  credits: number;
  byAction: Record<string, { calls: number; costUsd: number; credits: number }>;
  byPaid: Record<Paid, number>;
  debug: boolean;
  first: string;
  last: string;
};

type UsageData = {
  actions: { id: string; label: string }[];
  totals: { action: string; calls: number; costUsd: number; credits: number; users: number }[];
  calls: Call[];
  callCount: number;
  users: User[];
  adProfit: AdProfit;
  truncated: boolean;
};

const PAID_LABELS: Record<Paid, string> = {
  ad: "광고",
  credits: "크레딧",
  pass: "무료 1회권",
  free: "무료 기능",
  run: "같은 실행(결제됨)",
};

/**
 * Per-call AI log: every call with its action, user, payment and cost, plus
 * per-user totals by action. Click a user to see only their calls.
 */
export default function AiUsageLog({ days }: { days: number }) {
  const [action, setAction] = useState("");
  const [install, setInstall] = useState("");
  const [installDraft, setInstallDraft] = useState("");
  const [withDebug, setWithDebug] = useState(true);
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const q = new URLSearchParams({ days: String(days), limit: "300" });
    if (action) q.set("action", action);
    if (install) q.set("install", install);
    if (!withDebug) q.set("debug", "0");
    try {
      const res = await fetch(`/api/ai-usage?${q}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setError(`${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      setData(json as UsageData);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [days, action, install, withDebug]);

  useEffect(() => {
    void load();
  }, [load]);

  const label = (id: string) => data?.actions.find((a) => a.id === id)?.label ?? id;
  const pickUser = (id: string) => {
    setInstall(id);
    setInstallDraft(id);
  };

  return (
    <div style={{ ...ui.panel, marginTop: 16 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>AI 사용 기록 (건별)</h3>
      <div style={{ ...ui.actions, marginBottom: 12 }}>
        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          style={{ ...ui.input, width: 160 }}
        >
          <option value="">모든 액션</option>
          {data?.actions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <input
          placeholder="사용자 (install id)"
          value={installDraft}
          onChange={(e) => setInstallDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") setInstall(installDraft.trim());
          }}
          style={{ ...ui.input, width: 300 }}
        />
        <button type="button" onClick={() => setInstall(installDraft.trim())} style={ui.btnGhost}>
          찾기
        </button>
        {install && (
          <button type="button" onClick={() => pickUser("")} style={ui.btnGhost}>
            사용자 필터 해제
          </button>
        )}
        <label style={{ ...ui.muted, display: "flex", gap: 6, alignItems: "center" }}>
          <input
            type="checkbox"
            checked={withDebug}
            onChange={(e) => setWithDebug(e.target.checked)}
          />
          디버그 빌드 포함
        </label>
        <button type="button" onClick={() => void load()} style={ui.btnGhost}>
          {loading ? "불러오는 중…" : "새로고침"}
        </button>
      </div>

      {error && <p style={ui.muted}>불러오기 실패: {error}</p>}
      {data && (
        <>
          {data.totals.length > 0 && (
            <div style={ui.cards}>
              {data.totals.map((t) => (
                <div key={t.action} style={ui.card}>
                  <div style={ui.cardLabel}>{label(t.action)}</div>
                  <div style={ui.cardValue}>{usd(t.costUsd)}</div>
                  <div style={ui.cardSub}>
                    {t.calls.toLocaleString()}회 · {t.users}명 · 크레딧 {t.credits.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}

          <AdProfitPanel profit={data.adProfit} label={label} />

          <h3 style={ui.h3}>사용자별 ({data.users.length}명, 비용 많은 순)</h3>
          {data.users.length === 0 ? (
            <p style={ui.muted}>기록이 없습니다.</p>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: 360, overflowY: "auto" }}>
              <table style={ui.table}>
                <thead>
                  <tr>
                    <th style={ui.th}>사용자</th>
                    <th style={ui.th}>액션별 횟수</th>
                    <th style={ui.th}>결제</th>
                    <th style={ui.th}>호출</th>
                    <th style={ui.th}>크레딧</th>
                    <th style={ui.th}>예상 비용</th>
                    <th style={ui.th}>광고 손익</th>
                    <th style={ui.th}>마지막</th>
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((u) => (
                    <tr
                      key={u.installId}
                      onClick={() => pickUser(u.installId)}
                      style={{ cursor: "pointer" }}
                      title="이 사용자의 기록만 보기"
                    >
                      <td style={ui.td}>
                        <span style={ui.listId}>{u.installId}</span>
                        <div style={ui.muted}>
                          {u.platform ?? "-"} {u.appVersion ?? ""}
                          {u.debug ? " · 디버그" : ""}
                        </div>
                      </td>
                      <td style={ui.td}>
                        {Object.entries(u.byAction)
                          .map(([id, a]) => `${label(id)} ${a.calls}`)
                          .join(" · ")}
                      </td>
                      <td style={ui.td}>
                        {(Object.keys(u.byPaid) as Paid[])
                          .filter((k) => u.byPaid[k] > 0)
                          .map((k) => `${PAID_LABELS[k]} ${u.byPaid[k]}`)
                          .join(" · ")}
                      </td>
                      <td style={ui.td}>{u.calls.toLocaleString()}</td>
                      <td style={ui.td}>{u.credits.toLocaleString()}</td>
                      <td style={ui.td}>{usd(u.costUsd)}</td>
                      <ProfitCell value={data.adProfit.byUser[u.installId]?.profitUsd} />
                      <td style={ui.td}>{when(u.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 style={ui.h3}>
            호출 기록 (최근 {Math.min(data.calls.length, data.callCount).toLocaleString()}건 /{" "}
            {data.callCount.toLocaleString()}건)
          </h3>
          {data.calls.length === 0 ? (
            <p style={ui.muted}>기록이 없습니다.</p>
          ) : (
            <div style={{ overflowX: "auto", maxHeight: 480, overflowY: "auto" }}>
              <table style={ui.table}>
                <thead>
                  <tr>
                    <th style={ui.th}>시간</th>
                    <th style={ui.th}>액션</th>
                    <th style={ui.th}>사용자</th>
                    <th style={ui.th}>결제</th>
                    <th style={ui.th}>크레딧</th>
                    <th style={ui.th}>오디오</th>
                    <th style={ui.th}>결과</th>
                    <th style={ui.th}>토큰 입력/출력</th>
                    <th style={ui.th}>예상 비용</th>
                    <th style={ui.th}>모델</th>
                  </tr>
                </thead>
                <tbody>
                  {data.calls.map((c, i) => (
                    <tr key={`${c.at}-${i}`}>
                      <td style={ui.td}>
                        {when(c.at)}
                        {c.debug && <div style={ui.muted}>디버그</div>}
                      </td>
                      <td style={ui.td}>
                        {label(c.action)}
                        {c.sound && <div style={ui.muted}>소리 포함</div>}
                      </td>
                      <td
                        style={{ ...ui.td, cursor: "pointer" }}
                        onClick={() => pickUser(c.installId)}
                        title="이 사용자의 기록만 보기"
                      >
                        <span style={ui.listId}>{c.installId.slice(0, 8)}</span>
                        <div style={ui.muted}>
                          {c.platform ?? "-"} {c.appVersion ?? ""}
                        </div>
                      </td>
                      <td style={ui.td}>{PAID_LABELS[c.paid]}</td>
                      <td style={ui.td}>
                        {c.credits > 0 ? c.credits : "-"}
                        {c.refundedCredits > 0 && (
                          <div style={ui.muted}>환불 {c.refundedCredits}</div>
                        )}
                      </td>
                      <td style={ui.td}>{c.seconds.toFixed(1)}초</td>
                      <td style={ui.td}>
                        {c.results}개{c.language ? ` · ${c.language}` : ""}
                      </td>
                      <td style={ui.td}>
                        {c.inputTokens.toLocaleString()} / {c.outputTokens.toLocaleString()}
                      </td>
                      <td style={ui.td}>{usd(c.costUsd)}</td>
                      <td style={ui.td}>
                        <span style={ui.listId}>{c.model ?? "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={ui.muted}>
            서버가 AI 호출마다 한 줄씩 기록합니다(앱이 보낸 값이 아님). 시간은 이 브라우저 기준입니다.
            {data.truncated ? " 기록이 너무 많아 일부만 봅니다. 기간을 줄여 주세요." : ""}
          </p>
        </>
      )}
    </div>
  );
}

/** Ad income minus AI cost; "-" when none of the user's ads or calls count. */
function ProfitCell({ value }: { value: number | undefined }) {
  if (value === undefined) return <td style={ui.td}>-</td>;
  return <td style={{ ...ui.td, color: profitColor(value) }}>{signedUsd(value)}</td>;
}

function when(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
