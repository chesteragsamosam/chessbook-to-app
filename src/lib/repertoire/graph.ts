import { sideToMove, type Color } from "./position";

/** One repertoire move, as stored in `rep_moves`. */
export type Edge = {
  id: number;
  fromKey: string;
  toKey: string;
  uci: string;
  san: string;
  comment: string | null;
  nags: number[] | null;
  sort: number;
};

const NONE: readonly Edge[] = Object.freeze([]);

/**
 * A repertoire as a graph of positions. Transpositions make it a DAG, and a few
 * move orders even return to an earlier position, so every walk guards against cycles.
 */
export class RepGraph {
  readonly rootKey: string;
  readonly color: Color;
  private readonly byFrom = new Map<string, Edge[]>();
  private readonly byId = new Map<number, Edge>();

  constructor(edges: readonly Edge[], rootKey: string, color: Color) {
    this.rootKey = rootKey;
    this.color = color;
    for (const e of edges) {
      this.byId.set(e.id, e);
      const list = this.byFrom.get(e.fromKey);
      if (list) list.push(e);
      else this.byFrom.set(e.fromKey, [e]);
    }
    for (const list of this.byFrom.values()) list.sort((a, b) => a.sort - b.sort || a.id - b.id);
  }

  get size(): number {
    return this.byId.size;
  }

  edges(): Edge[] {
    return [...this.byId.values()];
  }

  edge(id: number): Edge | undefined {
    return this.byId.get(id);
  }

  /** Moves from a position, main line first. */
  children(key: string): readonly Edge[] {
    return this.byFrom.get(key) ?? NONE;
  }

  isMyTurn(key: string): boolean {
    return sideToMove(key) === this.color;
  }

  /** A move I play (as opposed to one the opponent plays against me). */
  isMine(edge: Edge): boolean {
    return this.isMyTurn(edge.fromKey);
  }

  /** Keys reachable from `from`, optionally pretending one edge doesn't exist. */
  reachableKeys(from = this.rootKey, withoutEdge?: number): Set<string> {
    const seen = new Set([from]);
    const queue = [from];
    while (queue.length) {
      const key = queue.shift()!;
      for (const e of this.children(key)) {
        if (e.id === withoutEdge || seen.has(e.toKey)) continue;
        seen.add(e.toKey);
        queue.push(e.toKey);
      }
    }
    return seen;
  }

  /** Ids of the edge and of every edge that can no longer be reached once it is deleted. */
  deletionSet(edgeId: number): number[] {
    if (!this.byId.has(edgeId)) return [];
    const reach = this.reachableKeys(this.rootKey, edgeId);
    return this.edges()
      .filter((e) => e.id === edgeId || !reach.has(e.fromKey))
      .map((e) => e.id);
  }

  /** Shortest path from the root to a key, preferring main lines among equal lengths. */
  pathTo(key: string): Edge[] | null {
    if (key === this.rootKey) return [];
    const parent = new Map<string, Edge>();
    const queue = [this.rootKey];
    const seen = new Set(queue);
    while (queue.length) {
      const k = queue.shift()!;
      for (const e of this.children(k)) {
        if (seen.has(e.toKey)) continue;
        seen.add(e.toKey);
        parent.set(e.toKey, e);
        if (e.toKey === key) {
          const path: Edge[] = [];
          for (let cur: Edge | undefined = e; cur; cur = parent.get(cur.fromKey)) {
            path.unshift(cur);
            if (cur.fromKey === this.rootKey) break;
          }
          return path;
        }
        queue.push(e.toKey);
      }
    }
    return null;
  }

  /**
   * Root-to-end lines, one per final move, in main-line-first order. A line ends where the
   * repertoire stops or where a move returns to a position already on the line.
   * A position's continuations are explored once, so transpositions don't multiply the work.
   */
  lines(): Edge[][] {
    const out: Edge[][] = [];
    const recorded = new Set<number>();
    const explored = new Set<string>();
    const onPath = new Set<string>([this.rootKey]);
    const path: Edge[] = [];

    const record = () => {
      const last = path[path.length - 1];
      if (last && !recorded.has(last.id)) {
        recorded.add(last.id);
        out.push([...path]);
      }
    };
    const visit = (key: string) => {
      const kids = this.children(key);
      if (kids.length === 0) return record();
      if (explored.has(key)) return;
      explored.add(key);
      for (const e of kids) {
        path.push(e);
        if (onPath.has(e.toKey)) record();
        else {
          onPath.add(e.toKey);
          visit(e.toKey);
          onPath.delete(e.toKey);
        }
        path.pop();
      }
    };
    visit(this.rootKey);
    return out;
  }

  /** Number of distinct edges reachable from `key` (its own moves included) that satisfy `pred`. */
  countReachable(key: string, pred: (e: Edge) => boolean): number {
    let n = 0;
    const seen = new Set([key]);
    const queue = [key];
    while (queue.length) {
      const k = queue.shift()!;
      for (const e of this.children(k)) {
        if (pred(e)) n++;
        if (!seen.has(e.toKey)) {
          seen.add(e.toKey);
          queue.push(e.toKey);
        }
      }
    }
    return n;
  }
}
