/** The OAuth round trip's state, kept in a short-lived cookie between leaving for the provider and coming back. */
import { cookies } from "next/headers";
import { safeNext, type OAuthProvider } from "./identity";

const COOKIE = "caissa_oauth";
const PATH = "/auth";

export type PendingFlow = {
  provider: OAuthProvider;
  state: string;
  verifier: string;
  /** Where to go after signing in */
  next: string;
  /** Linking to the signed-in account rather than signing in */
  link: boolean;
};

export async function saveFlow(flow: PendingFlow): Promise<void> {
  (await cookies()).set(COOKIE, JSON.stringify(flow), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Lax: the cookie must come along when the provider sends the browser back here.
    sameSite: "lax",
    path: PATH,
    maxAge: 10 * 60,
  });
}

/** The pending flow, removed so a callback URL can't be replayed. */
export async function takeFlow(): Promise<PendingFlow | null> {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return null;
  jar.delete({ name: COOKIE, path: PATH });
  try {
    const f = JSON.parse(raw) as Partial<PendingFlow>;
    if ((f.provider !== "lichess" && f.provider !== "google") || typeof f.state !== "string" || typeof f.verifier !== "string") return null;
    return { provider: f.provider, state: f.state, verifier: f.verifier, next: safeNext(f.next), link: f.link === true };
  } catch {
    return null;
  }
}
