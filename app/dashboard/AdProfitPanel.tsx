import type { AdProfit, AdProfitSums } from "@/lib/ad-profit";

import { signedUsd, usd } from "./money";
import { ui } from "./ui";

/** Ad income minus AI cost: totals, per AI feature and per day. */
export default function AdProfitPanel({
  profit,
  label,
}: {
  profit: AdProfit;
  /** Name of an AI action. */
  label: (action: string) => string;
}) {
  const { ai } = profit;
  const otherUsd = profit.otherAds.reduce((sum, o) => sum + o.adUsd, 0);
  if (profit.since.length === 0) {
    return (
      <>
        <h3 style={ui.h3}>광고 수입 − AI 비용</h3>
        <p style={ui.muted}>
          아직 광고 수입 기록이 없습니다. 광고 수입을 보내는 앱 버전이 나가고, AdMob 계정
          설정에서 &quot;노출 수준 광고 수익&quot;이 켜져 있어야 쌓입니다.
        </p>
      </>
    );
  }
  return (
    <>
      <h3 style={ui.h3}>광고 수입 − AI 비용</h3>
      <div style={ui.cards}>
        <Card
          name="AI 광고 수입"
          value={usd(ai.adUsd)}
          sub={`광고 ${ai.adsShown}번 · 금액 확인 ${ai.adsPaid}번`}
        />
        <Card
          name="광고로 쓴 AI 비용"
          value={usd(ai.adCostUsd)}
          sub={`AI 호출 ${ai.adCalls}번`}
        />
        <Card
          name="무료로 준 AI 비용"
          value={usd(ai.freeCostUsd)}
          sub={`AI 호출 ${ai.freeCalls}번 (무료 1회권 등)`}
        />
        <Card
          name="AI 손익"
          value={signedUsd(ai.profitUsd)}
          color={profitColor(ai.profitUsd)}
          sub={
            profit.otherAds.length > 0
              ? `다른 광고 수입 ${usd(otherUsd)}까지 더하면 ${signedUsd(ai.profitUsd + otherUsd)}`
              : undefined
          }
        />
      </div>

      <Table
        first="기능"
        rows={profit.byAction.map((a) => ({ name: label(a.action), sums: a }))}
      />
      {profit.otherAds.length > 0 && (
        <p style={ui.muted}>
          AI를 쓰지 않는 광고:{" "}
          {profit.otherAds
            .map((o) => `${o.label} ${o.adsShown}번 ${usd(o.adUsd)}`)
            .join(" · ")}
        </p>
      )}
      <Table
        first="날짜 (한국 시간)"
        rows={profit.byDay.map((d) => ({ name: d.day, sums: d }))}
      />
      <p style={ui.muted}>
        광고 수입은 AdMob이 광고마다 앱에 알려준 값(달러)이라 실제 정산액과 조금 다를 수 있습니다.
        크레딧으로 쓴 AI와 디버그 빌드는 뺐습니다. 집계 시작:{" "}
        {profit.since
          .map(
            (s) =>
              `${s.platform} ${new Date(s.at).toLocaleDateString("ko-KR")} (${s.appVersion ?? "-"} 이후 버전)`,
          )
          .join(", ")}
        .
        {profit.otherCurrency > 0 &&
          ` 달러가 아닌 광고 수입 ${profit.otherCurrency}건은 넣지 않았습니다.`}
      </p>
    </>
  );
}

function Table({ first, rows }: { first: string; rows: { name: string; sums: AdProfitSums }[] }) {
  if (rows.length === 0) return null;
  return (
    <div style={{ overflowX: "auto", maxHeight: 320, overflowY: "auto", marginTop: 12 }}>
      <table style={ui.table}>
        <thead>
          <tr>
            <th style={ui.th}>{first}</th>
            <th style={ui.th}>광고</th>
            <th style={ui.th}>광고 수입</th>
            <th style={ui.th}>광고 1번 평균</th>
            <th style={ui.th}>광고로 쓴 AI</th>
            <th style={ui.th}>무료로 준 AI</th>
            <th style={ui.th}>손익</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ name, sums: s }) => (
            <tr key={name}>
              <td style={ui.td}>{name}</td>
              <td style={ui.td}>{s.adsShown.toLocaleString()}번</td>
              <td style={ui.td}>{usd(s.adUsd)}</td>
              <td style={ui.td}>{s.adsPaid > 0 ? usd(s.adUsd / s.adsPaid) : "-"}</td>
              <td style={ui.td}>
                {usd(s.adCostUsd)}
                <div style={ui.muted}>{s.adCalls.toLocaleString()}번</div>
              </td>
              <td style={ui.td}>
                {usd(s.freeCostUsd)}
                <div style={ui.muted}>{s.freeCalls.toLocaleString()}번</div>
              </td>
              <td style={{ ...ui.td, color: profitColor(s.profitUsd) }}>
                {signedUsd(s.profitUsd)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Card({
  name,
  value,
  sub,
  color,
}: {
  name: string;
  value: string;
  sub?: string;
  color?: string;
}) {
  return (
    <div style={ui.card}>
      <div style={ui.cardLabel}>{name}</div>
      <div style={{ ...ui.cardValue, ...(color ? { color } : {}) }}>{value}</div>
      {sub && <div style={ui.cardSub}>{sub}</div>}
    </div>
  );
}

export function profitColor(v: number): string | undefined {
  if (v === 0) return undefined;
  return v > 0 ? "#6ee7a8" : "#ff8a8a";
}
