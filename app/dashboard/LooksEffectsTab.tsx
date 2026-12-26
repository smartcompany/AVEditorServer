"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AutoCutThemeItem } from "@/lib/auto-cut-themes";
import { paintVideoEffect } from "@/lib/video-effect-canvas";
import {
  TIER_LABELS,
  VIDEO_EFFECTS,
  VIDEO_LOOKS,
  type EffectTiers,
  type PaidTier,
  type VideoEffectItem,
} from "@/lib/video-effects";
import { LookFilter, SAMPLE_VIDEO } from "./LookFilter";
import { ui } from "./ui";

const STAGE_FILTER = "looks-stage";
/** Pixels per shown pixel. */
const SHARP = 2;
const TILE = { w: 104, h: 148 };

type Props = {
  themes: AutoCutThemeItem[] | null;
  /** Plans the app uses now; null when they could not be read. */
  saved: EffectTiers | null;
  /** The same with unsaved changes. */
  tiers: EffectTiers | null;
  onChange: (tiers: EffectTiers) => void;
  onSaved: (tiers: EffectTiers) => void;
};

/** Every video effect with the plan it needs, and a look to try it with. */
export default function LooksEffectsTab({ themes, saved, tiers, onChange, onSaved }: Props) {
  const [lookId, setLookId] = useState<string | null>(null);
  const [effectId, setEffectId] = useState<string | null>(VIDEO_EFFECTS[0]?.id ?? null);
  const [original, setOriginal] = useState(false);
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState(9 / 16);
  /** A moment of the video, behind every tile. */
  const [still, setStill] = useState<HTMLCanvasElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);

  const look = VIDEO_LOOKS.find((item) => item.id === lookId);
  const effect = VIDEO_EFFECTS.find((item) => item.id === effectId);

  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file]);

  useAnimation((seconds) => {
    const source = video.current;
    const ctx = picture.current?.getContext("2d");
    const top = overlay.current?.getContext("2d");
    if (!source || !ctx || !top || source.readyState < 2) return;
    const { width: w, height: h } = ctx.canvas;
    ctx.drawImage(source, 0, 0, w, h);
    top.clearRect(0, 0, w, h);
    if (effect && !original) paintVideoEffect(top, w, h, effect, seconds);
  });

  const show = (next: { name: string; url: string } | null) => {
    setFile(next);
    setFailed(false);
    setStill(null);
  };

  const changed = VIDEO_EFFECTS.filter((item) => tiers?.[item.id] !== saved?.[item.id]);
  const count = (tier?: PaidTier) =>
    VIDEO_EFFECTS.filter((item) => tiers?.[item.id] === tier).length;

  const setTier = (id: string, tier: string) => {
    const next = { ...tiers };
    if (tier === "plus" || tier === "pro") next[id] = tier;
    else delete next[id];
    onChange(next);
    setStatus(null);
  };

  const save = async () => {
    // Left over from an effect that no longer exists.
    const known = Object.entries(tiers ?? {}).filter(([id]) =>
      VIDEO_EFFECTS.some((item) => item.id === id),
    );
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/video-effects/tiers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(known)),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
      onSaved((body as { tiers: EffectTiers }).tiers);
      setStatus("저장했어요. 앱을 새로 켜면 적용돼요.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const stage = aspect < 1 ? { w: Math.round(480 * aspect), h: 480 } : { w: 360, h: Math.round(360 / aspect) };

  return (
    <div>
      <div style={ui.tabHeader}>
        <p style={ui.sub}>
          동영상 효과 {VIDEO_EFFECTS.length}개 · 무료 {count()} · Plus {count("plus")} · Pro{" "}
          {count("pro")}. 효과를 누르면 왼쪽에서 볼 수 있고, 아래에서 구독 레벨을 정해요.
        </p>
        <button
          type="button"
          onClick={() => void save()}
          disabled={changed.length === 0 || saving}
          style={ui.btnPrimary}
        >
          {saving ? "저장 중…" : changed.length > 0 ? `저장 (${changed.length}개 바뀜)` : "저장됨"}
        </button>
      </div>
      {status && <p style={ui.status}>{status}</p>}
      {!tiers && (
        <p style={ui.status}>
          저장된 구독 레벨을 읽지 못했어요. 덮어쓰지 않도록 바꾸기를 막아 두었어요. 새로고침해
          주세요.
        </p>
      )}

      <div style={styles.page}>
        <LookFilter id={STAGE_FILTER} matrix={look?.matrix} />
        <video
          ref={video}
          src={file?.url ?? SAMPLE_VIDEO}
          muted
          loop
          autoPlay
          playsInline
          style={styles.source}
          onLoadedData={(e) => {
            const { videoWidth: w, videoHeight: h } = e.currentTarget;
            if (!w || !h) return setFailed(true);
            setAspect(w / h);
            setStill(tilePicture(e.currentTarget));
          }}
          onError={() => setFailed(true)}
        />

        <div style={styles.left}>
          <div style={{ ...styles.stage, width: stage.w, aspectRatio: `${stage.w} / ${stage.h}` }}>
            <canvas
              ref={picture}
              width={stage.w * SHARP}
              height={stage.h * SHARP}
              style={{
                ...styles.canvas,
                filter: look && !original ? `url(#${STAGE_FILTER})` : undefined,
              }}
            />
            <canvas
              ref={overlay}
              width={stage.w * SHARP}
              height={stage.h * SHARP}
              style={styles.canvas}
            />
          </div>
          <p style={styles.names}>
            {original
              ? "원본"
              : [look?.titles.ko, effect?.titles.ko].filter(Boolean).join(" + ") || "원본"}
          </p>
          <label style={{ ...ui.fieldLabel, marginBottom: 12 }}>
            색감 (함께 보기)
            <select
              value={lookId ?? ""}
              onChange={(e) => setLookId(e.target.value || null)}
              style={ui.input}
            >
              <option value="">없음</option>
              {VIDEO_LOOKS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.titles.ko}
                </option>
              ))}
            </select>
          </label>
          <div style={ui.actions}>
            <label style={styles.check}>
              <input
                type="checkbox"
                checked={original}
                onChange={(e) => setOriginal(e.target.checked)}
              />
              원본 보기
            </label>
            <label style={{ ...ui.btnGhost, fontSize: 13 }}>
              내 영상으로 보기
              <input
                type="file"
                accept="video/*"
                hidden
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) show({ name: picked.name, url: URL.createObjectURL(picked) });
                  e.target.value = "";
                }}
              />
            </label>
            {file && (
              <button type="button" onClick={() => show(null)} style={ui.btnGhost}>
                샘플로 돌아가기
              </button>
            )}
          </div>
          {failed && <p style={styles.failed}>이 브라우저에서 열 수 없는 영상이에요.</p>}
          {file && <p style={ui.muted}>{file.name} · 이 브라우저에서만 열리고 올라가지 않아요.</p>}
          <p style={ui.muted}>반짝이 등이 나타나는 위치만 앱과 조금 달라요.</p>
        </div>

        <div style={styles.lists}>
          <div style={styles.grid}>
            {VIDEO_EFFECTS.map((item) => {
              const tier = tiers?.[item.id];
              const users = themes?.filter((theme) => theme.effectId === item.id) ?? [];
              return (
                <div key={item.id} style={styles.item}>
                  <button
                    type="button"
                    aria-pressed={item.id === effectId}
                    onClick={() => setEffectId(item.id === effectId ? null : item.id)}
                    style={styles.tile}
                  >
                    <span
                      style={{
                        ...styles.frame,
                        borderColor: item.id === effectId ? "#ff6b6b" : "transparent",
                      }}
                    >
                      <EffectPicture still={still} effect={item} />
                      {tier && <span style={styles.badge}>{TIER_LABELS[tier]}</span>}
                    </span>
                    <span style={ui.listTitle}>{item.titles.ko}</span>
                    <span style={ui.listId}>{item.id}</span>
                  </button>
                  <select
                    aria-label={`${item.titles.ko} 구독 레벨`}
                    value={tier ?? "free"}
                    disabled={!tiers || saving}
                    onChange={(e) => setTier(item.id, e.target.value)}
                    style={{
                      ...ui.input,
                      ...(changed.includes(item) ? { borderColor: "#ff6b6b" } : {}),
                    }}
                  >
                    <option value="free">무료</option>
                    <option value="plus">Plus</option>
                    <option value="pro">Pro</option>
                  </select>
                  {users.length > 0 && (
                    <span title={users.map((theme) => theme.titles.ko).join(", ")} style={styles.themes}>
                      {users.map((theme) => theme.emoji).join(" ")}
                      {tier && <span style={styles.asks}> 저장할 때 안내</span>}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <p style={{ ...ui.muted, marginTop: 14 }}>
            {themes
              ? "이모지는 그 효과를 쓰는 자동 컷 테마예요. 유료로 바꾸면 그 테마로 만든 영상을 저장할 때 구독이나 광고 안내가 나와요. 타일은 효과가 잘 보이게 확대한 모습이에요."
              : "자동 컷 테마 목록을 읽지 못해서 어느 테마가 쓰는지는 표시하지 못했어요."}
          </p>
        </div>
      </div>
    </div>
  );
}

function EffectPicture({
  still,
  effect,
}: {
  still: HTMLCanvasElement | null;
  effect: VideoEffectItem;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useAnimation((seconds) => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !still) return;
    const { width: w, height: h } = ctx.canvas;
    ctx.drawImage(still, 0, 0);
    // Twice as large, like the app's tiles: true size would be specks.
    ctx.save();
    ctx.translate(-w / 2, -h / 2);
    paintVideoEffect(ctx, w * 2, h * 2, effect, seconds);
    ctx.restore();
  });
  return (
    <canvas ref={canvas} width={TILE.w * SHARP} height={TILE.h * SHARP} style={styles.canvas} />
  );
}

/** Calls [draw] before every repaint with the seconds since it first ran. */
function useAnimation(draw: (seconds: number) => void) {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(() => {
    const start = performance.now();
    let frame = requestAnimationFrame(function tick() {
      latest.current((performance.now() - start) / 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** The middle of the current frame, cut to the shape of a tile. */
function tilePicture(video: HTMLVideoElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = TILE.w * SHARP;
  canvas.height = TILE.h * SHARP;
  const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  canvas
    .getContext("2d")!
    .drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas;
}

const styles: Record<string, CSSProperties> = {
  page: { display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" },
  // Not display: none, which lets some browsers stop playing it.
  source: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" },
  left: { position: "sticky", top: 16, width: 360, maxWidth: "100%" },
  stage: {
    position: "relative",
    maxWidth: "100%",
    borderRadius: 14,
    overflow: "hidden",
    background: "#000",
  },
  canvas: { position: "absolute", inset: 0, width: "100%", height: "100%" },
  names: { fontSize: 15, fontWeight: 600, margin: "12px 0" },
  check: { display: "flex", gap: 6, alignItems: "center", fontSize: 13 },
  failed: { margin: "10px 0", fontSize: 13, color: "#ff8a8a" },
  lists: { flex: "1 1 360px", minWidth: 0 },
  grid: {
    display: "grid",
    gridTemplateColumns: `repeat(auto-fill, ${TILE.w + 6}px)`,
    gap: "18px 12px",
  },
  item: { display: "flex", flexDirection: "column", gap: 6, width: TILE.w + 6 },
  tile: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 2,
    padding: 0,
    background: "transparent",
    border: "none",
    color: "#f4f6fb",
    textAlign: "left",
    cursor: "pointer",
  },
  frame: {
    position: "relative",
    display: "block",
    boxSizing: "border-box",
    width: TILE.w + 6,
    height: TILE.h + 6,
    border: "3px solid transparent",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 4,
    background: "#0b0d12",
  },
  badge: {
    position: "absolute",
    left: 6,
    top: 6,
    padding: "1px 6px",
    borderRadius: 4,
    fontSize: 11,
    fontWeight: 700,
    color: "#fff",
    background: "rgba(0,0,0,0.7)",
  },
  themes: { fontSize: 13 },
  asks: { fontSize: 11, color: "#ffb86b" },
};
