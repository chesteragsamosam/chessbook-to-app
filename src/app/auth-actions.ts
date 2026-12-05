"use server";

/**
 * Server actions for signing in and out and for the sign-in methods in settings. Lichess and Google sign-in
 * are route handlers (src/app/auth), since they leave the site and come back.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import * as accounts from "@/lib/auth/accounts";
import { safeNext, type Provider } from "@/lib/auth/identity";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/auth/password";
import { actionUser, endSession, startSession } from "@/lib/auth/session";

export type FormState = { error?: string; done?: string };

const email = z.email("Enter a valid email address").max(254);
const password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);
const name = z.string().trim().min(1, "Enter your name").max(accounts.NAME_MAX);

const field = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};
const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Check the form";

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password").max(PASSWORD_MAX) }).safeParse({
    email: field(form, "email"),
    password: field(form, "password"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const result = await accounts.signInWithPassword(parsed.data.email, parsed.data.password);
  if ("error" in result) {
    return {
      error:
        result.error === "throttled"
          ? `Too many tries. Wait ${result.retryInMinutes} minute${result.retryInMinutes === 1 ? "" : "s"} and try again.`
          : "That email and password don't match an account.",
    };
  }
  await startSession(result.user.id);
  redirect(safeNext(field(form, "next")));
}

export async function signUpAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ name, email, password }).safeParse({
    name: field(form, "name"),
    email: field(form, "email"),
    password: field(form, "password"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const user = await accounts.signUpWithPassword(parsed.data.name, parsed.data.email, parsed.data.password);
  if (user === "taken") return { error: "An account already uses this email. Sign in instead." };
  await startSession(user.id);
  redirect(safeNext(field(form, "next")));
}

export async function signOutAction(): Promise<void> {
  await endSession();
  redirect("/");
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function renameAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await actionUser();
  const parsed = name.safeParse(field(form, "name"));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  await accounts.renameUser(user.id, parsed.data);
  refresh();
  return { done: "Saved." };
}

export async function addPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await actionUser();
  const parsed = z.object({ email, password }).safeParse({ email: field(form, "email"), password: field(form, "password") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const result = await accounts.addPassword(user.id, parsed.data.email, parsed.data.password);
  if (result === "in-use") return { error: "Another account already signs in with this email." };
  if (result === "has-provider") return { error: "You already have a password. Change it instead." };
  refresh();
  return { done: "You can now sign in with this email and password." };
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await actionUser();
  const parsed = z
    .object({ current: z.string().min(1, "Enter your current password").max(PASSWORD_MAX), next: password })
    .safeParse({ current: field(form, "current"), next: field(form, "next") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const result = await accounts.changePassword(user.id, parsed.data.current, parsed.data.next);
  if (result === "wrong") return { error: "Your current password isn't right." };
  if (result === "none") return { error: "This account has no password yet." };
  return { done: "Password changed." };
}

export async function removeLoginAction(provider: Provider): Promise<FormState> {
  const user = await actionUser();
  const p = z.enum(["lichess", "google", "password"]).parse(provider);
  const result = await accounts.removeLogin(user.id, p);
  if (result === "last") return { error: "Add another way to sign in before removing this one." };
  refresh();
  return {};
}
