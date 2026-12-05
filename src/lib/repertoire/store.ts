/**
 * Server-side data access for repertoires. Every function takes the signed-in user's id and only
 * touches that user's repertoires: an id for someone else's reads as "not found".
 *
 * Deletes are done explicitly (children first) rather than relying on SQLite foreign-key cascades,
 * which are off unless enabled per connection.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { cycleTarget } from "./drill";
import { reviewCard, type Grade, type StoredCard } from "./fsrs";
import type { ExplorerStats } from "./gaps";
import { RepGraph, type Edge } from "./graph";
import { exportPgn as writePgn, importPgn } from "./pgn";
import { START_FEN, isValidFen, keyToFen, playUci, positionKey, sideToMove, type Color } from "./position";

const { repertoires, repMoves, repCards, repReviews, repCycles, explorerCache } = schema;

export type Repertoire = { id: number; name: string; color: Color; rootFen: string };
export type CardKind = "move" | "line";

export type RepertoireSummary = Repertoire & {
  moves: number;
  /** My moves (the ones that get cards) */
  myMoves: number;
  /** Move cards due now */
  due: number;
  /** My moves never reviewed */
  unseen: number;
};

type MoveRow = typeof repMoves.$inferSelect;

export function toEdge(r: MoveRow): Edge {
  return { id: r.id, fromKey: r.fromKey, toKey: r.toKey, uci: r.uci, san: r.san, comment: r.comment, nags: r.nags ?? null, sort: r.sort };
}

function toRepertoire(r: typeof repertoires.$inferSelect): Repertoire {
  return { id: r.id, name: r.name, color: r.color, rootFen: r.rootFen };
}

const BATCH = 200;
function chunks<T>(items: T[], n = BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

// ---------------------------------------------------------------------------
// Repertoires
// ---------------------------------------------------------------------------

export async function listRepertoires(userId: number, now = Date.now()): Promise<RepertoireSummary[]> {
  const reps = await db
    .select()
    .from(repertoires)
    .where(eq(repertoires.userId, userId))
    .orderBy(asc(repertoires.color), asc(repertoires.name));
  const ids = reps.map((r) => r.id);
  const [moves, cards] = ids.length
    ? await Promise.all([
        db
          .select({ id: repMoves.id, repertoireId: repMoves.repertoireId, fromKey: repMoves.fromKey })
          .from(repMoves)
          .where(inArray(repMoves.repertoireId, ids)),
        db
          .select({ moveId: repCards.moveId, dueAt: repCards.dueAt })
          .from(repCards)
          .where(and(eq(repCards.kind, "move"), inArray(repCards.repertoireId, ids))),
      ])
    : [[], []];
  const cardDue = new Map(cards.map((c) => [c.moveId, c.dueAt]));
  return reps.map((r) => {
    const mine = moves.filter((m) => m.repertoireId === r.id && sideToMove(m.fromKey) === r.color);
    return {
      ...toRepertoire(r),
      moves: moves.filter((m) => m.repertoireId === r.id).length,
      myMoves: mine.length,
      due: mine.filter((m) => cardDue.has(m.id) && cardDue.get(m.id)! <= now).length,
      unseen: mine.filter((m) => !cardDue.has(m.id)).length,
    };
  });
}

/** One of the user's repertoires, or null (also when it's someone else's). */
export async function getRepertoire(userId: number, id: number): Promise<Repertoire | null> {
  const [row] = await db
    .select()
    .from(repertoires)
    .where(and(eq(repertoires.id, id), eq(repertoires.userId, userId)));
  return row ? toRepertoire(row) : null;
}

/** Moves of a repertoire. Only call it after checking the repertoire is the user's. */
async function edgesOf(repertoireId: number): Promise<Edge[]> {
  const rows = await db.select().from(repMoves).where(eq(repMoves.repertoireId, repertoireId));
  return rows.map(toEdge);
}

export async function getEdges(userId: number, repertoireId: number): Promise<Edge[]> {
  await requireRepertoire(userId, repertoireId);
  return edgesOf(repertoireId);
}

export async function createRepertoire(userId: number, input: { name: string; color: Color; rootFen?: string }): Promise<Repertoire> {
  const rootFen = input.rootFen?.trim() || START_FEN;
  if (!isValidFen(rootFen)) throw new Error("The start position is not a valid FEN");
  const [row] = await db.insert(repertoires).values({ userId, name: input.name.trim(), color: input.color, rootFen }).returning();
  return toRepertoire(row);
}

export async function renameRepertoire(userId: number, id: number, name: string): Promise<void> {
  await db
    .update(repertoires)
    .set({ name: name.trim() })
    .where(and(eq(repertoires.id, id), eq(repertoires.userId, userId)));
}

export async function deleteRepertoire(userId: number, id: number): Promise<void> {
  await requireRepertoire(userId, id);
  await db.transaction(async (tx) => {
    await tx.delete(repReviews).where(eq(repReviews.repertoireId, id));
    await tx.delete(repCards).where(eq(repCards.repertoireId, id));
    await tx.delete(repMoves).where(eq(repMoves.repertoireId, id));
    await tx.delete(repertoires).where(eq(repertoires.id, id));
  });
}

// ---------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------

async function requireRepertoire(userId: number, id: number): Promise<Repertoire> {
  const rep = await getRepertoire(userId, id);
  if (!rep) throw new Error(`Repertoire ${id} not found`);
  return rep;
}

/** Add a move from a position (or return it if it is already there). */
export async function addMove(userId: number, repertoireId: number, fromKey: string, uci: string): Promise<Edge> {
  await requireRepertoire(userId, repertoireId);
  if (!isValidFen(keyToFen(fromKey))) throw new Error("Invalid position");
  const move = playUci(keyToFen(fromKey), uci);
  if (!move) throw new Error(`Illegal move ${uci}`);
  const siblings = await db
    .select()
    .from(repMoves)
    .where(and(eq(repMoves.repertoireId, repertoireId), eq(repMoves.fromKey, fromKey)));
  const existing = siblings.find((s) => s.uci === move.uci);
  if (existing) return toEdge(existing);
  const sort = siblings.reduce((m, s) => Math.max(m, s.sort + 1), 0);
  const [row] = await db
    .insert(repMoves)
    .values({ repertoireId, fromKey, uci: move.uci, san: move.san, toKey: move.key, sort })
    .returning();
  return toEdge(row);
}

/** Delete a move and every move only reachable through it. Returns the deleted ids. */
export async function deleteMove(userId: number, repertoireId: number, moveId: number): Promise<number[]> {
  const rep = await requireRepertoire(userId, repertoireId);
  const graph = new RepGraph(await edgesOf(repertoireId), positionKey(rep.rootFen), rep.color);
  const ids = graph.deletionSet(moveId);
  if (!ids.length) return [];
  await db.transaction(async (tx) => {
    for (const part of chunks(ids)) {
      const cardIds = (await tx.select({ id: repCards.id }).from(repCards).where(inArray(repCards.moveId, part))).map((c) => c.id);
      for (const c of chunks(cardIds)) await tx.delete(repReviews).where(inArray(repReviews.cardId, c));
      await tx.delete(repCards).where(inArray(repCards.moveId, part));
      await tx.delete(repMoves).where(and(eq(repMoves.repertoireId, repertoireId), inArray(repMoves.id, part)));
    }
  });
  return ids;
}

/** Make a move the main line among the moves from its position. Returns the new sort values. */
export async function promoteMove(userId: number, repertoireId: number, moveId: number): Promise<{ id: number; sort: number }[]> {
  await requireRepertoire(userId, repertoireId);
  const [move] = await db.select().from(repMoves).where(and(eq(repMoves.id, moveId), eq(repMoves.repertoireId, repertoireId)));
  if (!move) throw new Error("Move not found");
  const siblings = await db
    .select()
    .from(repMoves)
    .where(and(eq(repMoves.repertoireId, repertoireId), eq(repMoves.fromKey, move.fromKey)))
    .orderBy(asc(repMoves.sort), asc(repMoves.id));
  const ordered = [move, ...siblings.filter((s) => s.id !== move.id)];
  const out = ordered.map((s, i) => ({ id: s.id, sort: i }));
  await db.transaction(async (tx) => {
    for (const s of out) await tx.update(repMoves).set({ sort: s.sort }).where(eq(repMoves.id, s.id));
  });
  return out;
}

export async function setComment(userId: number, repertoireId: number, moveId: number, comment: string | null): Promise<void> {
  await requireRepertoire(userId, repertoireId);
  const text = comment?.trim() || null;
  await db.update(repMoves).set({ comment: text }).where(and(eq(repMoves.id, moveId), eq(repMoves.repertoireId, repertoireId)));
}

export type ImportSummary = { games: number; added: number; commented: number; skipped: string[] };

/** Merge a PGN into a repertoire: new moves are added after the existing ones from the same position. */
export async function importIntoRepertoire(userId: number, repertoireId: number, pgn: string): Promise<ImportSummary> {
  const rep = await requireRepertoire(userId, repertoireId);
  const parsed = importPgn(pgn, rep.rootFen);
  const existing = await edgesOf(repertoireId);
  const byEdge = new Map(existing.map((e) => [`${e.fromKey}|${e.uci}`, e]));
  const nextSort = new Map<string, number>();
  for (const e of existing) nextSort.set(e.fromKey, Math.max(nextSort.get(e.fromKey) ?? 0, e.sort + 1));

  const toInsert: (typeof repMoves.$inferInsert)[] = [];
  const toComment: { id: number; comment: string }[] = [];
  // Keep the PGN's order: main line before variations.
  for (const m of [...parsed.moves].sort((a, b) => a.order - b.order)) {
    const hit = byEdge.get(`${m.fromKey}|${m.uci}`);
    if (hit) {
      if (m.comment && !hit.comment) toComment.push({ id: hit.id, comment: m.comment });
      continue;
    }
    const sort = nextSort.get(m.fromKey) ?? 0;
    nextSort.set(m.fromKey, sort + 1);
    toInsert.push({ repertoireId, fromKey: m.fromKey, uci: m.uci, san: m.san, toKey: m.toKey, comment: m.comment, nags: m.nags, sort });
  }
  await db.transaction(async (tx) => {
    for (const part of chunks(toInsert, 100)) await tx.insert(repMoves).values(part);
    for (const c of toComment) await tx.update(repMoves).set({ comment: c.comment }).where(eq(repMoves.id, c.id));
  });
  return { games: parsed.games, added: toInsert.length, commented: toComment.length, skipped: parsed.skipped };
}

export async function exportRepertoirePgn(userId: number, repertoireId: number): Promise<{ name: string; pgn: string }> {
  const rep = await requireRepertoire(userId, repertoireId);
  const graph = new RepGraph(await edgesOf(repertoireId), positionKey(rep.rootFen), rep.color);
  return { name: rep.name, pgn: writePgn(graph, { name: rep.name, rootFen: rep.rootFen }) };
}

/** A repertoire with its moves and the due times of its move cards, as of `now`. */
export async function getEditorData(userId: number, repertoireId: number) {
  const rep = await getRepertoire(userId, repertoireId);
  if (!rep) return null;
  const [edges, due] = await Promise.all([edgesOf(repertoireId), getCardDue([repertoireId])]);
  return { rep, edges, due: due.move, now: Date.now() };
}

export type DrillData = {
  reps: { rep: Repertoire; edges: Edge[] }[];
  due: Record<CardKind, Record<number, number>>;
  /** Explorer game counts per move for the opponent's positions, by position key */
  weights: Record<string, Record<string, number>>;
};

/** Everything a drill session needs, for the chosen repertoires. */
export async function getDrillData(userId: number, repertoireIds: number[]): Promise<DrillData> {
  const reps = (await Promise.all(repertoireIds.map((id) => getRepertoire(userId, id)))).filter((r): r is Repertoire => r !== null);
  const ids = reps.map((r) => r.id);
  const rows = ids.length ? await db.select().from(repMoves).where(inArray(repMoves.repertoireId, ids)) : [];
  const [due, allWeights] = await Promise.all([getCardDue(ids), getReplyWeights()]);
  const byRep = reps.map((rep) => ({ rep, edges: rows.filter((r) => r.repertoireId === rep.id).map(toEdge) }));
  // Only the opponent's positions matter for weighting replies.
  const weights: DrillData["weights"] = {};
  for (const { rep, edges } of byRep) {
    for (const e of edges) {
      if (sideToMove(e.fromKey) !== rep.color && allWeights[e.fromKey]) weights[e.fromKey] = allWeights[e.fromKey];
    }
  }
  return { reps: byRep, due, weights };
}

// ---------------------------------------------------------------------------
// Cards and reviews
// ---------------------------------------------------------------------------

/** Due times of existing cards, keyed by move id, for each kind. Only for repertoires checked to be the user's. */
async function getCardDue(repertoireIds: number[]): Promise<Record<CardKind, Record<number, number>>> {
  const out: Record<CardKind, Record<number, number>> = { move: {}, line: {} };
  if (!repertoireIds.length) return out;
  const rows = await db
    .select({ moveId: repCards.moveId, kind: repCards.kind, dueAt: repCards.dueAt })
    .from(repCards)
    .where(inArray(repCards.repertoireId, repertoireIds));
  for (const r of rows) out[r.kind][r.moveId] = r.dueAt;
  return out;
}

export type AnswerInput = {
  repertoireId: number;
  moveId: number;
  kind: CardKind;
  grade: Grade;
  mistakes: number;
  durationMs: number | null;
  mode: string;
};

/** Grade a card (creating it on first review) and log the review. Returns the new due time. */
export async function recordAnswer(userId: number, a: AnswerInput, now = new Date()): Promise<{ moveId: number; kind: CardKind; dueAt: number }> {
  await requireRepertoire(userId, a.repertoireId);
  const [move] = await db.select({ id: repMoves.id }).from(repMoves).where(and(eq(repMoves.id, a.moveId), eq(repMoves.repertoireId, a.repertoireId)));
  if (!move) throw new Error("Move not found in this repertoire");
  const [card] = await db.select().from(repCards).where(and(eq(repCards.kind, a.kind), eq(repCards.moveId, a.moveId)));
  const next = await reviewCard((card?.state as StoredCard | undefined) ?? null, a.grade, now);
  await db.transaction(async (tx) => {
    let cardId = card?.id;
    if (cardId) {
      await tx.update(repCards).set({ state: next.state, dueAt: next.dueAt }).where(eq(repCards.id, cardId));
    } else {
      const [row] = await tx
        .insert(repCards)
        .values({ repertoireId: a.repertoireId, kind: a.kind, moveId: a.moveId, state: next.state, dueAt: next.dueAt })
        .returning({ id: repCards.id });
      cardId = row.id;
    }
    await tx.insert(repReviews).values({
      cardId, repertoireId: a.repertoireId, mode: a.mode, rating: next.rating,
      mistakes: a.mistakes, durationMs: a.durationMs, reviewedAt: now.getTime(),
    });
  });
  return { moveId: a.moveId, kind: a.kind, dueAt: next.dueAt };
}

// ---------------------------------------------------------------------------
// Woodpecker-style cycles
// ---------------------------------------------------------------------------

export type CycleRow = { cycle: number; lines: number; mistakes: number; durationMs: number; targetMs: number | null; completedAt: number };

export function scopeOf(repertoireIds: number[]): string {
  return [...new Set(repertoireIds)].sort((a, b) => a - b).join(",");
}

/** Cycles are numbered per user and set of repertoires. */
const cycleScope = (userId: number, repertoireIds: number[]) =>
  and(eq(repCycles.userId, userId), eq(repCycles.scope, scopeOf(repertoireIds)));

export async function listCycles(userId: number, repertoireIds: number[]): Promise<CycleRow[]> {
  const rows = await db.select().from(repCycles).where(cycleScope(userId, repertoireIds)).orderBy(asc(repCycles.cycle));
  return rows.map((r) => ({ cycle: r.cycle, lines: r.lines, mistakes: r.mistakes, durationMs: r.durationMs, targetMs: r.targetMs, completedAt: r.completedAt }));
}

export async function saveCycle(
  userId: number,
  input: { repertoireIds: number[]; lines: number; mistakes: number; durationMs: number },
): Promise<CycleRow> {
  for (const id of new Set(input.repertoireIds)) await requireRepertoire(userId, id);
  const scope = scopeOf(input.repertoireIds);
  const [last] = await db.select().from(repCycles).where(cycleScope(userId, input.repertoireIds)).orderBy(desc(repCycles.cycle)).limit(1);
  const row = {
    userId,
    scope,
    cycle: (last?.cycle ?? 0) + 1,
    lines: input.lines,
    mistakes: input.mistakes,
    durationMs: input.durationMs,
    targetMs: cycleTarget(last?.durationMs ?? null),
    completedAt: Date.now(),
  };
  await db.insert(repCycles).values(row);
  return { cycle: row.cycle, lines: row.lines, mistakes: row.mistakes, durationMs: row.durationMs, targetMs: row.targetMs, completedAt: row.completedAt };
}

// ---------------------------------------------------------------------------
// Explorer cache
// ---------------------------------------------------------------------------

export const EXPLORER_TTL_MS = 30 * 24 * 3600 * 1000;

export async function getExplorerCache(key: string): Promise<{ stats: ExplorerStats; fetchedAt: number } | null> {
  const [row] = await db.select().from(explorerCache).where(eq(explorerCache.key, key));
  return row ? { stats: row.json as ExplorerStats, fetchedAt: row.fetchedAt } : null;
}

export async function putExplorerCache(key: string, stats: ExplorerStats): Promise<void> {
  const fetchedAt = Date.now();
  await db
    .insert(explorerCache)
    .values({ key, json: stats, fetchedAt })
    .onConflictDoUpdate({ target: explorerCache.key, set: { json: stats, fetchedAt } });
}

/**
 * Games per move for every cached position, for weighting the opponent's replies in drills.
 * Lichess-games data wins over masters data when both are cached; the newest entry wins otherwise.
 */
export async function getReplyWeights(): Promise<Record<string, Record<string, number>>> {
  const rows = await db.select().from(explorerCache).orderBy(asc(explorerCache.fetchedAt));
  const out: Record<string, Record<string, number>> = {};
  const source: Record<string, string> = {};
  for (const r of rows) {
    const [src, , , key] = r.key.split("|");
    if (!key) continue;
    if (source[key] === "lichess" && src !== "lichess") continue;
    const stats = r.json as ExplorerStats;
    out[key] = Object.fromEntries(stats.moves.map((m) => [m.uci, m.white + m.draws + m.black]));
    source[key] = src;
  }
  return out;
}
