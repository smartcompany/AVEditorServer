"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { BackgroundCatalog, BackgroundCatalogItem } from "@/lib/backgrounds";
import { ui } from "./ui";

type Props = {
  initialCatalog: BackgroundCatalog;
};

function resolveUrl(baseUrl: string, relative?: string): string {
  if (!relative) return "";
  if (/^https?:\/\//i.test(relative)) return relative;
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${base}${relative.replace(/^\//, "")}`;
}

/** Project frame shapes the app crops the square master to (center crop). */
const ASPECTS = [
  { key: "9:16", ratio: "9 / 16", label: "9:16 세로" },
  { key: "1:1", ratio: "1 / 1", label: "1:1 정사각형" },
  { key: "16:9", ratio: "16 / 9", label: "16:9 가로" },
] as const;

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|m4v|webm)(\?|$)/i.test(url);
}

export default function BackgroundsTab({ initialCatalog }: Props) {
  const [catalog, setCatalog] = useState(initialCatalog);
  const [selectedId, setSelectedId] = useState(catalog.items[0]?.id ?? "");
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [aspect, setAspect] = useState<(typeof ASPECTS)[number]["key"]>("9:16");

  const selected = useMemo(
    () => catalog.items.find((i) => i.id === selectedId) ?? catalog.items[0],
    [catalog, selectedId],
  );

  const patchSelected = (patch: Partial<BackgroundCatalogItem>) => {
    if (!selected) return;
    setCatalog((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === selected.id ? { ...item, ...patch } : item,
      ),
    }));
    setDirty(true);
    setStatus(null);
  };

  const save = async () => {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/backgrounds/catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catalog),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      const saved = (await res.json()) as BackgroundCatalog;
      setCatalog(saved);
      setDirty(false);
      setStatus(`저장됨 · v${saved.version}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={styles.toolbar}>
        <p style={ui.muted}>
          타임라인 + → 배경 탭에 표시됩니다. 기본 길이 {selected?.defaultDurationMs ?? 5000}ms.
          파일은 <code>public/backgrounds/</code> 에 1920×1920 정사각형 원본 하나만 두고, 앱이 프로젝트
          비율에 맞춰 가운데를 잘라 씁니다. 움직이는 배경은 MP4(10초 루프), 정지 배경은 JPG.
        </p>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!dirty || saving}
          style={ui.btnPrimary}
        >
          {saving ? "저장 중…" : dirty ? "저장" : "저장됨"}
        </button>
      </div>
      {status && <p style={{ ...ui.muted, marginBottom: 12 }}>{status}</p>}

      <div style={styles.layout}>
        <section style={ui.panel}>
          <div style={styles.grid}>
            {catalog.items.map((item) => {
              const src = resolveUrl(catalog.baseUrl || "/", item.previewUrl ?? item.imageUrl);
              const active = item.id === selected?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  style={{
                    ...styles.tile,
                    ...(active ? styles.tileActive : {}),
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <span style={styles.thumbWrap}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={item.title} style={styles.thumb} />
                    {item.animated && <span style={styles.badge}>MOTION</span>}
                  </span>
                  <span style={styles.tileTitle}>{item.title}</span>
                </button>
              );
            })}
          </div>
        </section>

        {selected && (
          <section style={ui.panel}>
            <h3 style={ui.h3}>설정</h3>
            <div style={styles.aspectBar}>
              {ASPECTS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => setAspect(a.key)}
                  style={{ ...styles.aspectBtn, ...(aspect === a.key ? styles.aspectBtnActive : {}) }}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <MasterPreview
              key={`${selected.id}:${selected.imageUrl}`}
              src={resolveUrl(catalog.baseUrl || "/", selected.imageUrl)}
              ratio={ASPECTS.find((a) => a.key === aspect)!.ratio}
              title={selected.title}
            />
            <p style={{ ...ui.muted, margin: "6px 0 12px" }}>
              앱에서 {aspect} 프로젝트에 넣었을 때 보이는 영역 (원본 가운데를 잘라냄)
            </p>
            <div style={ui.fieldGrid}>
              <label style={ui.fieldLabel}>
                id
                <input value={selected.id} readOnly style={{ ...ui.input, opacity: 0.6 }} />
              </label>
              <label style={ui.fieldLabel}>
                이름
                <input
                  value={selected.title}
                  onChange={(e) => patchSelected({ title: e.target.value })}
                  style={ui.input}
                />
              </label>
              <label style={ui.fieldLabel}>
                imageUrl
                <input
                  value={selected.imageUrl}
                  onChange={(e) => patchSelected({ imageUrl: e.target.value })}
                  style={ui.input}
                />
              </label>
              <label style={ui.fieldLabel}>
                previewUrl
                <input
                  value={selected.previewUrl ?? ""}
                  onChange={(e) => patchSelected({ previewUrl: e.target.value || undefined })}
                  style={ui.input}
                />
              </label>
              <label style={{ ...ui.fieldLabel, flexDirection: "row", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  checked={selected.animated === true}
                  onChange={(e) => patchSelected({ animated: e.target.checked || undefined })}
                />
                움직이는 배경 (MP4, 동영상 클립으로 추가)
              </label>
              <label style={ui.fieldLabel}>
                기본 길이(ms)
                <input
                  type="number"
                  value={selected.defaultDurationMs}
                  onChange={(e) =>
                    patchSelected({
                      defaultDurationMs: Math.max(500, Number(e.target.value) || 5000),
                    })
                  }
                  style={ui.input}
                />
              </label>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

/** The square master center-cropped to a project frame, like the app does. */
function MasterPreview({ src, ratio, title }: { src: string; ratio: string; title: string }) {
  return (
    <div style={styles.stage}>
      <div style={{ ...styles.frame, aspectRatio: ratio }}>
        {isVideoUrl(src) ? (
          <video src={src} autoPlay loop muted playsInline style={styles.fill} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={title} style={styles.fill} />
        )}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    gap: 16,
    alignItems: "flex-start",
    marginBottom: 12,
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1.4fr) minmax(280px, 0.8fr)",
    gap: 16,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
    gap: 10,
  },
  tile: {
    appearance: "none",
    border: "1px solid rgba(255,255,255,0.08)",
    background: "#12141A",
    borderRadius: 10,
    padding: 6,
    cursor: "pointer",
    color: "#fff",
    textAlign: "center",
  },
  tileActive: {
    borderColor: "#5B9DFF",
    boxShadow: "0 0 0 1px #5B9DFF",
  },
  thumbWrap: {
    position: "relative",
    display: "block",
  },
  badge: {
    position: "absolute",
    left: 6,
    bottom: 6,
    padding: "2px 6px",
    borderRadius: 4,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 0.5,
    background: "rgba(0,0,0,0.55)",
    color: "#fff",
  },
  aspectBar: {
    display: "flex",
    gap: 6,
    marginBottom: 8,
  },
  aspectBtn: {
    appearance: "none",
    border: "1px solid rgba(255,255,255,0.12)",
    background: "#12141A",
    color: "#fff",
    borderRadius: 8,
    padding: "6px 10px",
    fontSize: 12,
    cursor: "pointer",
  },
  aspectBtnActive: {
    borderColor: "#5B9DFF",
    background: "rgba(91,157,255,0.15)",
  },
  stage: {
    height: 360,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#000",
    borderRadius: 12,
  },
  frame: {
    height: "100%",
    maxWidth: "100%",
    overflow: "hidden",
    borderRadius: 4,
  },
  fill: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  thumb: {
    width: "100%",
    aspectRatio: "9 / 16",
    objectFit: "cover",
    borderRadius: 6,
    display: "block",
    background: "#000",
  },
  tileTitle: {
    display: "block",
    marginTop: 6,
    fontSize: 12,
    opacity: 0.9,
  },
};
