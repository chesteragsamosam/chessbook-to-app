import assert from "node:assert/strict";
import { test } from "node:test";
import {
  flip, holdingMoves, mateMoves, mateMovesAfter, moveDistance, outcomeOf, pieceCount, positionDistance,
  rankMoves, topMoves, verdictText, type TbCategory, type TbMove, type TbResult,
} from "./tablebase";

const move = (uci: string, category: TbCategory, extra: Partial<TbMove> = {}): TbMove => ({
  uci, san: uci, category, dtz: null, dtm: null, zeroing: false, checkmate: false, stalemate: false, insufficient_material: false, ...extra,
});

const result = (category: TbCategory, moves: TbMove[], extra: Partial<TbResult> = {}): TbResult => ({
  category, dtz: null, dtm: null, checkmate: false, stalemate: false, insufficient_material: false, moves, ...extra,
});

test("outcomes: cursed wins and blessed losses are draws under the 50-move rule", () => {
  assert.equal(outcomeOf("win"), "win");
  assert.equal(outcomeOf("syzygy-win"), "win");
  assert.equal(outcomeOf("maybe-loss"), "loss");
  assert.equal(outcomeOf("cursed-win"), "draw");
  assert.equal(outcomeOf("blessed-loss"), "draw");
  assert.equal(outcomeOf("unknown"), null);
  assert.equal(flip("cursed-win"), "blessed-loss");
  assert.equal(flip("loss"), "win");
});

test("pieceCount counts kings too", () => {
  assert.equal(pieceCount("8/8/8/4k3/8/8/8/3QK3 w - - 0 1"), 3);
  assert.equal(pieceCount("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), 32);
});

test("rankMoves: winning moves first, mates first, then the shortest win", () => {
  const tb = result("win", [
    move("a", "draw"),
    move("b", "loss", { dtm: -12 }),
    move("c", "loss", { dtm: -4 }),
    move("d", "loss", { dtm: 0, checkmate: true }),
    move("e", "cursed-win"),
  ]);
  assert.deepEqual(rankMoves(tb).map((m) => m.uci), ["d", "c", "b", "a", "e"]);
  assert.deepEqual(topMoves(tb).map((m) => m.uci), ["d"]);
});

test("rankMoves: in a lost position the longest resistance comes first", () => {
  const tb = result("loss", [move("a", "win", { dtm: 5 }), move("b", "win", { dtm: 31 }), move("c", "win", { dtz: 40 })]);
  assert.deepEqual(rankMoves(tb).map((m) => m.uci), ["c", "b", "a"]);
});

test("topMoves keeps every equally good move; draws keep the API order", () => {
  const wins = result("win", [move("a", "loss", { dtm: -8 }), move("b", "loss", { dtm: -8 }), move("c", "loss", { dtm: -10 })]);
  assert.deepEqual(topMoves(wins).map((m) => m.uci), ["a", "b"]);
  const draws = result("draw", [move("x", "draw"), move("y", "win"), move("z", "draw")]);
  assert.deepEqual(topMoves(draws).map((m) => m.uci), ["x", "z"]);
  assert.deepEqual(holdingMoves(draws, "draw").map((m) => m.uci), ["x", "z"]);
});

test("labels count moves, not plies", () => {
  assert.equal(mateMoves(13), 7);
  assert.equal(mateMovesAfter(-12), 7);
  assert.equal(mateMovesAfter(-1), 1);
  assert.equal(moveDistance(move("a", "loss", { dtm: -12 })), "Mate in 7");
  assert.equal(moveDistance(move("a", "win", { dtm: 39 })), "Mated in 20");
  assert.equal(moveDistance(move("a", "loss", { dtz: -9 })), "DTZ 9");
  assert.equal(moveDistance(move("a", "draw")), "");
  assert.equal(positionDistance(result("win", [], { dtm: 13 })), "Mate in 7");
  assert.equal(positionDistance(result("draw", [])), "");
});

test("verdictText names the winner", () => {
  assert.equal(verdictText(result("win", []), "w"), "White wins");
  assert.equal(verdictText(result("win", []), "b"), "Black wins");
  assert.equal(verdictText(result("loss", []), "w"), "Black wins");
  assert.equal(verdictText(result("draw", []), "w"), "Draw");
  assert.equal(verdictText(result("loss", [], { checkmate: true }), "b"), "Checkmate: White wins");
  assert.match(verdictText(result("cursed-win", []), "b"), /Black wins only without the 50-move rule/);
});
