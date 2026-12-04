import assert from "node:assert/strict";
import { test } from "node:test";
import type { ExplorerStats } from "./gaps";
import { bandLabel, compact, DEFAULT_RECOMMEND, groupByMove, recommend, wilson, type Candidate, type Recommendation, type RecommendInput } from "./recommend";
import type { Wdl } from "./score";

const c = (uci: string, san: string, cp: number | null, wdl: Wdl | null = null, mate: number | null = null): Candidate => ({ uci, san, cp, mate, wdl });

/** Explorer stats from [uci, san, white wins, draws, black wins] rows. */
function stats(rows: [string, string, number, number, number][]): ExplorerStats {
  const moves = rows.map(([uci, san, white, draws, black]) => ({ uci, san, white, draws, black }));
  const sum = (k: "white" | "draws" | "black") => moves.reduce((a, m) => a + m[k], 0);
  return { white: sum("white"), draws: sum("draws"), black: sum("black"), moves };
}

const base: RecommendInput = { side: "w", engineTop: [], masters: null, lichess: null, bandLabel: "1600–2200" };
const kinds = (recs: Recommendation[]) => recs.map((r) => r.kind);
const row = (recs: Recommendation[], kind: Recommendation["kind"]) => recs.find((r) => r.kind === kind);

/** The start position as White: engine lines plus master and club games (10,000 at the band). */
const opening: RecommendInput = {
  ...base,
  engineTop: [c("e2e4", "e4", 30), c("d2d4", "d4", 25), c("g1f3", "Nf3", 20), c("c2c4", "c4", 15), c("g2g3", "g3", 5)],
  extra: [c("b2b4", "b4", -45)],
  masters: stats([
    ["e2e4", "e4", 400, 400, 200],
    ["d2d4", "d4", 300, 300, 200],
    ["g1f3", "Nf3", 80, 80, 40],
  ]),
  lichess: stats([
    ["e2e4", "e4", 2500, 500, 2000], // 55%
    ["d2d4", "d4", 1595, 290, 1015], // 60%, loses 35%
    ["g1f3", "Nf3", 450, 200, 350],
    ["b2b4", "b4", 500, 0, 500], // 10% of games, loses 0.75
    ["g2g3", "g3", 40, 4, 16], // 70% from only 60 games
    ["c2c4", "c4", 35, 0, 5], // too few games to count
  ]),
};

test("nothing to go on: no recommendations", () => {
  assert.deepEqual(recommend(base), []);
});

test("engine only: best move and alternatives within the margin", () => {
  const recs = recommend({ ...base, engineTop: [c("e2e4", "e4", 30), c("d2d4", "d4", 25), c("g1f3", "Nf3", 20), c("c2c4", "c4", -10)] });
  assert.deepEqual(kinds(recs), ["best", "alternative", "alternative"]);
  assert.equal(recs[0].reason, "Strongest move by the engine, +0.30.");
  assert.equal(recs[1].reason, "Nearly as good; loses 0.05 (+0.25).");
  assert.equal(recs[2].san, "Nf3");
});

test("scores read from White's side, as in the engine panel", () => {
  const recs = recommend({ ...base, side: "b", engineTop: [c("g8f6", "Nf6", -25)] });
  assert.equal(recs[0].reason, "Strongest move by the engine, +0.25.");
});

test("critical: only move, with wording that follows the evaluation", () => {
  const balanced = recommend({ ...base, engineTop: [c("g1f3", "Nf3", 10), c("b1c3", "Nc3", -55)] });
  assert.equal(row(balanced, "critical")?.reason, "Only Nf3 keeps the balance; the next best, Nc3, loses 0.65.");

  const ahead = recommend({ ...base, engineTop: [c("g1f3", "Nf3", 150), c("b1c3", "Nc3", 60)] });
  assert.equal(row(ahead, "critical")?.reason, "Only Nf3 keeps the advantage; the next best, Nc3, loses 0.90.");

  const mate = recommend({ ...base, engineTop: [c("d1h7", "Qxh7+", null, null, 3), c("d1h5", "Qh5", 200)] });
  assert.equal(row(mate, "critical")?.reason, "Only Qxh7+ forces mate; the next best, Qh5, lets the forced mate slip.");

  const close = recommend({ ...base, engineTop: [c("g1f3", "Nf3", 10), c("b1c3", "Nc3", -30)] });
  assert.equal(row(close, "critical"), undefined);
  const stricter = recommend({ ...base, engineTop: [c("g1f3", "Nf3", 10), c("b1c3", "Nc3", -55)] }, { ...DEFAULT_RECOMMEND, criticalCp: 70 });
  assert.equal(row(stricter, "critical"), undefined);
});

test("opening position: every row that applies, in order", () => {
  const recs = recommend(opening);
  assert.deepEqual(kinds(recs), [
    "best", "alternative", "alternative", "alternative",
    "masters", "popular", "score", "safest", "practical", "fighting", "surprise", "avoid",
  ]);
  assert.equal(row(recs, "masters")?.reason, "Played in 50% of 2,000 master games.");
  assert.equal(row(recs, "popular")?.reason, "Most common at 1600–2200: 50% of 10,000 games.");
  assert.equal(row(recs, "score")?.reason, "Scores 60% for White in 2,900 games at 1600–2200.");
  assert.equal(row(recs, "safest")?.reason, "White loses the fewest games with it at 1600–2200 (35%), within 0.05 of the best.");
  assert.equal(row(recs, "practical")?.reason, "The engine prefers e4 by 0.05, but players at 1600–2200 score 60% with d4 against 55% with e4.");
  assert.equal(row(recs, "fighting")?.san, "g3");
  assert.equal(row(recs, "surprise")?.reason, "Within 0.15 of the best, but almost no one at 1600–2200 plays it.");
  assert.equal(row(recs, "avoid")?.reason, "10% of players at 1600–2200 play it, but it loses 0.75.");
});

test("one entry per move, with every reason in category order", () => {
  const groups = groupByMove(recommend(opening));
  assert.deepEqual(
    groups.map((g) => [g.san, g.reasons.map((r) => r.kind)]),
    [
      ["e4", ["best", "masters", "popular"]],
      ["d4", ["alternative", "score", "safest", "practical"]],
      ["Nf3", ["alternative"]],
      ["c4", ["alternative", "surprise"]],
      ["g3", ["fighting"]],
      ["b4", ["avoid"]],
    ],
  );
  assert.equal(groups[0].reasons[1].reason, "Played in 50% of 2,000 master games.");
  assert.deepEqual(groupByMove([]), []);
});

test("highest score: a small lucky sample doesn't beat a large one", () => {
  // g3 scores 70% in 60 games, d4 60% in 2,900; c4's 88% in 40 games doesn't count at all.
  assert.equal(row(recommend(opening), "score")?.san, "d4");
  assert.ok(wilson(0.7, 60).low < wilson(0.6, 2900).low);
});

test("masters fill in when there are too few games at the band", () => {
  const recs = recommend({ ...opening, lichess: stats([["e2e4", "e4", 5, 2, 3]]) });
  assert.equal(row(recs, "score")?.reason, "Scores 60% for White in 1,000 master games.");
  assert.equal(row(recs, "popular"), undefined);
  assert.equal(row(recs, "surprise"), undefined);
});

test("without games, safest and fighting come from the engine's win/draw/loss", () => {
  const recs = recommend({
    ...base,
    engineTop: [c("e2e4", "e4", 30, [80, 880, 40]), c("d2d4", "d4", 25, [60, 920, 20]), c("g1f3", "Nf3", 20, [70, 900, 30]), c("c2c4", "c4", 15, [50, 930, 20])],
  });
  assert.deepEqual(kinds(recs), ["best", "alternative", "alternative", "alternative", "safest", "fighting"]);
  assert.equal(row(recs, "safest")?.reason, "The engine sees the lowest chance of White losing after it (2%), within 0.05 of the best.");
  assert.equal(row(recs, "fighting")?.reason, "The engine gives White the most winning chances among sound moves: 8% to win, 88% to draw.");
});

test("fighting from the engine needs a real winning chance", () => {
  const drawish = recommend({
    ...base,
    side: "b",
    engineTop: [c("g8f6", "Nf6", -17, [10, 950, 40]), c("f8c5", "Bc5", -17, [8, 960, 32])],
  });
  assert.equal(row(drawish, "fighting"), undefined);
  assert.ok(row(drawish, "safest"));
});

test("fighting is only for balanced positions", () => {
  const recs = recommend({ ...opening, engineTop: opening.engineTop.map((l) => ({ ...l, cp: l.cp! + 200 })), extra: [c("b2b4", "b4", 155)] });
  assert.equal(row(recs, "fighting"), undefined);
});

/** After 1.e4 e5 2.Nf3 Nc6 3.Bc4, Black to move, at 1000–1400: 3...Nd4 is the Blackburne Shilling trap. */
const shilling: RecommendInput = {
  ...base,
  side: "b",
  bandLabel: "1000–1400",
  engineTop: [c("g8f6", "Nf6", -25), c("f8c5", "Bc5", -30), c("f8e7", "Be7", -45), c("d7d6", "d6", -50)],
  extra: [c("c6d4", "Nd4", -110)],
  lichess: stats([
    ["g8f6", "Nf6", 1300, 200, 1500],
    ["f8c5", "Bc5", 900, 150, 950],
    ["c6d4", "Nd4", 400, 60, 540], // Black scores 57%
  ]),
  after: {
    c6d4: {
      stats: stats([
        ["f3d4", "Nxd4", 200, 20, 180],
        ["f3e5", "Nxe5", 100, 10, 190],
        ["e1g1", "O-O", 70, 10, 70],
        ["c2c3", "c3", 75, 5, 70],
      ]),
      replies: [c("f3d4", "Nxd4", 100), c("c2c3", "c3", 95), c("e1g1", "O-O", 60), c("f3e5", "Nxe5", -150)],
    },
    g8f6: {
      stats: stats([
        ["f3g5", "Ng5", 300, 50, 250],
        ["d2d3", "d3", 200, 50, 150],
      ]),
      replies: [c("f3g5", "Ng5", 30), c("d2d3", "d3", 25)],
    },
  },
};

test("trap: a common reply loses a lot, even though the move costs something", () => {
  // Nd4 is also the highest scorer here, so the trap doesn't repeat its score.
  const recs = recommend(shilling);
  assert.equal(row(recs, "score")?.san, "Nd4");
  assert.equal(
    row(recs, "trap")?.reason,
    "The engine rates it 0.85 below the best, but the common reply Nxe5 loses 2.50, and 30% of players at 1000–1400 play it.",
  );
});

test("trap: says how it scores when another move scores best", () => {
  const recs = recommend({
    ...shilling,
    lichess: stats([
      ["g8f6", "Nf6", 1200, 240, 1560], // 56%
      ["f8c5", "Bc5", 900, 150, 950],
      ["c6d4", "Nd4", 440, 80, 480], // 52%
    ]),
  });
  assert.equal(row(recs, "score")?.san, "Nf6");
  assert.ok(row(recs, "trap")?.reason.endsWith(" Black scores 52% with it."));
});

test("trap thresholds: the reply must be common enough, and the trap not too costly", () => {
  assert.equal(row(recommend(shilling, { ...DEFAULT_RECOMMEND, trapShare: 0.35 }), "trap"), undefined);
  assert.equal(row(recommend(shilling, { ...DEFAULT_RECOMMEND, trapMaxCostCp: 80 }), "trap"), undefined);
  assert.equal(row(recommend(shilling, { ...DEFAULT_RECOMMEND, trapLossCp: 300 }), "trap"), undefined);
});

test("trap: falling for it must gain more than the trap gave up", () => {
  // Nd4 now costs 2.65, more than the 2.50 that Nxe5 throws away.
  const costly = recommend({ ...shilling, extra: [c("c6d4", "Nd4", -290)] }, { ...DEFAULT_RECOMMEND, trapMaxCostCp: 300 });
  assert.equal(row(costly, "trap"), undefined);
});

test("large game counts read as millions and billions", () => {
  assert.equal(compact(1234), "1,234");
  assert.equal(compact(3_012_345), "3.0M");
  assert.equal(compact(97_400_000), "97M");
  assert.equal(compact(2_706_000_000), "2.7B");
});

/** White's candidate 1.e4 against a band that mostly answers with three moves, only one of them good. */
const narrow: RecommendInput = {
  ...base,
  engineTop: [c("e2e4", "e4", 30), c("d2d4", "d4", 25)],
  after: {
    e2e4: {
      stats: stats([
        ["g8f6", "Nf6", 200, 100, 100],
        ["d7d5", "d5", 150, 100, 100],
        ["e7e6", "e6", 100, 100, 50],
      ]),
      replies: [c("d7d5", "d5", 0), c("g8f6", "Nf6", -60), c("e7e6", "e6", -80)],
    },
    d2d4: {
      stats: stats([
        ["g8f6", "Nf6", 300, 100, 100],
        ["d7d5", "d5", 200, 100, 100],
        ["e7e6", "e6", 20, 10, 20],
        ["c7c5", "c5", 20, 10, 20],
      ]),
      replies: [c("g8f6", "Nf6", -20), c("d7d5", "d5", -25), c("e7e6", "e6", -30)],
    },
  },
};

test("hard to meet: only one good reply, and most players miss it", () => {
  const recs = recommend(narrow);
  assert.equal(row(recs, "hard")?.reason, "Only d5 is a good answer for Black, and only 35% of players at 1600–2200 find it.");
  assert.equal(row(recs, "trap"), undefined); // Nf6 is common but loses only 0.60
});

test("low maintenance: fewest replies covering 90% of games", () => {
  const recs = recommend(narrow);
  // After d4: Nf6 and d5 cover 90%. After e4 it takes three moves.
  assert.equal(row(recs, "simple")?.reason, "Opponents at 1600–2200 mostly answer with 2 moves (Nf6 and d5 cover 90% of games): less to prepare.");
  assert.equal(row(recs, "simple")?.san, "d4");
});

test("transposes: playable moves into positions the repertoire already has", () => {
  const input: RecommendInput = {
    ...base,
    engineTop: [c("e2e4", "e4", 30), c("g1f3", "Nf3", 20), c("b1c3", "Nc3", -60)],
    transposes: { g1f3: "1.d4 d5 2.Nf3", b1c3: "1.d4 d5 2.Nc3" },
  };
  const recs = recommend(input);
  assert.deepEqual(recs.filter((r) => r.kind === "transposes").map((r) => r.reason), ["Transposes to your line 1.d4 d5 2.Nf3: nothing new to learn."]);
  const known = recommend({ ...input, inRepertoire: new Set(["g1f3"]) });
  assert.equal(row(known, "transposes"), undefined);
});

test("moves already in the repertoire are marked", () => {
  const recs = recommend({ ...opening, inRepertoire: new Set(["e2e4"]) });
  assert.equal(row(recs, "best")?.inRepertoire, true);
  assert.equal(row(recs, "score")?.inRepertoire, false);
});

test("rating bands in words", () => {
  assert.equal(bandLabel("1600,1800,2000,2200"), "1600–2200");
  assert.equal(bandLabel("2000,2500"), "2000–2500+");
  assert.equal(bandLabel("1600"), "1600–1799");
  assert.equal(bandLabel("2500"), "2500+");
  assert.equal(bandLabel(""), "all ratings");
});
