import { ChildNode, Node, defaultHeaders, makePgn, parseComment, parsePgn, type Game, type PgnNodeData } from "chessops/pgn";
import type { RepGraph } from "./graph";
import { START_FEN, playSan, positionKey } from "./position";

export type ImportedMove = {
  fromKey: string;
  uci: string;
  san: string;
  toKey: string;
  comment: string | null;
  nags: number[] | null;
  /** Order among moves from the same position, in the order the PGN lists them (0 = main line) */
  order: number;
};

export type ImportResult = { moves: ImportedMove[]; games: number; skipped: string[] };

function cleanComment(comments: string[] | undefined): string | null {
  if (!comments?.length) return null;
  // Drop embedded commands such as [%cal Ge2e4] and [%clk 0:05:00]; keep the prose.
  const text = comments.map((c) => parseComment(c).text.trim()).filter(Boolean).join(" ");
  return text || null;
}

/**
 * Read every game in a PGN, with all its variations, into repertoire moves from `rootFen`.
 * Games that start elsewhere are skipped; an illegal move cuts off its branch.
 * Duplicate moves (same position, same move) are merged; the first comment wins.
 */
export function importPgn(text: string, rootFen: string = START_FEN): ImportResult {
  const rootKey = positionKey(rootFen);
  const games = parsePgn(text);
  const byEdge = new Map<string, ImportedMove>();
  const countFrom = new Map<string, number>();
  const skipped: string[] = [];
  let used = 0;

  games.forEach((game, gi) => {
    const label = `Game ${gi + 1}${game.headers.get("Event") && game.headers.get("Event") !== "?" ? ` ("${game.headers.get("Event")}")` : ""}`;
    const startFen = game.headers.get("FEN") ?? START_FEN;
    if (positionKey(startFen) !== rootKey) {
      skipped.push(`${label} starts from a different position than this repertoire`);
      return;
    }
    if (game.moves.children.length === 0) return;
    used++;

    const walk = (node: Node<PgnNodeData>, fen: string) => {
      for (const child of node.children) {
        const move = playSan(fen, child.data.san);
        if (!move) {
          skipped.push(`${label}: "${child.data.san}" is illegal here, branch skipped`);
          continue;
        }
        const fromKey = positionKey(fen);
        const id = `${fromKey}|${move.uci}`;
        const comment = cleanComment(child.data.comments);
        const existing = byEdge.get(id);
        if (existing) {
          if (comment && !existing.comment) existing.comment = comment;
        } else {
          const order = countFrom.get(fromKey) ?? 0;
          countFrom.set(fromKey, order + 1);
          byEdge.set(id, {
            fromKey, uci: move.uci, san: move.san, toKey: move.key, comment,
            nags: child.data.nags?.length ? [...child.data.nags] : null, order,
          });
        }
        walk(child, move.fen);
      }
    };
    walk(game.moves, startFen);
  });

  return { moves: [...byEdge.values()], games: used, skipped };
}

/**
 * Write a repertoire as one PGN game with variations. Transpositions are written out in
 * full under each move order (PGN has no way to point at another branch), capped by `maxMoves`.
 */
export function exportPgn(graph: RepGraph, opts: { name: string; rootFen: string; maxMoves?: number }): string {
  const headers = defaultHeaders();
  headers.set("Event", opts.name);
  headers.set("Result", "*");
  if (positionKey(opts.rootFen) !== positionKey(START_FEN)) {
    headers.set("SetUp", "1");
    headers.set("FEN", opts.rootFen);
  }
  const game: Game<PgnNodeData> = { headers, moves: new Node<PgnNodeData>() };
  let budget = opts.maxMoves ?? 50_000;
  const onPath = new Set([graph.rootKey]);

  const build = (node: Node<PgnNodeData>, key: string) => {
    for (const e of graph.children(key)) {
      if (budget-- <= 0) return;
      const child = new ChildNode<PgnNodeData>({
        san: e.san,
        ...(e.comment ? { comments: [e.comment] } : {}),
        ...(e.nags?.length ? { nags: e.nags } : {}),
      });
      node.children.push(child);
      if (onPath.has(e.toKey)) continue;
      onPath.add(e.toKey);
      build(child, e.toKey);
      onPath.delete(e.toKey);
    }
  };
  build(game.moves, graph.rootKey);
  return makePgn(game);
}
