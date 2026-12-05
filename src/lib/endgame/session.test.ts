import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "chess.js";
import { mulberry32 } from "../repertoire/drill";
import { EndgameTrainer, type AttemptRecord, type TrainerOptions } from "./session";
import { flip, rankMoves, type TbCategory, type TbResult } from "./tablebase";

/**
 * A stand-in tablebase: every legal move gets the category `rule` gives it (from the opponent's side,
 * as the API reports), and the position's own verdict is that of its best move.
 */
function fakeProbe(rule: (fenAfter: string, uci: string) => TbCategory) {
  const calls: string[] = [];
  const probe = async (fen: string): Promise<TbResult> => {
    calls.push(fen);
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true }).map((m) => {
      const after = new Chess(fen);
      after.move(m);
      return {
        uci: m.lan, san: m.san, category: after.isCheckmate() ? ("loss" as const) : rule(after.fen(), m.lan),
        dtz: null, dtm: null, zeroing: false, checkmate: after.isCheckmate(), stalemate: after.isStalemate(), insufficient_material: false,
      };
    });
    const base = { dtz: null, dtm: null, checkmate: chess.isCheckmate(), stalemate: chess.isStalemate(), insufficient_material: chess.isInsufficientMaterial(), moves };
    const best = rankMoves({ ...base, category: "draw" })[0];
    return { ...base, category: best ? flip(best.category) : chess.isCheckmate() ? "loss" : "draw" };
  };
  return { probe, calls };
}

/** Let queued promise callbacks run. */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

function trainer(opts: Partial<TrainerOptions> & Pick<TrainerOptions, "fen" | "side" | "probe">) {
  const records: AttemptRecord[] = [];
  let clock = 1_000;
  const t = new EndgameTrainer({
    engineMove: async () => null,
    random: mulberry32(7),
    now: () => (clock += 100),
    delay: async () => {},
    record: async (a) => {
      records.push(a);
    },
    replyDelayMs: 0,
    ...opts,
  });
  return { t, records };
}

// White mates with Qb8#; any other queen move "throws the win away" in this made-up table.
const MATE_IN_ONE = "7k/8/6K1/8/8/8/8/1Q6 w - - 0 1";

test("a winning start sets the goal; a mistake waits for take back; mate solves it", async () => {
  const { probe } = fakeProbe((_, uci) => (uci === "b1b8" ? "loss" : "draw"));
  const { t, records } = trainer({ fen: MATE_IN_ONE, side: "w", probe });
  t.start();
  await settle();
  let s = t.getSnapshot();
  assert.equal(s.goal, "win");
  assert.equal(s.phase, "mine");
  assert.equal(s.outcome, "win");

  assert.equal(t.play("b1c1"), true);
  s = t.getSnapshot();
  assert.equal(s.phase, "mistake");
  assert.equal(s.mistakes, 1);
  assert.equal(s.moves[0].verdict, "mistake");
  assert.match(s.feedback?.text ?? "", /lets the win slip/);

  t.takeBack();
  s = t.getSnapshot();
  assert.equal(s.phase, "mine");
  assert.equal(s.moves.length, 0);

  t.hint();
  assert.deepEqual(t.getSnapshot().hint, { from: "b1", to: "b8" });
  assert.equal(t.getSnapshot().hints, 1);

  assert.equal(t.play("b1b8"), true);
  await settle();
  s = t.getSnapshot();
  assert.equal(s.phase, "done");
  assert.deepEqual(s.result, { outcome: "win", reason: "checkmate", success: true });
  assert.equal(records.length, 1);
  assert.deepEqual({ ...records[0], durationMs: 0 }, { goal: "win", success: true, mistakes: 1, hints: 1, moves: 1, durationMs: 0 });
});

test("playing on after a mistake fails the goal", async () => {
  const { probe } = fakeProbe((_, uci) => (uci === "b1b8" ? "loss" : "draw"));
  const { t, records } = trainer({ fen: MATE_IN_ONE, side: "w", probe });
  t.start();
  await settle();
  t.play("b1c1");
  t.playOn();
  await settle();
  const s = t.getSnapshot();
  assert.equal(s.failed, true);
  assert.equal(s.moves.length, 2, "the tablebase replied");
  assert.equal(s.phase, "mine");
  t.stop();
  assert.equal(t.getSnapshot().result?.success, false);
  assert.equal(records[0].success, false);
});

test("illegal moves and moves out of turn are refused", async () => {
  const { probe } = fakeProbe(() => "loss");
  const { t } = trainer({ fen: MATE_IN_ONE, side: "w", probe });
  assert.equal(t.play("b1b8"), false, "still loading");
  t.start();
  await settle();
  assert.equal(t.play("b1h8"), false);
  assert.equal(t.play("h8h7"), false);
});

test("a drawn start is held for the set number of moves; the tablebase moves first when it's its turn", async () => {
  // Rooks and kings shuffle; every move draws.
  const { probe } = fakeProbe(() => "draw");
  const { t, records } = trainer({ fen: "4k3/8/8/8/8/8/r7/4K2R b - - 0 1", side: "w", probe, hold: 3 });
  t.start();
  await settle();
  let s = t.getSnapshot();
  assert.equal(s.goal, "draw");
  assert.equal(s.moves.length, 1, "Black moved first");
  assert.equal(s.moves[0].mine, false);
  for (let i = 0; i < 3 && t.getSnapshot().phase === "mine"; i++) {
    const legal = new Chess(t.getSnapshot().fen).moves({ verbose: true }).find((m) => m.piece === "k")!;
    assert.equal(t.play(legal.lan), true);
    await settle();
  }
  s = t.getSnapshot();
  assert.equal(s.phase, "done");
  assert.equal(s.result?.success, true);
  assert.ok(s.result?.reason === "held" || s.result?.reason === "repetition", s.result?.reason);
  assert.equal(records[0].goal, "draw");
});

test("with promotion as the end, promoting while winning solves it", async () => {
  const { probe } = fakeProbe(() => "loss");
  const { t } = trainer({ fen: "8/1P6/8/8/8/k7/8/K7 w - - 0 1", side: "w", probe, endAt: "promotion" });
  t.start();
  await settle();
  assert.equal(t.play("b7b8q"), true);
  await settle();
  assert.deepEqual(t.getSnapshot().result, { outcome: "win", reason: "promoted", success: true });
});

test("winning the last enemy piece with a queen left counts as converted", async () => {
  const { probe } = fakeProbe(() => "loss");
  const { t } = trainer({ fen: "8/8/8/8/8/5k2/1p6/1Q1K4 w - - 0 1", side: "w", probe });
  t.start();
  await settle();
  assert.equal(t.play("b1b2"), true);
  await settle();
  assert.deepEqual(t.getSnapshot().result, { outcome: "win", reason: "converted", success: true });
});

test("more than 7 pieces: Stockfish plays, moves aren't checked, nothing is recorded", async () => {
  const { probe, calls } = fakeProbe(() => "draw");
  const replies = ["e2e4", "g1f3"];
  const { t, records } = trainer({
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    side: "b",
    probe,
    engineMove: async () => replies.shift() ?? null,
  });
  t.start();
  await settle();
  let s = t.getSnapshot();
  assert.equal(s.goal, "play");
  assert.equal(s.unchecked, "too-many-pieces");
  assert.equal(s.moves[0].san, "e4");
  assert.equal(t.play("e7e5"), true);
  await settle();
  s = t.getSnapshot();
  assert.equal(s.moves[1].verdict, null);
  assert.equal(s.moves[2].san, "Nf3");
  assert.equal(calls.length, 0, "the tablebase isn't asked about 32 pieces");
  t.stop();
  assert.equal(t.getSnapshot().result?.success, null);
  assert.equal(records.length, 0);
});

test("when the tablebase can't be reached, Stockfish takes over and says so", async () => {
  const { t } = trainer({
    fen: "4k3/8/8/8/8/8/8/R3K3 b - - 0 1",
    side: "w",
    probe: async () => {
      throw new Error("offline");
    },
    engineMove: async () => "e8d7",
  });
  t.start();
  await settle();
  const s = t.getSnapshot();
  assert.equal(s.goal, "play");
  assert.equal(s.unchecked, "offline");
  assert.equal(s.moves[0].san, "Kd7");
  assert.equal(s.phase, "mine");
});

test("a reply that doesn't come back can be retried", async () => {
  let fail = true;
  const { t } = trainer({
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    side: "b",
    probe: async () => {
      throw new Error("unused");
    },
    engineMove: async () => (fail ? null : "d2d4"),
  });
  t.start();
  await settle();
  assert.equal(t.getSnapshot().error, "No reply came back.");
  fail = false;
  t.retry();
  await settle();
  assert.equal(t.getSnapshot().phase, "mine");
  assert.equal(t.getSnapshot().moves[0].san, "d4");
});
