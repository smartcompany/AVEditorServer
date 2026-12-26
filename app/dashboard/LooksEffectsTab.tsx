"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AutoCutThemeItem } from "@/lib/auto-cut-themes";
import { paintVideoEffect } from "@/lib/video-effect-canvas";
import {
  VIDEO_EFFECTS,
  VIDEO_LOOKS,
  type PaidTier,
  type VideoEffectItem,
  type VideoLookItem,
} from "@/lib/video-effects";
import { LookFilter, SAMPLE_VIDEO } from "./LookFilter";
import { ui } from "./ui";

const STAGE_FILTER = "looks-stage";
/** Pixels per shown pixel. */
const SHARP = 2;
const TILE = { w: 104, h: 148 };

/** Every look and effect of the app, alone in the tiles and together on the stage. */
export default function LooksEffectsTab({ themes }: { themes: AutoCutThemeItem[] | null }) {
  const [lookId, setLookId] = useState<string | null>(null);
  const [effectId, setEffectId] = useState<string | null>(VIDEO_EFFECTS[0]?.id ?? null);
  const [original, setOriginal] = useState(false);
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [aspect, setAspect] = useState(9 / 16);
  /** A moment of the video, behind every tile. */
  const [still, setStill] = useState<HTMLCanvasElement | null>(null);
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

  const stage = aspect < 1 ? { w: Math.round(480 * aspect), h: 480 } : { w: 360, h: Math.round(360 / aspect) };

  return (
    <div>
      <div style={ui.tabHeader}>
        <p style={ui.sub}>
          앱의 &quot;효과&quot; 메뉴와 자동 컷 테마에 나오는 색감 {VIDEO_LOOKS.length}개, 동영상 효과{" "}
          {VIDEO_EFFECTS.length}개예요. 하나씩 누르면 왼쪽에서 겹쳐 볼 수 있어요.
        </p>
      </div>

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
          <h3 style={{ ...ui.h3, marginTop: 0 }}>색감 {counted(VIDEO_LOOKS)}</h3>
          <div style={styles.grid}>
            <Tile title="없음" selected={!look} onClick={() => setLookId(null)}>
              <LookPicture still={still} />
            </Tile>
            {VIDEO_LOOKS.map((item) => (
              <Tile
                key={item.id}
                title={item.titles.ko}
                id={item.id}
                tier={item.accessTier}
                themes={themes?.filter((theme) => theme.lookId === item.id)}
                selected={item.id === lookId}
                onClick={() => setLookId(item.id)}
              >
                <LookPicture still={still} look={item} />
              </Tile>
            ))}
          </div>

          <h3 style={ui.h3}>동영상 효과 {counted(VIDEO_EFFECTS)} · 잘 보이게 확대</h3>
          <div style={styles.grid}>
            <Tile title="없음" selected={!effect} onClick={() => setEffectId(null)}>
              <LookPicture still={still} />
            </Tile>
            {VIDEO_EFFECTS.map((item) => (
              <Tile
                key={item.id}
                title={item.titles.ko}
                id={item.id}
                tier={item.accessTier}
                themes={themes?.filter((theme) => theme.effectId === item.id)}
                selected={item.id === effectId}
                onClick={() => setEffectId(item.id)}
              >
                <EffectPicture still={still} effect={item} />
              </Tile>
            ))}
          </div>
          <p style={ui.muted}>
            {themes
              ? "이름 아래 이모지는 그 색감이나 효과를 쓰는 자동 컷 테마예요 (저장된 목록 기준)."
              : "자동 컷 테마 목록을 읽지 못해서 어느 테마가 쓰는지는 표시하지 못했어요."}
          </p>
        </div>
      </div>
    </div>
  );
}

function Tile({
  title,
  id,
  tier,
  themes,
  selected,
  onClick,
  children,
}: {
  title: string;
  id?: string;
  tier?: PaidTier;
  themes?: AutoCutThemeItem[];
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} style={styles.tile}>
      <span style={{ ...styles.frame, borderColor: selected ? "#ff6b6b" : "transparent" }}>
        {children}
      </span>
      <span style={ui.listTitle}>
        {title}
        {tier && <span style={ui.proBadge}>Plus</span>}
      </span>
      {id && <span style={ui.listId}>{id}</span>}
      {themes && themes.length > 0 && (
        <span title={themes.map((theme) => theme.titles.ko).join(", ")} style={styles.themes}>
          {themes.map((theme) => theme.emoji).join(" ")}
        </span>
      )}
    </button>
  );
}

function LookPicture({ still, look }: { still: HTMLCanvasElement | null; look?: VideoLookItem }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (still) canvas.current?.getContext("2d")?.drawImage(still, 0, 0);
  }, [still]);
  const filter = `looks-tile-${look?.id}`;
  return (
    <>
      {look && <LookFilter id={filter} matrix={look.matrix} />}
      <canvas
        ref={canvas}
        width={TILE.w * SHARP}
        height={TILE.h * SHARP}
        style={{ ...styles.canvas, filter: look ? `url(#${filter})` : undefined }}
      />
    </>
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

function counted(items: { accessTier?: PaidTier }[]): string {
  const paid = items.filter((item) => item.accessTier).length;
  return `${items.length}개 (무료 ${items.length - paid} · Plus ${paid})`;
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
    gap: "14px 10px",
  },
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
  themes: { fontSize: 13 },
};
