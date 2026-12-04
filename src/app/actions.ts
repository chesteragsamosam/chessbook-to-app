"use server";

/**
 * Server actions for the repertoire. The app is local and single-user, so there is no auth,
 * but every input is still validated: actions are plain POST endpoints.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Edge } from "@/lib/repertoire/graph";
import * as store from "@/lib/repertoire/store";

const id = z.number().int().positive();
const key = z.string().min(10).max(120);
const uci = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);

export async function createRepertoireAction(
  _prev: { error?: string } | undefined,
  form: FormData,
): Promise<{ error?: string }> {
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
    const rep = await store.createRepertoire(parsed.data);
    repId = rep.id;
    if (parsed.data.pgn?.trim()) await store.importIntoRepertoire(rep.id, parsed.data.pgn);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  redirect(`/rep/${repId}`);
}

export async function renameRepertoireAction(repertoireId: number, name: string): Promise<void> {
  await store.renameRepertoire(id.parse(repertoireId), z.string().trim().min(1).max(120).parse(name));
  refresh();
}

export async function deleteRepertoireAction(repertoireId: number): Promise<void> {
  await store.deleteRepertoire(id.parse(repertoireId));
  redirect("/");
}

export async function addMoveAction(repertoireId: number, fromKey: string, move: string): Promise<Edge> {
  return store.addMove(id.parse(repertoireId), key.parse(fromKey), uci.parse(move));
}

export async function deleteMoveAction(repertoireId: number, moveId: number): Promise<number[]> {
  return store.deleteMove(id.parse(repertoireId), id.parse(moveId));
}

export async function promoteMoveAction(repertoireId: number, moveId: number): Promise<{ id: number; sort: number }[]> {
  return store.promoteMove(id.parse(repertoireId), id.parse(moveId));
}

export async function setCommentAction(repertoireId: number, moveId: number, comment: string): Promise<void> {
  await store.setComment(id.parse(repertoireId), id.parse(moveId), z.string().max(5000).parse(comment));
}

export async function importPgnAction(
  repertoireId: number,
  pgn: string,
): Promise<{ summary?: store.ImportSummary; edges?: Edge[]; error?: string }> {
  try {
    const rid = id.parse(repertoireId);
    const summary = await store.importIntoRepertoire(rid, z.string().min(1).max(5_000_000).parse(pgn));
    return { summary, edges: await store.getEdges(rid) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export async function exportPgnAction(repertoireId: number): Promise<{ name: string; pgn: string }> {
  return store.exportRepertoirePgn(id.parse(repertoireId));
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
  return store.recordAnswer(answer.parse(input));
}

export async function saveCycleAction(input: { repertoireIds: number[]; lines: number; mistakes: number; durationMs: number }) {
  const data = z
    .object({
      repertoireIds: z.array(id).min(1),
      lines: z.number().int().min(0),
      mistakes: z.number().int().min(0),
      durationMs: z.number().int().min(0),
    })
    .parse(input);
  const saved = await store.saveCycle(data);
  return { saved, history: await store.listCycles(data.repertoireIds) };
}

export async function listCyclesAction(repertoireIds: number[]) {
  return store.listCycles(z.array(id).min(1).parse(repertoireIds));
}

export async function loadDrillAction(repertoireIds: number[]): Promise<store.DrillData> {
  return store.getDrillData(z.array(id).min(1).max(50).parse(repertoireIds));
}
