/**
 * Server-side data access for endgame training: saved positions and finished attempts. Every function
 * takes the signed-in user's id and only touches that user's rows.
 */
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { positionKey, type Color } from "@/lib/repertoire/position";

const { endgamePositions, endgameAttempts } = schema;

export type SavedEndgame = { id: number; name: string; fen: string; side: Color };

/** Progress on one start position and side. */
export type EndgameProgress = {
  tries: number;
  /** Reached the goal */
  solved: number;
  /** Reached the goal with no mistakes and no hints */
  clean: number;
  lastSuccess: boolean;
};

/** Attempts are kept per start position and side, whichever list the position came from. */
export const progressKey = (fen: string, side: Color) => `${positionKey(fen)}|${side}`;

function toSaved(r: typeof endgamePositions.$inferSelect): SavedEndgame {
  return { id: r.id, name: r.name, fen: r.fen, side: r.side };
}

const mine = (userId: number, id: number) => and(eq(endgamePositions.id, id), eq(endgamePositions.userId, userId));

export async function listSavedEndgames(userId: number): Promise<SavedEndgame[]> {
  const rows = await db.select().from(endgamePositions).where(eq(endgamePositions.userId, userId)).orderBy(asc(endgamePositions.name));
  return rows.map(toSaved);
}

export async function getSavedEndgame(userId: number, id: number): Promise<SavedEndgame | null> {
  const [row] = await db.select().from(endgamePositions).where(mine(userId, id));
  return row ? toSaved(row) : null;
}

export async function saveEndgame(userId: number, input: { name: string; fen: string; side: Color }): Promise<SavedEndgame> {
  const [row] = await db.insert(endgamePositions).values({ ...input, userId }).returning();
  return toSaved(row);
}

export async function deleteSavedEndgame(userId: number, id: number): Promise<void> {
  await db.delete(endgamePositions).where(mine(userId, id));
}

export type AttemptInput = {
  fen: string;
  side: Color;
  goal: "win" | "draw";
  success: boolean;
  mistakes: number;
  hints: number;
  moves: number;
  durationMs: number;
};

export async function recordEndgameAttempt(userId: number, a: AttemptInput, now = Date.now()): Promise<void> {
  await db.insert(endgameAttempts).values({
    userId,
    startKey: positionKey(a.fen),
    side: a.side,
    goal: a.goal,
    success: a.success,
    mistakes: a.mistakes,
    hints: a.hints,
    moves: a.moves,
    durationMs: a.durationMs,
    completedAt: now,
  });
}

/** Progress for every position tried, by `progressKey`. */
export async function endgameProgress(userId: number): Promise<Record<string, EndgameProgress>> {
  const rows = await db.select().from(endgameAttempts).where(eq(endgameAttempts.userId, userId)).orderBy(asc(endgameAttempts.completedAt));
  const out: Record<string, EndgameProgress> = {};
  for (const r of rows) {
    const k = `${r.startKey}|${r.side}`;
    const p = (out[k] ??= { tries: 0, solved: 0, clean: 0, lastSuccess: false });
    p.tries++;
    if (r.success) p.solved++;
    if (r.success && !r.mistakes && !r.hints) p.clean++;
    p.lastSuccess = r.success;
  }
  return out;
}
