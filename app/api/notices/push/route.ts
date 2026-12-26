import { authorizeDashboard } from "@/lib/dashboard-auth";
import { getNotices, markNoticePushed, pushBodies } from "@/lib/notices";
import { createAndSendCampaign } from "@/lib/push-campaigns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST `{ id }` — push a published notice to everyone who takes notices. Once per notice. */
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!(await authorizeDashboard(request))) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers });
  }
  try {
    const { id } = (await request.json()) as { id?: unknown };
    const notice = (await getNotices()).find((n) => n.id === id);
    if (!notice?.publishedAt) throw new Error("공개한 공지만 푸시로 보낼 수 있어요.");
    if (notice.pushedAt) throw new Error("이미 푸시를 보낸 공지예요.");
    const { result } = await createAndSendCampaign({
      target: "notice",
      titles: notice.titles,
      bodies: pushBodies(notice.bodies),
      data: { noticeId: notice.id },
    });
    // Reached nobody: it may be sent again.
    if (result.success > 0) await markNoticePushed(notice.id);
    return Response.json({ success: result.success, failure: result.failure }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : (error as { message?: string })?.message;
    return Response.json({ error: "push_failed", message: message ?? String(error) }, { status: 400, headers });
  }
}
