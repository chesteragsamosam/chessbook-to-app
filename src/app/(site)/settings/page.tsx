import type { Metadata } from "next";
import { Suspense } from "react";
import { listLogins } from "@/lib/auth/accounts";
import { PROVIDER_NAMES, type OAuthProvider, type Provider } from "@/lib/auth/identity";
import { oauthConfig } from "@/lib/auth/oauth";
import { requireUser } from "@/lib/auth/session";
import { AddPasswordForm, ChangePasswordForm, RemoveLoginButton, RenameForm, SignOutButton } from "./AccountForms";

export const metadata: Metadata = { title: "Settings" };

const errorText = (code: string, provider: string): string | null => {
  const p = PROVIDER_NAMES[provider as Provider] ?? "That account";
  switch (code) {
    case "in-use":
      return `That ${p} account already has its own CAISSA account with saved work, so it can't move here. Sign in with it to use that work.`;
    case "has-provider":
      return `You already have a ${p} account connected. Remove it first to connect another.`;
    case "cancelled":
      return `Connecting ${p} was cancelled.`;
    case "unavailable":
      return "Google sign-in isn't set up on this server.";
    case "failed":
      return `Couldn't connect ${p}. Try again in a moment.`;
    default:
      return null;
  }
};

/** /settings: your name, and the ways you sign in (link Lichess, Google and a password to one account). */
export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <div className="shell max-w-2xl space-y-10 py-8 lg:py-12">
      <Suspense fallback={<p className="text-dim">Loading…</p>}>
        <Settings searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Settings({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  const user = await requireUser("/settings");
  const [sp, logins] = await Promise.all([searchParams, listLogins(user.id)]);
  const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const error = errorText(str(sp.error), str(sp.provider));
  const linked = PROVIDER_NAMES[str(sp.linked) as Provider];
  const login = (p: Provider) => logins.find((l) => l.provider === p);
  const only = logins.length <= 1;
  const password = login("password");

  return (
    <>
      <header>
        <p className="eyebrow">Account</p>
        <h1 className="h2 mt-3">Settings</h1>
        <p className="lede mt-4">Signed in as {user.name}.</p>
      </header>

      {(error || linked) && (
        <p role="status" className={`card ${error ? "border-danger text-danger" : "text-ink"}`}>
          {error ?? `${linked} is connected. You can sign in with it from now on.`}
        </p>
      )}

      <section aria-labelledby="name-heading" className="space-y-4">
        <h2 id="name-heading" className="h3">Name</h2>
        <RenameForm name={user.name} />
      </section>

      <section aria-labelledby="logins-heading" className="space-y-4">
        <div>
          <h2 id="logins-heading" className="h3">Ways to sign in</h2>
          <p className="mt-2 text-mute">Connect several and any of them opens this account.</p>
        </div>
        <ul className="card divide-y divide-line py-1 lg:py-1">
          {(["lichess", "google"] as const satisfies OAuthProvider[])
            .filter((p) => login(p) || oauthConfig(p))
            .map((p) => {
              const l = login(p);
              return (
                <li key={p} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{PROVIDER_NAMES[p]}</p>
                    <p className="text-sm break-words text-mute">{l ? l.label : "Not connected"}</p>
                  </div>
                  {l ? (
                    <RemoveLoginButton provider={p} name={PROVIDER_NAMES[p]} disabled={only} />
                  ) : (
                    // Leaves the site for the provider: a plain link.
                    <a href={`/auth/${p}?link=1`} className="btn btn-quiet btn-sm">
                      Connect<span className="sr-only"> {PROVIDER_NAMES[p]}</span>
                    </a>
                  )}
                </li>
              );
            })}
          <li className="space-y-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold">{PROVIDER_NAMES.password}</p>
                <p className="text-sm break-words text-mute">{password ? password.label : "Not set up"}</p>
              </div>
              {password && <RemoveLoginButton provider="password" name="your password" disabled={only} />}
            </div>
            {password ? <ChangePasswordForm /> : <AddPasswordForm />}
          </li>
        </ul>
        {only && <p className="text-sm text-mute">This is your only way in, so it can&apos;t be removed.</p>}
      </section>

      <section aria-labelledby="session-heading" className="space-y-4">
        <h2 id="session-heading" className="h3">Sign out</h2>
        <SignOutButton />
      </section>
    </>
  );
}
