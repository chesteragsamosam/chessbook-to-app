/**
 * Sign in with Lichess or Google: the OAuth 2.0 authorization-code flow with PKCE. Lichess needs no
 * registration or secret; Google needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Identity, OAuthProvider } from "./identity";

export type OAuthConfig = { clientId: string; clientSecret?: string };

/** The provider's settings, or null when it isn't set up on this server. */
export function oauthConfig(provider: OAuthProvider, env: Record<string, string | undefined> = process.env): OAuthConfig | null {
  if (provider === "lichess") return { clientId: env.LICHESS_CLIENT_ID || "caissa" };
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const isOAuthProvider = (p: string): p is OAuthProvider => p === "lichess" || p === "google";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** RFC 7636 S256: base64url(sha256(verifier)). */
export const codeChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

const LICHESS = "https://lichess.org";
const GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const TIMEOUT_MS = 10_000;

export type Flow = { redirectUri: string; state: string; verifier: string };

export function authorizeUrl(provider: OAuthProvider, cfg: OAuthConfig, flow: Flow): string {
  const common = {
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: flow.redirectUri,
    state: flow.state,
    code_challenge: codeChallenge(flow.verifier),
    code_challenge_method: "S256",
  };
  // Lichess: no scope needed, since we only read who you are.
  const url = provider === "lichess" ? new URL("/oauth", LICHESS) : new URL(GOOGLE_AUTH);
  url.search = new URLSearchParams(
    provider === "lichess" ? common : { ...common, scope: "openid email profile", prompt: "select_account" },
  ).toString();
  return url.toString();
}

export class OAuthError extends Error {}

async function postForm(url: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new OAuthError(`Token request failed (${res.status})`);
  return (await res.json()) as Record<string, unknown>;
}

/** Trade the callback's code for the identity it stands for. */
export async function fetchIdentity(provider: OAuthProvider, cfg: OAuthConfig, flow: Flow, code: string): Promise<Identity> {
  const grant = { grant_type: "authorization_code", code, code_verifier: flow.verifier, redirect_uri: flow.redirectUri, client_id: cfg.clientId };
  if (provider === "google") {
    const token = await postForm(GOOGLE_TOKEN, { ...grant, client_secret: cfg.clientSecret ?? "" });
    if (typeof token.id_token !== "string") throw new OAuthError("Google sent no ID token");
    return googleIdentity(googleClaims(token.id_token, cfg.clientId, Date.now()));
  }
  const token = await postForm(`${LICHESS}/api/token`, grant);
  if (typeof token.access_token !== "string") throw new OAuthError("Lichess sent no token");
  const auth = { Authorization: `Bearer ${token.access_token}` };
  try {
    const res = await fetch(`${LICHESS}/api/account`, { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new OAuthError(`Lichess account request failed (${res.status})`);
    const account = (await res.json()) as { id?: unknown; username?: unknown };
    if (typeof account.id !== "string" || typeof account.username !== "string") throw new OAuthError("Lichess sent no account");
    return { provider: "lichess", subject: account.id.toLowerCase(), label: account.username, name: account.username };
  } finally {
    // Only who you are was needed: hand the token back rather than keep it.
    await fetch(`${LICHESS}/api/token`, { method: "DELETE", headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {});
  }
}

export type GoogleClaims = { sub: string; email?: string; email_verified?: boolean; name?: string };

/**
 * The claims of an ID token from Google's token endpoint. It came straight from Google over TLS, so its
 * signature needn't be checked (OpenID Connect Core 3.1.3.7), but its audience, issuer and expiry are.
 */
export function googleClaims(idToken: string, clientId: string, now: number): GoogleClaims {
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    throw new OAuthError("Unreadable ID token");
  }
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(clientId)) throw new OAuthError("ID token is for another app");
  if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new OAuthError("ID token is not from Google");
  if (typeof c.exp !== "number" || c.exp * 1000 < now) throw new OAuthError("ID token has expired");
  if (typeof c.sub !== "string" || !c.sub) throw new OAuthError("ID token has no subject");
  return {
    sub: c.sub,
    email: typeof c.email === "string" ? c.email : undefined,
    email_verified: c.email_verified === true || c.email_verified === "true",
    name: typeof c.name === "string" ? c.name : undefined,
  };
}

export function googleIdentity(c: GoogleClaims): Identity {
  const email = c.email?.toLowerCase();
  return {
    provider: "google",
    subject: c.sub,
    label: email ?? "Google account",
    name: c.name?.trim() || email?.split("@")[0] || "Player",
    verifiedEmail: c.email_verified ? email : undefined,
  };
}
