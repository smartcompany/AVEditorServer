import { authorizeDashboard } from "@/lib/dashboard-auth";
import { deleteNotice, getNotices, saveNotice } from "@/lib/notices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function answer(request: Request, work: () => Promise<unknown>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  }
  try {
    return Response.json(await work(), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return Response.json({ error: "notices_failed", message }, { status: 400, headers });
  }
}

const idOf = (request: Request) => new URL(request.url).searchParams.get("id");

/** GET — all notices, drafts too. */
export const GET = (request: Request) =>
  answer(request, async () => ({ items: await getNotices() }));

/** PUT `?id=` — change one, without `id` add one: `{ titles, bodies, published }`. */
export const PUT = (request: Request) =>
  answer(request, async () => ({ item: await saveNotice(idOf(request), await request.json()) }));

/** DELETE `?id=`. */
export const DELETE = (request: Request) =>
  answer(request, async () => {
    const id = idOf(request);
    if (!id) throw new Error("id가 필요해요.");
    await deleteNotice(id);
    return { ok: true };
  });
