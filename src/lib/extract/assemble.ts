import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "../db";
import { firstMoveOf } from "../chess/notation";
import { buildFen, checkPosition, resolveSide, rowsToPlacement, type Side } from "../chess/validate";
import type { PageExtraction } from "./schema";

const { pages, diagrams, solutions, flags } = schema;

export type AssembleSummary = {
  diagrams: number;
  diagramsValid: number;
  solutions: number;
  solutionsLinked: number;
  solutionsReplayed: number;
  movesRepaired: number;
  flags: number;
};

function sideFromCaption(caption: string | null): Side | null {
  if (!caption) return null;
  if (/black\s+to\s+(play|move)/i.test(caption)) return "b";
  if (/white\s+to\s+(play|move)/i.test(caption)) return "w";
  return null;
}

/**
 * Rebuild diagrams, solutions and flags for a book from its extracted pages.
 * Idempotent: clears previous rows for the book first.
 */
export async function assembleBook(bookId: string): Promise<AssembleSummary> {
  const rows = await db
    .select()
    .from(pages)
    .where(and(eq(pages.bookId, bookId), eq(pages.status, "extracted")))
    .orderBy(asc(pages.pageNumber));

  await db.delete(flags).where(eq(flags.bookId, bookId));
  await db.delete(solutions).where(eq(solutions.bookId, bookId));
  await db.delete(diagrams).where(eq(diagrams.bookId, bookId));

  const summary: AssembleSummary = {
    diagrams: 0, diagramsValid: 0, solutions: 0, solutionsLinked: 0, solutionsReplayed: 0, movesRepaired: 0, flags: 0,
  };
  const flag = async (target: "diagram" | "solution" | "page", targetId: number, code: string, message: string) => {
    summary.flags++;
    await db.insert(flags).values({ bookId, target, targetId, code, message });
  };

  // 1. Diagrams. Section headings carry over from earlier pages.
  type DiagramRow = { id: number; placement: string | null; sideHint: Side | null; number: number | null };
  const byNumber = new Map<number, DiagramRow>();
  let section: string | null = null;

  for (const page of rows) {
    const ex = page.extraction as PageExtraction;
    section = ex.section ?? section;
    for (const d of ex.diagrams) {
      summary.diagrams++;
      const { placement, issues } = rowsToPlacement(d.board);
      const sideHint = d.sideToMove ?? sideFromCaption(d.caption);
      const posIssues = placement ? checkPosition(buildFen(placement, sideHint ?? "w")) : [];
      const allIssues = [...issues, ...posIssues];

      const [row] = await db
        .insert(diagrams)
        .values({
          bookId, pageNumber: page.pageNumber, number: d.number, section, caption: d.caption,
          fen: placement ? buildFen(placement, sideHint ?? "w") : null,
          rawBoard: d.board, bbox: d.bbox, status: allIssues.length ? "flagged" : "ok",
        })
        .returning({ id: diagrams.id });

      for (const i of allIssues) await flag("diagram", row.id, i.code, i.message);
      if (!allIssues.length) summary.diagramsValid++;
      if (d.number !== null) {
        if (byNumber.has(d.number)) await flag("diagram", row.id, "duplicate_number", `Diagram number ${d.number} appears twice`);
        else byNumber.set(d.number, { id: row.id, placement: allIssues.length ? null : placement, sideHint, number: d.number });
      }
    }
  }

  // 2. Solutions: merge parts split across pages, link by number, replay from the diagram.
  type Merged = PageExtraction["solutions"][number] & { pageNumber: number };
  const merged = new Map<number, Merged>();
  for (const page of rows) {
    for (const s of (page.extraction as PageExtraction).solutions) {
      const prev = merged.get(s.number);
      if (prev) {
        prev.text = `${prev.text}\n${s.text}`;
        prev.mainLine = [...prev.mainLine, ...s.mainLine];
        prev.source ??= s.source;
      } else {
        merged.set(s.number, { ...s, mainLine: [...s.mainLine], pageNumber: page.pageNumber });
      }
    }
  }

  for (const s of merged.values()) {
    const page = { pageNumber: s.pageNumber };
    {
      summary.solutions++;
      const diagram = byNumber.get(s.number);
      const [row] = await db
        .insert(solutions)
        .values({
          bookId, pageNumber: page.pageNumber, number: s.number, source: s.source, text: s.text,
          rawMainLine: s.mainLine, diagramId: diagram?.id ?? null, status: diagram ? "ok" : "unlinked",
        })
        .returning({ id: solutions.id });

      if (!diagram) {
        await flag("solution", row.id, "no_diagram", `No diagram numbered ${s.number}`);
        continue;
      }
      summary.solutionsLinked++;
      if (!diagram.placement) continue; // diagram already flagged; can't replay

      // The solution's first move number ("34...") is read from the exact text layer,
      // so it outranks the side-to-move marker the vision model read off the diagram.
      const first = firstMoveOf(s.text);
      if (first && diagram.sideHint && first.side !== diagram.sideHint) {
        await flag(
          "diagram", diagram.id, "side_mismatch",
          `Diagram marker says ${diagram.sideHint === "w" ? "White" : "Black"} to move; solution ${s.number} starts with ${first.side === "w" ? "White" : "Black"}`,
        );
      }
      const { side, replay } = resolveSide(diagram.placement, s.mainLine, first?.side ?? diagram.sideHint, first?.moveNumber);
      await db
        .update(diagrams)
        .set({ fen: buildFen(diagram.placement, side, first?.moveNumber) })
        .where(eq(diagrams.id, diagram.id));
      summary.movesRepaired += replay.repairs.length;

      if (replay.issue) {
        await db.update(solutions).set({ status: "flagged", mainLine: replay.moves }).where(eq(solutions.id, row.id));
        await flag("solution", row.id, replay.issue.code, replay.issue.message);
        // An illegal first move usually means the diagram, not the solution, was misread.
        if (replay.failedAt === 0) {
          await db.update(diagrams).set({ status: "flagged" }).where(eq(diagrams.id, diagram.id));
          await flag("diagram", diagram.id, "solution_illegal_from_diagram", `Solution ${s.number} can't start from this position`);
        }
      } else {
        summary.solutionsReplayed++;
        await db
          .update(solutions)
          .set({ status: replay.repairs.length ? "fixed" : "ok", mainLine: replay.moves })
          .where(eq(solutions.id, row.id));
        for (const r of replay.repairs) {
          await flag("solution", row.id, "auto_repaired", `Ply ${r.ply + 1}: read "${r.from}", corrected to ${r.to}`);
        }
      }
    }
  }

  return summary;
}
