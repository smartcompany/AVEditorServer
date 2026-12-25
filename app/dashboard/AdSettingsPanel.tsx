"use client";

import { useEffect, useState } from "react";
import { ui } from "./ui";

const CHOICES = Array.from({ length: 10 }, (_, i) => i + 1);

/** 수익 tab: most ads one export asks for (app reads it from /api/settings). */
export default function AdSettingsPanel() {
  const [saved, setSaved] = useState<number | null>(null);
  const [value, setValue] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void fetch("/api/settings/ads", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const json = (await r.json()) as { exportMaxAds: number };
        setSaved(json.exportMaxAds);
        setValue(json.exportMaxAds);
      })
      .catch((e) => setMessage(`불러오기 실패: ${String(e)}`));
  }, []);

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/settings/ads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exportMaxAds: value }),
      });
      if (!r.ok) throw new Error(String(r.status));
      setSaved(value);
      setMessage("저장했습니다. 다음 내보내기부터 적용됩니다.");
    } catch (e) {
      setMessage(`저장 실패: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ ...ui.panel, marginBottom: 16 }}>
      <h3 style={{ ...ui.h3, marginTop: 0 }}>내보내기 광고 설정</h3>
      <div style={{ ...ui.checkRow, marginBottom: 4 }}>
        <label htmlFor="export-max-ads">한 번 내보낼 때 광고 최대 개수</label>
        <select
          id="export-max-ads"
          value={value ?? ""}
          disabled={value == null || busy}
          onChange={(e) => setValue(Number(e.target.value))}
          style={ui.input}
        >
          {CHOICES.map((n) => (
            <option key={n} value={n}>
              {n}개
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || value == null || value === saved}
          onClick={() => void save()}
          style={{ ...ui.btnPrimary, opacity: busy || value === saved ? 0.5 : 1 }}
        >
          {busy ? "저장 중…" : "저장"}
        </button>
        {message ? <span style={ui.muted}>{message}</span> : null}
      </div>
      <p style={ui.muted}>
        Plus 효과 하나에 광고 하나씩이며, 이 개수를 넘는 효과는 광고 없이 함께 풀립니다. 이 설정을
        지원하지 않는 이전 앱 버전은 계속 최대 3개입니다.
      </p>
    </div>
  );
}
