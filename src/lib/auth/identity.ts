/** Sign-in identities and the rules around them. No I/O, so it's unit tested. */

export type Provider = "lichess" | "google" | "password";
export type OAuthProvider = Exclude<Provider, "password">;

export const PROVIDER_NAMES: Record<Provider, string> = { lichess: "Lichess", google: "Google", password: "Email and password" };

/** Who someone is, as a sign-in method reports it. */
export type Identity = {
  provider: Provider;
  /** Stable id: Lichess user id (lowercase), Google `sub`, or the normalised email */
  subject: string;
  /** Shown in settings */
  label: string;
  /** Name for a new account */
  name: string;
  /** An email the provider has verified (Google only) */
  verifiedEmail?: string;
};

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Where to go after signing in: a path on this site, never another site. */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  // Browsers drop tabs and newlines from URLs, which could turn "/\t/x.com" into "//x.com".
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const url = new URL(next, "http://caissa.invalid");
    if (url.origin !== "http://caissa.invalid") return fallback;
    return (url.pathname + url.search + url.hash).slice(0, 2000);
  } catch {
    return fallback;
  }
}

export type Owner = { provider: OAuthProvider; id: string };

/**
 * CAISSA_OWNER names the account that receives the data from before there were accounts:
 * `lichess:<username>` or `google:<email>`. Password emails aren't verified, so they can't be the owner.
 */
export function parseOwner(value: string | undefined): Owner | null {
  const m = value?.trim().match(/^(lichess|google):\s*(\S+)$/i);
  return m ? { provider: m[1].toLowerCase() as OAuthProvider, id: m[2].toLowerCase() } : null;
}

export function isOwner(owner: Owner | null, identity: Identity): boolean {
  if (!owner || owner.provider !== identity.provider) return false;
  if (owner.provider === "lichess") return identity.subject === owner.id;
  return identity.verifiedEmail === owner.id;
}
