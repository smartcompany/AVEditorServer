"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { draftHits, draftTimeline, styleOf } from "@/lib/auto-cut-draft";
import {
  EFFECT_SPAN_MIN_MS,
  SCENE_MS_RANGE,
  TIMELINE_MS_RANGE,
  TRANSITION_MS_RANGE,
  timelineLength,
  type AutoCutScene,
  type AutoCutThemeItem,
  type AutoCutTimeline,
} from "@/lib/auto-cut-themes";
import {
  BEAT_HIT_KINDS,
  BEAT_HIT_STRENGTHS,
  FLASH_GAP_MS,
  type BeatHit,
  type BeatHitKind,
} from "@/lib/beat-hits";
import type { TransitionItemDto } from "@/lib/transitions";
import { VIDEO_EFFECTS } from "@/lib/video-effects";
import MusicPicker, { type PickedTrack } from "./MusicPicker";
import { channelsOf, fetchTrack, type Sound } from "./track-sound";
import { ui } from "./ui";

/** A scene or the cut after it, by scene index; an effect or a beat hit. */
type Selection = { kind: "scene" | "cut" | "effect" | "hit"; index: number } | null;

type Props = {
  theme: AutoCutThemeItem;
  transitions: TransitionItemDto[];
  /** The song of the timeline, once it is loaded. */
  sound: Sound | null;
  /** Seconds. */
  now: number;
  playing: boolean;
  onSeek: (seconds: number) => void;
  onPlay: () => void;
  onStop: () => void;
  onChange: (timeline: AutoCutTimeline) => void;
};

/** How near a dragged edge has to be to jump to a beat, in pixels. */
const SNAP_PX = 9;
const NEW_EFFECT_MS = 2000;
const UNDO_STEPS = 100;
const NO_HITS: BeatHit[] = [];

/** Edits [theme]'s cuts, transitions and effects against the beat of its song. */
export default function AutoCutTimelineEditor(props: Props) {
  const { theme, onChange, onStop } = props;
  const { timeline } = theme;
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  /** A first edit to [track], or to the present song again. */
  const draft = async (track: PickedTrack) => {
    onStop();
    setPicking(false);
    setBusy(true);
    setNote(null);
    try {
      const { sound, beats } = await fetchTrack(new OfflineAudioContext(1, 1, 44100), track.id);
      if (!beats) {
        setNote("박자가 뚜렷하지 않은 곡이라 맞출 수 없어요. 다른 곡을 골라 주세요.");
        return;
      }
      onChange(draftTimeline(track, channelsOf(sound), sound.sampleRate, beats, styleOf(theme)));
    } catch {
      setNote("곡을 불러오지 못했어요. 다른 곡을 골라 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={styles.root}>
      <div style={styles.bar}>
        <strong style={{ fontSize: 14 }}>타임라인</strong>
        <span style={ui.muted}>
          {timeline
            ? `♪ ${timeline.music.title} · ${timeline.music.artist}`
            : "아직 없어요. 곡을 고르면 박자에 맞춘 초안을 만들어 드려요."}
        </span>
        <span style={{ flex: 1 }} />
        <button type="button" disabled={busy} onClick={() => setPicking(!picking)} style={ui.btnGhost}>
          {busy ? "초안 만드는 중…" : timeline ? "곡 바꾸기" : "곡 고르기"}
        </button>
      </div>
      {note && <p style={styles.note}>{note}</p>}
      {picking && (
        <MusicPicker
          genre={theme.musicGenre}
          onOpen={onStop}
          onPick={(track) => {
            if (timeline && !window.confirm("곡을 바꾸면 컷과 효과를 그 곡에 맞춰 새로 만들어요. 바꿀까요?")) {
              return;
            }
            void draft(track);
          }}
        />
      )}
      {timeline && <Tracks {...props} timeline={timeline} />}
    </div>
  );
}

function Tracks({
  theme,
  timeline,
  transitions,
  sound,
  now,
  playing,
  onSeek,
  onPlay,
  onChange,
}: Props & { timeline: AutoCutTimeline }) {
  const [selected, setSelected] = useState<Selection>(null);
  const [zoom, setZoom] = useState(52); // pixels per second
  const [past, setPast] = useState<AutoCutTimeline[]>([]);
  const scroller = useRef<HTMLDivElement>(null);

  const { scenes, effects, music, hits = NO_HITS } = timeline;
  const length = timelineLength(timeline);
  const edges = useMemo(() => {
    let at = 0;
    return [0, ...scenes.map((scene) => (at += scene.ms))];
  }, [scenes]);
  /** Beats in the video, ms. It starts with a bar: every fourth begins another. */
  const beats = useMemo(() => {
    if (!sound?.beats) return [];
    const { first, period } = sound.beats;
    const out: { at: number; bar: boolean }[] = [];
    const start = Math.ceil((music.startMs / 1000 - first) / period - 1e-2);
    for (let n = start; ; n++) {
      const at = (first + n * period) * 1000 - music.startMs;
      if (at > length + 8000) return out;
      out.push({ at: Math.max(0, Math.round(at)), bar: (n - start) % 4 === 0 });
    }
  }, [sound, music.startMs, length]);

  const remember = (before: AutoCutTimeline) =>
    setPast((list) => [...list.slice(1 - UNDO_STEPS), before]);
  const change = (values: Partial<AutoCutTimeline>) => {
    remember(timeline);
    onChange({ ...timeline, ...values });
  };
  const undo = () => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast(past.slice(0, -1));
    setSelected(null);
    onChange(last);
  };

  const snap = (ms: number, free: boolean) => {
    if (free) return Math.round(ms);
    const near = beats.reduce<number | null>(
      (best, { at }) =>
        best === null || Math.abs(at - ms) < Math.abs(best - ms) ? at : best,
      null,
    );
    return near !== null && Math.abs(near - ms) * (zoom / 1000) <= SNAP_PX ? near : Math.round(ms);
  };

  /** Follows the pointer until it is let go; one step to undo. */
  const drag = (
    event: ReactPointerEvent,
    move: (deltaMs: number, free: boolean) => AutoCutTimeline | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const from = event.clientX;
    let moved = false;
    const onMove = (e: PointerEvent) => {
      if (!moved && Math.abs(e.clientX - from) < 3) return;
      const next = move(((e.clientX - from) / zoom) * 1000, e.altKey);
      if (!next) return;
      if (!moved) remember(timeline);
      moved = true;
      onChange(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  /** Moves the end of scene [index]; the next one gives or takes the time, so
   * all later cuts stay on their beat. */
  const dragCut = (event: ReactPointerEvent, index: number) => {
    const last = index === scenes.length - 1;
    const { min, max } = SCENE_MS_RANGE;
    const start = edges[index];
    const end = edges[index + 1];
    const after = edges[index + 2];
    const lowest = Math.max(start + min, last ? TIMELINE_MS_RANGE.min : after - max);
    const highest = Math.min(start + max, last ? TIMELINE_MS_RANGE.max : after - min);
    setSelected({ kind: last ? "scene" : "cut", index });
    drag(event, (delta, free) => {
      const at = Math.min(highest, Math.max(lowest, snap(end + delta, free)));
      const next = scenes.map((scene, i) => {
        if (i === index) return { ...scene, ms: at - start };
        if (i === index + 1) return { ...scene, ms: after - at };
        return scene;
      });
      return { ...timeline, scenes: next, ...fitTo(timeline, sum(next)) };
    });
  };

  const dragEffect = (event: ReactPointerEvent, index: number, part: "start" | "end" | "all") => {
    const span = effects[index];
    setSelected({ kind: "effect", index });
    drag(event, (delta, free) => {
      let { startMs, endMs } = span;
      if (part === "start") {
        startMs = Math.min(endMs - EFFECT_SPAN_MIN_MS, Math.max(0, snap(startMs + delta, free)));
      } else if (part === "end") {
        endMs = Math.max(startMs + EFFECT_SPAN_MIN_MS, Math.min(length, snap(endMs + delta, free)));
      } else {
        const size = endMs - startMs;
        startMs = Math.min(length - size, Math.max(0, snap(startMs + delta, free)));
        endMs = startMs + size;
      }
      return {
        ...timeline,
        effects: effects.map((item, i) => (i === index ? { ...item, startMs, endMs } : item)),
      };
    });
  };

  const patchScene = (index: number, values: Partial<AutoCutScene>) =>
    change({ scenes: scenes.map((scene, i) => (i === index ? { ...scene, ...values } : scene)) });

  const split = () => {
    const at = snap(now * 1000, false);
    const index = scenes.findIndex((_, i) => at > edges[i] && at < edges[i + 1]);
    if (index < 0) return;
    const [left, right] = [at - edges[index], edges[index + 1] - at];
    if (Math.min(left, right) < SCENE_MS_RANGE.min) return;
    const scene = scenes[index];
    change({
      scenes: [
        ...scenes.slice(0, index),
        { ms: left },
        { ...scene, ms: right },
        ...scenes.slice(index + 1),
      ],
    });
    // While playing, cut after cut can be tapped in.
    if (!playing) setSelected({ kind: "cut", index });
  };

  /** Takes the cut after scene [index] away: both become one scene. */
  const joinAt = (index: number) => {
    const ms = scenes[index].ms + scenes[index + 1].ms;
    if (ms > SCENE_MS_RANGE.max) return;
    change({
      scenes: [
        ...scenes.slice(0, index),
        { ...scenes[index + 1], ms },
        ...scenes.slice(index + 2),
      ],
    });
    setSelected(null);
  };

  const removeScene = (index: number) => {
    const rest = scenes.filter((_, i) => i !== index);
    if (sum(rest) < TIMELINE_MS_RANGE.min) return;
    change({ scenes: rest, ...fitTo(timeline, sum(rest)) });
    setSelected(null);
  };

  const addScene = () => {
    const last = scenes[scenes.length - 1];
    if (length + last.ms > TIMELINE_MS_RANGE.max) return;
    change({ scenes: [...scenes, { ms: last.ms }] });
    setSelected({ kind: "scene", index: scenes.length });
  };

  const addEffect = () => {
    const at = snap(now * 1000, false);
    const startMs = Math.min(at, length - EFFECT_SPAN_MIN_MS);
    change({
      effects: [
        ...effects,
        {
          effectId: VIDEO_EFFECTS[0].id,
          startMs,
          endMs: Math.min(length, startMs + NEW_EFFECT_MS),
        },
      ],
    });
    setSelected({ kind: "effect", index: effects.length });
  };

  /** Puts [hit] in place of hit [index], unless it would not be allowed there. */
  const placeHit = (hit: BeatHit, index?: number): BeatHit[] | null => {
    const others = hits.filter((_, i) => i !== index);
    const near = hit.kind === "flash" ? FLASH_GAP_MS : 1;
    if (others.some((o) => o.kind === hit.kind && Math.abs(o.atMs - hit.atMs) < near)) return null;
    // In place, so the selection stays on it.
    return index === undefined ? [...hits, hit] : hits.map((o, i) => (i === index ? hit : o));
  };

  const addHit = (kind: BeatHitKind) => {
    // Tapped along to the music, so always on a beat.
    const at = now * 1000;
    const near = beats.reduce((best, beat) => (Math.abs(beat.at - at) < Math.abs(best - at) ? beat.at : best), Infinity);
    const atMs = Math.min(length - 1, Number.isFinite(near) ? near : Math.round(at));
    const next = placeHit({ atMs, kind, strength: 1 });
    if (!next) return;
    change({ hits: next });
    if (!playing) setSelected({ kind: "hit", index: hits.length });
  };

  const dragHit = (event: ReactPointerEvent, index: number) => {
    const hit = hits[index];
    setSelected({ kind: "hit", index });
    drag(event, (delta, free) => {
      const atMs = Math.min(length - 1, Math.max(0, snap(hit.atMs + delta, free)));
      const next = placeHit({ ...hit, atMs }, index);
      return next && { ...timeline, hits: next };
    });
  };

  const redraftHits = () => {
    if (!sound?.beats) return;
    const { sound: song, beats: pulse } = sound;
    const edit = { scenes, startMs: music.startMs, clipMs: theme.clipMs };
    change({ hits: draftHits(edit, channelsOf(song), song.sampleRate, pulse) });
    setSelected(null);
  };

  const removeSelected = () => {
    if (!selected) return;
    if (selected.kind === "scene") removeScene(selected.index);
    else if (selected.kind === "cut") joinAt(selected.index);
    else {
      const others = <T,>(list: T[]) => list.filter((_, i) => i !== selected.index);
      change(selected.kind === "hit" ? { hits: others(hits) } : { effects: others(effects) });
      setSelected(null);
    }
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const hitKey = BEAT_HIT_KINDS.find((_, i) => event.code === `Digit${i + 1}`);
    if (event.key === " " && !event.repeat) onPlay();
    else if (event.code === "KeyS" && !event.metaKey && !event.ctrlKey && !event.repeat) split();
    else if (hitKey && !event.metaKey && !event.ctrlKey && !event.repeat) {
      addHit(hitKey.kind);
    } else if (event.code === "KeyZ" && (event.metaKey || event.ctrlKey)) undo();
    else if (event.key === "Backspace" || event.key === "Delete") removeSelected();
    else return;
    event.preventDefault();
  };

  // The playhead stays in sight.
  useEffect(() => {
    const view = scroller.current;
    if (!view || !playing) return;
    const x = now * zoom;
    if (x > view.scrollLeft + view.clientWidth - 40 || x < view.scrollLeft) {
      view.scrollLeft = Math.max(0, x - 40);
    }
  }, [now, playing, zoom]);

  const px = (ms: number) => (ms / 1000) * zoom;
  const seekTo = (event: ReactPointerEvent<HTMLDivElement>) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    onSeek(Math.min(length / 1000 - 0.01, Math.max(0, (event.clientX - left) / zoom)));
  };
  const beatMs = sound?.beats ? sound.beats.period * 1000 : null;
  const songEnd = sound ? sound.sound.duration * 1000 : null;
  const moveStart = (startMs: number) => change({ music: { ...music, startMs: Math.round(startMs) } });

  return (
    <div tabIndex={0} onKeyDown={onKey} style={styles.tracks}>
      <div style={styles.bar}>
        <button type="button" onClick={onPlay} style={ui.btnPrimary}>
          {playing ? "멈추기" : "재생"} (스페이스)
        </button>
        <button type="button" onClick={split} style={ui.btnGhost}>
          여기서 자르기 (S)
        </button>
        <button type="button" onClick={addEffect} style={ui.btnGhost}>
          효과 추가
        </button>
        <button type="button" onClick={addScene} style={ui.btnGhost}>
          끝에 장면 추가
        </button>
        <button type="button" onClick={undo} disabled={past.length === 0} style={ui.btnGhost}>
          되돌리기
        </button>
        <span style={{ flex: 1 }} />
        <label style={styles.zoom}>
          확대
          <input
            type="range"
            min={25}
            max={200}
            value={zoom}
            onChange={(e) => setZoom(e.target.valueAsNumber)}
          />
        </label>
      </div>

      <div style={{ ...styles.bar, marginTop: 8 }}>
        <span style={ui.muted}>박자 효과</span>
        {BEAT_HIT_KINDS.map(({ kind, name, sign }, i) => (
          <button key={kind} type="button" onClick={() => addHit(kind)} style={ui.btnGhost}>
            {sign} {name} ({i + 1})
          </button>
        ))}
        <button type="button" onClick={redraftHits} disabled={!sound?.beats} style={ui.btnGhost}>
          박자 효과 자동으로
        </button>
        {hits.length > 0 && (
          <button
            type="button"
            onClick={() => {
              change({ hits: [] });
              setSelected(null);
            }}
            style={ui.btnGhost}
          >
            모두 지우기
          </button>
        )}
      </div>

      <div ref={scroller} style={styles.scroller}>
        <div style={{ position: "relative", width: px(length) + 60 }}>
          <div onPointerDown={seekTo} style={{ ...styles.ruler, width: px(length) }}>
            <Waveform sound={sound} startMs={music.startMs} length={length} zoom={zoom} />
            {beats
              .filter(({ at }) => at <= length)
              .map(({ at, bar }) => (
                <span
                  key={at}
                  style={{ ...styles.beat, left: px(at), ...(bar ? styles.barBeat : {}) }}
                />
              ))}
          </div>

          <div style={styles.lane}>
            {scenes.map((scene, i) => (
              <div
                key={i}
                onPointerDown={() => setSelected({ kind: "scene", index: i })}
                style={{
                  ...styles.scene,
                  left: px(edges[i]) + 1,
                  width: px(scene.ms) - 2,
                  ...(selected?.kind === "scene" && selected.index === i ? styles.on : {}),
                }}
              >
                {i + 1}
                <small style={{ opacity: 0.7 }}>{(scene.ms / 1000).toFixed(1)}초</small>
              </div>
            ))}
            {scenes.map((scene, i) => {
              const last = i === scenes.length - 1;
              const item = transitions.find((t) => t.id === scene.transitionId);
              return (
                <button
                  key={`cut${i}`}
                  type="button"
                  title={last ? "끝: 끌어서 길이 바꾸기" : (item?.titles?.ko ?? "전환 없음")}
                  onPointerDown={(e) => dragCut(e, i)}
                  onClick={() => setSelected({ kind: last ? "scene" : "cut", index: i })}
                  style={{
                    ...styles.cut,
                    left: px(edges[i + 1]) - 9,
                    ...(last ? styles.end : scene.transitionId ? {} : styles.hardCut),
                    ...(selected?.kind === "cut" && selected.index === i ? styles.on : {}),
                  }}
                >
                  {last ? "" : scene.transitionId ? "◆" : "|"}
                </button>
              );
            })}
          </div>

          <div style={{ ...styles.hitLane, width: px(length) }}>
            {hits.map((hit, i) => {
              const item = BEAT_HIT_KINDS.find(({ kind }) => kind === hit.kind)!;
              const tall = 14 + 8 * hit.strength;
              return (
                <button
                  key={i}
                  type="button"
                  title={`${item.name} ${(hit.atMs / 1000).toFixed(1)}초`}
                  onPointerDown={(e) => dragHit(e, i)}
                  onClick={() => setSelected({ kind: "hit", index: i })}
                  style={{
                    ...styles.hit,
                    left: px(hit.atMs),
                    top: (HIT_LANE - tall) / 2,
                    height: tall,
                    width: Math.max(16, px(item.ms)),
                    background: item.color,
                    ...(selected?.kind === "hit" && selected.index === i ? styles.on : {}),
                  }}
                >
                  {item.sign}
                </button>
              );
            })}
          </div>

          {effects.map((span, i) => {
            const effect = VIDEO_EFFECTS.find((item) => item.id === span.effectId);
            return (
              <div key={i} style={styles.effectLane}>
                <div
                  onPointerDown={(e) => dragEffect(e, i, "all")}
                  style={{
                    ...styles.effect,
                    left: px(span.startMs),
                    width: px(span.endMs - span.startMs),
                    background: `linear-gradient(90deg, ${effect?.colors[0]}, ${effect?.colors[1]})`,
                    ...(selected?.kind === "effect" && selected.index === i ? styles.on : {}),
                  }}
                >
                  <span onPointerDown={(e) => dragEffect(e, i, "start")} style={styles.handle} />
                  <span style={styles.effectName}>✦ {effect?.titles.ko ?? span.effectId}</span>
                  <span onPointerDown={(e) => dragEffect(e, i, "end")} style={styles.handle} />
                </div>
              </div>
            );
          })}
          <span style={{ ...styles.playhead, left: now * zoom }} />
        </div>
      </div>

      <Inspector
        selected={selected}
        timeline={timeline}
        transitions={transitions}
        onScene={patchScene}
        onEffect={(index, effectId) =>
          change({ effects: effects.map((item, i) => (i === index ? { ...item, effectId } : item)) })
        }
        onSceneLength={(index, ms) => {
          const next = scenes.map((scene, i) => (i === index ? { ...scene, ms } : scene));
          change({ scenes: next, ...fitTo(timeline, sum(next)) });
        }}
        onHit={(index, values) => {
          const next = placeHit({ ...hits[index], ...values }, index);
          if (next) change({ hits: next });
        }}
        onRemove={removeSelected}
      />

      {beatMs !== null && songEnd !== null && (
        <div style={{ ...styles.bar, marginTop: 12 }}>
          <span style={ui.muted}>
            노래의 {clockTime(music.startMs)}부터 {clockTime(music.startMs + length)}까지 써요
          </span>
          {[-16, -4, -1, 1, 4, 16].map((n) => {
            const to = music.startMs + n * beatMs;
            return (
              <button
                key={n}
                type="button"
                disabled={to < 0 || to + length > songEnd}
                onClick={() => moveStart(to)}
                style={ui.btnTiny}
              >
                {n < 0 ? "◀" : ""} {beatLabel(Math.abs(n))} {n > 0 ? "▶" : ""}
              </button>
            );
          })}
        </div>
      )}
      <p style={ui.muted}>
        세로줄이 박자예요(굵은 줄은 마디 시작). 장면 사이 ◆를 끌면 컷이 박자에 붙고, Alt를 누르고 끌면
        자유롭게 움직여요. 재생하면서 S를 누르면 그 박자에서 바로 잘려요. 1·2·3을
        누르면 가까운 박자에 확대·번쩍임·흔들림이 들어가요. 전체 길이 {(length / 1000).toFixed(1)}초
      </p>
    </div>
  );
}

/** Settings of what is selected. */
function Inspector({
  selected,
  timeline: { scenes, effects, hits = NO_HITS },
  transitions,
  onScene,
  onSceneLength,
  onEffect,
  onHit,
  onRemove,
}: {
  selected: Selection;
  timeline: AutoCutTimeline;
  transitions: TransitionItemDto[];
  onScene: (index: number, values: Partial<AutoCutScene>) => void;
  onSceneLength: (index: number, ms: number) => void;
  onEffect: (index: number, effectId: string) => void;
  onHit: (index: number, values: Partial<BeatHit>) => void;
  onRemove: () => void;
}) {
  if (!selected) {
    return <p style={styles.inspector}>장면, 전환(◆), 박자 효과, 효과를 누르면 여기서 바꿀 수 있어요.</p>;
  }
  const { kind, index } = selected;
  if (kind === "hit") {
    const hit = hits[index];
    if (!hit) return null;
    return (
      <div style={styles.inspector}>
        <strong>박자 효과</strong>
        <select
          value={hit.kind}
          onChange={(e) => onHit(index, { kind: e.target.value as BeatHitKind })}
          style={ui.input}
        >
          {BEAT_HIT_KINDS.map((item) => (
            <option key={item.kind} value={item.kind}>
              {item.name}
            </option>
          ))}
        </select>
        {BEAT_HIT_STRENGTHS.map(({ strength, name }) => (
          <button
            key={strength}
            type="button"
            aria-pressed={hit.strength === strength}
            onClick={() => onHit(index, { strength })}
            style={{ ...ui.btnTiny, ...(hit.strength === strength ? styles.on : {}) }}
          >
            {name}
          </button>
        ))}
        <span style={ui.muted}>{(hit.atMs / 1000).toFixed(1)}초</span>
        <button type="button" onClick={onRemove} style={ui.btnDanger}>
          삭제
        </button>
      </div>
    );
  }
  if (kind === "effect") {
    const span = effects[index];
    if (!span) return null;
    return (
      <div style={styles.inspector}>
        <strong>효과</strong>
        <select value={span.effectId} onChange={(e) => onEffect(index, e.target.value)} style={ui.input}>
          {VIDEO_EFFECTS.map((effect) => (
            <option key={effect.id} value={effect.id}>
              {effect.titles.ko}
            </option>
          ))}
        </select>
        <span style={ui.muted}>
          {(span.startMs / 1000).toFixed(1)}~{(span.endMs / 1000).toFixed(1)}초
        </span>
        <button type="button" onClick={onRemove} style={ui.btnDanger}>
          효과 삭제
        </button>
      </div>
    );
  }
  const scene = scenes[index];
  if (!scene) return null;
  if (kind === "scene") {
    return (
      <div style={styles.inspector}>
        <strong>{index + 1}번째 장면</strong>
        <LengthField
          key={`${index} ${scene.ms}`}
          label="길이(초)"
          ms={scene.ms}
          range={SCENE_MS_RANGE}
          onChange={(ms) => onSceneLength(index, ms)}
        />
        <button type="button" onClick={onRemove} style={ui.btnDanger}>
          장면 삭제
        </button>
        <span style={ui.muted}>여기서 바꾸거나 지우면 뒤쪽 컷이 함께 밀려요.</span>
      </div>
    );
  }
  return (
    <div style={styles.inspector}>
      <strong>
        {index + 1} → {index + 2} 전환
      </strong>
      <select
        value={scene.transitionId ?? ""}
        onChange={(e) => {
          const item = transitions.find((t) => t.id === e.target.value);
          const shorter = Math.min(scene.ms, scenes[index + 1]?.ms ?? scene.ms);
          onScene(index, {
            transitionId: item?.id,
            transitionMs: item && Math.min(item.defaultDurationMs, Math.round(shorter * 0.6)),
          });
        }}
        style={ui.input}
      >
        <option value="">없음 (바로 바뀜)</option>
        {transitions.map((item) => (
          <option key={item.id} value={item.id}>
            {item.titles?.ko ?? item.title}
          </option>
        ))}
      </select>
      {scene.transitionId && (
        <LengthField
          key={`${index} ${scene.transitionId} ${scene.transitionMs}`}
          label="길이(초)"
          ms={scene.transitionMs ?? 0}
          range={TRANSITION_MS_RANGE}
          onChange={(transitionMs) => onScene(index, { transitionMs })}
        />
      )}
      <button type="button" onClick={onRemove} style={ui.btnDanger}>
        컷 없애기
      </button>
    </div>
  );
}

/** Takes the number over when the field is left, so half-typed ones do nothing. */
function LengthField({
  label,
  ms,
  range,
  onChange,
}: {
  label: string;
  ms: number;
  range: { min: number; max: number };
  onChange: (ms: number) => void;
}) {
  return (
    <label style={{ ...ui.muted, display: "flex", gap: 6, alignItems: "center" }}>
      {label}
      <input
        type="number"
        step={0.1}
        min={range.min / 1000}
        max={range.max / 1000}
        defaultValue={ms / 1000}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const value = Math.round(e.target.valueAsNumber * 1000);
          if (value >= range.min && value <= range.max && value !== ms) onChange(value);
          else e.target.value = String(ms / 1000);
        }}
        style={{ ...ui.input, width: 74 }}
      />
    </label>
  );
}

const WAVE_HEIGHT = 56;
const HIT_LANE = 30;

/** Loudness of the part of the song the video uses. */
function Waveform({
  sound,
  startMs,
  length,
  zoom,
}: {
  sound: Sound | null;
  startMs: number;
  length: number;
  zoom: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const width = Math.ceil((length / 1000) * zoom);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, WAVE_HEIGHT);
    if (!sound) return;
    const { sampleRate } = sound.sound;
    const samples = sound.sound.getChannelData(0);
    const levels = Array.from({ length: width }, (_, x) => {
      const from = Math.floor((startMs / 1000 + x / zoom) * sampleRate);
      const to = Math.min(samples.length, Math.floor((startMs / 1000 + (x + 1) / zoom) * sampleRate));
      let total = 0;
      for (let s = from; s < to; s++) total += samples[s] ** 2;
      return to > from ? Math.sqrt(total / (to - from)) : 0;
    });
    const loudest = Math.max(...levels, 1e-6);
    ctx.fillStyle = "#4cc9f0";
    levels.forEach((level, x) => {
      const tall = Math.max(1, (level / loudest) * WAVE_HEIGHT);
      ctx.fillRect(x, (WAVE_HEIGHT - tall) / 2, 1, tall);
    });
  }, [sound, startMs, width, zoom]);
  return <canvas ref={canvas} width={width} height={WAVE_HEIGHT} style={styles.wave} />;
}

const sum = (scenes: AutoCutScene[]) => scenes.reduce((total, scene) => total + scene.ms, 0);

/** Effects and beat hits never run past the end of the video. */
function fitTo({ effects, hits = NO_HITS }: AutoCutTimeline, length: number) {
  return {
    effects: effects
      .map((span) => ({ ...span, endMs: Math.min(span.endMs, length) }))
      .filter((span) => span.endMs - span.startMs >= EFFECT_SPAN_MIN_MS),
    hits: hits.filter((hit) => hit.atMs < length),
  };
}

const beatLabel = (n: number) => (n % 4 === 0 ? `${n / 4}마디` : `${n}박자`);

function clockTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const styles: Record<string, CSSProperties> = {
  root: { marginTop: 18, padding: 14, border: "1px solid #2a3142", borderRadius: 14, background: "#0f131c" },
  bar: { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" },
  note: { margin: "8px 0", fontSize: 13, color: "#ff8a8a" },
  tracks: { marginTop: 12, outline: "none" },
  zoom: { display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "#8b93a7" },
  scroller: { overflowX: "auto", margin: "12px 0", paddingBottom: 6 },
  ruler: { position: "relative", height: WAVE_HEIGHT, cursor: "text", background: "#0b0d12" },
  wave: { position: "absolute", inset: 0, opacity: 0.55 },
  beat: { position: "absolute", top: WAVE_HEIGHT - 14, bottom: 0, width: 1, background: "#6d7690" },
  barBeat: { top: 0, width: 2, background: "#c8d0e4" },
  lane: { position: "relative", height: 52, marginTop: 6 },
  scene: {
    position: "absolute",
    top: 0,
    bottom: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    fontSize: 12,
    borderRadius: 7,
    background: "#27314a",
    cursor: "pointer",
    userSelect: "none",
  },
  cut: {
    position: "absolute",
    top: 15,
    width: 18,
    height: 22,
    padding: 0,
    display: "grid",
    placeItems: "center",
    fontSize: 11,
    color: "#0b0d12",
    background: "#ffd166",
    border: "none",
    borderRadius: 6,
    cursor: "ew-resize",
    touchAction: "none",
  },
  hardCut: { background: "#56607a", color: "#f4f6fb" },
  end: { top: 0, width: 10, height: 52, background: "#56607a" },
  hitLane: { position: "relative", height: HIT_LANE, marginTop: 4, borderRadius: 7, background: "#141a27" },
  hit: {
    position: "absolute",
    padding: 0,
    fontSize: 11,
    lineHeight: 1,
    textAlign: "left",
    textIndent: 3,
    color: "#0b0d12",
    border: "none",
    borderRadius: 5,
    cursor: "grab",
    touchAction: "none",
  },
  effectLane: { position: "relative", height: 26, marginTop: 4 },
  effect: {
    position: "absolute",
    top: 0,
    bottom: 0,
    display: "flex",
    alignItems: "center",
    borderRadius: 7,
    overflow: "hidden",
    fontSize: 11,
    cursor: "grab",
    userSelect: "none",
    touchAction: "none",
  },
  effectName: { flex: 1, overflow: "hidden", whiteSpace: "nowrap", padding: "0 6px" },
  handle: { width: 8, alignSelf: "stretch", background: "rgba(255,255,255,0.45)", cursor: "ew-resize", flex: "none" },
  on: { boxShadow: "0 0 0 2px #ff6b6b" },
  playhead: { position: "absolute", top: 0, bottom: 0, width: 2, background: "#ff6b6b", pointerEvents: "none" },
  inspector: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
    alignItems: "center",
    minHeight: 40,
    margin: 0,
    fontSize: 13,
    color: "#b7bfcf",
  },
};
