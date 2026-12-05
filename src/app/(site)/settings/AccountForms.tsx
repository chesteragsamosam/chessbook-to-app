"use client";

import { useActionState, useState, useTransition } from "react";
import {
  addPasswordAction, changePasswordAction, removeLoginAction, renameAction, signOutAction, type FormState,
} from "@/app/auth-actions";
import { IconNext } from "@/components/icons";
import type { Provider } from "@/lib/auth/identity";

function Message({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="text-sm font-medium text-danger">{state.error}</p>;
  if (state.done) return <p role="status" className="text-sm font-medium text-accent">{state.done}</p>;
  return null;
}

export function RenameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(renameAction, {});
  return (
    <form action={action} className="card space-y-3">
      <label className="flex flex-col gap-2">
        <span className="label">Shown in the header</span>
        <div className="flex flex-wrap gap-2">
          <input name="name" defaultValue={name} required maxLength={60} autoComplete="nickname" className="input min-w-0 flex-1" />
          <button type="submit" disabled={pending} className="btn btn-quiet">Save</button>
        </div>
      </label>
      <Message state={state} />
    </form>
  );
}

/** A form tucked behind a summary line, since it's rarely needed. */
function Disclosure({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="summary">
        <IconNext className="text-accent transition-transform duration-200 ease-brand group-open:rotate-90" />
        {summary}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export function AddPasswordForm() {
  const [state, action, pending] = useActionState(addPasswordAction, {});
  return (
    <Disclosure summary="Add an email and password">
      <form action={action} className="space-y-3">
        <label className="flex flex-col gap-2">
          <span className="label">Email</span>
          <input name="email" type="email" required maxLength={254} autoComplete="email" className="input" />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label">Password</span>
          <input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
          <span className="text-sm text-mute">At least 8 characters.</span>
        </label>
        <Message state={state} />
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">Add password</button>
      </form>
    </Disclosure>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, {});
  return (
    <Disclosure summary="Change password">
      <form action={action} className="space-y-3">
        <label className="flex flex-col gap-2">
          <span className="label">Current password</span>
          <input name="current" type="password" required maxLength={200} autoComplete="current-password" className="input" />
        </label>
        <label className="flex flex-col gap-2">
          <span className="label">New password</span>
          <input name="next" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className="input" />
        </label>
        <Message state={state} />
        <button type="submit" disabled={pending} className="btn btn-primary btn-sm">Change password</button>
      </form>
    </Disclosure>
  );
}

/** Remove a way in, after asking. Disabled when it's the only one. */
export function RemoveLoginButton({ provider, name, disabled }: { provider: Provider; name: string; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  if (!confirming) {
    return (
      <button type="button" className="btn btn-quiet btn-sm" disabled={disabled} onClick={() => setConfirming(true)}>
        Remove…<span className="sr-only"> {name}</span>
      </button>
    );
  }
  return (
    <div role="group" aria-label={`Remove ${name}?`} className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn btn-ink btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await removeLoginAction(provider);
            setError(result.error);
            if (result.error) setConfirming(false);
          })
        }
      >
        Remove
      </button>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(false)}>Cancel</button>
      {error && <p role="alert" className="w-full text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button type="submit" className="btn btn-quiet">Sign out</button>
    </form>
  );
}
