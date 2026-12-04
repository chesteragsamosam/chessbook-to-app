/**
 * Normalize book notation into plain English SAN that chess.js can parse.
 * Handles figurines, foreign piece letters, zero-castling, move numbers and
 * annotation glyphs. Purely textual; legality is checked in validate.ts.
 */

const FIGURINES: Record<string, string> = {
  "♔": "K", "♚": "K",
  "♕": "Q", "♛": "Q",
  "♖": "R", "♜": "R",
  "♗": "B", "♝": "B",
  "♘": "N", "♞": "N",
  "♙": "", "♟": "",
  // Text layer of ChessBase-style figurine fonts (e.g. Quality Chess books):
  // the glyphs are drawn as figurines but extract as these Latin-1 characters.
  "¢": "K", "£": "Q", "¦": "R", "¥": "B", "¤": "N", "†": "+",
};

/** Evaluation/annotation tokens that stand alone between moves. */
const NON_MOVES = /^(mate|\+[–-]|[–-]\+|±|∓|²|³|µ|=|∞|©|N|1[–-]0|0[–-]1|½[–-]½)$/u;

/** Piece letters by language → English. Applied only to the piece position of a token. */
export const PIECE_LETTERS = {
  en: { K: "K", Q: "Q", R: "R", B: "B", N: "N" },
  de: { K: "K", D: "Q", T: "R", L: "B", S: "N" },
  fr: { R: "K", D: "Q", T: "R", F: "B", C: "N" },
  es: { R: "K", D: "Q", T: "R", A: "B", C: "N" },
  nl: { K: "K", D: "Q", T: "R", L: "B", P: "N" },
} as const satisfies Record<string, Record<string, string>>;

export type NotationLang = keyof typeof PIECE_LETTERS;

const ANNOTATION = /[!?‼⁇⁈⁉□∞±∓⩲⩱=+#†‡]+$/u;

/** Normalize one move token. Returns null when the token isn't a move (e.g. "1–0", "...", a bare number). */
export function normalizeToken(raw: string, lang: NotationLang = "en"): string | null {
  let t = raw.trim();
  if (!t || NON_MOVES.test(t)) return null;

  for (const [glyph, letter] of Object.entries(FIGURINES)) t = t.split(glyph).join(letter);
  // Evaluation glyphs glued to a move: "29.¦xe8†+–", "37.¢xf2–+", "34.¥h4µ"
  t = t.replace(/([+#]?)(\+[–-]|[–-]\+|[±∓²³µ∞]|=)$/u, "$1");

  // Leading move numbers: "12.", "12...", "12…", "12.Nf3"
  t = t.replace(/^\d+\s*(\.{1,3}|…)\s*/u, "");
  t = t.replace(/^(\.{2,3}|…)\s*/u, "");

  // Castling written with zeros or the letter O, any dash type
  const castle = t.replace(/[–—-]/g, "-");
  if (/^[0O]-[0O]-[0O]/.test(castle)) return "O-O-O";
  if (/^[0O]-[0O]/.test(castle)) return "O-O";

  // Strip trailing check/mate/annotation glyphs, but keep "=Q"-style promotions
  const promo = t.match(/=([QRBNDTLSFCA])/);
  t = t.replace(/=([QRBNDTLSFCA])/, "§$1");
  t = t.replace(ANNOTATION, "");
  t = t.replace(/(e\.p\.?|ep)$/i, "");
  t = t.replace("§", "=");
  if (!promo) t = t.replace(/([a-h][18])([QRBN])$/, "$1=$2");

  t = t.replace(/[:×]/g, "x").replace(/\s+/g, "");

  // Translate a leading foreign piece letter
  if (lang !== "en") {
    const map = PIECE_LETTERS[lang] as Record<string, string>;
    const first = t[0];
    if (first && /[A-Z]/.test(first) && map[first]) t = map[first] + t.slice(1);
    t = t.replace(/=([A-Z])$/, (_, p: string) => `=${map[p] ?? p}`);
  }

  if (!/^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?)$/.test(t)) {
    // Not standard SAN after cleanup. Keep it so the repair step can try fixes.
    return /[a-h1-8]/.test(t) ? t : null;
  }
  return t;
}

/**
 * Who moves first in a solution, from its first move number:
 * "28.Qg7+" → white at move 28, "34...Rxh4+" → black at move 34.
 */
export function firstMoveOf(text: string): { side: "w" | "b"; moveNumber: number } | null {
  // The lookahead requires a real move after the number, so a heading like
  // "12. Boris Spassky – …" is not mistaken for White's 12th move.
  const m = text.match(
    /(?:^|\s)(\d{1,3})\s*(\.\.\.|…|\.)\s*(?=(?:[KQRBN¢£¦¥¤♔-♟]?[a-h]?[1-8]?x?[a-h][1-8]|[O0]-[O0]))/u,
  );
  if (!m) return null;
  return { side: m[2] === "." ? "w" : "b", moveNumber: Number(m[1]) };
}

/** Split a line of move text ("1.e4 e5 2.Nf3 Nc6") into normalized tokens. */
export function tokenizeLine(text: string, lang: NotationLang = "en"): string[] {
  return text
    .replace(/\([^)]*\)/g, " ") // drop parenthesized variations
    .replace(/\{[^}]*\}/g, " ") // drop PGN comments
    .split(/\s+/)
    .map((tok) => normalizeToken(tok, lang))
    .filter((t): t is string => t !== null && !/^(1-0|0-1|½-½|1\/2-1\/2)$/.test(t));
}
