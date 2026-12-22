"use client";

import { useState } from "react";
import { ui } from "./ui";

export type CurvePoint = { day: number; eligible: number; returned: number };
export type Platform = "all" | "ios" | "android";
export type CohortRow = { day: string; installs: number; days?: (number | null)[] };

/** Categorical slots 1–3 for the dark surface (validated: dataviz palette). */
const SERIES: { key: Platform; label: string; color: string }[] = [
  { key: "all", label: "전체", color: "#338ced" },
  { key: "ios", label: "iOS", color: "#e76624" },
  { key: "android", label: "Android", color: "#00a888" },
];
const SURFACE = "#151923";
const TEXT = "#f4f6fb";
const TEXT_2 = "#8b93a7";
const GRID = "#2a3142";
/** Sequential: the blue slot over the surface, more = brighter. */
const HEAT = [51, 140, 237];

/** Fewer installs than this on a day: too noisy to draw. */
const MIN_ELIGIBLE = 5;

const rate = (p: CurvePoint) => (p.eligible > 0 ? p.returned / p.eligible : null);
const drawn = (p: CurvePoint) => p.day > 0 && p.eligible >= MIN_ELIGIBLE;

/** Round axis top and step (1/2/5 steps), at most 5 gridlines. */
function niceAxis(peak: number): { top: number; step: number } {
  for (const step of [0.01, 0.02, 0.05, 0.1, 0.2, 0.25]) {
    const top = Math.max(step, Math.ceil(peak / step) * step);
    if (top / step <= 5) return { top: Math.min(1, top), step };
  }
  return { top: 1, step: 0.25 };
}
const pctText = (v: number) => `${(v * 100).toFixed(v < 0.1 && v > 0 ? 1 : 0)}%`;

/** Day-N retention line chart, like Firebase's retention view. */
export function RetentionCurve({ curve }: { curve: Record<Platform, CurvePoint[]> }) {
  const [hover, setHover] = useState<number | null>(null);
  const series = SERIES.filter((s) => curve[s.key]?.some(drawn));
  const days = curve.all.length - 1;
  // Day 0 is always 100%; scale to the highest later day so the tail is readable.
  const peak = Math.max(
    0.01,
    ...series.flatMap((s) => curve[s.key].filter(drawn).map((p) => rate(p) ?? 0)),
  );
  const { top, step } = niceAxis(peak * 1.1);

  const W = 720;
  const H = 260;
  const L = 44;
  const R = 72;
  const T = 12;
  const B = 28;
  const x = (d: number) => L + ((W - L - R) * (d - 1)) / Math.max(1, days - 1);
  const y = (v: number) => T + (H - T - B) * (1 - Math.min(v, top) / top);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const lines = series.map((s) => {
    const pts = curve[s.key].filter(drawn);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.day)},${y(rate(p)!)}`).join("");
    return { ...s, pts, d };
  });
  // End labels: nudge apart when two lines finish close together.
  const ends = lines
    .filter((l) => l.pts.length)
    .map((l) => ({ ...l, ly: y(rate(l.pts[l.pts.length - 1])!) }))
    .sort((a, b) => a.ly - b.ly);
  for (let i = 1; i < ends.length; i++) {
    if (ends[i].ly - ends[i - 1].ly < 14) ends[i].ly = ends[i - 1].ly + 14;
  }
  // Keep the end labels above the day axis.
  for (let i = ends.length - 1; i >= 0; i--) {
    const floor = H - B - 6 - (ends.length - 1 - i) * 14;
    if (ends[i].ly > floor) ends[i].ly = floor;
  }

  if (!series.length) {
    return <p style={ui.muted}>다음 날을 맞은 설치가 아직 {MIN_ELIGIBLE}명이 안 돼요.</p>;
  }

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", gap: 14, fontSize: 12, color: TEXT_2, margin: "0 0 6px" }}>
        {series.map((s) => (
          <span key={s.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 14, height: 2, background: s.color, borderRadius: 1 }} />
            {s.label}
          </span>
        ))}
        <span>· 1일째부터 (0일째는 항상 100%) · 설치 {MIN_ELIGIBLE}명 미만인 날은 빼요</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: "100%", maxWidth: W, display: "block" }}
        role="img"
        aria-label="설치 후 N일째 다시 실행한 비율"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          const d = Math.round(1 + ((px - L) / (W - L - R)) * (days - 1));
          setHover(d >= 1 && d <= days ? d : null);
        }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            <text x={L - 8} y={y(v) + 4} fill={TEXT_2} fontSize={11} textAnchor="end">
              {Math.round(v * 100)}%
            </text>
          </g>
        ))}
        {Array.from({ length: days }, (_, i) => i + 1)
          .filter((d) => d === 1 || d % 2 === 1 || d === days)
          .map((d) => (
            <text key={d} x={x(d)} y={H - 8} fill={TEXT_2} fontSize={11} textAnchor="middle">
              {d}일
            </text>
          ))}
        {hover != null ? (
          <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke={TEXT_2} strokeWidth={1} />
        ) : null}
        {/* "전체" drawn last, on top: with one platform it is the same line. */}
        {[...lines].reverse().map((l) => (
          <path key={l.key} d={l.d} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" />
        ))}
        {lines.map((l) =>
          l.pts
            .filter((p) => p.day === hover)
            .map((p) => (
              <circle
                key={`${l.key}${p.day}`}
                cx={x(p.day)}
                cy={y(rate(p)!)}
                r={4.5}
                fill={l.color}
                stroke={SURFACE}
                strokeWidth={2}
              />
            )),
        )}
        {ends.map((l) => (
          <text key={l.key} x={x(l.pts[l.pts.length - 1].day) + 8} y={l.ly + 4} fill={TEXT} fontSize={11}>
            {l.label} {pctText(rate(l.pts[l.pts.length - 1])!)}
          </text>
        ))}
      </svg>
      {hover != null ? (
        <div
          style={{
            position: "absolute",
            top: 28,
            left: `${(Math.min(x(hover), W - R - 150) / W) * 100}%`,
            background: "#0b0d12",
            border: `1px solid ${GRID}`,
            borderRadius: 8,
            padding: "6px 10px",
            fontSize: 12,
            color: TEXT,
            pointerEvents: "none",
            whiteSpace: "nowrap",
          }}
        >
          <div style={{ color: TEXT_2, marginBottom: 2 }}>설치 {hover}일째</div>
          {lines.map((l) => {
            const p = curve[l.key][hover];
            const v = p ? rate(p) : null;
            return (
              <div key={l.key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: l.color }} />
                {l.label} {v == null ? "–" : `${pctText(v)} (${p.returned}/${p.eligible})`}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Install-day × day-N grid, shaded by the share that came back. */
export function CohortHeatmap({ cohorts }: { cohorts: CohortRow[] }) {
  const rows = cohorts.filter((c) => c.days?.length);
  if (!rows.length) return null;
  const n = rows[0].days!.length;
  // Shade against the best cell so low rates still show differences.
  const best = Math.max(
    0.01,
    ...rows.flatMap((c) => c.days!.slice(1).map((v) => (v != null && c.installs ? v / c.installs : 0))),
  );
  const cell: React.CSSProperties = { ...ui.td, textAlign: "center", padding: "4px 6px", fontSize: 11 };
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ ...ui.table, marginTop: 8, borderCollapse: "separate", borderSpacing: 2 }}>
        <thead>
          <tr>
            <th style={ui.th}>설치일 (UTC)</th>
            <th style={{ ...ui.th, textAlign: "right" }}>설치</th>
            {Array.from({ length: n - 1 }, (_, i) => (
              <th key={i} style={{ ...ui.th, textAlign: "center" }}>
                {i + 1}일
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.day}>
              <td style={ui.td}>{c.day}</td>
              <td style={{ ...ui.td, textAlign: "right" }}>{c.installs}</td>
              {c.days!.slice(1).map((v, i) => {
                if (v == null) return <td key={i} style={{ ...cell, color: GRID }} />;
                const share = c.installs ? v / c.installs : 0;
                const a = v === 0 ? 0.06 : 0.25 + 0.75 * Math.min(1, share / best);
                return (
                  <td
                    key={i}
                    title={`${c.day} 설치 ${c.installs}명 중 ${i + 1}일째 ${v}명`}
                    style={{
                      ...cell,
                      background: `rgba(${HEAT.join(",")},${a})`,
                      color: a > 0.6 ? "#0b0d12" : TEXT,
                      borderRadius: 4,
                    }}
                  >
                    {v === 0 ? "0" : pctText(share)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p style={ui.muted}>
        칸 색이 진할수록 많이 돌아왔어요 (가장 높은 {pctText(best)}가 가장 진하게). 빈 칸은 아직 그날이 안
        됐어요.
      </p>
    </div>
  );
}
