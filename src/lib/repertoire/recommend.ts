import { gamesOf, type ExplorerMove, type ExplorerStats } from "./gaps";
import type { Color } from "./position";
import { engineValue, formatScore, pawns, type Scored, type Wdl } from "./score";

/** A move with its engine score, from the point of view of the side playing it. */
export type Candidate = Scored & { uci: string; san: string; wdl: Wdl | null };

/** What happens after a candidate move: who plays what at the chosen level, and how good those replies are. */
export type AfterMove = {
  /** Lichess games at the chosen rating band in the position after the move */
  stats: ExplorerStats | null;
  /** Engine scores of the opponent's replies, from the opponent's point of view */
  replies: Candidate[];
};

export type RecommendInput = {
  /** Side to move: the side the recommendations are for */
  side: Color;
  /** The engine's own top lines (MultiPV), best first */
  engineTop: Candidate[];
  /** Scores of other moves, searched on purpose (explorer moves the engine didn't rank) */
  extra?: Candidate[];
  masters: ExplorerStats | null;
  /** Lichess games at the chosen rating band */
  lichess: ExplorerStats | null;
  /** Keyed by the candidate's UCI move */
  after?: Record<string, AfterMove>;
  /** UCI moves already in the repertoire from this position */
  inRepertoire?: ReadonlySet<string>;
  /** UCI move → the repertoire line it transposes into, e.g. "1.e4 e5 2.Nf3 Nc6" */
  transposes?: Record<string, string>;
  /** The rating band in words, e.g. "1600–2200" */
  bandLabel: string;
};

export type RecommendSettings = {
  /** Lichess rating buckets, e.g. "1600,1800,2000,2200" */
  ratings: string;
  /** Lichess speeds, e.g. "blitz,rapid,classical" */
  speeds: string;
  depth: number;
  /** "Critical": the next best move loses at least this much */
  criticalCp: number;
  /** "Alternative" and "Surprise": within this much of the best */
  altMarginCp: number;
  /** Moves within this much of the best count as playable */
  playableCp: number;
  /** Fewest games for a move's results to count */
  minGames: number;
  /** "Practical": scores at least this much better than the engine's choice (0.03 = 3 points) */
  practicalEdge: number;
  /** "Trap": the common reply loses at least this much */
  trapLossCp: number;
  /** "Trap": the reply is played at least this often */
  trapShare: number;
  /** "Trap": the trap itself gives up at most this much */
  trapMaxCostCp: number;
  /** "Surprise": played less often than this */
  surpriseShare: number;
  /** "Avoid": played at least this often… */
  avoidShare: number;
  /** …and loses at least this much */
  avoidLossCp: number;
  /** Recommend only on my moves, or for whoever is to move */
  showFor: "mine" | "both";
};

export const DEFAULT_RECOMMEND: RecommendSettings = {
  ratings: "1600,1800,2000,2200",
  speeds: "blitz,rapid,classical",
  depth: 18,
  criticalCp: 50,
  altMarginCp: 30,
  playableCp: 70,
  minGames: 50,
  practicalEdge: 0.03,
  trapLossCp: 100,
  trapShare: 0.1,
  trapMaxCostCp: 150,
  surpriseShare: 0.05,
  avoidShare: 0.1,
  avoidLossCp: 70,
  showFor: "mine",
};

export type RecKind =
  | "best" | "alternative" | "critical" | "masters" | "popular" | "score" | "safest" | "practical"
  | "fighting" | "trap" | "hard" | "surprise" | "simple" | "transposes" | "avoid";

export const REC_LABELS: Record<RecKind, string> = {
  best: "Engine best",
  alternative: "Alternative",
  critical: "Critical",
  masters: "Masters",
  popular: "Popular",
  score: "Top score",
  safest: "Safest",
  practical: "Practical",
  fighting: "Fighting",
  trap: "Trap",
  hard: "Hard to meet",
  surprise: "Surprise",
  simple: "Low maintenance",
  transposes: "Transposes",
  avoid: "Avoid",
};

export type Recommendation = { kind: RecKind; label: string; uci: string; san: string; reason: string; inRepertoire: boolean };

/** One move with every reason to play it (or to avoid it). */
export type MoveGroup = {
  uci: string;
  san: string;
  inRepertoire: boolean;
  reasons: { kind: RecKind; label: string; reason: string }[];
};

/** Merge recommendations for the same move into one entry, in the order each move first appears. */
export function groupByMove(recs: readonly Recommendation[]): MoveGroup[] {
  const byMove = new Map<string, MoveGroup>();
  for (const r of recs) {
    let g = byMove.get(r.uci);
    if (!g) byMove.set(r.uci, (g = { uci: r.uci, san: r.san, inRepertoire: r.inRepertoire, reasons: [] }));
    g.reasons.push({ kind: r.kind, label: r.label, reason: r.reason });
  }
  return [...byMove.values()];
}

/** Engine scores within ±0.60 count as balanced, for "Critical" wording and "Fighting". */
const BALANCED_CP = 60;
/** A reply's loss counts at most this much when ranking traps, so one blunder doesn't swamp the rest. */
const TRAP_LOSS_CAP = 300;
/** A trap that gives up more than this says so. */
const TRAP_COST_NOTE_CP = 30;
/** "Low maintenance": the fewest replies covering this share of games, and at most this many. */
const COVERAGE = 0.9;
const MAX_REPLIES = 3;
/** "Hard to meet": at most this share of players find the one good reply. */
const HARD_SHARE = 0.5;
/** "Fighting" from the engine alone needs at least this winning chance (per mille), or it says nothing useful. */
const MIN_WDL_WIN = 50;

const SIDE: Record<Color, string> = { w: "White", b: "Black" };
const BUCKETS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];

/** Lichess rating buckets in words: "1600,1800,2000,2200" → "1600–2200". */
export function bandLabel(ratings: string): string {
  const r = ratings
    .split(",")
    .filter((x) => x.trim() !== "")
    .map(Number)
    .filter((n) => BUCKETS.includes(n))
    .sort((a, b) => a - b);
  if (!r.length) return "all ratings";
  const name = (n: number) => (n === 2500 ? "2500+" : String(n));
  const lo = r[0];
  const hi = r[r.length - 1];
  if (lo !== hi) return `${lo}–${name(hi)}`;
  return lo === 2500 ? "2500+" : `${lo}–${BUCKETS[BUCKETS.indexOf(lo) + 1] - 1}`;
}

/** Wilson score interval: how low or high a rate could plausibly be, given n games (95%). */
export function wilson(p: number, n: number, z = 1.96): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 1 };
  const z2 = z * z;
  const d = 1 + z2 / n;
  const c = p + z2 / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { low: (c - r) / d, high: (c + r) / d };
}

/** 1234 → "1,234", 1234567 → "1.2M", 2706000000 → "2.7B". */
export function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  return n.toLocaleString("en-US");
}

const pct = (x: number) => `${Math.round(100 * x)}%`;

/** The item with the highest key; later numbers in the key break ties. */
function pick<T>(items: readonly T[], key: (t: T) => number[]): T | undefined {
  let top: T | undefined;
  let topKey: number[] = [];
  for (const it of items) {
    const k = key(it);
    if (top === undefined || greater(k, topKey)) {
      top = it;
      topKey = k;
    }
  }
  return top;
}

function greater(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** A move's results for one side: win, draw, loss rates and score (win 1, draw ½). */
function resultsFor(m: { white: number; draws: number; black: number }, side: Color) {
  const n = gamesOf(m);
  const won = side === "w" ? m.white : m.black;
  const lost = side === "w" ? m.black : m.white;
  return { n, win: won / n, draw: m.draws / n, loss: lost / n, score: (won + m.draws / 2) / n };
}

/** Games in one position from one source, with how to name them in a sentence. */
type Games = {
  stats: ExplorerStats;
  total: number;
  /** "at 1600–2200" / "in master games" */
  where: string;
  /** "players at 1600–2200" / "masters" */
  who: string;
  /** "games at 1600–2200" / "master games" */
  noun: string;
};

function games(stats: ExplorerStats | null, where: string, who: string, noun: string): Games | null {
  if (!stats) return null;
  const total = Math.max(gamesOf(stats), stats.moves.reduce((a, m) => a + gamesOf(m), 0));
  return total > 0 ? { stats, total, where, who, noun } : null;
}

const shareIn = (g: Games, uci: string) => {
  const m = g.stats.moves.find((x) => x.uci === uci);
  return m ? gamesOf(m) / g.total : 0;
};

/** What the best move achieves, for "Only Nf3 …". */
function keeps(best: Scored): string {
  if (best.mate !== null) return best.mate > 0 ? "forces mate" : "holds out longest";
  const cp = best.cp ?? 0;
  return cp > BALANCED_CP ? "keeps the advantage" : cp < -BALANCED_CP ? "holds the position" : "keeps the balance";
}

/** What playing `other` instead of `best` costs, in words. */
function costOf(best: Scored, other: Scored): string {
  const bm = best.mate;
  const om = other.mate;
  if (bm !== null && bm < 0 && om !== null && om < 0) return "gets mated sooner";
  if (om !== null && om < 0) return "allows a forced mate";
  if (bm !== null && bm > 0) return om !== null && om > 0 ? "mates more slowly" : "lets the forced mate slip";
  return `loses ${pawns(engineValue(best) - engineValue(other))}`;
}

/** "Nf6 and d5", "Nf6, d5 and e6" */
function listOf(sans: string[]): string {
  return sans.length <= 1 ? (sans[0] ?? "") : `${sans.slice(0, -1).join(", ")} and ${sans[sans.length - 1]}`;
}

/**
 * Suggest moves for the side to move, one row per kind of reason. A kind is listed only when it applies,
 * and a move can appear under several kinds. Everything here is computed from the inputs; nothing is fetched.
 */
export function recommend(input: RecommendInput, s: RecommendSettings = DEFAULT_RECOMMEND): Recommendation[] {
  const { side } = input;
  const sideName = SIDE[side];
  const oppName = SIDE[side === "w" ? "b" : "w"];
  const band = input.bandLabel;
  const mine = input.inRepertoire ?? new Set<string>();
  const after = input.after ?? {};
  const out: Recommendation[] = [];
  const add = (kind: RecKind, m: { uci: string; san: string }, reason: string) =>
    out.push({ kind, label: REC_LABELS[kind], uci: m.uci, san: m.san, reason, inRepertoire: mine.has(m.uci) });

  const top = input.engineTop;
  const best = top[0] ?? null;
  const evals = new Map<string, Candidate>();
  for (const c of [...top, ...(input.extra ?? [])]) if (!evals.has(c.uci)) evals.set(c.uci, c);
  /** How much worse than the engine's best a move is, in centipawns; null when the engine hasn't scored it. */
  const cost = (uci: string): number | null => {
    const c = evals.get(uci);
    return best && c ? Math.max(0, engineValue(best) - engineValue(c)) : null;
  };
  const within = (uci: string, cp: number) => {
    const l = cost(uci);
    return l !== null && l <= cp;
  };
  const nearBest = (uci: string) => {
    const l = cost(uci) ?? 0;
    return l === 0 ? "and it's the engine's choice" : `within ${pawns(l)} of the best`;
  };
  const enough = (g: Games | null) => (g && g.total >= s.minGames ? g : null);

  const masters = games(input.masters, "in master games", "masters", "master games");
  const lichess = games(input.lichess, `at ${band}`, `players at ${band}`, `games at ${band}`);
  /** Results to judge moves by: Lichess games at the band, or master games when there are too few. */
  const practice = enough(lichess) ?? enough(masters);
  const counted = (g: Games, playableOnly: boolean) =>
    g.stats.moves
      .filter((m) => gamesOf(m) >= s.minGames && (!playableOnly || within(m.uci, s.playableCp)))
      .map((m) => ({ m, r: resultsFor(m, side) }));

  // 1. Engine best
  if (best) add("best", best, `Strongest move by the engine, ${formatScore(best, side)}.`);

  // 2. Alternatives
  if (best) {
    for (const c of top.slice(1, 4)) {
      const l = cost(c.uci)!;
      if (l > s.altMarginCp) continue;
      add(
        "alternative",
        c,
        l === 0 ? `Just as strong as ${best.san}, ${formatScore(c, side)}.` : `Nearly as good; loses ${pawns(l)} (${formatScore(c, side)}).`,
      );
    }
  }

  // 3. Critical: the best move is far ahead of the next one
  if (best && top.length >= 2 && engineValue(best) - engineValue(top[1]) >= s.criticalCp) {
    add("critical", best, `Only ${best.san} ${keeps(best)}; the next best, ${top[1].san}, ${costOf(best, top[1])}.`);
  }

  // 4–5. Most played by masters, and at the chosen band
  const mostPlayed = (g: Games | null) => {
    const m = g && pick(g.stats.moves, (x) => [gamesOf(x)]);
    return g && m && gamesOf(m) >= s.minGames ? { m, share: gamesOf(m) / g.total, total: g.total } : null;
  };
  const mp = mostPlayed(masters);
  if (mp) add("masters", mp.m, `Played in ${pct(mp.share)} of ${compact(mp.total)} master games.`);
  const lp = mostPlayed(lichess);
  if (lp) add("popular", lp.m, `Most common at ${band}: ${pct(lp.share)} of ${compact(lp.total)} games.`);

  // 6. Highest score, ranked by the Wilson lower bound so a handful of lucky games can't win
  let topScorer: string | null = null;
  if (practice) {
    const rows = counted(practice, false);
    const p = rows.length >= 2 ? pick(rows, (x) => [wilson(x.r.score, x.r.n).low]) : undefined;
    if (p) {
      topScorer = p.m.uci;
      add("score", p.m, `Scores ${pct(p.r.score)} for ${sideName} in ${compact(p.r.n)} ${practice.noun}.`);
    }
  }

  // 7. Safest: lowest loss rate among playable moves (games, else the engine's WDL)
  if (best) {
    const rows = practice ? counted(practice, true) : [];
    if (rows.length >= 2) {
      const p = pick(rows, (x) => [-wilson(x.r.loss, x.r.n).high, -(cost(x.m.uci) ?? 0)])!;
      add("safest", p.m, `${sideName} loses the fewest games with it ${practice!.where} (${pct(p.r.loss)}), ${nearBest(p.m.uci)}.`);
    } else {
      const ws = [...evals.values()].filter((c) => c.wdl && within(c.uci, s.playableCp));
      const p = ws.length >= 2 ? pick(ws, (c) => [-c.wdl![2], -(cost(c.uci) ?? 0)]) : undefined;
      if (p) {
        const chance = p.wdl![2] < 5 ? "under 1%" : pct(p.wdl![2] / 1000);
        add("safest", p, `The engine sees the lowest chance of ${sideName} losing after it (${chance}), ${nearBest(p.uci)}.`);
      }
    }
  }

  // 8. Practical: the engine prefers another move, but players score better with this one
  if (best && practice) {
    const b = practice.stats.moves.find((m) => m.uci === best.uci);
    if (b && gamesOf(b) >= s.minGames) {
      const bs = resultsFor(b, side).score;
      const rows = counted(practice, true).filter((x) => x.m.uci !== best.uci && x.r.score - bs >= s.practicalEdge);
      const p = pick(rows, (x) => [wilson(x.r.score, x.r.n).low]);
      if (p) {
        const l = cost(p.m.uci)!;
        const engineSays = l === 0 ? `The engine rates it as highly as ${best.san}` : `The engine prefers ${best.san} by ${pawns(l)}`;
        add("practical", p.m, `${engineSays}, but ${practice.who} score ${pct(p.r.score)} with ${p.m.san} against ${pct(bs)} with ${best.san}.`);
      }
    }
  }

  // 9. Fighting: in a balanced position, the most winning chances among sound moves
  if (best && best.mate === null && Math.abs(best.cp ?? 0) <= BALANCED_CP) {
    const rows = practice ? counted(practice, true) : [];
    if (rows.length >= 2) {
      const p = pick(rows, (x) => [wilson(x.r.win, x.r.n).low])!;
      if (p.m.uci !== topScorer) {
        add("fighting", p.m, `Wins ${pct(p.r.win)} of games ${practice!.where} (draws ${pct(p.r.draw)}): the most winning chances, good when you need to avoid a draw.`);
      }
    } else {
      const ws = [...evals.values()].filter((c) => c.wdl && within(c.uci, s.playableCp));
      const p = ws.length >= 2 ? pick(ws, (c) => [c.wdl![0], -(cost(c.uci) ?? 0)]) : undefined;
      if (p && p.wdl![0] >= MIN_WDL_WIN && p.uci !== topScorer) {
        add("fighting", p, `The engine gives ${sideName} the most winning chances among sound moves: ${pct(p.wdl![0] / 1000)} to win, ${pct(p.wdl![1] / 1000)} to draw.`);
      }
    }
  }

  // What the opponent does after each candidate we looked into
  type Checked = { c: Candidate; cost: number; games: Games; replies: Candidate[]; bestReply: Candidate };
  const checked: Checked[] = [];
  for (const [uci, a] of Object.entries(after)) {
    const c = evals.get(uci);
    const l = cost(uci);
    const g = games(a.stats, `at ${band}`, `players at ${band}`, `games at ${band}`);
    const bestReply = pick(a.replies, (r) => [engineValue(r)]);
    if (c && l !== null && g && g.total >= s.minGames && bestReply) checked.push({ c, cost: l, games: g, replies: a.replies, bestReply });
  }

  // 10. Trap: common replies are mistakes
  {
    const traps = checked
      .filter((x) => x.cost <= s.trapMaxCostCp)
      .map((x) => {
        const bad = x.games.stats.moves
          .map((m) => ({ m, share: gamesOf(m) / x.games.total, r: x.replies.find((r) => r.uci === m.uci) }))
          .filter((y): y is { m: ExplorerMove; share: number; r: Candidate } => !!y.r && y.share >= s.trapShare)
          .map((y) => ({ ...y, loss: engineValue(x.bestReply) - engineValue(y.r) }))
          // The mistake must cost the opponent more than the trap cost us, or falling for it doesn't pay.
          .filter((y) => y.loss >= s.trapLossCp && y.loss > x.cost)
          .sort((a, b) => b.share * Math.min(b.loss, TRAP_LOSS_CAP) - a.share * Math.min(a.loss, TRAP_LOSS_CAP));
        return { x, bad, weight: bad.reduce((a, y) => a + y.share * Math.min(y.loss, TRAP_LOSS_CAP), 0) };
      })
      .filter((t) => t.bad.length > 0);
    const t = pick(traps, (y) => [y.weight, -y.x.cost]);
    if (t) {
      const [first, second] = t.bad;
      const lead = t.x.cost > TRAP_COST_NOTE_CP ? `The engine rates it ${pawns(t.x.cost)} below the best, but the common reply` : "The common reply";
      let reason = `${lead} ${first.m.san} ${costOf(t.x.bestReply, first.r)}, and ${pct(first.share)} of players at ${band} play it.`;
      if (second) reason += ` ${second.m.san} (${pct(second.share)}) is a mistake too.`;
      // How the trap scores at this level, unless "Top score" already says so for the same move.
      const own = practice === lichess && lichess ? lichess.stats.moves.find((m) => m.uci === t.x.c.uci) : undefined;
      if (own && gamesOf(own) >= s.minGames && t.x.c.uci !== topScorer) reason += ` ${sideName} scores ${pct(resultsFor(own, side).score)} with it.`;
      add("trap", t.x.c, reason);
    }
  }

  // 11. Hard to meet: only one good reply, and most players miss it
  {
    const rows = checked
      .filter((x) => x.cost <= s.trapMaxCostCp && x.replies.length >= 2)
      .map((x) => ({ x, good: x.replies.filter((r) => engineValue(x.bestReply) - engineValue(r) <= s.altMarginCp) }))
      .filter((y) => y.good.length === 1)
      .map((y) => ({ ...y, share: shareIn(y.x.games, y.good[0].uci) }))
      .filter((y) => y.share <= HARD_SHARE);
    const h = pick(rows, (y) => [-y.share, -y.x.cost]);
    if (h) {
      const finds = h.share < 0.005 ? `almost no one at ${band} finds it` : `only ${pct(h.share)} of players at ${band} find it`;
      add("hard", h.x.c, `Only ${h.good[0].san} is a good answer for ${oppName}, and ${finds}.`);
    }
  }

  // 12. Surprise: nearly as good as the best, but rarely played at the band
  const bandGames = enough(lichess);
  if (best && bandGames) {
    const rows = [...evals.values()]
      .filter((c) => within(c.uci, s.altMarginCp))
      .map((c) => ({ c, share: shareIn(bandGames, c.uci) }))
      .filter((y) => y.share < s.surpriseShare);
    const p = pick(rows, (y) => [-(cost(y.c.uci) ?? 0), -y.share]);
    if (p) {
      const plays = p.share < 0.005 ? `almost no one at ${band} plays it` : `only ${pct(p.share)} of players at ${band} play it`;
      const l = cost(p.c.uci)!;
      add("surprise", p.c, l === 0 ? `The engine's top choice, yet ${plays}.` : `Within ${pawns(l)} of the best, but ${plays}.`);
    }
  }

  // 13. Low maintenance: opponents answer with few moves
  {
    const rows = checked
      .filter((x) => x.cost <= s.playableCp)
      .map((x) => {
        const sorted = [...x.games.stats.moves].sort((a, b) => gamesOf(b) - gamesOf(a));
        const replies: ExplorerMove[] = [];
        let covered = 0;
        for (const m of sorted) {
          if (covered >= COVERAGE) break;
          replies.push(m);
          covered += gamesOf(m) / x.games.total;
        }
        return { x, replies, covered };
      })
      .filter((y) => y.covered >= COVERAGE && y.replies.length <= MAX_REPLIES);
    const p = pick(rows, (y) => [-y.replies.length, y.covered, -y.x.cost]);
    if (p) {
      const [only] = p.replies;
      add(
        "simple",
        p.x.c,
        p.replies.length === 1
          ? `Opponents at ${band} almost always answer ${only.san} (${pct(p.covered)} of games): less to prepare.`
          : `Opponents at ${band} mostly answer with ${p.replies.length} moves (${listOf(p.replies.map((m) => m.san))} cover ${pct(p.covered)} of games): less to prepare.`,
      );
    }
  }

  // 14. Transposes into a position the repertoire already has
  if (best) {
    const rows = Object.entries(input.transposes ?? {})
      .filter(([uci]) => !mine.has(uci) && within(uci, s.playableCp))
      .sort(([a], [b]) => cost(a)! - cost(b)!)
      .slice(0, 2);
    for (const [uci, line] of rows) add("transposes", evals.get(uci)!, `Transposes to your line ${line}: nothing new to learn.`);
  }

  // 15. Avoid: popular at the band, but a mistake
  if (best && bandGames) {
    const rows = bandGames.stats.moves
      .map((m) => ({ m, share: gamesOf(m) / bandGames.total, l: cost(m.uci) }))
      .filter((y) => y.share >= s.avoidShare && y.l !== null && y.l >= s.avoidLossCp)
      .sort((a, b) => b.share - a.share)
      .slice(0, 2);
    for (const y of rows) add("avoid", y.m, `${pct(y.share)} of players at ${band} play it, but it ${costOf(best, evals.get(y.m.uci)!)}.`);
  }

  return out;
}
