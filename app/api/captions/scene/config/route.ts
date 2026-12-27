import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getSceneConfig, putSceneConfig } from "@/lib/scene-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

/** GET/PUT /api/captions/scene/config — `{ sound: boolean }` (dashboard only). */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json(await getSceneConfig(), NO_STORE);
  } catch (e) {
    return Response.json({ error: "read_failed", message: String(e) }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let body: { sound?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  if (typeof body?.sound !== "boolean") {
    return Response.json({ error: "sound must be true or false" }, { status: 400 });
  }
  try {
    return Response.json(await putSceneConfig(body.sound), NO_STORE);
  } catch (e) {
    return Response.json({ error: "save_failed", message: String(e) }, { status: 500 });
  }
}
