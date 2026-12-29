import { AUTO_CUT_EXAMPLE, AUTO_CUT_EXAMPLE_VERSION } from "@/lib/auto-cut-example";
import { getAutoCutThemes, putAutoCutThemes } from "@/lib/auto-cut-theme-store";
import { BEAT_MOTIONS, BEAT_MOTIONS_VERSION } from "@/lib/beat-hits";
import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getEffectTiers } from "@/lib/effect-tier-store";
import { VIDEO_EFFECTS, VIDEO_EFFECTS_VERSION, VIDEO_LOOKS } from "@/lib/video-effects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** GET — auto-cut themes for the app, without the hidden ones, and the effects and looks. */
export async function GET() {
  try {
    const [catalog, { version, tiers }] = await Promise.all([
      getAutoCutThemes(),
      getEffectTiers(),
    ]);
    return Response.json(
      {
        // These numbers only ever go up, so the sum changes when any does.
        version:
          catalog.version +
          VIDEO_EFFECTS_VERSION +
          BEAT_MOTIONS_VERSION +
          AUTO_CUT_EXAMPLE_VERSION +
          version,
        items: catalog.items.filter((item) => !item.hidden),
        example: AUTO_CUT_EXAMPLE,
        looks: VIDEO_LOOKS,
        beatMotions: BEAT_MOTIONS,
        effects: VIDEO_EFFECTS.map((effect) => ({ ...effect, accessTier: tiers[effect.id] })),
      },
      { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" } },
    );
  } catch (error) {
    console.warn("[auto-cut] themes read failed:", error);
    return Response.json(
      { error: "themes_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

/** PUT — dashboard save. */
export async function PUT(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const saved = await putAutoCutThemes(await request.json());
    return Response.json(saved, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: "save_failed", message }, { status: 400 });
  }
}
