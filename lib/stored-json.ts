import { getSupabaseAdmin, hasSupabaseConfig, storageBucket } from "@/lib/supabase";

/**
 * A JSON file the dashboard saved; null when there is none yet. Throws when
 * storage cannot be read, so nobody takes "unreadable" for "never saved".
 */
export async function readStoredJson(objectKey: string): Promise<unknown> {
  if (!hasSupabaseConfig()) return null;
  const url = process.env.SUPABASE_URL?.trim() ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const res = await fetch(
    `${url}/storage/v1/object/${storageBucket()}/${objectKey}?cb=${Date.now()}`,
    { headers: { Authorization: `Bearer ${key}`, apikey: key }, cache: "no-store" },
  );
  if (res.ok) return res.json();
  const detail = await res.text();
  // Storage answers a missing object with HTTP 400 and "404" in the body.
  if (res.status === 404 || /not_found|"404"/i.test(detail)) return null;
  throw new Error(`${objectKey} read failed: HTTP ${res.status}`);
}

export async function writeStoredJson(objectKey: string, value: unknown): Promise<void> {
  if (!hasSupabaseConfig()) throw new Error("Supabase is not configured");
  const { error } = await getSupabaseAdmin()
    .storage.from(storageBucket())
    .upload(objectKey, `${JSON.stringify(value, null, 2)}\n`, {
      contentType: "application/json; charset=utf-8",
      upsert: true,
      cacheControl: "0",
    });
  if (error) throw new Error(`Storage upload failed: ${error.message}`);
}
