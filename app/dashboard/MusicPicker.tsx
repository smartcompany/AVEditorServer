"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MUSIC_GENRES, type MusicTrackDto } from "@/lib/music";
import { ui } from "./ui";

export type PickedTrack = { id: string; title: string; artist: string };

/** Lists songs of the app's free catalog to listen to and pick one. */
export default function MusicPicker({
  genre: firstGenre,
  onOpen,
  onPick,
}: {
  genre: string;
  /** Before anything is heard here. */
  onOpen: () => void;
  onPick: (track: PickedTrack) => void;
}) {
  const [genre, setGenre] = useState(firstGenre);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ tracks: MusicTrackDto[]; failed: boolean } | null>(null);
  const [heardId, setHeardId] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let gone = false;
    setFound(null);
    const search = query ? `q=${encodeURIComponent(query)}` : `genre=${encodeURIComponent(genre)}`;
    fetch(`/api/music/search?${search}&limit=40`)
      .then(async (res) => {
        const { tracks } = (await res.json()) as { tracks: MusicTrackDto[] };
        if (!gone) setFound({ tracks, failed: !res.ok });
      })
      .catch(() => !gone && setFound({ tracks: [], failed: true }));
    return () => {
      gone = true;
    };
  }, [genre, query]);

  const listen = (track: MusicTrackDto) => {
    const element = audio.current!;
    if (heardId === track.id) {
      element.pause();
      setHeardId(null);
      return;
    }
    onOpen();
    element.src = track.previewUrl;
    element.play().catch(() => setHeardId(null));
    setHeardId(track.id);
  };

  return (
    <div style={styles.root}>
      <audio ref={audio} onEnded={() => setHeardId(null)} />
      <div style={ui.actions}>
        <select
          value={genre}
          onChange={(e) => {
            setQuery("");
            setGenre(e.target.value);
          }}
          style={ui.input}
        >
          {MUSIC_GENRES.map((item) => (
            <option key={item.id} value={item.query}>
              {item.labels[1]}
            </option>
          ))}
        </select>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(String(new FormData(e.currentTarget).get("q")).trim());
          }}
        >
          <input name="q" placeholder="검색 (영어) 후 Enter" style={ui.input} />
        </form>
      </div>
      <div style={styles.list}>
        {found === null && <p style={ui.muted}>불러오는 중…</p>}
        {found?.failed && <p style={ui.muted}>목록을 불러오지 못했어요.</p>}
        {found && !found.failed && found.tracks.length === 0 && <p style={ui.muted}>곡이 없어요.</p>}
        {found?.tracks.map((track) => (
          <div key={track.id} style={styles.row}>
            <button type="button" onClick={() => listen(track)} style={ui.btnTiny}>
              {heardId === track.id ? "■" : "▶"}
            </button>
            <span style={{ flex: 1, minWidth: 0 }}>
              {track.title} <span style={ui.muted}>{track.artist}</span>
            </span>
            <button
              type="button"
              onClick={() => onPick({ id: track.id, title: track.title, artist: track.artist })}
              style={ui.btnTiny}
            >
              이 곡으로
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  root: { margin: "12px 0", padding: 12, border: "1px solid #2a3142", borderRadius: 10 },
  list: { maxHeight: 260, overflow: "auto", marginTop: 8 },
  row: { display: "flex", gap: 10, alignItems: "center", padding: "6px 2px", fontSize: 13 },
};
