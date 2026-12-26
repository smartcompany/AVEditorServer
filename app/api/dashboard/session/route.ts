import { CLEAR_SESSION_COOKIE, dashboardSession } from "@/lib/dashboard-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** When the current sign-in ends; null when signed out. */
export async function GET(request: Request) {
  return Response.json(
    { expiresAt: dashboardSession(request)?.expiresAt ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Sign out. */
export async function DELETE() {
  return Response.json(
    { expiresAt: null },
    { headers: { "Cache-Control": "no-store", "Set-Cookie": CLEAR_SESSION_COOKIE } },
  );
}
