"use client";

import { useActionState, useState } from "react";
import { signInAction, signUpAction } from "@/app/auth-actions";

const MODES = [
  { id: "in", label: "Sign in" },
  { id: "up", label: "Create account" },
] as const;

/** Email and password: sign in, or create an account. */
export function SignInForms({ next }: { next: string }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, signIn, signingIn] = useActionState(signInAction, {});
  const [upState, signUp, signingUp] = useActionState(signUpAction, {});
  const creating = mode === "up";
  const state = creating ? upState : inState;
  const pending = creating ? signingUp : signingIn;

  return (
    <form action={creating ? signUp : signIn} className="card space-y-5">
      <fieldset>
        <legend className="sr-only">Account</legend>
        <div className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <label key={m.id} className="toggle">
              <input type="radio" name="mode" checked={mode === m.id} onChange={() => setMode(m.id)} /> {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <input type="hidden" name="next" value={next} />
      {creating && (
        <label className="flex flex-col gap-2">
          <span className="label">Name</span>
          <input name="name" required maxLength={60} autoComplete="nickname" className="input" />
        </label>
      )}
      <label className="flex flex-col gap-2">
        <span className="label">Email</span>
        <input name="email" type="email" required maxLength={254} autoComplete="email" className="input" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="label">Password</span>
        <input
          // A fresh input per mode, so the browser offers to save a new password but fills in a known one.
          key={mode}
          name="password"
          type="password"
          required
          minLength={creating ? 8 : 1}
          maxLength={200}
          autoComplete={creating ? "new-password" : "current-password"}
          aria-describedby={creating ? "password-hint" : undefined}
          className="input"
        />
        {creating && (
          <span id="password-hint" className="text-sm text-mute">
            At least 8 characters.
          </span>
        )}
      </label>
      {state.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary w-full">
        {pending ? "One moment…" : creating ? "Create account" : "Sign in"}
      </button>
      {creating && (
        <p className="text-sm text-mute">
          There&apos;s no password reset by email, so keep it somewhere safe, or also connect Lichess or Google in
          settings.
        </p>
      )}
    </form>
  );
}
