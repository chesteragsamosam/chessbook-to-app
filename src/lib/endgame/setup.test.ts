import assert from "node:assert/strict";
import { test } from "node:test";
import {
  START_BOARD, applyTool, boardFen, castlingAllowed, checkSetup, movePiece, parseBoard, setupFromFen, setupToFen,
} from "./setup";

test("board FEN round trip", () => {
  for (const board of [START_BOARD, "8/8/8/4k3/8/8/8/3QK3", "1K1k4/1P6/8/8/8/8/r7/2R5", "8/8/8/8/8/8/8/8"]) {
    const p = parseBoard(board);
    assert.ok(p, board);
    assert.equal(boardFen(p), board);
  }
  assert.equal(parseBoard("8/8/8"), null);
  assert.equal(parseBoard("9/8/8/8/8/8/8/8"), null);
  assert.equal(parseBoard("8/8/8/8/8/8/8/7KK"), null);
  assert.equal(parseBoard("8/8/8/8/8/8/8/7X"), null);
});

test("applyTool places, toggles off and erases; kings move instead of doubling", () => {
  let p = parseBoard("8/8/8/8/8/8/8/4K3")!;
  p = applyTool(p, "d4", "wQ");
  assert.equal(p.d4, "wQ");
  p = applyTool(p, "d4", "wQ");
  assert.equal(p.d4, undefined);
  p = applyTool(p, "a1", "wK");
  assert.equal(p.a1, "wK");
  assert.equal(p.e1, undefined);
  p = applyTool(p, "a1", "erase");
  assert.deepEqual(p, {});
});

test("movePiece moves, or removes when dropped off the board", () => {
  const p = parseBoard("8/8/8/8/8/8/8/4K2R")!;
  assert.equal(movePiece(p, "h1", "h5").h5, "wR");
  assert.equal(movePiece(p, "h1", null).h1, undefined);
  assert.equal(movePiece(p, "c3", "c4"), p);
});

test("castling rights survive only with king and rook at home", () => {
  const s = setupFromFen("r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1")!;
  assert.deepEqual(s.castling, ["K", "Q", "k", "q"]);
  assert.deepEqual(castlingAllowed(s.placement), { K: true, Q: false, k: false, q: true });
  assert.equal(setupToFen(s), "r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1");
  assert.equal(setupToFen({ ...s, castling: [] }), "r3k3/8/8/8/8/8/8/4K2R w - - 0 1");
});

test("checkSetup explains what is wrong", () => {
  assert.deepEqual(checkSetup("8/8/8/8/8/8/8/8 w - - 0 1"), { ok: false, error: "Put some pieces on the board." });
  assert.deepEqual(checkSetup("8/8/8/8/8/8/8/4K3 w - - 0 1"), { ok: false, error: "Each side needs exactly one king." });
  assert.equal(checkSetup("4k3/8/8/8/8/8/8/P3K3 w - - 0 1").ok, false);
  // Black to move would capture the king: White, not to move, is in check.
  assert.equal(checkSetup("4k3/8/8/8/8/8/4r3/4K3 b - - 0 1").ok, false);
  assert.equal(checkSetup("4k3/8/8/8/8/8/8/3KK3 w - - 0 1").ok, false);
  assert.equal(checkSetup("nonsense").ok, false);
});

test("checkSetup accepts legal positions and drops castling the pieces don't allow", () => {
  assert.deepEqual(checkSetup("8/8/8/4k3/8/8/8/3QK3 w - - 0 1"), { ok: true, fen: "8/8/8/4k3/8/8/8/3QK3 w - - 0 1" });
  const r = checkSetup("4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1");
  assert.deepEqual(r, { ok: true, fen: "4k3/8/8/8/8/8/8/4K2R w K - 0 1" });
});
