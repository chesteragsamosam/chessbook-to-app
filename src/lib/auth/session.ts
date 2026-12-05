/**
 * Sessions: a random token in an httpOnly cookie, of which the database keeps only the SHA-256. They last
 * 30 days, and server actions renew one that's past half its life.
 *
 * Reading the session reads the request, so with Cache Components every caller sits inside a Suspense
 * boundary. Actions and route handlers check it themselves: hiding a button protects nothing.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/lib/db";
import type { User } from "./accounts";

const { sessions, users } = schema;

const COOKIE = "caissa_session";
const DAY_MS = 24 * 3600 * 1000;
const LIFETIME_MS = 30 * DAY_MS;
const RENEW_BELOW_MS = 15 * DAY_MS;

const digest = (token: string) => createHash("sha256").update(token).digest("base64url");

async function setCookie(token: string, expiresAt: number): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

/** Sign the user in on this browser. Server actions and route handlers only: it sets a cookie. */
export async function startSession(userId: number): Promise<void> {
  const now = Date.now();
  const token = randomBytes(32).toString("base64url");
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, now)));
  await db.insert(sessions).values({ id: digest(token), userId, expiresAt: now + LIFETIME_MS });
  await setCookie(token, now + LIFETIME_MS);
}

type Session = { user: User; token: string; id: string; expiresAt: number };

/** Once per render; actions and route handlers aren't renders, so there it runs on every call. */
const readSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  // Runtime prefetches prerender past cookies(); io() keeps the clock (here and in the stores) out of them.
  await io();
  const id = digest(token);
  const [row] = await db
    .select({ userId: users.id, name: users.name, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, id), gt(sessions.expiresAt, Date.now())));
  return row ? { user: { id: row.userId, name: row.name }, token, id, expiresAt: row.expiresAt } : null;
});

/** The signed-in user, or null. */
export async function currentUser(): Promise<User | null> {
  return (await readSession())?.user ?? null;
}

/** For pages that need an account: the user, or off to sign in and back to `here` afterwards. */
export async function requireUser(here: string): Promise<User> {
  const user = await currentUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(here)}`);
  return user;
}

/** For server actions: the signed-in user (renewing a session past half its life), or null. */
export async function actionSession(): Promise<User | null> {
  const s = await readSession();
  if (!s) return null;
  const now = Date.now();
  if (s.expiresAt - now < RENEW_BELOW_MS) {
    await db.update(sessions).set({ expiresAt: now + LIFETIME_MS }).where(eq(sessions.id, s.id));
    await setCookie(s.token, now + LIFETIME_MS);
  }
  return s.user;
}

/** For server actions that need an account: the user, or off to sign in. */
export async function actionUser(): Promise<User> {
  const user = await actionSession();
  if (!user) redirect("/signin");
  return user;
}

/** Sign out on this browser. */
export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.id, digest(token)));
  jar.delete(COOKIE);
}
