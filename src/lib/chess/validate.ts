import { Chess, type Move } from "chess.js";
import { normalizeToken, type NotationLang } from "./notation";

export type Side = "w" | "b";

export type Issue = { code: string; message: string };

// ---------------------------------------------------------------------------
// Board → FEN
// ---------------------------------------------------------------------------

/**
 * The model reads a diagram as 8 rows (rank 8 first) of 8 characters,
 * "." for empty squares. Convert to the FEN piece-placement field.
 */
export function rowsToPlacement(rows: string[]): { placement: string | null; issues: Issue[] } {
  const issues: Issue[] = [];
  const clean = rows.map((r) => r.replace(/\s/g, ""));
  if (clean.length !== 8) {
    issues.push({ code: "board_rank_count", message: `Board has ${clean.length} ranks, expected 8` });
  }
  const ranks: string[] = [];
  clean.slice(0, 8).forEach((row, i) => {
    if (row.length !== 8 || /[^.KQRBNPkqrbnp]/.test(row)) {
      issues.push({ code: "board_rank_shape", message: `Rank ${8 - i} "${row}" is not 8 squares of pieces/dots` });
    }
    ranks.push(
      row
        .slice(0, 8)
        .padEnd(8, ".")
        .replace(/\.+/g, (dots) => String(dots.length)),
    );
  });
  return { placement: issues.length ? null : ranks.join("/"), issues };
}

/** Allow castling whenever king and rook stand on their original squares. */
export function inferCastling(placement: string): string {
  const board = placement.split("/").map((r) => r.replace(/\d/g, (n) => ".".repeat(Number(n))));
  const at = (sq: string) => board[8 - Number(sq[1])][sq.charCodeAt(0) - 97];
  let rights = "";
  if (at("e1") === "K") {
    if (at("h1") === "R") rights += "K";
    if (at("a1") === "R") rights += "Q";
  }
  if (at("e8") === "k") {
    if (at("h8") === "r") rights += "k";
    if (at("a8") === "r") rights += "q";
  }
  return rights || "-";
}

export function buildFen(placement: string, side: Side, moveNumber = 1): string {
  return `${placement} ${side} ${inferCastling(placement)} - 0 ${moveNumber}`;
}

// ---------------------------------------------------------------------------
// Position sanity
// ---------------------------------------------------------------------------

export function checkPosition(fen: string): Issue[] {
  const issues: Issue[] = [];
  const [placement, side] = fen.split(" ");
  const count = (c: string) => placement.split("").filter((x) => x === c).length;

  if (count("K") !== 1) issues.push({ code: "white_kings", message: `White has ${count("K")} kings` });
  if (count("k") !== 1) issues.push({ code: "black_kings", message: `Black has ${count("k")} kings` });

  const ranks = placement.split("/");
  if (/[Pp]/.test(ranks[0] ?? "") || /[Pp]/.test(ranks[7] ?? "")) {
    issues.push({ code: "pawn_back_rank", message: "Pawn on the 1st or 8th rank" });
  }
  for (const [color, re] of [["White", /[KQRBNP]/g], ["Black", /[kqrbnp]/g]] as const) {
    const n = placement.match(re)?.length ?? 0;
    if (n > 16) issues.push({ code: "too_many_pieces", message: `${color} has ${n} pieces` });
  }
  if (count("P") > 8 || count("p") > 8) issues.push({ code: "too_many_pawns", message: "More than 8 pawns for one side" });

  if (issues.length === 0) {
    // The side NOT to move must not be in check.
    const other = side === "w" ? "b" : "w";
    try {
      const flipped = new Chess(`${placement} ${other} - - 0 1`, { skipValidation: true });
      if (flipped.inCheck()) {
        issues.push({ code: "opponent_in_check", message: `The side not to move (${other}) is in check` });
      }
    } catch (e) {
      issues.push({ code: "fen_invalid", message: String(e) });
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Move matching & repair
// ---------------------------------------------------------------------------

const SAN_PARTS = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=([QRBN]))?$/;

/** Find the legal moves a SAN token can mean, tolerating over-specified disambiguation and missing "x". */
export function matchToken(chess: Chess, token: string): Move[] {
  const legal = chess.moves({ verbose: true });
  if (token === "O-O" || token === "O-O-O") {
    return legal.filter((m) => m.san.replace(/[+#]/g, "") === token);
  }
  const m = token.match(SAN_PARTS);
  if (!m) return [];
  const [, piece, file, rank, to, promo] = m;
  const want = (piece ?? "P").toLowerCase();
  return legal.filter(
    (mv) =>
      mv.piece === want &&
      mv.to === to &&
      (!file || mv.from[0] === file) &&
      (!rank || mv.from[1] === rank) &&
      (promo ? mv.promotion === promo.toLowerCase() : !mv.promotion),
  );
}

/** Characters OCR/vision models commonly confuse, per position type. */
const CONFUSABLE: Record<string, string[]> = {
  // piece letters / file letters
  B: ["8", "R", "N"], R: ["B", "K"], N: ["B", "K"], K: ["R", "N"], Q: ["O", "0"],
  b: ["h", "d", "6"], h: ["b", "n"], d: ["b", "a"], e: ["c", "o"], c: ["e"], a: ["d", "o"], g: ["q", "9"], f: ["t"],
  // ranks
  "1": ["l", "I", "7"], "3": ["8", "5"], "5": ["6", "3", "S"], "6": ["5", "8", "b"], "8": ["3", "6", "B"], "7": ["1"],
};
const REVERSE: Record<string, string[]> = {};
for (const [k, vs] of Object.entries(CONFUSABLE)) for (const v of vs) (REVERSE[v] ??= []).push(k);

function variants(token: string): string[] {
  const out = new Set<string>();
  const subs = (c: string) => [...new Set([...(CONFUSABLE[c] ?? []), ...(REVERSE[c] ?? [])])];
  for (let i = 0; i < token.length; i++) {
    for (const s of subs(token[i])) out.add(token.slice(0, i) + s + token.slice(i + 1));
  }
  // Wrong or missing piece letter
  const bare = token.replace(/^[KQRBN]/, "");
  for (const p of ["", "K", "Q", "R", "B", "N"]) out.add(p + bare);
  // Drop a disambiguation character
  const m = token.match(/^([KQRBN])([a-h1-8])(x?[a-h][1-8].*)$/);
  if (m) out.add(m[1] + m[3]);
  out.delete(token);
  return [...out];
}

export type Repair = { ply: number; from: string; to: string };

export type ReplayResult = {
  /** Clean SAN as chess.js writes it, up to the first failure */
  moves: string[];
  repairs: Repair[];
  /** Index of the first token that couldn't be resolved, if any */
  failedAt: number | null;
  issue: Issue | null;
};

/**
 * Replay a line of tokens from a FEN. Illegal tokens are repaired only when exactly
 * one confusable-character variant is legal; anything else stops the replay with an issue.
 */
export function replayLine(fen: string, rawTokens: string[], lang: NotationLang = "en"): ReplayResult {
  const chess = new Chess(fen, { skipValidation: true });
  const moves: string[] = [];
  const repairs: Repair[] = [];
  const tokens = rawTokens.map((t) => normalizeToken(t, lang)).filter((t): t is string => t !== null);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    let found = matchToken(chess, token);

    if (found.length > 1) {
      return {
        moves, repairs, failedAt: i,
        issue: { code: "ambiguous_move", message: `Ply ${i + 1}: "${token}" could be ${found.map((m) => m.san).join(" or ")}` },
      };
    }
    if (found.length === 0) {
      const candidates = new Map<string, Move>();
      for (const v of variants(token)) {
        const hits = matchToken(chess, v);
        if (hits.length === 1) candidates.set(hits[0].san, hits[0]);
      }
      if (candidates.size !== 1) {
        return {
          moves, repairs, failedAt: i,
          issue: {
            code: candidates.size ? "ambiguous_repair" : "illegal_move",
            message: candidates.size
              ? `Ply ${i + 1}: "${token}" is illegal; could be ${[...candidates.keys()].join(" or ")}`
              : `Ply ${i + 1}: "${token}" is illegal and no single fix found`,
          },
        };
      }
      found = [...candidates.values()];
      repairs.push({ ply: i, from: token, to: found[0].san });
    }
    chess.move(found[0]);
    moves.push(found[0].san);
  }
  return { moves, repairs, failedAt: null, issue: null };
}

/**
 * Decide side to move when the book doesn't say: the side for which the
 * solution replays furthest wins; a tie keeps the hint (or white).
 */
export function resolveSide(
  placement: string,
  tokens: string[],
  hint: Side | null,
  moveNumber = 1,
): { side: Side; replay: ReplayResult } {
  const tryIt = (s: Side) => replayLine(buildFen(placement, s, moveNumber), tokens);
  const order: Side[] = hint === "b" ? ["b", "w"] : ["w", "b"];
  const first = tryIt(order[0]);
  if (first.failedAt === null || hint) return { side: order[0], replay: first };
  const second = tryIt(order[1]);
  const reach = (r: ReplayResult) => (r.failedAt ?? Infinity) - r.repairs.length * 0.5;
  return reach(second) > reach(first) ? { side: order[1], replay: second } : { side: order[0], replay: first };
}
