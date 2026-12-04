import assert from "node:assert/strict";
import { test } from "node:test";
import type { Edge } from "./graph";
import { START_FEN, playSan, positionKey } from "./position";
import { DrillSession, type AnswerRecord, type DrillMode, type SessionOptions } from "./session";

/** Edges for SAN lines from the start, merging shared moves like the store does. */
function edgesOf(lines: string[][]): Edge[] {
  const edges = new Map<string, Edge>();
  const order = new Map<string, number>();
  let id = 1;
  for (const line of lines) {
    let fen = START_FEN;
    for (const san of line) {
      const m = playSan(fen, san)!;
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
  return [...edges.values()];
}

const LINES = [
  ["e4", "e5", "Nf3", "Nc6", "Bb5"],
  ["e4", "c5", "Nf3"],
];

function setup(mode: DrillMode, extra: Partial<SessionOptions> = {}) {
  const edges = edgesOf(LINES);
  const clock = 1_000_000;
  const timers: (() => void)[] = [];
  const records: AnswerRecord[] = [];
  const session = new DrillSession({
    mode,
    reps: [{ rep: { id: 7, name: "Ruy", color: "w", rootFen: START_FEN }, edges }],
    due: { move: {}, line: {} },
    weights: {},
    newLimit: 50,
    shuffle: false,
    seed: 42,
    now: () => clock,
    record: async (a) => {
      records.push(a);
      return a.grade === "good" ? clock + 3 * 86_400_000 : clock + 60_000;
    },
    saveCycle: async (r) => [{ ...r, cycle: 1, targetMs: null, completedAt: clock }],
    schedule: (fn) => timers.push(fn),
    cancel: () => {},
    ...extra,
  });
  /** Run pending opponent moves (and auto-continues) until the session waits for me or ends. */
  const flush = async () => {
    for (let i = 0; i < 50 && timers.length; i++) timers.shift()!();
    await Promise.resolve();
  };
  return { session, edges, records, flush };
}

/** My repertoire moves in this position; the drill accepts exactly one of them (siblings are refused without a mistake). */
function expected(edges: Edge[], fen: string): Edge[] {
  const key = positionKey(fen);
  return edges.filter((e) => e.fromKey === key).sort((a, b) => a.sort - b.sort);
}

test("FSRS per move: every move of mine is asked once, graded good, then the session ends", async () => {
  const { session, edges, records, flush } = setup("fsrs-move");
  session.start();
  await flush();
  let guard = 0;
  while (!session.getSnapshot().finished && guard++ < 40) {
    const s = session.getSnapshot();
    if (s.awaiting) {
      // Try each of my repertoire moves here; exactly one is what the drill wants (siblings are refused without a mistake).
      const options = expected(edges, s.fen);
      const ok = options.some((e) => session.play(e.uci));
      assert.ok(ok, "one repertoire move must be accepted");
    }
    await flush();
  }
  const snap = session.getSnapshot();
  assert.ok(snap.finished, "session should finish");
  assert.equal(snap.stats.mistakes, 0);
  // e4, Nf3 (after e5), Bb5, Nf3 (after c5): each graded once, all good
  const graded = records.map((r) => edges.find((e) => e.id === r.moveId)!.san).sort();
  assert.deepEqual(graded, ["Bb5", "Nf3", "Nf3", "e4"]);
  assert.ok(records.every((r) => r.grade === "good" && r.kind === "move" && r.repertoireId === 7));
});

test("FSRS per move: a wrong move counts a mistake, two reveal the answer, and the card comes back later", async () => {
  const { session, edges, records, flush } = setup("fsrs-move");
  session.start();
  await flush();
  // First question: 1. e4. Play a wrong move twice.
  assert.equal(session.play("d2d4"), false);
  assert.equal(session.getSnapshot().reveal, null);
  assert.equal(session.play("c2c4"), false);
  const shown = session.getSnapshot().reveal!;
  assert.equal(shown.san, "e4");
  assert.equal(session.play("e2e4"), true);
  await flush();
  assert.equal(records[0].grade, "again");
  assert.equal(records[0].mistakes, 2);
  // Finish the session; e4 must be asked (and graded) again later.
  let guard = 0;
  while (!session.getSnapshot().finished && guard++ < 60) {
    const s = session.getSnapshot();
    if (s.awaiting) expected(edges, s.fen).some((e) => session.play(e.uci));
    if (s.runEnded && s.runEnded.mistakes > 0) session.next();
    await flush();
  }
  const e4 = edges.find((e) => e.san === "e4")!;
  const e4Grades = records.filter((r) => r.moveId === e4.id).map((r) => r.grade);
  assert.deepEqual(e4Grades, ["again", "good"]);
});

test("FSRS per line: a line with a mistake is failed and asked again at the end", async () => {
  const { session, edges, records, flush } = setup("fsrs-line");
  session.start();
  await flush();
  // Line 1 (e4 e5 Nf3 Nc6 Bb5): miss the first move once.
  session.play("a2a3");
  let guard = 0;
  while (!session.getSnapshot().finished && guard++ < 60) {
    const s = session.getSnapshot();
    if (s.awaiting) expected(edges, s.fen).some((e) => session.play(e.uci));
    if (s.runEnded) session.next();
    await flush();
  }
  const lines = records.map((r) => [edges.find((e) => e.id === r.moveId)!.san, r.grade, r.kind]);
  assert.deepEqual(lines, [
    ["Bb5", "again", "line"],
    ["Nf3", "good", "line"],
    ["Bb5", "good", "line"],
  ]);
  assert.equal(session.getSnapshot().progress.total, 3);
});

test("Cycles: all lines once, then the cycle is saved with its mistakes", async () => {
  let saved: unknown = null;
  const { session, edges, records, flush } = setup("cycles", {
    saveCycle: async (r) => {
      saved = r;
      return [];
    },
  });
  session.start();
  await flush();
  let guard = 0;
  while (!session.getSnapshot().finished && guard++ < 60) {
    const s = session.getSnapshot();
    if (s.awaiting) expected(edges, s.fen).some((e) => session.play(e.uci));
    if (s.runEnded) session.next();
    await flush();
  }
  assert.equal(records.length, 0, "cycles don't touch FSRS");
  assert.deepEqual({ ...(saved as object), durationMs: 0 }, { lines: 2, mistakes: 0, durationMs: 0 });
  assert.equal(session.getSnapshot().finished, "Cycle complete.");
});

test("Starting from a position only drills what follows it", async () => {
  const afterC5 = positionKey(playSan(playSan(START_FEN, "e4")!.fen, "c5")!.fen);
  const { session, edges, records, flush } = setup("fsrs-move", { from: afterC5 });
  session.start();
  await flush();
  const s = session.getSnapshot();
  assert.deepEqual(s.moves.map((m) => [m.san, m.auto]), [["e4", true], ["c5", true]]);
  assert.ok(s.awaiting);
  expected(edges, s.fen).some((e) => session.play(e.uci));
  await flush();
  for (let i = 0; i < 5 && !session.getSnapshot().finished; i++) {
    session.next();
    await flush();
  }
  assert.deepEqual(records.map((r) => edges.find((e) => e.id === r.moveId)!.san), ["Nf3"]);
  assert.ok(session.getSnapshot().finished);
});
