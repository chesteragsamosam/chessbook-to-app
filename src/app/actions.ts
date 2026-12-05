"use server";

/**
 * Server actions for repertoires and endgame training. Actions are plain POST endpoints, so each one
 * checks the session itself and validates every input; the stores then only touch the user's own rows.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionSession, actionUser } from "@/lib/auth/session";
import { checkSetup } from "@/lib/endgame/setup";
import * as endgames from "@/lib/endgame/store";
import type { Edge } from "@/lib/repertoire/graph";
import * as store from "@/lib/repertoire/store";

const id = z.number().int().positive();
const key = z.string().min(10).max(120);
const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

export async function createRepertoireAction(
  _prev: { error?: string } | undefined,
  form: FormData,
): Promise<{ error?: string }> {
  const user = await actionUser();
  const parsed = z
    .object({
      name: z.string().trim().min(1, "Give the repertoire a name").max(120),
      color: z.enum(["w", "b"]),
      rootFen: z.string().max(120).optional(),
      pgn: z.string().max(5_000_000).optional(),
    })
    .safeParse({
      name: form.get("name"),
      color: form.get("color"),
      rootFen: (form.get("rootFen") as string | null) || undefined,
      pgn: (form.get("pgn") as string | null) || undefined,
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };

  let repId: number;
  try {
    const rep = await store.createRepertoire(user.id, parsed.data);
    repId = rep.id;
    if (parsed.data.pgn?.trim()) await store.importIntoRepertoire(user.id, rep.id, parsed.data.pgn);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  redirect(`/rep/${repId}`);
}

export async function renameRepertoireAction(repertoireId: number, name: string): Promise<void> {
  const user = await actionUser();
  await store.renameRepertoire(user.id, id.parse(repertoireId), z.string().trim().min(1).max(120).parse(name));
  refresh();
}

export async function deleteRepertoireAction(repertoireId: number): Promise<void> {
  const user = await actionUser();
  await store.deleteRepertoire(user.id, id.parse(repertoireId));
  redirect("/");
}

export async function addMoveAction(repertoireId: number, fromKey: string, move: string): Promise<Edge> {
  const user = await actionUser();
  return store.addMove(user.id, id.parse(repertoireId), key.parse(fromKey), uci.parse(move));
}

export async function deleteMoveAction(repertoireId: number, moveId: number): Promise<number[]> {
  const user = await actionUser();
  return store.deleteMove(user.id, id.parse(repertoireId), id.parse(moveId));
}

export async function promoteMoveAction(repertoireId: number, moveId: number): Promise<{ id: number; sort: number }[]> {
  const user = await actionUser();
  return store.promoteMove(user.id, id.parse(repertoireId), id.parse(moveId));
}

export async function setCommentAction(repertoireId: number, moveId: number, comment: string): Promise<void> {
  const user = await actionUser();
  await store.setComment(user.id, id.parse(repertoireId), id.parse(moveId), z.string().max(5000).parse(comment));
}

export async function importPgnAction(
  repertoireId: number,
  pgn: string,
): Promise<{ summary?: store.ImportSummary; edges?: Edge[]; error?: string }> {
  const user = await actionUser();
  try {
    const rid = id.parse(repertoireId);
    const summary = await store.importIntoRepertoire(user.id, rid, z.string().min(1).max(5_000_000).parse(pgn));
    return { summary, edges: await store.getEdges(user.id, rid) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function exportPgnAction(repertoireId: number): Promise<{ name: string; pgn: string }> {
  const user = await actionUser();
  return store.exportRepertoirePgn(user.id, id.parse(repertoireId));
}

const answer = z.object({
  repertoireId: id,
  moveId: id,
  kind: z.enum(["move", "line"]),
  grade: z.enum(["again", "hard", "good", "easy"]),
  mistakes: z.number().int().min(0).max(100),
  durationMs: z.number().int().min(0).max(24 * 3600 * 1000).nullable(),
  mode: z.enum(["fsrs-move", "fsrs-line"]),
});

export async function recordAnswerAction(input: z.infer<typeof answer>): Promise<{ moveId: number; kind: store.CardKind; dueAt: number }> {
  const user = await actionUser();
  return store.recordAnswer(user.id, answer.parse(input));
}

export async function saveCycleAction(input: { repertoireIds: number[]; lines: number; mistakes: number; durationMs: number }) {
  const user = await actionUser();
  const data = z
    .object({
      repertoireIds: z.array(id).min(1).max(50),
      lines: z.number().int().min(0),
      mistakes: z.number().int().min(0),
      durationMs: z.number().int().min(0),
    })
    .parse(input);
  const saved = await store.saveCycle(user.id, data);
  return { saved, history: await store.listCycles(user.id, data.repertoireIds) };
}

export async function listCyclesAction(repertoireIds: number[]) {
  const user = await actionUser();
  return store.listCycles(user.id, z.array(id).min(1).max(50).parse(repertoireIds));
}

export async function loadDrillAction(repertoireIds: number[]): Promise<store.DrillData> {
  const user = await actionUser();
  return store.getDrillData(user.id, z.array(id).min(1).max(50).parse(repertoireIds));
}

// ---------------------------------------------------------------------------
// Endgame training
// ---------------------------------------------------------------------------

const side = z.enum(["w", "b"]);

/** A FEN the board can play: legal, normalised. */
const playableFen = z
  .string()
  .max(100)
  .transform((fen, ctx) => {
    const check = checkSetup(fen);
    if (!check.ok) {
      ctx.addIssue({ code: "custom", message: check.error });
      return z.NEVER;
    }
    return check.fen;
  });

export async function saveEndgameAction(input: { name: string; fen: string; side: "w" | "b" }): Promise<{ id?: number; error?: string }> {
  const user = await actionUser();
  const parsed = z
    .object({ name: z.string().trim().min(1, "Give the position a name").max(120), fen: playableFen, side })
    .safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const saved = await endgames.saveEndgame(user.id, parsed.data);
  return { id: saved.id };
}

export async function deleteEndgameAction(endgameId: number): Promise<void> {
  const user = await actionUser();
  await endgames.deleteSavedEndgame(user.id, id.parse(endgameId));
  refresh();
}

/** Signed out, training still works; there's just nobody to save the attempt for. */
export async function recordEndgameAttemptAction(input: endgames.AttemptInput): Promise<void> {
  const user = await actionSession();
  if (!user) return;
  const data = z
    .object({
      fen: playableFen,
      side,
      goal: z.enum(["win", "draw"]),
      success: z.boolean(),
      mistakes: z.number().int().min(0).max(1000),
      hints: z.number().int().min(0).max(1000),
      moves: z.number().int().min(0).max(10_000),
      durationMs: z.number().int().min(0).max(24 * 3600 * 1000),
    })
    .parse(input);
  await endgames.recordEndgameAttempt(user.id, data);
}
