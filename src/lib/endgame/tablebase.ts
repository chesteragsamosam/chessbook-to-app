/**
 * The Lichess Syzygy tablebase (every position with 7 pieces or fewer): https://tablebase.lichess.ovh.
 * Free, needs no token and allows requests from the browser. This module holds the types and the pure
 * logic: outcomes, move ranking and labels. The fetching lives in src/components/tablebase-client.ts.
 */

export const TB_MAX_PIECES = 7;

/**
 * The API's verdict, always for the side to move. Cursed wins and blessed losses are wins and losses
 * that the 50-move rule turns into draws. The syzygy- and maybe- kinds are wins and losses whose exact
 * distance is uncertain (rounded DTZ, or only DTC known).
 */
export type TbCategory =
  | "win" | "syzygy-win" | "maybe-win" | "cursed-win" | "draw"
  | "blessed-loss" | "maybe-loss" | "syzygy-loss" | "loss" | "unknown";

/** One legal move. Its category, DTZ and DTM are for the side to move *after* it (the opponent). */
export type TbMove = {
  uci: string;
  san: string;
  category: TbCategory;
  /** Plies to the next capture or pawn move under the 50-move rule (may be rounded) */
  dtz: number | null;
  /** Plies to mate; known for up to 5 pieces */
  dtm: number | null;
  zeroing: boolean;
  checkmate: boolean;
  stalemate: boolean;
  insufficient_material: boolean;
};

export type TbResult = {
  category: TbCategory;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  insufficient_material: boolean;
  /** Best first, as the API orders them */
  moves: TbMove[];
};

export type Outcome = "win" | "draw" | "loss";

/** Pieces on the board, kings included. */
export function pieceCount(fen: string): number {
  return fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
}

export const inTablebase = (fen: string) => pieceCount(fen) <= TB_MAX_PIECES;

const FLIP: Record<TbCategory, TbCategory> = {
  win: "loss", "syzygy-win": "syzygy-loss", "maybe-win": "maybe-loss", "cursed-win": "blessed-loss", draw: "draw",
  "blessed-loss": "cursed-win", "maybe-loss": "maybe-win", "syzygy-loss": "syzygy-win", loss: "win", unknown: "unknown",
};

/** The same verdict from the other side. */
export const flip = (c: TbCategory): TbCategory => FLIP[c];

/** What the game ends in with best play under the 50-move rule; null when the tablebase doesn't know. */
export function outcomeOf(c: TbCategory): Outcome | null {
  switch (c) {
    case "win": case "syzygy-win": case "maybe-win": return "win";
    case "loss": case "syzygy-loss": case "maybe-loss": return "loss";
    case "unknown": return null;
    default: return "draw";
  }
}

const OUTCOME_RANK: Record<Outcome, number> = { loss: 0, draw: 1, win: 2 };
export const outcomeRank = (o: Outcome) => OUTCOME_RANK[o];

/** How good a category is for the side it belongs to; certain results beat uncertain ones. */
const VALUE: Record<TbCategory, number> = {
  loss: -4, "syzygy-loss": -3, "maybe-loss": -3, "blessed-loss": -1, draw: 0, unknown: 0,
  "cursed-win": 1, "maybe-win": 3, "syzygy-win": 3, win: 4,
};

/** A move's outcome for the side that plays it. */
export const moveOutcome = (m: TbMove) => outcomeOf(flip(m.category));

/** A move's value for the side that plays it. */
export const moveValue = (m: TbMove) => VALUE[flip(m.category)];

/** Plies the game lasts after the move: by mate distance when known, else by DTZ. */
function length(m: TbMove): number | null {
  const d = m.dtm ?? m.dtz;
  return d === null ? null : Math.abs(d);
}

/**
 * The moves best first for the side to move: the best outcome, then the fastest win (mates first) or
 * the slowest loss. Draws keep the API's order.
 */
export function rankMoves(tb: TbResult): TbMove[] {
  return tb.moves
    .map((m, i) => ({ m, i }))
    .sort((a, b) => {
      const dv = moveValue(b.m) - moveValue(a.m);
      if (dv) return dv;
      const o = moveOutcome(a.m);
      if (o === "win") {
        if (a.m.checkmate !== b.m.checkmate) return a.m.checkmate ? -1 : 1;
        return (length(a.m) ?? Infinity) - (length(b.m) ?? Infinity) || a.i - b.i;
      }
      if (o === "loss") return (length(b.m) ?? 0) - (length(a.m) ?? 0) || a.i - b.i;
      return a.i - b.i;
    })
    .map((x) => x.m);
}

/** Moves exactly as good as the best one: same value and, for wins and losses, the same length. */
export function topMoves(tb: TbResult): TbMove[] {
  const ranked = rankMoves(tb);
  const best = ranked[0];
  if (!best) return [];
  const o = moveOutcome(best);
  return ranked.filter(
    (m) => moveValue(m) === moveValue(best) && (o === "draw" || o === null || (m.checkmate === best.checkmate && length(m) === length(best))),
  );
}

/** Moves that keep at least `outcome` for the side to move. */
export function holdingMoves(tb: TbResult, outcome: Outcome): TbMove[] {
  return tb.moves.filter((m) => {
    const o = moveOutcome(m);
    return o !== null && outcomeRank(o) >= outcomeRank(outcome);
  });
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** Moves (not plies) until mate, for the side to move, from a position's DTM. */
export const mateMoves = (dtm: number) => Math.ceil(Math.abs(dtm) / 2);

/** The same for a move: its DTM counts from after it, so the move itself is added. */
export const mateMovesAfter = (dtm: number) => Math.ceil((Math.abs(dtm) + 1) / 2);

const CATEGORY_LABEL: Record<TbCategory, string> = {
  win: "Win", "syzygy-win": "Win", "maybe-win": "Win", "cursed-win": "Cursed win", draw: "Draw",
  "blessed-loss": "Blessed loss", "maybe-loss": "Loss", "syzygy-loss": "Loss", loss: "Loss", unknown: "Unknown",
};

/** "Win", "Draw", "Cursed win"…, for the side the category belongs to. */
export const categoryLabel = (c: TbCategory) => CATEGORY_LABEL[c];

/** Distance text for a move, for the side playing it: "Mate in 7", "Mated in 12", "DTZ 9", or "". */
export function moveDistance(m: TbMove): string {
  if (m.checkmate) return "Mate";
  if (m.stalemate) return "Stalemate";
  const o = moveOutcome(m);
  if (o === "draw" || o === null) return "";
  if (m.dtm !== null) return o === "win" ? `Mate in ${mateMovesAfter(m.dtm)}` : `Mated in ${mateMovesAfter(m.dtm)}`;
  return m.dtz !== null ? `DTZ ${Math.abs(m.dtz)}` : "";
}

const NAME = { w: "White", b: "Black" } as const;
const other = (c: "w" | "b") => (c === "w" ? "b" : "w");

/** "White wins", "Draw", "Black wins"…, for a position whose side to move is `side`. */
export function verdictText(tb: TbResult, side: "w" | "b"): string {
  if (tb.checkmate) return `Checkmate: ${NAME[other(side)]} wins`;
  if (tb.stalemate) return "Stalemate";
  if (tb.insufficient_material) return "Draw: insufficient material";
  if (tb.category === "cursed-win") return `Draw: ${NAME[side]} wins only without the 50-move rule`;
  if (tb.category === "blessed-loss") return `Draw: ${NAME[other(side)]} wins only without the 50-move rule`;
  const o = outcomeOf(tb.category);
  if (o === null) return "Unknown";
  return o === "draw" ? "Draw" : `${NAME[o === "win" ? side : other(side)]} wins`;
}

/** Distance text for a position: "Mate in 13", "DTZ 21", or "". */
export function positionDistance(tb: TbResult): string {
  const o = outcomeOf(tb.category);
  if (o !== "win" && o !== "loss") return "";
  if (tb.dtm !== null) return `Mate in ${mateMoves(tb.dtm)}`;
  return tb.dtz !== null ? `DTZ ${Math.abs(tb.dtz)}` : "";
}
