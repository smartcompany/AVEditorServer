import { Bar, pct1 } from "./parts";
import { ui } from "./ui";

type UsageRow = {
  id: string;
  premium: boolean;
  taps: number;
  tappers: number;
  exports: number;
  exporters: number;
};

export type Usage = {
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

const RATIO_LABELS: Record<string, string> = {
  original: "원본",
  vertical: "9:16 세로",
  portrait: "4:5",
  square: "1:1",
  wide: "16:9 가로",
};

/** Looks people tried vs. kept in exported videos — counted by devices. */
export function UsagePanels({ usage }: { usage: Usage }) {
  const kept = usage.exportsWithLists;
  return (
    <>
      <div style={ui.panel}>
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
      <div style={{ ...ui.split, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <UsageTable title="전환 효과" rows={usage.transitions} />
        <UsageTable title="텍스트 효과·템플릿" rows={usage.text} />
      </div>
      <div style={{ ...ui.split, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <UsageTable
          title="자동 컷 테마"
          rows={usage.autoCut}
          note="처음 보여 준 테마도 눌러 봄에 들어가요. 영상에 넣음은 다음 앱 버전부터 남아요."
        />
        <UsageTable title="동영상 효과" rows={usage.effects} />
        <UsageTable title="색감" rows={usage.looks} />
      </div>
      <div style={{ ...ui.split, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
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

export function ReachPanel({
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
    <div style={{ ...ui.panel}}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>알림 허용 상태 (기기 수)</h3>
      {total === 0 ? (
        <p style={ui.muted}>아직 데이터가 없습니다. 다음 앱 버전부터 남아요.</p>
      ) : (
        ACCESS_LABELS.map(([state, label]) => (
          <div key={state} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
              <span>{label}</span>
              <span>
                {access[state] ?? 0}대 · {pct1(access[state] ?? 0, total)}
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
