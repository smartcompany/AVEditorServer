import type { CrashReport } from "@/lib/retention";

import { ui } from "./ui";

const CONSOLE_URL =
  "https://console.firebase.google.com/project/aveditor-shorts/crashlytics";

const KIND_LABELS: Record<CrashReport["list"][number]["kind"], string> = {
  closed: "앱 꺼짐",
  error: "오류 (앱은 켜져 있음)",
};

/** Crashes with who, where and what they did just before (사용자 흐름 tab). */
export default function CrashPanel({ crashes }: { crashes: CrashReport }) {
  return (
    <div style={{ ...ui.panel, ...(crashes.total > 0 ? { borderColor: "#5a2a2a" } : {}) }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>
        크래시{" "}
        {crashes.total > 0 && (
          <span style={{ color: "#ff8a8a" }}>
            앱 꺼짐 {crashes.closed}건 · 오류 {crashes.total - crashes.closed}건 · 기기{" "}
            {crashes.devices}대
          </span>
        )}
      </h3>
      {crashes.list.length === 0 ? (
        <p style={ui.muted}>이 기간에 기록된 크래시가 없습니다</p>
      ) : (
        <div style={{ overflowX: "auto", maxHeight: 420, overflowY: "auto" }}>
          <table style={ui.table}>
            <thead>
              <tr>
                <th style={ui.th}>시간</th>
                <th style={ui.th}>종류</th>
                <th style={ui.th}>사용자</th>
                <th style={ui.th}>화면</th>
                <th style={ui.th}>직전 행동 (오래된 순)</th>
                <th style={ui.th}>내용</th>
              </tr>
            </thead>
            <tbody>
              {crashes.list.map((c, i) => (
                <tr key={`${c.install}-${c.at}-${i}`}>
                  <td style={ui.td}>
                    {new Date(c.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
                  </td>
                  <td style={ui.td}>{KIND_LABELS[c.kind]}</td>
                  <td style={ui.td}>
                    <span style={ui.listId}>{c.install}</span>
                    <div style={ui.muted}>
                      {c.platform ?? "-"} {c.version ?? ""}
                    </div>
                  </td>
                  <td style={ui.td}>{c.screen ?? "-"}</td>
                  <td style={ui.td}>{c.before.join(" → ") || "-"}</td>
                  <td style={ui.td}>{c.detail ?? "Firebase에서 확인"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p style={ui.muted}>
        앱이 꺼진 크래시는 그 사용자가 앱을 다시 켤 때 기록됩니다. 다시 켜지 않은 사용자는 나오지
        않습니다. 이 기능이 들어간 앱 버전부터 쌓입니다. 코드 위치 같은 자세한 내용은{" "}
        <a href={CONSOLE_URL} target="_blank" rel="noreferrer" style={{ color: "#4cc9f0" }}>
          Firebase Crashlytics
        </a>
        에서 봅니다.
      </p>
    </div>
  );
}
