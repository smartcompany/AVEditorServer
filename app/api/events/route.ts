import { EVENTS_TABLE, isAllowedEvent } from "@/lib/analytics";
import { getSupabaseAdmin, hasSupabaseConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_EVENTS_PER_REQUEST = 50;
const MAX_PROPS_BYTES = 2000;

type IncomingEvent = {
  event?: unknown;
  props?: unknown;
  ts?: unknown;
  /** Session id and current screen (app 1.0.6+), kept in props. */
  sid?: unknown;
  scr?: unknown;
};

type SavedEvent = {
  event: string;
  props: Record<string, unknown> | null;
  created_at: string;
};

type EventRow = SavedEvent & {
  install_id: string;
  platform: string | null;
  app_version: string | null;
};

/**
 * POST /api/events — anonymous usage events from the app.
 * Body: { install_id, platform, app_version, events: [{ event, props?, ts? }] }
 */
export async function POST(request: Request) {
  if (!hasSupabaseConfig()) {
    return Response.json({ error: "not_configured" }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const installId = String(body.install_id ?? "").slice(0, 64);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(installId)) {
    return Response.json({ error: "invalid_install_id" }, { status: 400 });
  }
  const platform = String(body.platform ?? "").slice(0, 16) || null;
  const appVersion = String(body.app_version ?? "").slice(0, 32) || null;
  const events = Array.isArray(body.events)
    ? (body.events as IncomingEvent[]).slice(0, MAX_EVENTS_PER_REQUEST)
    : [];

  const now = Date.now();
  const rows: EventRow[] = [];
  for (const raw of events) {
    if (!isAllowedEvent(raw?.event)) continue;
    let props: Record<string, unknown> = {};
    if (raw.props && typeof raw.props === "object" && !Array.isArray(raw.props)) {
      const json = JSON.stringify(raw.props);
      if (json.length <= MAX_PROPS_BYTES) props = { ...(raw.props as Record<string, unknown>) };
    }
    if (typeof raw.sid === "string" && raw.sid.length <= 64) props.sid = raw.sid;
    if (typeof raw.scr === "string" && raw.scr.length <= 32) props.scr = raw.scr;
    // Client time if sane (queued offline up to a week), else server time.
    const ts = typeof raw.ts === "number" ? raw.ts : NaN;
    const createdAt =
      Number.isFinite(ts) && ts <= now + 60_000 && ts >= now - 7 * 86_400_000
        ? new Date(ts).toISOString()
        : new Date(now).toISOString();
    rows.push({
      install_id: installId,
      platform,
      app_version: appVersion,
      event: raw.event,
      props,
      created_at: createdAt,
    });
  }
  if (rows.length === 0) return Response.json({ accepted: 0 });

  const fresh = await withoutSaved(installId, rows);
  if (fresh.length === 0) return Response.json({ accepted: 0 });

  const { error } = await getSupabaseAdmin().from(EVENTS_TABLE).insert(fresh);
  if (error) {
    console.error("[events] insert failed:", error.message);
    return Response.json({ error: "insert_failed" }, { status: 500 });
  }
  return Response.json({ accepted: fresh.length });
}

/**
 * The app sends a batch again when the answer got lost, and older versions
 * queue the first screen twice: same device, name, millisecond and props.
 */
async function withoutSaved(installId: string, rows: EventRow[]): Promise<EventRow[]> {
  const times = rows.map((row) => row.created_at).sort();
  const { data, error } = await getSupabaseAdmin()
    .from(EVENTS_TABLE)
    .select("event, props, created_at")
    .eq("install_id", installId)
    .gte("created_at", times[0])
    .lte("created_at", times[times.length - 1]);
  // Rather a double than a lost event.
  if (error) console.error("[events] duplicate check failed:", error.message);
  const seen = new Set(((data ?? []) as SavedEvent[]).map(eventKey));
  return rows.filter((row) => {
    const key = eventKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function eventKey(row: SavedEvent): string {
  return `${row.event}|${new Date(row.created_at).getTime()}|${stableJson(row.props)}`;
}

/** The database returns object keys in its own order. */
function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}
