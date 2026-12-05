/**
 * The board editor's model: pieces on squares, side to move and castling rights, to and from FEN,
 * and the checks a position must pass before it can be played or analysed.
 */
import { Chess } from "chess.js";
import { Chess as Position, IllegalSetup, isImpossibleCheck } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import type { Color } from "../repertoire/position";

export type PieceCode = `${Color}${"K" | "Q" | "R" | "B" | "N" | "P"}`;
/** Square ("e4") to piece ("wK"). */
export type Placement = Record<string, PieceCode>;
export type Castling = "K" | "Q" | "k" | "q";

export type Setup = { placement: Placement; turn: Color; castling: Castling[] };

/** What a click on a square does: put a piece there, or clear it. */
export type Tool = PieceCode | "erase";

export const PIECES: PieceCode[] = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];
export const CASTLING: Castling[] = ["K", "Q", "k", "q"];
export const START_BOARD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

const FILES = "abcdefgh";

/** The board part of a FEN as a placement; null when it isn't 8 ranks of 8 squares. */
export function parseBoard(board: string): Placement | null {
  const ranks = board.split("/");
  if (ranks.length !== 8) return null;
  const out: Placement = {};
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of ranks[r]) {
      if (/[1-8]/.test(ch)) file += Number(ch);
      else if (/[kqrbnp]/i.test(ch)) {
        if (file > 7) return null;
        out[`${FILES[file]}${8 - r}`] = `${ch === ch.toUpperCase() ? "w" : "b"}${ch.toUpperCase()}` as PieceCode;
        file++;
      } else return null;
    }
    if (file !== 8) return null;
  }
  return out;
}

/** A placement as the board part of a FEN. */
export function boardFen(p: Placement): string {
  const ranks: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "";
    let empty = 0;
    for (const f of FILES) {
      const piece = p[`${f}${rank}`];
      if (!piece) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += piece[0] === "w" ? piece[1] : piece[1].toLowerCase();
    }
    ranks.push(row + (empty ? empty : ""));
  }
  return ranks.join("/");
}

/** Read a FEN leniently, for editing: only the board has to make sense. */
export function setupFromFen(fen: string): Setup | null {
  const parts = fen.trim().split(/\s+/);
  const placement = parseBoard(parts[0] ?? "");
  if (!placement) return null;
  const castling = CASTLING.filter((c) => (parts[2] ?? "").includes(c));
  return { placement, turn: parts[1] === "b" ? "b" : "w", castling };
}

/** The castling rights the pieces allow: king and rook still on their starting squares. */
export function castlingAllowed(p: Placement): Record<Castling, boolean> {
  const white = p.e1 === "wK";
  const black = p.e8 === "bK";
  return { K: white && p.h1 === "wR", Q: white && p.a1 === "wR", k: black && p.h8 === "bR", q: black && p.a8 === "bR" };
}

/** The setup as a FEN, keeping only the castling rights the pieces allow. */
export function setupToFen(s: Setup): string {
  const allowed = castlingAllowed(s.placement);
  const castling = CASTLING.filter((c) => s.castling.includes(c) && allowed[c]).join("") || "-";
  return `${boardFen(s.placement)} ${s.turn} ${castling} - 0 1`;
}

/** Apply a tool to a square. A piece on its own square is taken off; a king moves rather than doubling. */
export function applyTool(p: Placement, square: string, tool: Tool): Placement {
  const next = { ...p };
  if (tool === "erase" || p[square] === tool) {
    delete next[square];
    return next;
  }
  if (tool[1] === "K") {
    for (const [sq, piece] of Object.entries(next)) if (piece === tool) delete next[sq];
  }
  next[square] = tool;
  return next;
}

/** Move a piece to another square, or off the board when `to` is null. */
export function movePiece(p: Placement, from: string, to: string | null): Placement {
  const piece = p[from];
  if (!piece || from === to) return p;
  const next = { ...p };
  delete next[from];
  if (to) next[to] = piece;
  return next;
}

const SETUP_ERRORS: Record<string, string> = {
  [IllegalSetup.Empty]: "Put some pieces on the board.",
  [IllegalSetup.Kings]: "Each side needs exactly one king.",
  [IllegalSetup.OppositeCheck]: "The side that isn't moving is in check, or the kings touch.",
  [IllegalSetup.PawnsOnBackrank]: "Pawns can't stand on the first or last rank.",
};

export type SetupCheck = { ok: true; fen: string } | { ok: false; error: string };

/**
 * Whether a position can be played: one king each, no pawns on the back ranks, the side not to move
 * not in check, and a check that a legal move could have given. Returns the FEN normalised (castling
 * rights the pieces don't allow are dropped).
 */
export function checkSetup(fen: string): SetupCheck {
  const parsed = parseFen(fen.trim());
  if (parsed.isErr) return { ok: false, error: "That isn't a valid FEN." };
  const pos = Position.fromSetup(parsed.value);
  if (pos.isErr) return { ok: false, error: SETUP_ERRORS[pos.error.message] ?? "This position isn't legal." };
  if (isImpossibleCheck(pos.value)) return { ok: false, error: "No legal move could have given this check." };
  const normal = makeFen(pos.value.toSetup());
  try {
    new Chess(normal);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  return { ok: true, fen: normal };
}
