import { readStoredJson, writeStoredJson } from "@/lib/stored-json";

/**
 * AI scene captions switches set on the dashboard's 크레딧 · AI tab.
 *
 * sound: whether apps send the clips' sound along with the pictures. It
 * makes captions fit better and costs more tokens. Apps ask before every run
 * (GET /api/captions/scene), so a change counts from the next captions on.
 * Off until it is switched on.
 */
export type SceneConfig = { sound: boolean; updatedAt?: string };

const OBJECT_KEY = "settings/scene-captions.json";

/** Throws when storage cannot be read. */
export async function getSceneConfig(): Promise<SceneConfig> {
  const raw = (await readStoredJson(OBJECT_KEY)) as Record<string, unknown> | null;
  return {
    sound: raw?.sound === true,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : undefined,
  };
}

export async function putSceneConfig(sound: boolean): Promise<SceneConfig> {
  const next: SceneConfig = { sound, updatedAt: new Date().toISOString() };
  await writeStoredJson(OBJECT_KEY, next);
  return next;
}
