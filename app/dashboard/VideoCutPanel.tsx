import { VIDEO_CUT_KINDS, VIDEO_CUT_STEPS, type VideoCutUsage } from "@/lib/video-cut-usage";

import { pct, ui } from "./ui";

const GROUPS = [
  { key: "all", label: "전체" },
  { key: "ios", label: "iOS" },
  { key: "android", label: "Android" },
  { key: "fresh", label: "새로 설치한 기기" },
] as const;

const right = { textAlign: "right" } as const;

/** Home "미디어 자르기" (사용자 흐름 tab). */
export default function VideoCutPanel({ usage }: { usage: VideoCutUsage }) {
  const { steps, kinds } = usage;
  const { opened, saved } = steps.all;
  return (
    <div style={ui.panel}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>미디어 자르기 (기기 수 · 버튼 누름 대비)</h3>
      <p style={ui.muted}>
        기존 사용자도 포함합니다. 위의 단계별 도달은 편집기 기준이라, 여기서 저장까지 마친 사람도 영상 선택에서
        멈춘 것으로 보입니다.
      </p>
      {opened === 0 ? (
        <p style={ui.muted}>아직 데이터가 없습니다</p>
      ) : (
        <>
          <table style={ui.table}>
            <thead>
              <tr>
                <th style={ui.th}>단계</th>
                {GROUPS.map((g) => (
                  <th key={g.key} style={{ ...ui.th, ...right }}>
                    {g.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {VIDEO_CUT_STEPS.map((s) => (
                <tr key={s.key}>
                  <td style={ui.td}>{s.label}</td>
                  {GROUPS.map((g) => (
                    <td key={g.key} style={{ ...ui.td, ...right }}>
                      {steps[g.key][s.key]}{" "}
                      <span style={ui.muted}>{pct(steps[g.key][s.key], steps[g.key].opened)}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ ...ui.muted, marginTop: 12 }}>
            저장한 기능 (저장한 기기 대비):{" "}
            {VIDEO_CUT_KINDS.map((k) => `${k.label} ${kinds[k.key]} (${pct(kinds[k.key], saved)})`).join(" · ")}
          </p>
          <p style={ui.muted}>
            편집기도 쓴 기기 {usage.alsoEditor} ({pct(usage.alsoEditor, opened)}) · 영상을 고르고 저장하지 않은 기기{" "}
            {usage.leftUnsaved} ({pct(usage.leftUnsaved, steps.all.picked)})
          </p>
        </>
      )}
    </div>
  );
}
