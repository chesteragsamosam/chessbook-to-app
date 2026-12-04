/** Engine scores: one comparable number, and text for people. Shared by the engine panel, the gap finder and recommendations. */

export type Scored = { cp: number | null; mate: number | null };

/** Win, draw and loss chances in per mille for the side to move (Stockfish `UCI_ShowWDL`). */
export type Wdl = [win: number, draw: number, loss: number];

/** A forced mate counts as this many centipawns, less the moves it takes. */
export const MATE_VALUE = 100_000;

/** Engine score as one comparable number in centipawns, from the side to move (mates dominate). */
export function engineValue(l: Scored): number {
  if (l.mate !== null) return l.mate > 0 ? MATE_VALUE - l.mate : -MATE_VALUE - l.mate;
  return l.cp ?? 0;
}

/** "+0.35", "−1.20", "#3", "#−2", from White's point of view. */
export function formatScore(line: Scored, sideToMove: "w" | "b"): string {
  const sign = sideToMove === "w" ? 1 : -1;
  if (line.mate !== null) {
    const m = line.mate * sign;
    return m > 0 ? `#${m}` : `#−${-m}`;
  }
  const cp = (line.cp ?? 0) * sign;
  return `${cp > 0 ? "+" : cp < 0 ? "−" : ""}${Math.abs(cp / 100).toFixed(2)}`;
}

/** A difference in centipawns as pawns, e.g. 5 → "0.05"; differences that involve a forced mate say so. */
export function pawns(cp: number): string {
  const d = Math.abs(cp);
  return d >= MATE_VALUE / 2 ? "a forced mate" : (d / 100).toFixed(2);
}
