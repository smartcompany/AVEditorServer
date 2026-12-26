import {
  CLEAR_NONCE_COOKIE,
  finishGoogleLogin,
  requestOrigin,
} from "@/lib/dashboard-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toDashboard(request: Request, error: string | null, sessionCookie?: string) {
  const query = error ? `?login_error=${error}` : "";
  const headers = new Headers({
    Location: `${requestOrigin(request)}/dashboard${query}`,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", CLEAR_NONCE_COOKIE);
  if (sessionCookie) headers.append("Set-Cookie", sessionCookie);
  return new Response(null, { status: 303, headers });
}

/** Google posts the ID token here after sign-in. */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const idToken = form?.get("id_token");
  if (typeof idToken !== "string" || !idToken) {
    return toDashboard(request, "missing_credential");
  }
  const result = await finishGoogleLogin(request, idToken);
  if ("error" in result) return toDashboard(request, result.error);
  return toDashboard(request, null, result.sessionCookie);
}

/** Opened by hand: back to the sign-in screen. */
export async function GET(request: Request) {
  return toDashboard(request, "missing_credential");
}
