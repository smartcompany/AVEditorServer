import { authorizeDashboard } from "@/lib/dashboard-auth";
import { putEffectTiers } from "@/lib/effect-tier-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PUT — dashboard save: `{ [effect id]: "plus" | "pro" }`, all others are free. */
export async function PUT(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const saved = await putEffectTiers(await request.json());
    return Response.json(saved, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: "save_failed", message }, { status: 400 });
  }
}
