import type { Edge, RepGraph } from "./graph";
import { engineValue } from "./score";

export type ExplorerMove = { uci: string; san: string; white: number; draws: number; black: number };
export type ExplorerStats = {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  opening?: { eco: string; name: string } | null;
};

/** An engine candidate for the side to move. `cp` is in centipawns from that side's view. */
export type EngineLine = { uci: string; san: string; cp: number | null; mate: number | null };

export type Gap = {
  kind: "uncovered" | "engine" | "no-reply";
  key: string;
  /** Moves from the root to the position where the gap is */
  path: Edge[];
  /** Probability of reaching that position (opponent shares multiplied along the path) */
  reach: number;
  move?: { uci: string; san: string };
  share?: number;
  games?: number;
  engine?: { cp: number | null; mate: number | null };
  /** reach × share for missing replies, reach for "no reply prepared" */
  score: number;
};

export type OpponentNode = { key: string; path: Edge[]; reach: number; prepared: boolean };

export type GapOptions = {
  stats: (key: string) => ExplorerStats | undefined;
  engine?: (key: string) => EngineLine[] | undefined;
  /** Smallest share of games for a missing reply to count (default 5%) */
  minShare?: number;
  /** Stop looking deeper than this many plies (default 30) */
  maxPlies?: number;
  /** Engine moves within this many centipawns of the best count as strong (default 40) */
  engineMarginCp?: number;
  /** Also report missing replies where the repertoire stops (default false) */
  includeLineEnds?: boolean;
};

export const gamesOf = (m: { white: number; draws: number; black: number }) => m.white + m.draws + m.black;

class MaxHeap<T> {
  private items: { p: number; v: T }[] = [];
  get size() {
    return this.items.length;
  }
  push(p: number, v: T) {
    const a = this.items;
    a.push({ p, v });
    for (let i = a.length - 1; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (a[parent].p >= a[i].p) break;
      [a[parent], a[i]] = [a[i], a[parent]];
      i = parent;
    }
  }
  pop(): T | undefined {
    const a = this.items;
    if (!a.length) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].p > a[m].p) m = l;
        if (r < a.length && a[r].p > a[m].p) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top.v;
  }
}

/**
 * Walk the repertoire from the most likely positions down and list what it doesn't answer.
 * Each position is visited once, along its most likely path.
 */
export function findGaps(graph: RepGraph, opts: GapOptions): { gaps: Gap[]; opponentNodes: OpponentNode[] } {
  const minShare = opts.minShare ?? 0.05;
  const maxPlies = opts.maxPlies ?? 30;
  const margin = opts.engineMarginCp ?? 40;
  const gaps: Gap[] = [];
  const opponentNodes: OpponentNode[] = [];
  const done = new Set<string>();
  const heap = new MaxHeap<{ key: string; path: Edge[]; reach: number }>();
  heap.push(1, { key: graph.rootKey, path: [], reach: 1 });

  while (heap.size) {
    const { key, path, reach } = heap.pop()!;
    if (done.has(key)) continue;
    done.add(key);
    const kids = graph.children(key);
    const deeper = path.length < maxPlies;

    if (graph.isMyTurn(key)) {
      const last = path[path.length - 1];
      if (kids.length === 0 && last && !graph.isMine(last)) {
        gaps.push({ kind: "no-reply", key, path, reach, score: reach });
      }
      if (deeper) for (const e of kids) heap.push(reach, { key: e.toKey, path: [...path, e], reach });
      continue;
    }

    const prepared = kids.length > 0;
    opponentNodes.push({ key, path, reach, prepared });
    const st = opts.stats(key);
    const total = st ? st.moves.reduce((a, m) => a + gamesOf(m), 0) : 0;
    const covered = new Set(kids.map((e) => e.uci));

    if (prepared || opts.includeLineEnds) {
      if (st && total > 0) {
        for (const m of st.moves) {
          const share = gamesOf(m) / total;
          if (covered.has(m.uci) || share < minShare) continue;
          gaps.push({
            kind: "uncovered", key, path, reach, move: { uci: m.uci, san: m.san },
            share, games: gamesOf(m), score: reach * share,
          });
        }
      }
      const lines = opts.engine?.(key);
      if (lines?.length) {
        const best = Math.max(...lines.map(engineValue));
        for (const l of lines) {
          if (covered.has(l.uci) || best - engineValue(l) > margin) continue;
          if (gaps.some((g) => g.key === key && g.move?.uci === l.uci)) {
            // Already listed from the explorer: attach the engine score.
            const g = gaps.find((x) => x.key === key && x.move?.uci === l.uci)!;
            g.engine = { cp: l.cp, mate: l.mate };
            continue;
          }
          // Unknown frequency: rank it as if 1 game in 20.
          gaps.push({
            kind: "engine", key, path, reach, move: { uci: l.uci, san: l.san },
            engine: { cp: l.cp, mate: l.mate }, score: reach * 0.05,
          });
        }
      }
    }

    if (!deeper) continue;
    for (const e of kids) {
      const n = st?.moves.find((m) => m.uci === e.uci);
      const share = total > 0 ? Math.max((n ? gamesOf(n) : 0) / total, 0.001) : 1 / kids.length;
      heap.push(reach * share, { key: e.toKey, path: [...path, e], reach: reach * share });
    }
  }

  gaps.sort((a, b) => b.score - a.score);
  return { gaps, opponentNodes };
}
