"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  fillTimeline,
  planLength,
  planPreview,
  shuffled,
  type PreviewClip,
} from "@/lib/auto-cut-preview";
import {
  autoCutThemeProblem,
  type AutoCutThemeItem,
  type AutoCutTimeline,
} from "@/lib/auto-cut-themes";
import { beatPose } from "@/lib/beat-hits";
import type { MusicTrackDto } from "@/lib/music";
import { TransitionPainter } from "@/lib/transition-canvas";
import type { TransitionItemDto } from "@/lib/transitions";
import { paintVideoEffect } from "@/lib/video-effect-canvas";
import { VIDEO_EFFECTS, VIDEO_LOOKS } from "@/lib/video-effects";
import AutoCutTimelineEditor from "./AutoCutTimelineEditor";
import { LookFilter, SAMPLE_VIDEO } from "./LookFilter";
import { fetchTrack, type Sound } from "./track-sound";
import { ui } from "./ui";

/** Short side of the drawn picture; shown at half of it. */
const SHORT_SIDE = 480;
const FADE_OUT = 1.5;
const FILTER_ID = "auto-cut-preview-look";

/** [source]: the genre or the track id it was asked for by. */
type Music = Sound & { source: string; track: { id: string; title: string } };
type Player = { audio: AudioContext; gain: GainNode; source: AudioBufferSourceNode | null };

/** Plays [theme], unsaved changes included, the way the app would cut it. */
export default function AutoCutPreview({
  theme,
  transitions,
  onTimeline,
}: {
  theme: AutoCutThemeItem;
  transitions: TransitionItemDto[];
  onTimeline: (timeline: AutoCutTimeline) => void;
}) {
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const [video, setVideo] = useState<{ length: number; w: number; h: number } | null>(null);
  const [music, setMusic] = useState<Music | null>(null);
  const [seed, setSeed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const first = useRef<HTMLVideoElement>(null);
  const second = useRef<HTMLVideoElement>(null);
  const picture = useRef<HTMLCanvasElement>(null);
  const white = useRef<HTMLSpanElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const painter = useRef<TransitionPainter | null>(null);
  const player = useRef<Player | null>(null);
  const heard = useRef(new Set<string>());
  /** Where playback stood at which moment of the audio clock. */
  const clock = useRef({ position: 0, since: 0 });
  /** Changes with every start and stop, so an old download cannot start late. */
  const turn = useRef(0);

  // A name still missing does not keep a new theme from playing.
  const problem = useMemo(
    () =>
      autoCutThemeProblem([
        { ...theme, titles: { ko: theme.id, en: theme.id, ja: theme.id, zh: theme.id } },
      ]),
    [theme],
  );
  const { timeline } = theme;
  const source = timeline?.music.id ?? theme.musicGenre;
  const fitting = music?.source === source ? music : null;
  const beats = fitting?.beats ?? null;
  const clips = useMemo(() => {
    if (problem || !video) return [];
    return theme.timeline
      ? fillTimeline(theme.timeline, video.length, seed)
      : planPreview(theme, video.length, beats && beats.period, seed);
  }, [theme, problem, video, beats, seed]);
  /** Where in the song the video begins, in seconds. */
  const musicStart = timeline ? timeline.music.startMs / 1000 : (beats?.first ?? 0);
  const length = planLength(clips);
  const look = VIDEO_LOOKS.find((item) => item.id === theme.lookId);
  const spans = useMemo(
    () =>
      timeline?.effects ??
      (theme.effectId ? [{ effectId: theme.effectId, startMs: 0, endMs: Infinity }] : []),
    [timeline, theme.effectId],
  );

  const draw = useCallback(
    (at: number, running: boolean) => {
      const videos = [first.current, second.current];
      const [ctx, top] = [picture.current?.getContext("2d"), overlay.current?.getContext("2d")];
      if (!videos[0] || !videos[1] || !ctx || !top || clips.length === 0) return;
      const { width: w, height: h } = ctx.canvas;
      if (painter.current?.w !== w || painter.current.h !== h) {
        painter.current = new TransitionPainter(w, h);
      }

      const scene = sceneAt(clips, at);
      followClip(videos[scene.index % 2]!, scene.a, running);
      const other = videos[(scene.index + 1) % 2]!;
      if (scene.b) followClip(other, scene.b, running);
      else waitAt(other, clips[scene.index + 1]?.from);

      const item = transitions.find((t) => t.id === scene.transitionId);
      if (scene.b && item) {
        painter.current.a.ctx.drawImage(videos[scene.index % 2]!, 0, 0, w, h);
        painter.current.b.ctx.drawImage(other, 0, 0, w, h);
        painter.current.paint(ctx, item, scene.progress);
      } else {
        ctx.drawImage(videos[scene.index % 2]!, 0, 0, w, h);
      }

      const pose = beatPose(timeline?.hits ?? [], at * 1000);
      ctx.canvas.style.transform = `translate(${pose.dx * 100}%, ${pose.dy * 100}%) scale(${pose.scale})`;
      if (white.current) white.current.style.opacity = String(pose.white);

      top.clearRect(0, 0, w, h);
      for (const { effectId, startMs, endMs } of spans) {
        const effect = VIDEO_EFFECTS.find((item) => item.id === effectId);
        if (!effect || at * 1000 < startMs || at * 1000 >= endMs) continue;
        const since = at - startMs / 1000;
        // Many effects start empty; the still shows what they look like.
        const still = !running && since === 0;
        paintVideoEffect(top, w, h, effect, still ? effect.loopMs * 0.0004 : since);
      }
    },
    [clips, transitions, spans, timeline?.hits],
  );

  const silence = useCallback(() => {
    player.current?.source?.stop();
    if (player.current) player.current.source = null;
  }, []);

  const pause = useCallback(() => {
    turn.current++;
    silence();
    first.current?.pause();
    second.current?.pause();
    setPlaying(false);
    setLoading(false);
  }, [silence]);

  /** Starts [position] seconds in, with [track] if there is one. */
  const run = useCallback(
    (track: Music | null, position: number) => {
      const { audio, gain } = player.current!;
      silence();
      if (track) {
        const source = audio.createBufferSource();
        source.buffer = track.sound;
        source.connect(gain);
        source.start(0, musicStart + position);
        player.current!.source = source;
      }
      clock.current = { position, since: audio.currentTime };
      setNow(position);
      setPlaying(true);
    },
    [silence, musicStart],
  );

  const play = useCallback(
    async (options: { position: number; otherMusic?: boolean }) => {
      pause();
      const mine = ++turn.current;
      player.current ??= newPlayer();
      const { audio } = player.current;
      // Right inside the click, or the browser keeps it silent.
      void audio.resume();
      setNote(null);
      let track = fitting;
      if (options.otherMusic || !track) {
        setLoading(true);
        track = timeline
          ? await loadTrack(audio, timeline.music)
          : await findMusic(audio, theme.musicGenre, heard.current);
        if (turn.current !== mine) return;
        setLoading(false);
        setMusic(track);
        if (!track) setNote("음악을 불러오지 못해서 소리 없이 보여 드려요.");
      }
      run(track, options.position);
    },
    [fitting, pause, run, theme.musicGenre, timeline],
  );

  // Another theme (or genre) starts over, and plays on if the last one was playing.
  const shownKey = `${theme.id} ${source}`;
  const shown = useRef(shownKey);
  useEffect(() => {
    if (shown.current === shownKey) return;
    shown.current = shownKey;
    setNow(0);
    setSeed(0);
    setNote(null);
    if (playing || loading) void play({ position: 0 });
  }, [shownKey, playing, loading, play]);

  // The timeline shows its song before anything is played.
  const wanted = timeline?.music;
  const [visible, setVisible] = useState(false);
  const stage = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // All dashboard tabs are there from the start, most of them hidden.
    const watcher = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true);
    });
    watcher.observe(stage.current!);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !wanted || fitting) return;
    let gone = false;
    player.current ??= newPlayer();
    void loadTrack(player.current.audio, wanted).then((track) => {
      if (gone) return;
      if (track) setMusic(track);
      else setNote("이 곡을 불러오지 못했어요. 다른 곡으로 바꿔 주세요.");
    });
    return () => {
      gone = true;
    };
    // The song itself, not where it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, wanted?.id, fitting]);

  // Another start in the song is heard at once.
  const startedAt = useRef(musicStart);
  useEffect(() => {
    if (startedAt.current === musicStart) return;
    startedAt.current = musicStart;
    if (playing && player.current) {
      run(fitting, clock.current.position + player.current.audio.currentTime - clock.current.since);
    }
  }, [musicStart, playing, fitting, run]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const { audio, gain } = player.current!;
      const at = clock.current.position + audio.currentTime - clock.current.since;
      if (at >= length) {
        pause();
        setNow(0);
        return;
      }
      gain.gain.value = Math.min(1, (length - at) / FADE_OUT);
      draw(at, true);
      setNow(at);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, length, draw, pause]);

  // While stopped: once now, and again when the videos arrive at the place.
  useEffect(() => {
    if (playing) return;
    const videos = [first.current, second.current];
    const redraw = () => draw(now, false);
    redraw();
    for (const element of videos) {
      element?.addEventListener("seeked", redraw);
      element?.addEventListener("loadeddata", redraw);
    }
    return () => {
      for (const element of videos) {
        element?.removeEventListener("seeked", redraw);
        element?.removeEventListener("loadeddata", redraw);
      }
    };
  }, [playing, now, draw]);

  useEffect(
    () => () => {
      turn.current++;
      void player.current?.audio.close();
      player.current = null;
    },
    [],
  );
  useEffect(() => () => void (file && URL.revokeObjectURL(file.url)), [file]);

  const pickFile = (picked: File | undefined) => {
    if (!picked) return;
    pause();
    setNow(0);
    setVideo(null);
    setNote(null);
    setFile({ name: picked.name, url: URL.createObjectURL(picked) });
  };

  const seek = (position: number) => {
    if (playing) run(fitting, position);
    else setNow(position);
  };

  const size = video ? canvasSize(video.w, video.h) : canvasSize(9, 16);
  const current = clips.length > 0 ? sceneAt(clips, now) : null;
  const joining = transitions.find((t) => t.id === current?.transitionId);
  const ready = clips.length > 0;

  return (
    <>
    <div style={styles.row}>
      {(["first", "second"] as const).map((name) => (
        <video
          key={name}
          ref={name === "first" ? first : second}
          src={file?.url ?? SAMPLE_VIDEO}
          muted
          playsInline
          preload="auto"
          style={styles.source}
          onLoadedMetadata={(e) => {
            if (name !== "first") return;
            const { duration, videoWidth: w, videoHeight: h } = e.currentTarget;
            if (!(duration >= 1) || !w || !h) setNote("1초보다 긴 영상을 골라 주세요.");
            else setVideo({ length: duration, w, h });
          }}
          onError={() => {
            if (name === "first") setNote("이 브라우저에서 열 수 없는 영상이에요.");
          }}
        />
      ))}
      <LookFilter id={FILTER_ID} matrix={look?.matrix} />

      <button
        ref={stage}
        type="button"
        aria-label={playing ? "멈추기" : "재생"}
        disabled={!ready}
        onClick={() => (playing || loading ? pause() : void play({ position: now }))}
        style={{ ...styles.stage, width: size.w / 2, aspectRatio: `${size.w} / ${size.h}` }}
      >
        <canvas
          ref={picture}
          width={size.w}
          height={size.h}
          style={{ ...styles.canvas, filter: look ? `url(#${FILTER_ID})` : undefined }}
        />
        <span ref={white} style={styles.white} />
        <canvas ref={overlay} width={size.w} height={size.h} style={styles.canvas} />
        {!playing && <span style={styles.play}>{loading ? "…" : "▶"}</span>}
      </button>

      <div style={styles.side}>
        <div style={ui.actions}>
          <button
            type="button"
            disabled={!ready}
            onClick={() => (playing || loading ? pause() : void play({ position: now }))}
            style={ui.btnPrimary}
          >
            {loading ? "음악 준비 중…" : playing ? "멈추기" : "재생"}
          </button>
          <button
            type="button"
            disabled={!ready || loading}
            onClick={() => {
              setSeed((value) => value + 1);
              void play({ position: 0, otherMusic: !timeline });
            }}
            style={ui.btnGhost}
          >
            {timeline ? "다른 장면으로" : "다른 음악·장면으로"}
          </button>
        </div>
        <input
          type="range"
          aria-label="재생 위치"
          min={0}
          max={length || 1}
          step={0.01}
          value={Math.min(now, length)}
          disabled={!ready || loading}
          onChange={(e) => seek(Math.min(e.target.valueAsNumber, length - 0.01))}
          style={styles.range}
        />
        <p style={styles.time}>
          {time(now)} / {time(length)}
          {current ? ` · ${current.index + 1}/${clips.length}번째 장면` : ""}
          {joining ? ` · ${joining.titles?.ko ?? joining.title}` : ""}
        </p>
        {problem && <p style={styles.note}>{problem}</p>}
        {note && <p style={styles.note}>{note}</p>}
        <p style={ui.muted}>
          음악:{" "}
          {timeline?.music.title ?? fitting?.track.title ?? "재생하면 장르에서 하나 골라요"}
        </p>
        <p style={ui.muted}>
          색감: {look?.titles.ko ?? "없음"} · 효과:{" "}
          {spans
            .map(({ effectId }) => VIDEO_EFFECTS.find((item) => item.id === effectId)?.titles.ko)
            .join(", ") || "없음"}
        </p>
        <div style={{ ...ui.actions, marginTop: 10 }}>
          <label style={{ ...ui.btnGhost, fontSize: 13 }}>
            내 영상으로 보기
            <input
              type="file"
              accept="video/*"
              hidden
              onChange={(e) => {
                pickFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {file && (
            <button
              type="button"
              onClick={() => {
                pause();
                setNow(0);
                setVideo(null);
                setNote(null);
                setFile(null);
              }}
              style={ui.btnGhost}
            >
              샘플로 돌아가기
            </button>
          )}
        </div>
        <p style={ui.muted}>
          {file ? `${file.name} · 이 브라우저에서만 열리고 올라가지 않아요.` : "샘플 영상 12초로 보여 드려요."}
        </p>
        <p style={ui.muted}>
          저장하지 않은 변경도 바로 보여요. 앱은 영상에서 잘 나온 장면을 골라 쓰기 때문에 고르는
          장면과 반짝이는 위치는 앱과 조금 달라요.
        </p>
      </div>
    </div>
    <AutoCutTimelineEditor
      key={theme.id}
      theme={theme}
      transitions={transitions}
      sound={timeline ? fitting : null}
      now={now}
      playing={playing}
      onSeek={seek}
      onPlay={() => (playing || loading ? pause() : void play({ position: now }))}
      onStop={pause}
      onChange={onTimeline}
    />
    </>
  );
}

type Moment = { time: number; speed: number };

/** What shows [at] seconds into the video. */
function sceneAt(clips: PreviewClip[], at: number) {
  for (const [index, clip] of clips.entries()) {
    const cut = clip.at + clip.length;
    const half = clip.transitionLength / 2;
    if (at >= cut + half && index < clips.length - 1) continue;
    const next = clips[index + 1];
    if (next && half > 0 && at >= cut - half) {
      // Both run at half speed, so neither needs more than its own part.
      const progress = (at - cut + half) / (half * 2);
      return {
        index,
        transitionId: clip.transitionId,
        progress,
        a: { time: clip.from + clip.length - half + progress * half, speed: 0.5 },
        b: { time: next.from + progress * half, speed: 0.5 } as Moment,
      };
    }
    const a: Moment = { time: clip.from + at - clip.at, speed: 1 };
    return { index, transitionId: null, progress: 0, a, b: null };
  }
  throw new Error("no clips");
}

/** Keeps [video] at the wanted moment: small gaps by speed, big ones by a jump. */
function followClip(video: HTMLVideoElement, { time: wanted, speed }: Moment, running: boolean) {
  const late = wanted - video.currentTime;
  if (!running) {
    if (!video.paused) video.pause();
    waitAt(video, wanted);
    return;
  }
  if (Math.abs(late) > 0.25) {
    if (!video.seeking) video.currentTime = wanted;
  } else {
    video.playbackRate = Math.min(2, Math.max(0.25, speed + late * 3));
  }
  // It may be stopped again before it has started; nothing to report then.
  if (video.paused) video.play().catch(() => {});
}

/** Stopped at [wanted], ready to go. */
function waitAt(video: HTMLVideoElement, wanted: number | undefined) {
  if (!video.paused) video.pause();
  if (wanted === undefined || video.seeking) return;
  if (Math.abs(video.currentTime - wanted) > 0.02) video.currentTime = wanted;
}

function newPlayer(): Player {
  const audio = new AudioContext();
  const gain = audio.createGain();
  gain.connect(audio.destination);
  return { audio, gain, source: null };
}

/** A random track of the genre, unheard ones first. Null when none loads. */
async function findMusic(
  audio: AudioContext,
  genre: string,
  heard: Set<string>,
): Promise<Music | null> {
  let tracks: MusicTrackDto[];
  try {
    const res = await fetch(`/api/music/search?genre=${encodeURIComponent(genre)}&limit=8`);
    tracks = shuffled(((await res.json()) as { tracks: MusicTrackDto[] }).tracks, Math.random);
  } catch {
    return null;
  }
  tracks.sort((a, b) => Number(heard.has(a.id)) - Number(heard.has(b.id)));
  // Like the app: one dead link must not cost the video its music.
  for (const track of tracks.slice(0, 2)) {
    try {
      const music = await fetchTrack(audio, track.id);
      heard.add(track.id);
      return { ...music, track, source: genre };
    } catch {
      continue;
    }
  }
  return null;
}

async function loadTrack(
  audio: BaseAudioContext,
  track: { id: string; title: string },
): Promise<Music | null> {
  try {
    return { ...(await fetchTrack(audio, track.id)), track, source: track.id };
  } catch {
    return null;
  }
}

function canvasSize(w: number, h: number) {
  const scale = SHORT_SIDE / Math.min(w, h);
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

function time(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

const styles: Record<string, CSSProperties> = {
  row: { display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start", marginTop: 16 },
  // Not display: none, which lets some browsers skip loading the picture.
  source: { position: "absolute", width: 1, height: 1, opacity: 0, pointerEvents: "none" },
  stage: {
    position: "relative",
    maxWidth: "100%",
    padding: 0,
    border: "none",
    borderRadius: 14,
    overflow: "hidden",
    background: "#000",
    cursor: "pointer",
  },
  canvas: { position: "absolute", inset: 0, width: "100%", height: "100%" },
  white: { position: "absolute", inset: 0, background: "#fff", opacity: 0 },
  play: {
    position: "absolute",
    left: "50%",
    top: "50%",
    transform: "translate(-50%, -50%)",
    width: 56,
    height: 56,
    borderRadius: 28,
    display: "grid",
    placeItems: "center",
    fontSize: 22,
    color: "#fff",
    background: "rgba(0,0,0,0.55)",
  },
  side: { flex: "1 1 240px", minWidth: 0 },
  range: { width: "100%", margin: "14px 0 4px" },
  time: { margin: 0, fontSize: 13, fontVariantNumeric: "tabular-nums" },
  note: { margin: "8px 0", fontSize: 13, color: "#ff8a8a" },
};
