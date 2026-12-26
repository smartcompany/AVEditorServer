import { requestOrigin, startGoogleLogin } from "@/lib/dashboard-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends the browser to Google's sign-in page. */
export async function GET(request: Request) {
  const origin = requestOrigin(request);
  const login = startGoogleLogin(origin);
  const headers = new Headers({ "Cache-Control": "no-store" });
  if ("error" in login) {
    headers.set("Location", `${origin}/dashboard?login_error=${login.error}`);
    return new Response(null, { status: 303, headers });
  }
  headers.set("Location", login.url);
  headers.append("Set-Cookie", login.nonceCookie);
  return new Response(null, { status: 303, headers });
}
