import assert from "node:assert/strict";
import { test } from "node:test";
import { lineQueue, linesFrom, mulberry32, nextStep, pickMyMove, pickOpponentReply, lineReach, shuffle, type WalkPlan } from "./drill";
import { reviewCard, dueAtOf } from "./fsrs";
import { findGaps, type ExplorerStats } from "./gaps";
import { RepGraph, type Edge } from "./graph";
import { exportPgn, importPgn } from "./pgn";
import { START_FEN, START_KEY, playSan, plyNumber, positionKey } from "./position";

/** Build a graph from SAN lines from the start position, merging transpositions like the store does. */
function graphOf(lines: string[][], color: "w" | "b" = "w"): RepGraph {
  const edges = new Map<string, Edge>();
  let id = 1;
  const order = new Map<string, number>();
  for (const line of lines) {
    let fen = START_FEN;
    for (const san of line) {
      const m = playSan(fen, san);
      assert.ok(m, `illegal ${san} in ${line.join(" ")}`);
      const fromKey = positionKey(fen);
      const k = `${fromKey}|${m.uci}`;
      if (!edges.has(k)) {
        const sort = order.get(fromKey) ?? 0;
        order.set(fromKey, sort + 1);
        edges.set(k, { id: id++, fromKey, toKey: m.key, uci: m.uci, san: m.san, comment: null, nags: null, sort });
      }
      fen = m.fen;
    }
  }
  return new RepGraph([...edges.values()], START_KEY, color);
}

const sans = (path: Edge[]) => path.map((e) => e.san).join(" ");

test("position keys ignore clocks and only keep a capturable en-passant square", () => {
  const a = playSan(START_FEN, "e4")!;
  assert.equal(a.key, "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -");
  // 1.Nf3 Nf6 2.Ng1 Ng8 is the start position again, at a different move number
  let fen = START_FEN;
  for (const s of ["Nf3", "Nf6", "Ng1", "Ng8"]) fen = playSan(fen, s)!.fen;
  assert.equal(positionKey(fen), START_KEY);
  assert.equal(playSan(START_FEN, "0-0"), null);
  assert.deepEqual(plyNumber(START_FEN, 0), { number: 1, side: "w" });
  assert.deepEqual(plyNumber(START_FEN, 3), { number: 2, side: "b" });
});

test("transpositions merge into one position", () => {
  const g = graphOf([["d4", "Nf6", "c4", "e6"], ["c4", "e6", "d4", "Nf6"]]);
  const a = g.children(START_KEY).find((e) => e.san === "d4")!;
  const end1 = g.pathTo(a.toKey)!;
  assert.equal(sans(end1), "d4");
  // both orders reach the same position after 4 plies: it has one key with two incoming moves
  const lines = g.lines();
  assert.equal(new Set(lines.map((l) => l[l.length - 1].toKey)).size, 1);
});

test("lines: one per final move, main line first, cycles end a line", () => {
  const g = graphOf([
    ["e4", "e5", "Nf3", "Nc6", "Bb5"],
    ["e4", "c5", "Nf3"],
    ["e4", "e5", "Nf3", "Nf6", "Nxe5"],
    ["Nf3", "Nf6", "Ng1", "Ng8"],
  ]);
  const lines = g.lines().map(sans);
  assert.deepEqual(lines, ["e4 e5 Nf3 Nc6 Bb5", "e4 e5 Nf3 Nf6 Nxe5", "e4 c5 Nf3", "Nf3 Nf6 Ng1 Ng8"]);
});

test("deletion removes the move and everything only reachable through it", () => {
  const g = graphOf([["d4", "Nf6", "c4", "e6"], ["c4", "e6", "d4", "Nf6"], ["d4", "d5"]]);
  const d4 = g.children(START_KEY).find((e) => e.san === "d4")!;
  const removed = g.deletionSet(d4.id).map((id) => g.edge(id)!.san).sort();
  // Everything played after 1.d4 goes (d4, d5, Nf6, 2.c4, 2...e6); the 1.c4 order and the
  // shared final position stay, because 1.c4 e6 2.d4 Nf6 still reaches it.
  assert.deepEqual(removed, ["Nf6", "c4", "d4", "d5", "e6"].sort());
  const kept = g.edges().filter((e) => !g.deletionSet(d4.id).includes(e.id)).map((e) => e.san);
  assert.deepEqual(kept, ["c4", "e6", "d4", "Nf6"]);
});

test("PGN import reads variations, comments and NAGs, merges duplicates and skips bad branches", () => {
  const pgn = `[Event "Caro"]
1. e4 c6 {Caro-Kann} 2. d4 (2. Nc3 d5 3. Nf3 $5) 2... d5 3. e5 (3. Qh8 Bf5) *

[Event "Again"]
1. e4 c6 2. d4 d5 3. exd5 cxd5 *

[Event "Other"]
[FEN "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"]
[SetUp "1"]
1... e5 *`;
  const r = importPgn(pgn);
  assert.equal(r.games, 2);
  const by = (san: string) => r.moves.filter((m) => m.san === san);
  assert.equal(by("c6").length, 1);
  assert.equal(by("c6")[0].comment, "Caro-Kann");
  assert.deepEqual(by("Nf3")[0].nags, [5]);
  // 2.d4 is the main line, 2.Nc3 the variation
  assert.equal(by("d4")[0].order, 0);
  assert.equal(by("Nc3")[0].order, 1);
  // 3.e5 first, 3.exd5 added from the second game
  assert.equal(by("e5")[0].order, 0);
  assert.equal(by("exd5")[0].order, 1);
  assert.ok(r.skipped.some((s) => s.includes("Qh8")));
  assert.ok(r.skipped.some((s) => s.includes("different position")));
  assert.equal(by("Bf5").length, 0);
});

test("PGN export round-trips through import", () => {
  const g = graphOf([["e4", "c6", "d4", "d5", "e5", "Bf5"], ["e4", "c6", "Nc3", "d5"], ["e4", "c6", "d4", "d5", "exd5", "cxd5"]], "b");
  const pgn = exportPgn(g, { name: "Caro", rootFen: START_FEN });
  assert.match(pgn, /\[Event "Caro"\]/);
  const again = importPgn(pgn);
  assert.deepEqual(again.moves.map((m) => m.san).sort(), g.edges().map((e) => e.san).sort());
});

test("drill: my move prefers due moves, then branches with due moves, then the main move", () => {
  const g = graphOf([["e4", "e5", "Nf3"], ["d4", "d5", "c4"]]);
  const d4 = g.children(START_KEY).find((e) => e.san === "d4")!;
  assert.equal(pickMyMove(g, START_KEY)!.target.san, "e4");
  const c4 = g.edges().find((e) => e.san === "c4")!;
  assert.equal(pickMyMove(g, START_KEY, (e) => e.id === c4.id)!.target.san, "d4");
  assert.equal(pickMyMove(g, START_KEY, (e) => e.id === d4.id)!.target.san, "d4");
});

test("drill: opponent replies go toward due moves first, then by explorer weights", () => {
  const g = graphOf([["e4", "e5", "Nf3"], ["e4", "c5", "Nf3"], ["e4", "e6", "d4"]]);
  const afterE4 = g.children(START_KEY)[0].toKey;
  const due = g.edges().find((e) => e.san === "d4")!;
  const rng = mulberry32(1);
  for (let i = 0; i < 20; i++) {
    assert.equal(pickOpponentReply(g, afterE4, { isDue: (e) => e.id === due.id, rng })!.san, "e6");
  }
  // nothing due: weights decide (c5 played 9x as often as e5, e6 never)
  const weights = () => new Map([["c7c5", 900], ["e7e5", 100]]);
  const counts = new Map<string, number>();
  for (let i = 0; i < 2000; i++) {
    const r = pickOpponentReply(g, afterE4, { weights, rng })!.san;
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  assert.ok(counts.get("c5")! > counts.get("e5")! * 5);
  assert.ok((counts.get("e6") ?? 0) > 0, "rare repertoire replies still come up");
});

test("drill walk: adaptive stops when nothing due remains; fixed follows its line", () => {
  const g = graphOf([["e4", "e5", "Nf3", "Nc6", "Bb5"], ["e4", "c5", "Nf3"]]);
  const nf3 = g.edges().filter((e) => e.san === "Nf3");
  const due = new Set([nf3[0].id]);
  const plan: WalkPlan = { kind: "adaptive", startKey: START_KEY, isDue: (e) => due.has(e.id), stopWhenNoDue: true, rng: mulberry32(3) };
  const played: Edge[] = [];
  const kinds: string[] = [];
  for (;;) {
    const s = nextStep(g, plan, played);
    kinds.push(s.type === "end" ? `end:${s.reason}` : s.type);
    if (s.type === "end") break;
    const edge = s.type === "mine" ? s.target : s.edge;
    played.push(edge);
    if (s.type === "mine" && due.has(edge.id)) due.delete(edge.id);
  }
  assert.equal(sans(played), "e4 e5 Nf3");
  assert.deepEqual(kinds, ["mine", "opponent", "mine", "end:no-due"]);

  const line = g.lines()[1];
  const fixed: WalkPlan = { kind: "fixed", path: line };
  const p2: Edge[] = [];
  for (let s = nextStep(g, fixed, p2); s.type !== "end"; s = nextStep(g, fixed, p2)) p2.push(s.type === "mine" ? s.target : s.edge);
  assert.equal(sans(p2), "e4 c5 Nf3");
});

test("line reach multiplies opponent shares", () => {
  const g = graphOf([["e4", "e5", "Nf3"], ["e4", "c5", "Nf3"]]);
  const weights = (key: string) => (key === g.children(START_KEY)[0].toKey ? new Map([["c7c5", 3], ["e7e5", 1]]) : undefined);
  const [lineE5, lineC5] = g.lines();
  assert.equal(lineReach(g, lineE5, weights), 0.25);
  assert.equal(lineReach(g, lineC5, weights), 0.75);
});

test("line drills: lines through a position, due lines first, then a limited number of new ones", () => {
  const g = graphOf([
    ["e4", "e5", "Nf3", "Nc6", "Bb5"],
    ["e4", "c5", "Nf3"],
    ["e4", "e5", "Nf3", "Nf6", "Nxe5"],
    ["d4", "d5"],
  ]);
  const all = linesFrom(g, START_KEY);
  // "d4 d5" ends on the opponent's move but still has one of my moves (d4) in it
  assert.deepEqual(all.map((i) => sans(i.line)), ["e4 e5 Nf3 Nc6 Bb5", "e4 e5 Nf3 Nf6 Nxe5", "e4 c5 Nf3", "d4 d5"]);
  const afterE5 = g.pathTo(playSan(playSan(START_FEN, "e4")!.fen, "e5")!.key)!;
  const from = linesFrom(g, afterE5[afterE5.length - 1].toKey);
  assert.deepEqual(from.map((i) => [sans(i.line), i.start]), [["e4 e5 Nf3 Nc6 Bb5", 2], ["e4 e5 Nf3 Nf6 Nxe5", 2]]);
  // After Black's last move there is nothing left for me to play: no line.
  const afterD5 = all[3].line[1].toKey;
  assert.deepEqual(linesFrom(g, afterD5), []);

  const now = 1_000_000;
  const due = { [all[2].cardId]: now - 10, [all[1].cardId]: now - 500, [all[0].cardId]: now + 999 };
  const q = lineQueue(all, due, now, 1);
  assert.deepEqual(q.map((i) => sans(i.line)), ["e4 e5 Nf3 Nf6 Nxe5", "e4 c5 Nf3", "d4 d5"]);
  assert.equal(lineQueue(all, due, now, 0).length, 2);
  assert.deepEqual(shuffle([1, 2, 3, 4, 5], mulberry32(1)).sort(), [1, 2, 3, 4, 5]);
});

test("gaps: missing popular replies, engine replies and lines that end on the opponent's move", () => {
  const g = graphOf([["e4", "e5", "Nf3"], ["e4", "c5"]]);
  const afterE4 = g.children(START_KEY)[0].toKey;
  const stats: ExplorerStats = {
    white: 0, draws: 0, black: 0,
    moves: [
      { uci: "c7c5", san: "c5", white: 40, draws: 10, black: 30 },
      { uci: "e7e5", san: "e5", white: 30, draws: 10, black: 20 },
      { uci: "e7e6", san: "e6", white: 15, draws: 5, black: 10 },
      { uci: "a7a6", san: "a6", white: 2, draws: 0, black: 1 },
    ],
  };
  const { gaps, opponentNodes } = findGaps(g, {
    stats: (k) => (k === afterE4 ? stats : undefined),
    engine: (k) => (k === afterE4 ? [{ uci: "c7c6", san: "c6", cp: 30, mate: null }, { uci: "e7e5", san: "e5", cp: 25, mate: null }] : undefined),
  });
  const summary = gaps.map((x) => `${x.kind}:${x.move?.san ?? sans(x.path)}`);
  // c5 is answered by nothing (line ends on Black's move), e6 is missing, a6 is under 5%
  assert.deepEqual(summary, ["no-reply:e4 c5", "uncovered:e6", "engine:c6"]);
  // 1...c5 was played in 80 of the 173 games
  assert.ok(Math.abs(gaps[0].reach - 80 / 173) < 1e-9);
  assert.equal(opponentNodes[0].key, afterE4);
});

test("FSRS cards survive a JSON round trip and failures come back sooner", async () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const good = await reviewCard(null, "good", now);
  const stored = JSON.parse(JSON.stringify(good.state));
  const later = new Date(dueAtOf(stored));
  const again = await reviewCard(stored, "again", later);
  const good2 = await reviewCard(stored, "good", later);
  assert.ok(good.dueAt > now.getTime());
  assert.ok(again.dueAt < good2.dueAt);
  assert.equal(again.rating, 1);
});
