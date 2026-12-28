import { detectBeats, type Beats } from "@/lib/auto-cut-preview";

export type Sound = { sound: AudioBuffer; beats: Beats | null };

/** Loads a catalog song and finds its beat. Throws when it cannot be had. */
export async function fetchTrack(audio: BaseAudioContext, id: string): Promise<Sound> {
  const res = await fetch(`/api/music/file?id=${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const sound = await audio.decodeAudioData(await res.arrayBuffer());
  return { sound, beats: detectBeats(channelsOf(sound), sound.sampleRate) };
}

export const channelsOf = (sound: AudioBuffer) =>
  Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i));
