import type { Edge, RepGraph } from "./graph";

export type Rng = () => number;

/** Small seedable RNG so drill choices are reproducible in tests. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Games played per move (uci) in a position, e.g. from the Lichess explorer. */
export type ReplyWeights = (key: string) => Map<string, number> | undefined;

/** Smallest share given to a repertoire reply, so rare lines still come up now and then. */
const MIN_SHARE = 0.02;

export function weightedPick<T>(items: readonly T[], weight: (t: T) => number, rng: Rng): T {
  const ws = items.map((t) => Math.max(weight(t), 0));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

/** Share of each reply among the repertoire's replies, from explorer counts; equal when unknown. */
export function replyShares(edges: readonly Edge[], counts: Map<string, number> | undefined): Map<number, number> {
  const out = new Map<number, number>();
  const total = counts ? [...counts.values()].reduce((a, b) => a + b, 0) : 0;
  for (const e of edges) {
    out.set(e.id, total > 0 ? Math.max((counts!.get(e.uci) ?? 0) / total, MIN_SHARE) : 1 / edges.length);
  }
  return out;
}

export function dueBelow(graph: RepGraph, key: string, isDue: (e: Edge) => boolean): number {
  return graph.countReachable(key, (e) => graph.isMine(e) && isDue(e));
}

/**
 * The opponent's reply: among replies leading to due moves (if any), weighted by how often
 * each is played; otherwise among all replies, weighted the same way.
 */
export function pickOpponentReply(
  graph: RepGraph,
  key: string,
  opts: { isDue?: (e: Edge) => boolean; weights?: ReplyWeights; rng: Rng },
): Edge | null {
  const replies = graph.children(key);
  if (replies.length === 0) return null;
  let pool = replies;
  if (opts.isDue) {
    const withDue = replies.filter((e) => dueBelow(graph, e.toKey, opts.isDue!) > 0);
    if (withDue.length) pool = withDue;
  }
  const shares = replyShares(replies, opts.weights?.(key));
  return weightedPick(pool, (e) => shares.get(e.id) ?? 1, opts.rng);
}

/**
 * The move I'm asked to play: a due move first, else the move leading to due moves,
 * else the main move. Any repertoire move here is accepted without counting a mistake.
 */
export function pickMyMove(
  graph: RepGraph,
  key: string,
  isDue?: (e: Edge) => boolean,
): { target: Edge; accept: Edge[] } | null {
  const options = graph.children(key);
  if (options.length === 0) return null;
  let target = options[0];
  if (isDue) {
    target =
      options.find((e) => isDue(e)) ??
      options.find((e) => dueBelow(graph, e.toKey, isDue) > 0) ??
      options[0];
  }
  return { target, accept: [...options] };
}

export type Step =
  | { type: "opponent"; edge: Edge }
  | { type: "mine"; target: Edge; accept: Edge[] }
  | { type: "end"; reason: "leaf" | "no-due" | "line-done" | "cycle" };

export type WalkPlan =
  | {
      kind: "adaptive";
      startKey: string;
      /** When set, opponent replies steer toward due moves */
      isDue?: (e: Edge) => boolean;
      /** End the line once nothing due is left further down (FSRS per move) */
      stopWhenNoDue: boolean;
      weights?: ReplyWeights;
      rng: Rng;
    }
  | { kind: "fixed"; path: Edge[] };

/** What happens next in a drill line, given the moves played so far. */
export function nextStep(graph: RepGraph, plan: WalkPlan, played: readonly Edge[]): Step {
  if (plan.kind === "fixed") {
    const edge = plan.path[played.length];
    if (!edge) return { type: "end", reason: "line-done" };
    if (!graph.isMine(edge)) return { type: "opponent", edge };
    return { type: "mine", target: edge, accept: graph.children(edge.fromKey).filter((e) => graph.isMine(e)) };
  }

  const key = played.length ? played[played.length - 1].toKey : plan.startKey;
  // Back at a position already on this line (e.g. Nf3 Nf6 Ng1 Ng8): stop.
  if (played.slice(0, -1).some((e) => e.toKey === key) || (played.length && key === plan.startKey)) {
    return { type: "end", reason: "cycle" };
  }
  if (plan.stopWhenNoDue && plan.isDue && dueBelow(graph, key, plan.isDue) === 0) {
    return { type: "end", reason: "no-due" };
  }
  if (graph.isMyTurn(key)) {
    const pick = pickMyMove(graph, key, plan.isDue);
    return pick ? { type: "mine", ...pick } : { type: "end", reason: "leaf" };
  }
  const reply = pickOpponentReply(graph, key, plan);
  return reply ? { type: "opponent", edge: reply } : { type: "end", reason: "leaf" };
}

/** Probability of meeting a line: product of the opponent's reply shares along it. */
export function lineReach(graph: RepGraph, line: readonly Edge[], weights?: ReplyWeights): number {
  let p = 1;
  for (const e of line) {
    if (graph.isMine(e)) continue;
    p *= replyShares(graph.children(e.fromKey), weights?.(e.fromKey)).get(e.id) ?? 1;
  }
  return p;
}

/** A line to drill: the whole line from the root, where the drill starts asking, and its card. */
export type LineItem = { repIdx: number; line: Edge[]; start: number; cardId: number };

/**
 * Lines through `key` (every line when it is the root) that still have a move of mine
 * after it. `start` is the index of the line's first move from `key`.
 */
export function linesFrom(graph: RepGraph, key: string, repIdx = 0): LineItem[] {
  const out: LineItem[] = [];
  for (const line of graph.lines()) {
    const start = key === graph.rootKey ? 0 : line.findIndex((e) => e.fromKey === key);
    if (start < 0 || !line.slice(start).some((e) => graph.isMine(e))) continue;
    out.push({ repIdx, line, start, cardId: line[line.length - 1].id });
  }
  return out;
}

/** Due lines (most overdue first), then up to `newLimit` lines never drilled, in tree order. */
export function lineQueue(items: readonly LineItem[], due: Record<number, number>, now: number, newLimit: number): LineItem[] {
  const overdue = items
    .filter((i) => due[i.cardId] !== undefined && due[i.cardId] <= now)
    .sort((a, b) => due[a.cardId] - due[b.cardId]);
  const fresh = items.filter((i) => due[i.cardId] === undefined).slice(0, Math.max(0, newLimit));
  return [...overdue, ...fresh];
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** FSRS rating for an answer: any mistake is "again", otherwise "good". */
export function gradeFor(mistakes: number): "again" | "good" {
  return mistakes > 0 ? "again" : "good";
}

/** Cycle time targets: each cycle aims for half the previous one, as in the Woodpecker Method. */
export function cycleTarget(previousMs: number | null): number | null {
  return previousMs === null ? null : Math.round(previousMs / 2);
}
