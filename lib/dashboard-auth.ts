/**
 * Dashboard auth:
 * - Browser: Google sign-in (GOOGLE_CLIENT_ID) → signed session cookie for the
 *   one allowed account
 * - Scripts: DASHBOARD_SECRET in the `x-dashboard-secret` header
 *
 * Without DASHBOARD_SECRET nobody gets in.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { OAuth2Client } from "google-auth-library";

export const DASHBOARD_COOKIE = "aveditor_dashboard";
export const DASHBOARD_NONCE_COOKIE = "aveditor_dashboard_nonce";

/** Only this Google account may use the dashboard. */
export const DASHBOARD_ALLOWED_EMAIL = "gunnylove@gmail.com";

const SCOPE = "aveditor-dashboard-session-v3";
const SESSION_SECONDS = 60 * 60 * 12;
const NONCE_SECONDS = 60 * 10;
const NONCE_PATH = "/api/dashboard/google";

export type DashboardSession = { email: string; expiresAt: number };

export type DashboardLoginError =
  | "missing_credential"
  | "login_expired"
  | "invalid_id_token"
  | "email_unverified"
  | "email_not_allowed"
  | "google_client_id_missing"
  | "session_secret_missing";

function configuredSecret(): string | null {
  return process.env.DASHBOARD_SECRET?.trim() || null;
}

export function googleOAuthClientId(): string | null {
  return (
    process.env.GOOGLE_CLIENT_ID?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID?.trim() ||
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
    null
  );
}

/** What is missing on the server for signing in, if anything. */
export function dashboardLoginSetupError(): DashboardLoginError | null {
  if (!googleOAuthClientId()) return "google_client_id_missing";
  if (!configuredSecret()) return "session_secret_missing";
  return null;
}

/** Constant-time comparison; hashing first makes the lengths equal. */
function sameText(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

function signature(secret: string, expiresAt: number): string {
  return createHmac("sha256", secret)
    .update(`${SCOPE}:${DASHBOARD_ALLOWED_EMAIL}:${expiresAt}`)
    .digest("hex");
}

/**
 * Reads `<expiresAt ms>.<signature>`. The end time is part of the signature, so
 * a copied cookie stops working too.
 */
export function readDashboardSession(
  cookie: string | null | undefined,
): DashboardSession | null {
  const secret = configuredSecret();
  if (!secret || !cookie) return null;
  const match = /^(\d{13})\.([0-9a-f]{64})$/.exec(cookie);
  if (!match) return null;
  const expiresAt = Number(match[1]);
  if (expiresAt <= Date.now()) return null;
  if (!sameText(match[2], signature(secret, expiresAt))) return null;
  return { email: DASHBOARD_ALLOWED_EMAIL, expiresAt };
}

export function dashboardSession(request: Request): DashboardSession | null {
  return readDashboardSession(readCookie(request, DASHBOARD_COOKIE));
}

export async function authorizeDashboard(request: Request): Promise<boolean> {
  const secret = configuredSecret();
  if (!secret) return false;
  const header = request.headers.get("x-dashboard-secret")?.trim();
  if (header && sameText(header, secret)) return true;
  return dashboardSession(request) !== null;
}

/** Public origin of this request (Vercel sits behind a proxy). */
export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    url.host;
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0] ??
    url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** Google sign-in address plus the one-time value that ties the answer to this browser. */
export function startGoogleLogin(
  origin: string,
): { url: string; nonceCookie: string } | { error: DashboardLoginError } {
  const setupError = dashboardLoginSetupError();
  const clientId = googleOAuthClientId();
  if (setupError || !clientId) {
    return { error: setupError ?? "google_client_id_missing" };
  }
  const nonce = randomBytes(24).toString("hex");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${origin}${NONCE_PATH}/callback`,
    response_type: "id_token",
    response_mode: "form_post",
    scope: "openid email",
    nonce,
    prompt: "select_account",
  });
  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    nonceCookie: nonceCookie(nonce, NONCE_SECONDS),
  };
}

/** Checks Google's answer and returns the session cookie for the allowed account. */
export async function finishGoogleLogin(
  request: Request,
  idToken: string,
): Promise<{ sessionCookie: string } | { error: DashboardLoginError }> {
  const clientId = googleOAuthClientId();
  if (!clientId) return { error: "google_client_id_missing" };
  const secret = configuredSecret();
  if (!secret) return { error: "session_secret_missing" };
  const nonce = readCookie(request, DASHBOARD_NONCE_COOKIE);
  if (!nonce) return { error: "login_expired" };

  let payload;
  try {
    const ticket = await new OAuth2Client(clientId).verifyIdToken({
      idToken,
      audience: clientId,
    });
    payload = ticket.getPayload();
  } catch (error) {
    console.warn("[dashboard] Google token rejected:", error);
    return { error: "invalid_id_token" };
  }
  if (!payload?.nonce || !sameText(payload.nonce, nonce)) {
    return { error: "login_expired" };
  }
  if (!payload.email || payload.email_verified !== true) {
    return { error: "email_unverified" };
  }
  if (payload.email.trim().toLowerCase() !== DASHBOARD_ALLOWED_EMAIL) {
    return { error: "email_not_allowed" };
  }

  const expiresAt = Date.now() + SESSION_SECONDS * 1000;
  return {
    sessionCookie: sessionCookie(
      `${expiresAt}.${signature(secret, expiresAt)}`,
      SESSION_SECONDS,
    ),
  };
}

function sessionCookie(value: string, maxAge: number): string {
  // Lax: other sites cannot make the browser save anything with this cookie.
  return `${DASHBOARD_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function nonceCookie(value: string, maxAge: number): string {
  // None: Google posts its answer from its own site.
  return `${DASHBOARD_NONCE_COOKIE}=${value}; Path=${NONCE_PATH}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None`;
}

export const CLEAR_SESSION_COOKIE = sessionCookie("", 0);
export const CLEAR_NONCE_COOKIE = nonceCookie("", 0);
