"use client";

import { useEffect, useState } from "react";

import { ui } from "./ui";

type SceneConfig = { sound: boolean; updatedAt?: string };

const URL = "/api/captions/scene/config";

/** On/off: do apps send the video's sound for AI scene captions. */
export default function SceneSoundPanel() {
  const [config, setConfig] = useState<SceneConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = async (init?: RequestInit) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(URL, { cache: "no-store", ...init });
      const json = await res.json();
      if (!res.ok) {
        setError(`${json.error ?? res.status} ${json.message ?? ""}`);
        return;
      }
      setConfig(json as SceneConfig);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void request();
  }, []);

  const set = (sound: boolean) =>
    request({
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sound }),
    });

  return (
    <div style={{ ...ui.panel, marginTop: 16 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>AI 장면 자막 · 영상 소리 보내기</h3>
      <div style={ui.actions}>
        {[true, false].map((on) => (
          <button
            key={String(on)}
            type="button"
            disabled={busy || config === null || config.sound === on}
            onClick={() => void set(on)}
            style={config?.sound === on ? ui.btnPrimary : ui.btnGhost}
          >
            {on ? "켜기" : "끄기"}
          </button>
        ))}
        <span style={ui.muted}>
          {config === null
            ? busy
              ? "불러오는 중…"
              : ""
            : `지금 ${config.sound ? "켜짐: 화면과 소리를 보냅니다" : "꺼짐: 화면만 보냅니다"}${
                config.updatedAt
                  ? ` (${new Date(config.updatedAt).toLocaleString("ko-KR")} 변경)`
                  : ""
              }`}
        </span>
      </div>
      {error && <p style={ui.muted}>실패: {error}</p>}
      <p style={ui.muted}>
        켜면 AI가 말소리와 현장 소리까지 듣고 자막을 씁니다. 비용은 영상 1분에 약 $0.0005 더 듭니다.
        앱은 자막을 만들 때마다 이 값을 확인하므로 바꾸면 다음 자막부터 바로 적용됩니다. 이 기능이
        없는 예전 앱은 항상 화면만 보냅니다.
      </p>
    </div>
  );
}
