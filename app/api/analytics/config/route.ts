import { getAnalyticsConfig, normalizeBaseline, putAnalyticsConfig } from "@/lib/analytics-config";
import { authorizeDashboard } from "@/lib/dashboard-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET/PUT /api/analytics/config — `{ baseline: "YYYY-MM-DD" | null }`. */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await getAnalyticsConfig(), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  if (body.baseline != null && normalizeBaseline(body.baseline) == null) {
    return Response.json({ error: "baseline must be YYYY-MM-DD or null" }, { status: 400 });
  }
  try {
    return Response.json(await putAnalyticsConfig(normalizeBaseline(body.baseline)));
  } catch (e) {
    return Response.json({ error: "save_failed", message: String(e) }, { status: 500 });
  }
}
