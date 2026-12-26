import { getNotices } from "@/lib/notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** GET — published notices for the app, newest first. */
export async function GET() {
  try {
    const items = (await getNotices())
      .filter((n) => n.publishedAt)
      .map(({ id, titles, bodies, publishedAt }) => ({ id, titles, bodies, publishedAt }));
    return Response.json(
      { items },
      { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" } },
    );
  } catch (error) {
    console.warn("[notices] read failed:", error);
    return Response.json(
      { error: "notices_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
