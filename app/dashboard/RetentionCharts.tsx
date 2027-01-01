"use client";

import { useState } from "react";
import { ui } from "./ui";

export type CurvePoint = { day: number; eligible: number; returned: number };
export type CohortRow = { day: string; installs: number; days?: (number | null)[] };

const LINE = "#338ced";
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
export function RetentionCurve({ points }: { points: CurvePoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const line = points.filter(drawn);
  const days = points.length - 1;
  // Day 0 is always 100%; scale to the highest later day so the tail is readable.
  const peak = Math.max(0.01, ...line.map((p) => rate(p) ?? 0));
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

  if (!line.length) {
    return <p style={ui.muted}>다음 날을 맞은 설치가 아직 {MIN_ELIGIBLE}대가 안 돼요.</p>;
  }
  const path = line.map((p, i) => `${i ? "L" : "M"}${x(p.day)},${y(rate(p)!)}`).join("");
  const last = line[line.length - 1];
  const hovered = line.find((p) => p.day === hover);

  return (
    <div style={{ position: "relative" }}>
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
        <path d={path} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" />
        {/* A single day has no line to draw. */}
        {line.length === 1 ? <circle cx={x(last.day)} cy={y(rate(last)!)} r={4.5} fill={LINE} /> : null}
        {hovered ? (
          <circle
            cx={x(hovered.day)}
            cy={y(rate(hovered)!)}
            r={4.5}
            fill={LINE}
            stroke={SURFACE}
            strokeWidth={2}
          />
        ) : null}
        <text x={x(last.day) + 8} y={y(rate(last)!) + 4} fill={TEXT} fontSize={11}>
          {pctText(rate(last)!)}
        </text>
      </svg>
      {hovered ? (
        <div
          style={{
            position: "absolute",
            top: 28,
            left: `${(Math.min(x(hovered.day), W - R - 150) / W) * 100}%`,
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
          <span style={{ color: TEXT_2 }}>{hovered.day}일째</span> {pctText(rate(hovered)!)} (
          {hovered.returned}/{hovered.eligible})
        </div>
      ) : null}
      <p style={ui.muted}>
        그날을 맞은 설치만으로 계산해요. 설치가 {MIN_ELIGIBLE}대 미만인 날은 빼고, 대수가 적은 뒷날은 크게
        흔들릴 수 있어요.
      </p>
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
