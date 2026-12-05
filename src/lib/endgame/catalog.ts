import type { Color } from "../repertoire/position";

export type EndgameGroup = "Checkmates" | "Pawn endings" | "Rook endings" | "Queen endings";

export type CatalogEntry = {
  slug: string;
  name: string;
  group: EndgameGroup;
  fen: string;
  /** The side you play; when it isn't the side to move, the tablebase moves first. */
  side: Color;
  /** What the tablebase says you can reach (checked against it when the list was written). */
  goal: "win" | "draw";
  /** End as soon as you promote (the rest is a basic mate), instead of at mate. */
  endAt?: "promotion";
  /** One line: the idea to play for. */
  tip: string;
};

export const GROUPS: EndgameGroup[] = ["Checkmates", "Pawn endings", "Rook endings", "Queen endings"];

/**
 * Classic endgames, every one 7 pieces or fewer. Each FEN's verdict for `side` was checked against the
 * Lichess tablebase: see catalog.test.ts for the offline checks.
 */
export const CATALOG: CatalogEntry[] = [
  {
    slug: "queen-mate",
    name: "Queen mate",
    group: "Checkmates",
    fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Box the king in with the queen a knight's move away, then bring your king. Mind the stalemate.",
  },
  {
    slug: "rook-mate",
    name: "Rook mate",
    group: "Checkmates",
    fen: "8/8/8/4k3/8/8/8/R3K3 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Cut the king off with the rook and shrink its box; your king takes the opposition to drive it back.",
  },
  {
    slug: "two-bishops",
    name: "Two bishops",
    group: "Checkmates",
    fen: "8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Bishops side by side make a wall. Push the king to the edge, then into a corner.",
  },
  {
    slug: "bishop-knight",
    name: "Bishop and knight",
    group: "Checkmates",
    fen: "8/8/3k4/8/8/8/8/4KBN1 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Mate only works in a corner of the bishop's colour (a8 or h1 here). Drive the king there with the knight's W manoeuvre.",
  },
  {
    slug: "king-sixth",
    name: "King on the sixth",
    group: "Pawn endings",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "With your king on the sixth rank in front of the pawn, you win whoever moves. Don't allow stalemate.",
  },
  {
    slug: "opposition",
    name: "Opposition",
    group: "Pawn endings",
    fen: "8/8/8/4k3/8/4K3/4P3/8 b - - 0 1",
    side: "w",
    goal: "win",
    tip: "Black moves first. Take the opposition and walk your king to a square two ranks in front of the pawn.",
  },
  {
    slug: "square",
    name: "Square of the pawn",
    group: "Pawn endings",
    fen: "8/8/8/5k2/P7/8/8/7K b - - 0 1",
    side: "b",
    goal: "draw",
    tip: "Step into the pawn's square: from there your king catches it.",
  },
  {
    slug: "reti",
    name: "Réti's study",
    group: "Pawn endings",
    fen: "7K/8/k1P5/7p/8/8/8/8 w - - 0 1",
    side: "w",
    goal: "draw",
    tip: "Walk the diagonal: chase the h-pawn and support your own pawn at the same time.",
  },
  {
    slug: "lucena",
    name: "Lucena position",
    group: "Rook endings",
    fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1",
    side: "w",
    goal: "win",
    endAt: "promotion",
    tip: "Build a bridge: check the king away, lift your rook to the fourth rank, and use it to block the checks.",
  },
  {
    slug: "philidor",
    name: "Philidor position",
    group: "Rook endings",
    fen: "4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1",
    side: "b",
    goal: "draw",
    tip: "Keep your rook on your third rank. Once the pawn steps onto it, check from behind.",
  },
  {
    slug: "queen-centre-pawn",
    name: "Queen vs pawn on the 7th",
    group: "Queen endings",
    fen: "K7/8/8/8/8/8/3pk3/7Q w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Check and pin until the king has to stand in front of its pawn, then use the tempo to bring your king closer.",
  },
  {
    slug: "queen-bishop-pawn",
    name: "Defend: queen vs c-pawn",
    group: "Queen endings",
    fen: "K7/8/8/8/8/8/2pk4/7Q w - - 0 1",
    side: "b",
    goal: "draw",
    tip: "White moves first. When forced in front of your pawn, step into the corner: taking the pawn stalemates you.",
  },
  {
    slug: "queen-rook",
    name: "Queen vs rook",
    group: "Queen endings",
    fen: "8/1r6/8/3k4/8/8/8/Q3K3 w - - 0 1",
    side: "w",
    goal: "win",
    tip: "Drive the king to the edge, then use zugzwang to split the rook from its king and fork them.",
  },
];

export function catalogEntry(slug: string): CatalogEntry | undefined {
  return CATALOG.find((e) => e.slug === slug);
}

/** The entry after this one, for "Next endgame". */
export function nextEntry(slug: string): CatalogEntry | undefined {
  const i = CATALOG.findIndex((e) => e.slug === slug);
  return i >= 0 ? CATALOG[i + 1] : undefined;
}
