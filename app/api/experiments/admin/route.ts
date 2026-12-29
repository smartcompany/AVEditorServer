import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getExperimentViews, saveAction, type ExperimentAction } from "@/lib/experiments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { headers: { "Cache-Control": "no-store" } };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** GET — every test with its state and results (dashboard only). */
export async function GET(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json({ items: await getExperimentViews() }, NO_STORE);
  } catch (error) {
    return Response.json({ error: "read_failed", message: messageOf(error) }, { status: 500 });
  }
}

/** POST — start a run, or show one screen to everyone (ends the run). */
export async function POST(request: Request) {
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    await saveAction((await request.json()) as ExperimentAction);
    return Response.json({ ok: true }, NO_STORE);
  } catch (error) {
    return Response.json({ error: "save_failed", message: messageOf(error) }, { status: 400 });
  }
}
