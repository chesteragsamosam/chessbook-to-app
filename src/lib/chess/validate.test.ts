import assert from "node:assert/strict";
import { test } from "node:test";
import { firstMoveOf, normalizeToken, tokenizeLine } from "./notation";
import { buildFen, checkPosition, replayLine, resolveSide, rowsToPlacement } from "./validate";

const START = [
  "rnbqkbnr", "pppppppp", "........", "........", "........", "........", "PPPPPPPP", "RNBQKBNR",
];

test("normalizeToken handles figurines, numbers, castling, glyphs", () => {
  assert.equal(normalizeToken("12.♘f3!?"), "Nf3");
  assert.equal(normalizeToken("23...♕xh2+"), "Qxh2");
  assert.equal(normalizeToken("0-0-0"), "O-O-O");
  assert.equal(normalizeToken("O–O"), "O-O");
  assert.equal(normalizeToken("e8=Q#"), "e8=Q");
  assert.equal(normalizeToken("e8Q"), "e8=Q");
  assert.equal(normalizeToken("+-"), null);
  assert.equal(normalizeToken("Sf3", "de"), "Nf3");
  assert.equal(normalizeToken("Dxh7+", "de"), "Qxh7");
});

test("ChessBase-style font glyphs from the Woodpecker text layer", () => {
  assert.deepEqual(tokenizeLine("28.£g7†! ¦xg7 29.hxg7† ¢g8 30.¦h8 mate"), ["Qg7+", "Rxg7", "hxg7+", "Kg8", "Rh8"].map((t) => t.replace("+", "")));
  assert.equal(normalizeToken("29.¦xe8†+–"), "Rxe8");
  assert.equal(normalizeToken("37.¢xf2–+"), "Kxf2");
  assert.equal(normalizeToken("34.¥h4µ"), "Bh4");
  assert.equal(normalizeToken("¤f6†!"), "Nf6");
  assert.equal(normalizeToken("–+"), null);
});

test("firstMoveOf reads side and move number, ignoring headings", () => {
  assert.deepEqual(firstMoveOf("28.£g7†! ¦xg7"), { side: "w", moveNumber: 28 });
  assert.deepEqual(firstMoveOf("34...¦xh4†! Black can also"), { side: "b", moveNumber: 34 });
  assert.deepEqual(firstMoveOf("12. Boris Spassky – Tal\n12...O-O"), { side: "b", moveNumber: 12 });
  assert.equal(firstMoveOf("No moves here"), null);
});

test("tokenizeLine drops variations and results", () => {
  assert.deepEqual(tokenizeLine("1.e4 e5 (1...c5 2.Nf3) 2.♘f3 ♘c6 1-0"), ["e4", "e5", "Nf3", "Nc6"]);
});

test("rowsToPlacement builds FEN placement and rejects bad rows", () => {
  assert.equal(rowsToPlacement(START).placement, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR");
  const bad = rowsToPlacement([...START.slice(0, 7), "RNBQKBN"]);
  assert.equal(bad.placement, null);
  assert.equal(bad.issues[0].code, "board_rank_shape");
});

test("checkPosition catches impossible positions", () => {
  assert.deepEqual(checkPosition(buildFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR", "w")), []);
  assert.ok(checkPosition("8/8/8/8/8/8/8/K7 w - - 0 1").some((i) => i.code === "black_kings"));
  assert.ok(checkPosition("k6P/8/8/8/8/8/8/K7 w - - 0 1").some((i) => i.code === "pawn_back_rank"));
  // Black king attacked by the rook while White is to move → impossible
  assert.ok(checkPosition("k6R/8/8/8/8/8/8/K7 w - - 0 1").some((i) => i.code === "opponent_in_check"));
});

test("replayLine accepts legal lines and over-specified moves", () => {
  const fen = buildFen(rowsToPlacement(START).placement!, "w");
  const r = replayLine(fen, ["e4", "e5", "Ngf3", "Nc6", "Bc4"]);
  assert.equal(r.issue, null);
  assert.deepEqual(r.moves, ["e4", "e5", "Nf3", "Nc6", "Bc4"]);
});

test("replayLine repairs a unique confusable misread (B read as 8)", () => {
  const fen = buildFen(rowsToPlacement(START).placement!, "w");
  const r = replayLine(fen, ["e4", "e5", "Nf3", "Nc6", "8b5"]);
  assert.equal(r.issue, null);
  assert.deepEqual(r.repairs, [{ ply: 4, from: "8b5", to: "Bb5" }]);
});

test("replayLine flags a move it can't fix", () => {
  const fen = buildFen(rowsToPlacement(START).placement!, "w");
  // White's queen on d1 can't reach a5, and no single-character fix is legal
  const r = replayLine(fen, ["e4", "e5", "Ke2", "Ke7", "Qa5"]);
  assert.equal(r.failedAt, 4);
  assert.equal(r.issue?.code, "illegal_move");
});

test("tokens that aren't moves are dropped before replay", () => {
  const fen = buildFen(rowsToPlacement(START).placement!, "w");
  const r = replayLine(fen, ["1.e4", "e5", "+-", "2.Ke2"]);
  assert.deepEqual(r.moves, ["e4", "e5", "Ke2"]);
});
test("resolveSide picks black when only black's solution is legal", () => {
  // Black to play: back-rank mate with ...Ra1#
  const { side, replay } = resolveSide("r5k1/5ppp/8/8/8/8/5PPP/6K1", ["Ra1"], null);
  assert.equal(side, "b");
  assert.deepEqual(replay.moves, ["Ra1#"]);
});
