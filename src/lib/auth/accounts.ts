/**
 * Users and their ways in. Each sign-in method (Lichess, Google, an email and password) is a row in
 * auth_accounts; a user links more of them in settings. Deletes are explicit, as elsewhere: SQLite
 * foreign-key cascades are off unless enabled per connection.
 */
import { and, asc, count, eq, isNull, lt } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { isOwner, normalizeEmail, parseOwner, type Identity, type Provider } from "./identity";
import { dummyHash, hashPassword, verifyPassword } from "./password";

const { users, authAccounts, sessions, loginThrottle, repertoires, repCycles, endgamePositions, endgameAttempts } = schema;

export type User = { id: number; name: string };
export type Login = { provider: Provider; label: string };

export const NAME_MAX = 60;
const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, NAME_MAX) || "Player";

async function accountFor(provider: Provider, subject: string) {
  const [row] = await db
    .select()
    .from(authAccounts)
    .where(and(eq(authAccounts.provider, provider), eq(authAccounts.subject, subject)));
  return row ?? null;
}

async function getUser(id: number): Promise<User | null> {
  const [row] = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, id));
  return row ?? null;
}

async function createUser(identity: Identity, passwordHash: string | null = null): Promise<User> {
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ name: cleanName(identity.name) }).returning({ id: users.id, name: users.name });
    await tx.insert(authAccounts).values({
      userId: user.id, provider: identity.provider, subject: identity.subject, label: identity.label, passwordHash,
    });
    return user;
  });
}

async function hasData(userId: number): Promise<boolean> {
  const counts = await Promise.all([
    db.select({ n: count() }).from(repertoires).where(eq(repertoires.userId, userId)),
    db.select({ n: count() }).from(endgamePositions).where(eq(endgamePositions.userId, userId)),
    db.select({ n: count() }).from(endgameAttempts).where(eq(endgameAttempts.userId, userId)),
    db.select({ n: count() }).from(repCycles).where(eq(repCycles.userId, userId)),
  ]);
  return counts.some(([row]) => (row?.n ?? 0) > 0);
}

/** Remove a user that has no data left: its sessions, its ways in, the user. */
async function deleteEmptyUser(userId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    await tx.delete(authAccounts).where(eq(authAccounts.userId, userId));
    await tx.delete(users).where(eq(users.id, userId));
  });
}

/** The data from before accounts goes to the owner named in CAISSA_OWNER, when they sign in. */
async function claimLegacyData(userId: number, identity: Identity): Promise<void> {
  if (!isOwner(parseOwner(process.env.CAISSA_OWNER), identity)) return;
  await db.transaction(async (tx) => {
    await tx.update(repertoires).set({ userId }).where(isNull(repertoires.userId));
    await tx.update(repCycles).set({ userId }).where(isNull(repCycles.userId));
    await tx.update(endgamePositions).set({ userId }).where(isNull(endgamePositions.userId));
    await tx.update(endgameAttempts).set({ userId }).where(isNull(endgameAttempts.userId));
  });
}

// ---------------------------------------------------------------------------
// Lichess and Google
// ---------------------------------------------------------------------------

/** Sign in with Lichess or Google: the user this identity belongs to, created on its first sign-in. */
export async function userForIdentity(identity: Identity): Promise<User> {
  const account = await accountFor(identity.provider, identity.subject);
  let user = account && (await getUser(account.userId));
  if (account && !user) await db.delete(authAccounts).where(eq(authAccounts.id, account.id));
  if (account && user && account.label !== identity.label) {
    await db.update(authAccounts).set({ label: identity.label }).where(eq(authAccounts.id, account.id));
  }
  user ??= await createUser(identity);
  await claimLegacyData(user.id, identity);
  return user;
}

export type LinkResult = "linked" | "already" | "has-provider" | "in-use";

/**
 * Add a way in to a signed-in user. One that already opens another account moves here only if that
 * account holds no data (it's then removed once it has no way in left); otherwise it stays put.
 * A password is never moved: that would need the other account's password.
 */
export async function linkIdentity(userId: number, identity: Identity, passwordHash: string | null = null): Promise<LinkResult> {
  const existing = await accountFor(identity.provider, identity.subject);
  if (existing?.userId === userId) return "already";
  const [mine] = await db
    .select({ id: authAccounts.id })
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.provider, identity.provider)));
  if (mine) return "has-provider";

  if (existing) {
    if (identity.provider === "password" || (await hasData(existing.userId))) return "in-use";
    await db.update(authAccounts).set({ userId, label: identity.label }).where(eq(authAccounts.id, existing.id));
    const [left] = await db.select({ n: count() }).from(authAccounts).where(eq(authAccounts.userId, existing.userId));
    if (!left?.n) await deleteEmptyUser(existing.userId);
  } else {
    await db.insert(authAccounts).values({
      userId, provider: identity.provider, subject: identity.subject, label: identity.label, passwordHash,
    });
  }
  await claimLegacyData(userId, identity);
  return "linked";
}

export async function listLogins(userId: number): Promise<Login[]> {
  return db
    .select({ provider: authAccounts.provider, label: authAccounts.label })
    .from(authAccounts)
    .where(eq(authAccounts.userId, userId))
    .orderBy(asc(authAccounts.provider));
}

/** Remove a way in, unless it's the last one. */
export async function removeLogin(userId: number, provider: Provider): Promise<"removed" | "last"> {
  const logins = await listLogins(userId);
  if (!logins.some((l) => l.provider === provider)) return "removed";
  if (logins.length <= 1) return "last";
  await db.delete(authAccounts).where(and(eq(authAccounts.userId, userId), eq(authAccounts.provider, provider)));
  return "removed";
}

// ---------------------------------------------------------------------------
// Email and password
// ---------------------------------------------------------------------------

const passwordIdentity = (email: string, name = ""): Identity => {
  const subject = normalizeEmail(email);
  return { provider: "password", subject, label: subject, name };
};

const isUniqueViolation = (e: unknown) => /UNIQUE constraint failed/i.test(String((e as { cause?: unknown })?.cause ?? e));

export async function signUpWithPassword(name: string, email: string, password: string): Promise<User | "taken"> {
  const identity = passwordIdentity(email, name);
  if (await accountFor("password", identity.subject)) return "taken";
  try {
    return await createUser(identity, await hashPassword(password));
  } catch (e) {
    if (isUniqueViolation(e)) return "taken";
    throw e;
  }
}

/** Failed sign-ins allowed per email in each window. */
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

export type SignInResult = { user: User } | { error: "wrong" } | { error: "throttled"; retryInMinutes: number };

export async function signInWithPassword(email: string, password: string, now = Date.now()): Promise<SignInResult> {
  const key = normalizeEmail(email);
  const [throttle] = await db.select().from(loginThrottle).where(eq(loginThrottle.key, key));
  const inWindow = !!throttle && now - throttle.windowStart < WINDOW_MS;
  if (inWindow && throttle.failures >= MAX_FAILURES) {
    return { error: "throttled", retryInMinutes: Math.ceil((WINDOW_MS - (now - throttle.windowStart)) / 60_000) };
  }
  const account = await accountFor("password", key);
  // Check a password even when there's no account, so the answer takes as long either way.
  const ok = await verifyPassword(password, account?.passwordHash ?? (await dummyHash()));
  const user = ok && account ? await getUser(account.userId) : null;
  if (!user) {
    await db.delete(loginThrottle).where(lt(loginThrottle.windowStart, now - WINDOW_MS));
    const failures = (inWindow ? throttle.failures : 0) + 1;
    const windowStart = inWindow ? throttle.windowStart : now;
    await db
      .insert(loginThrottle)
      .values({ key, failures, windowStart })
      .onConflictDoUpdate({ target: loginThrottle.key, set: { failures, windowStart } });
    return { error: "wrong" };
  }
  if (throttle) await db.delete(loginThrottle).where(eq(loginThrottle.key, key));
  return { user };
}

/** Add an email and password to a signed-in user. */
export async function addPassword(userId: number, email: string, password: string): Promise<LinkResult> {
  const identity = passwordIdentity(email);
  const existing = await accountFor("password", identity.subject);
  if (existing) return existing.userId === userId ? "already" : "in-use";
  return linkIdentity(userId, identity, await hashPassword(password));
}

export async function changePassword(userId: number, current: string, next: string): Promise<"changed" | "wrong" | "none"> {
  const [account] = await db
    .select()
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, userId), eq(authAccounts.provider, "password")));
  if (!account?.passwordHash) return "none";
  if (!(await verifyPassword(current, account.passwordHash))) return "wrong";
  await db.update(authAccounts).set({ passwordHash: await hashPassword(next) }).where(eq(authAccounts.id, account.id));
  return "changed";
}

export async function renameUser(userId: number, name: string): Promise<void> {
  await db.update(users).set({ name: cleanName(name) }).where(eq(users.id, userId));
}
