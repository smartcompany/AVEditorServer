import { appExperiments, getStates } from "@/lib/experiments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** GET — which screen the app shows where two are compared. */
export async function GET() {
  try {
    return Response.json(
      { items: appExperiments(await getStates()) },
      { headers: { "Cache-Control": "public, s-maxage=15" } },
    );
  } catch (error) {
    console.warn("[experiments] read failed:", error);
    return Response.json(
      { error: "experiments_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
