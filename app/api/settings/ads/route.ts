import {
  EXPORT_MAX_ADS_MAX,
  EXPORT_MAX_ADS_MIN,
  getAdsConfig,
  normalizeExportMaxAds,
  putAdsConfig,
} from "@/lib/ads-config";
import { authorizeDashboard } from "@/lib/dashboard-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET/PUT /api/settings/ads — `{ exportMaxAds: number }` (dashboard only). */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json(await getAdsConfig(), { headers: { "Cache-Control": "no-store" } });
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
  const exportMaxAds = normalizeExportMaxAds(body?.exportMaxAds);
  if (exportMaxAds == null) {
    return Response.json(
      { error: `exportMaxAds must be an integer ${EXPORT_MAX_ADS_MIN}-${EXPORT_MAX_ADS_MAX}` },
      { status: 400 },
    );
  }
  try {
    return Response.json(await putAdsConfig(exportMaxAds));
  } catch (e) {
    return Response.json({ error: "save_failed", message: String(e) }, { status: 500 });
  }
}
