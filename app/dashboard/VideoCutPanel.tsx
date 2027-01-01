import { VIDEO_CUT_KINDS, VIDEO_CUT_STEPS, type VideoCutUsage } from "@/lib/video-cut-usage";

import { StepBars } from "./parts";
import { pct, ui } from "./ui";

/** Home "미디어 자르기" (사용자 흐름 tab). */
export default function VideoCutPanel({ usage }: { usage: VideoCutUsage }) {
  const steps = usage.steps.all;
  return (
    <div style={ui.panel}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>미디어 자르기</h3>
      {steps.opened === 0 ? (
        <p style={ui.muted}>아직 데이터가 없습니다</p>
      ) : (
        <>
          <StepBars
            steps={VIDEO_CUT_STEPS.map((s) => ({ ...s, count: steps[s.key] }))}
            base={steps.opened}
            color="#4cc9f0"
          />
          <p style={ui.muted}>
            버튼을 누른 기기 대비 비율이고, 기존 사용자도 포함합니다 (새로 설치한 기기 {usage.steps.fresh.opened}
            대).
          </p>
          <p style={ui.muted}>
            저장한 기능:{" "}
            {VIDEO_CUT_KINDS.map(
              (k) => `${k.label} ${usage.kinds[k.key]}대 (${pct(usage.kinds[k.key], steps.saved)})`,
            ).join(" · ")}
          </p>
          <p style={ui.muted}>
            편집기도 쓴 기기 {usage.alsoEditor}대 · 영상을 고르고 저장하지 않은 기기 {usage.leftUnsaved}대
          </p>
        </>
      )}
    </div>
  );
}
