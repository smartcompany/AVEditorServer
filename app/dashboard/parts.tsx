import { ui } from "./ui";

/** Pieces shared by the revenue and user-flow tabs. */

export type TotalRow = { event: string; events: number; installs: number };
export type DailyRow = { day: string; event: string; events: number; installs: number };
export type Count = { key: string; count: number };

/** Share with one decimal; "–" when there is nothing to divide by. */
export function pct1(part: number, whole: number): string {
  if (!whole) return "–";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const width = max > 0 && value > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div style={{ background: "#0b0d12", borderRadius: 6, height: 10, width: "100%" }}>
      <div style={{ width: `${width}%`, height: "100%", borderRadius: 6, background: color }} />
    </div>
  );
}

export function Card({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div style={ui.card}>
      <div style={ui.cardLabel}>{label}</div>
      <div style={ui.cardValue}>{value.toLocaleString()}</div>
      {sub && <div style={ui.cardSub}>{sub}</div>}
    </div>
  );
}

export function DailyTable({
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

/** One bar per step: devices and their share of [base]. */
export function StepBars({
  steps,
  base,
  color,
}: {
  steps: { key: string; label: string; count: number }[];
  base: number;
  color: string;
}) {
  const max = Math.max(base, ...steps.map((s) => s.count), 1);
  return (
    <>
      {steps.map((step) => (
        <div key={step.key} style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
            <span>{step.label}</span>
            <span>
              {step.count.toLocaleString()}대 · {pct1(step.count, base)}
            </span>
          </div>
          <Bar value={step.count} max={max} color={color} />
        </div>
      ))}
    </>
  );
}

export function CountTable({ title, rows, empty }: { title: string; rows: Count[]; empty?: string }) {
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
