import { Chess, type Move } from "chess.js";

export type Color = "w" | "b";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/**
 * Position identity: placement, side to move, castling rights and en passant.
 * chess.js only writes the en-passant square when a capture is actually possible,
 * so two move orders reaching the same position get the same key.
 */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

export const START_KEY = positionKey(START_FEN);

/** A playable FEN for a key (clocks aren't part of the key). */
export function keyToFen(key: string): string {
  return `${key} 0 1`;
}

export function sideToMove(keyOrFen: string): Color {
  return keyOrFen.split(" ")[1] === "b" ? "b" : "w";
}

export type PlayedMove = { san: string; uci: string; fen: string; key: string };

export function uciOf(move: Pick<Move, "from" | "to" | "promotion">): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

function played(chess: Chess, move: Move): PlayedMove {
  const fen = chess.fen();
  return { san: move.san, uci: uciOf(move), fen, key: positionKey(fen) };
}

/** Play a UCI move (e.g. "e2e4", "e7e8q"). Returns null when it is illegal. */
export function playUci(fen: string, uci: string): PlayedMove | null {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  const chess = new Chess(fen);
  try {
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return played(chess, move);
  } catch {
    return null;
  }
}

/** Play a SAN move; tolerant of "0-0" castling and over-disambiguation like "Ng1f3". Null when illegal. */
export function playSan(fen: string, san: string): PlayedMove | null {
  const chess = new Chess(fen);
  const token = san.replace(/^0-0-0/, "O-O-O").replace(/^0-0/, "O-O");
  try {
    const move = chess.move(token);
    return played(chess, move);
  } catch {
    return null;
  }
}

/** Fullmove number and side to move of a FEN. */
export function moveNumberOf(fen: string): { number: number; side: Color } {
  const parts = fen.split(" ");
  return { number: Number(parts[5] ?? 1) || 1, side: parts[1] === "b" ? "b" : "w" };
}

/**
 * Move number and side of the move at `ply` (0-based) after a root FEN.
 * Used to number moves along a path without replaying it.
 */
export function plyNumber(rootFen: string, ply: number): { number: number; side: Color } {
  const root = moveNumberOf(rootFen);
  const offset = (root.side === "b" ? 1 : 0) + ply;
  return { number: root.number + Math.floor(offset / 2), side: offset % 2 === 0 ? "w" : "b" };
}

/** "1. e4", "1... c5", or just "c5" when the number isn't needed. */
export function formatMove(san: string, number: number, side: Color, forceNumber: boolean): string {
  if (side === "w") return `${number}. ${san}`;
  return forceNumber ? `${number}... ${san}` : san;
}

export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

/** Unicode NAG glyphs for the common annotation codes. */
export const NAG_GLYPHS: Record<number, string> = {
  1: "!", 2: "?", 3: "!!", 4: "??", 5: "!?", 6: "?!",
  10: "=", 13: "∞", 14: "⩲", 15: "⩱", 16: "±", 17: "∓", 18: "+−", 19: "−+",
};

export function nagText(nags: readonly number[] | null | undefined): string {
  return (nags ?? []).map((n) => NAG_GLYPHS[n] ?? "").join("");
}
