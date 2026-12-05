import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { safeNext } from "@/lib/auth/identity";
import { oauthConfig } from "@/lib/auth/oauth";
import { currentUser } from "@/lib/auth/session";
import { SignInForms } from "./SignInForms";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  expired: "That sign-in took too long or was started in another tab. Try again.",
  cancelled: "Sign-in was cancelled.",
  failed: "Couldn't sign you in. Try again in a moment.",
  unavailable: "Google sign-in isn't set up on this server.",
};

/** /signin[?next=/path]: Lichess, Google, or an email and password; then back to `next`. */
export default function SignInPage({ searchParams }: PageProps<"/signin">) {
  return (
    <div className="shell max-w-lg py-10 lg:py-16">
      <header>
        <p className="eyebrow">Account</p>
        <h1 className="h2 mt-3">Sign in</h1>
        <p className="lede mt-4">Your repertoires, drills and endgame progress are saved to your account.</p>
      </header>
      <Suspense fallback={<p className="mt-8 text-dim">Loading…</p>}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SignIn({ searchParams }: Pick<PageProps<"/signin">, "searchParams">) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : undefined);
  if (await currentUser()) redirect(next);
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const back = `?next=${encodeURIComponent(next)}`;
  return (
    <div className="mt-8 space-y-8">
      {error && (
        <p role="alert" className="card border-danger text-danger">
          {error}
        </p>
      )}
      {/* Plain links: these leave the site for the provider, so no client-side navigation or prefetch. */}
      <div className="flex flex-col gap-3">
        <a href={`/auth/lichess${back}`} className="btn btn-ink">
          Continue with Lichess
        </a>
        {oauthConfig("google") && (
          <a href={`/auth/google${back}`} className="btn btn-quiet">
            Continue with Google
          </a>
        )}
      </div>
      <p className="flex items-center gap-4 text-sm text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        or with email
      </p>
      <SignInForms next={next} />
      <p className="text-sm text-mute">
        No account needed for the{" "}
        <Link href="/analysis" className="link">
          analysis board
        </Link>{" "}
        or{" "}
        <Link href="/endgames" className="link">
          endgame training
        </Link>
        ; signing in only saves your progress.
      </p>
    </div>
  );
}
