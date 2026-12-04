/**
 * A drill session, independent of React: picks lines, plays the opponent's moves,
 * checks mine, grades cards and reports a snapshot for the UI after every change.
 */
import {
  dueBelow, gradeFor, lineQueue, linesFrom, mulberry32, nextStep, shuffle,
  type LineItem, type ReplyWeights, type Rng, type WalkPlan,
} from "./drill";
import { RepGraph, type Edge } from "./graph";
import { keyToFen, positionKey, type Color } from "./position";

export type DrillMode = "fsrs-move" | "fsrs-line" | "cycles" | "free";

export type SessionRep = { rep: { id: number; name: string; color: Color; rootFen: string }; edges: Edge[] };

export type AnswerRecord = {
  repertoireId: number;
  moveId: number;
  kind: "move" | "line";
  grade: "again" | "good";
  mistakes: number;
  durationMs: number | null;
};

export type CycleResult = { lines: number; mistakes: number; durationMs: number };
export type CycleSummary = CycleResult & { cycle: number; targetMs: number | null; completedAt: number };

export type SessionOptions = {
  mode: DrillMode;
  reps: SessionRep[];
  due: { move: Record<number, number>; line: Record<number, number> };
  /** Explorer game counts per reply, by position key */
  weights: Record<string, Record<string, number>>;
  /** Start from this position (one repertoire only) */
  from?: string;
  /** Moves (or lines) never drilled that may be introduced this session */
  newLimit: number;
  /** Cycles: play the lines in random order */
  shuffle: boolean;
  seed: number;
  now: () => number;
  /** Store a graded answer; resolves with the card's next due time (ms) */
  record: (a: AnswerRecord) => Promise<number>;
  /** Store a finished cycle; resolves with the cycle history */
  saveCycle?: (r: CycleResult) => Promise<CycleSummary[]>;
  schedule: (fn: () => void, ms: number) => unknown;
  cancel: (handle: unknown) => void;
  opponentDelayMs?: number;
};

export type Feedback = { kind: "correct" | "wrong" | "sibling" | "revealed"; text: string };

export type SessionSnapshot = {
  mode: DrillMode;
  rep: SessionRep["rep"] | null;
  fen: string;
  /** Moves on the board so far; `auto` ones were played to reach the starting position */
  moves: { san: string; mine: boolean; auto: boolean; comment: string | null }[];
  lastMove: string | null;
  /** Waiting for my move */
  awaiting: boolean;
  /** The expected move, once revealed */
  reveal: { from: string; to: string; san: string } | null;
  tries: number;
  feedback: Feedback | null;
  runEnded: { reason: "leaf" | "no-due" | "line-done" | "cycle"; mistakes: number } | null;
  finished: string | null;
  progress: { done: number; total: number | null; due: number; fresh: number };
  stats: { asked: number; firstTry: number; mistakes: number; lines: number };
  cycle: { startedAt: number | null; result: CycleResult | null; history: CycleSummary[] | null };
  error: string | null;
};

/** Other questions asked between a failure and asking it again (unless nothing else is left). */
export const RETRY_GAP = 3;
/** Stop when this many lines in a row reach no due move (e.g. due moves only reachable through a cycle). */
const MAX_EMPTY_RUNS = 3;

type Ask = { target: Edge; accept: Edge[]; tries: number; revealed: boolean; graded: boolean; startedAt: number };

type Run = {
  repIdx: number;
  plan: WalkPlan;
  /** Adaptive walks: moves to the starting position, played before the walk */
  prefix: Edge[];
  /** Moves played in the walk (fixed walks: including the automatic start) */
  played: Edge[];
  auto: number;
  item: LineItem | null;
  mistakes: number;
  gradedAsks: number;
  startedAt: number;
  ask: Ask | null;
  ended: SessionSnapshot["runEnded"];
};

type Ctx = { rep: SessionRep["rep"]; graph: RepGraph; startKey: string; prefix: Edge[] };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class DrillSession {
  private readonly opts: SessionOptions;
  private readonly ctx: Ctx[];
  private readonly weights: ReplyWeights;
  private readonly rng: Rng;
  private readonly due: { move: Record<number, number>; line: Record<number, number> };
  /** Failed this session: id → number of questions asked when it failed */
  private readonly retry = new Map<number, number>();
  private readonly introduced = new Set<number>();
  private relaxed = false;
  private queue: LineItem[] = [];
  private queueTotal = 0;
  private done = 0;
  private run: Run | null = null;
  private lastRep = -1;
  private emptyRuns = 0;
  private timer: unknown = null;
  private disposed = false;
  private readonly listeners = new Set<() => void>();
  private snapshot: SessionSnapshot;
  private readonly stats = { asked: 0, firstTry: 0, mistakes: 0, lines: 0 };
  private feedback: Feedback | null = null;
  private finished: string | null = null;
  private error: string | null = null;
  private cycleStartedAt: number | null = null;
  private cycleMistakes = 0;
  private cycleResult: CycleResult | null = null;
  private cycleHistory: CycleSummary[] | null = null;

  constructor(opts: SessionOptions) {
    this.opts = opts;
    this.rng = mulberry32(opts.seed);
    this.due = { move: { ...opts.due.move }, line: { ...opts.due.line } };
    this.weights = (key) => {
      const w = opts.weights[key];
      return w ? new Map(Object.entries(w)) : undefined;
    };
    this.ctx = opts.reps.map(({ rep, edges }) => {
      const rootKey = positionKey(rep.rootFen);
      const graph = new RepGraph(edges, rootKey, rep.color);
      const prefix = opts.from && opts.reps.length === 1 ? graph.pathTo(opts.from) : null;
      return { rep, graph, startKey: prefix ? opts.from! : rootKey, prefix: prefix ?? [] };
    });
    if (opts.mode === "fsrs-line" || opts.mode === "cycles") {
      const items = this.ctx.flatMap((c, i) => linesFrom(c.graph, c.startKey, i));
      this.queue =
        opts.mode === "fsrs-line"
          ? lineQueue(items, this.due.line, opts.now(), opts.newLimit)
          : opts.shuffle ? shuffle(items, this.rng) : items;
      this.queueTotal = this.queue.length;
    }
    this.snapshot = this.makeSnapshot();
  }

  // ---- public API ---------------------------------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  start(): void {
    if (!this.run && !this.finished) this.startRun();
  }

  /** My move, in UCI. Returns whether the board should keep it. */
  play(uci: string): boolean {
    const run = this.run;
    const ask = run?.ask;
    if (!run || !ask || this.finished) return false;
    if (uci === ask.target.uci) {
      this.answer(run, ask, ask.target);
      return true;
    }
    const sibling = ask.accept.find((e) => e.uci === uci);
    if (sibling) {
      if (this.opts.mode === "free") {
        this.answer(run, ask, sibling);
        return true;
      }
      this.feedback = { kind: "sibling", text: `${sibling.san} is in your repertoire too, but this drill wants your other move here.` };
      this.emit();
      return false;
    }
    ask.tries++;
    if (ask.tries >= 2) ask.revealed = true;
    this.feedback = ask.revealed
      ? { kind: "wrong", text: `Not that. The move is ${ask.target.san}.` }
      : { kind: "wrong", text: "Not that one. Try again." };
    this.emit();
    return false;
  }

  /** Show the expected move (counts as a mistake). */
  reveal(): void {
    const ask = this.run?.ask;
    if (!ask || ask.revealed) return;
    ask.revealed = true;
    if (ask.tries === 0) ask.tries = 1;
    this.feedback = { kind: "revealed", text: `The move is ${ask.target.san}.` };
    this.emit();
  }

  /** Go on after a line has ended. */
  next(): void {
    if (!this.run?.ended || this.finished) return;
    this.clearTimer();
    this.startRun();
  }

  /** Drop the current line without grading it. */
  skip(): void {
    if (this.finished || !this.run) return;
    this.clearTimer();
    if (this.opts.mode === "fsrs-line" && !this.run.ended) this.done++;
    this.startRun();
  }

  stop(): void {
    if (this.finished) return;
    this.finish("Session stopped.");
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.listeners.clear();
  }

  // ---- runs ---------------------------------------------------------------

  /** Due for review: failed earlier (after a gap), overdue, or new while the new-move budget lasts. */
  private isDue = (e: Edge): boolean => {
    const failedAt = this.retry.get(e.id);
    if (failedAt !== undefined) return this.relaxed || this.stats.asked - failedAt >= RETRY_GAP;
    const d = this.due.move[e.id];
    if (d === undefined) return this.introduced.has(e.id) || this.introduced.size < this.opts.newLimit;
    return d <= this.opts.now();
  };

  private pickRepWithDue(): number {
    const n = this.ctx.length;
    for (const relaxed of [false, true]) {
      this.relaxed = relaxed;
      for (let k = 1; k <= n; k++) {
        const i = (((this.lastRep + k) % n) + n) % n;
        if (dueBelow(this.ctx[i].graph, this.ctx[i].startKey, this.isDue) > 0) return i;
      }
    }
    this.relaxed = false;
    return -1;
  }

  private startRun(): void {
    this.feedback = null;
    const { mode } = this.opts;
    const now = this.opts.now();
    let run: Run;
    if (mode === "fsrs-move" || mode === "free") {
      let i: number;
      if (mode === "fsrs-move") {
        i = this.pickRepWithDue();
        if (i < 0) return this.finish(this.stats.asked ? "All done: nothing else is due." : "Nothing is due right now.");
      } else {
        const playable = this.ctx.map((_, k) => k).filter((k) => this.ctx[k].graph.children(this.ctx[k].startKey).length > 0);
        if (!playable.length) return this.finish("There are no moves to practise here yet.");
        i = playable[Math.floor(this.rng() * playable.length)];
      }
      const c = this.ctx[i];
      const plan: WalkPlan =
        mode === "fsrs-move"
          ? { kind: "adaptive", startKey: c.startKey, isDue: this.isDue, stopWhenNoDue: true, weights: this.weights, rng: this.rng }
          : { kind: "adaptive", startKey: c.startKey, stopWhenNoDue: false, weights: this.weights, rng: this.rng };
      run = { repIdx: i, plan, prefix: c.prefix, played: [], auto: c.prefix.length, item: null, mistakes: 0, gradedAsks: 0, startedAt: now, ask: null, ended: null };
    } else {
      const item = this.queue.shift();
      if (!item) {
        if (mode === "cycles" && this.done > 0) return this.completeCycle();
        return this.finish(this.done ? "All lines done." : "No lines to drill here.");
      }
      run = {
        repIdx: item.repIdx, plan: { kind: "fixed", path: item.line }, prefix: [], played: item.line.slice(0, item.start),
        auto: item.start, item, mistakes: 0, gradedAsks: 0, startedAt: now, ask: null, ended: null,
      };
      if (mode === "cycles" && this.cycleStartedAt === null) this.cycleStartedAt = now;
    }
    this.lastRep = run.repIdx;
    this.run = run;
    this.advance(run);
  }

  private advance(run: Run): void {
    if (this.run !== run || this.finished) return;
    const c = this.ctx[run.repIdx];
    const step = nextStep(c.graph, run.plan, run.played);
    if (step.type === "end") return this.endRun(run, step.reason);
    if (step.type === "opponent") {
      this.emit();
      this.later(() => {
        run.played.push(step.edge);
        this.advance(run);
      }, this.opts.opponentDelayMs ?? 350);
      return;
    }
    const graded = this.opts.mode === "fsrs-move" && this.isDue(step.target);
    if (graded && this.due.move[step.target.id] === undefined) this.introduced.add(step.target.id);
    run.ask = { target: step.target, accept: step.accept, tries: 0, revealed: false, graded, startedAt: this.opts.now() };
    this.emit();
  }

  private answer(run: Run, ask: Ask, edge: Edge): void {
    run.ask = null;
    run.played.push(edge);
    run.mistakes += ask.tries;
    this.stats.asked++;
    this.stats.mistakes += ask.tries;
    if (ask.tries === 0) this.stats.firstTry++;
    this.feedback = ask.tries === 0 ? { kind: "correct", text: "Correct." } : null;
    // Moves are graded when due, and whenever they were missed (a miss shows it is forgotten).
    if (this.opts.mode === "fsrs-move" && edge === ask.target && (ask.graded || ask.tries > 0)) {
      if (ask.graded) run.gradedAsks++;
      this.gradeMove(run, edge, ask);
    }
    this.advance(run);
  }

  private gradeMove(run: Run, edge: Edge, ask: Ask): void {
    const grade = gradeFor(ask.tries);
    const now = this.opts.now();
    if (grade === "again") this.retry.set(edge.id, this.stats.asked);
    else this.retry.delete(edge.id);
    // Provisional until the server answers, so the card isn't asked again meanwhile.
    this.due.move[edge.id] = grade === "again" ? now + 60_000 : now + 86_400_000;
    this.opts
      .record({ repertoireId: this.ctx[run.repIdx].rep.id, moveId: edge.id, kind: "move", grade, mistakes: ask.tries, durationMs: now - ask.startedAt })
      .then((dueAt) => {
        this.due.move[edge.id] = dueAt;
        this.emit();
      })
      .catch((e) => this.fail(e));
  }

  private endRun(run: Run, reason: NonNullable<SessionSnapshot["runEnded"]>["reason"]): void {
    const { mode } = this.opts;
    this.stats.lines++;
    if (mode === "fsrs-line" && run.item) {
      const item = run.item;
      const grade = gradeFor(run.mistakes);
      this.done++;
      if (grade === "again") {
        this.queue.push(item);
        this.queueTotal++;
      }
      const now = this.opts.now();
      this.due.line[item.cardId] = grade === "again" ? now + 60_000 : now + 86_400_000;
      this.opts
        .record({ repertoireId: this.ctx[run.repIdx].rep.id, moveId: item.cardId, kind: "line", grade, mistakes: run.mistakes, durationMs: now - run.startedAt })
        .then((dueAt) => {
          this.due.line[item.cardId] = dueAt;
          this.emit();
        })
        .catch((e) => this.fail(e));
    }
    if (mode === "cycles") {
      this.done++;
      this.cycleMistakes += run.mistakes;
    }
    if (mode === "fsrs-move") {
      this.emptyRuns = run.gradedAsks === 0 ? this.emptyRuns + 1 : 0;
      if (this.emptyRuns >= MAX_EMPTY_RUNS) {
        return this.finish("Stopped: the remaining due moves can't be reached from this start position.");
      }
    }
    run.ended = { reason, mistakes: run.mistakes };
    this.emit();
    // Clean lines move on by themselves; after a mistake, wait so the line can be looked at.
    if (run.mistakes === 0) this.later(() => this.next(), 900);
  }

  private completeCycle(): void {
    const now = this.opts.now();
    const result: CycleResult = { lines: this.done, mistakes: this.cycleMistakes, durationMs: now - (this.cycleStartedAt ?? now) };
    this.cycleResult = result;
    this.finish("Cycle complete.");
    this.opts
      .saveCycle?.(result)
      .then((history) => {
        this.cycleHistory = history;
        this.emit();
      })
      .catch((e) => this.fail(e));
  }

  private finish(reason: string): void {
    this.clearTimer();
    this.finished = reason;
    if (this.run) this.run.ask = null;
    this.emit();
  }

  private fail(e: unknown): void {
    this.error = message(e);
    this.emit();
  }

  private later(fn: () => void, ms: number): void {
    this.clearTimer();
    this.timer = this.opts.schedule(() => {
      this.timer = null;
      if (!this.disposed) fn();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) this.opts.cancel(this.timer);
    this.timer = null;
  }

  // ---- snapshot -----------------------------------------------------------

  private emit(): void {
    this.snapshot = this.makeSnapshot();
    for (const fn of this.listeners) fn();
  }

  private counts(): { due: number; fresh: number } {
    let due = 0;
    let fresh = 0;
    const now = this.opts.now();
    for (const c of this.ctx) {
      const keys = c.graph.reachableKeys(c.startKey);
      for (const e of c.graph.edges()) {
        if (!keys.has(e.fromKey) || !c.graph.isMine(e)) continue;
        const d = this.due.move[e.id];
        if (this.retry.has(e.id) || (d !== undefined && d <= now)) due++;
        else if (d === undefined && !this.introduced.has(e.id)) fresh++;
      }
    }
    return { due, fresh: Math.min(fresh, Math.max(0, this.opts.newLimit - this.introduced.size)) };
  }

  private makeSnapshot(): SessionSnapshot {
    const run = this.run;
    const c = run ? this.ctx[run.repIdx] : this.ctx[0];
    const all = run ? (run.plan.kind === "adaptive" ? [...run.prefix, ...run.played] : run.played) : [];
    const last = all[all.length - 1];
    const ask = run?.ask ?? null;
    const lineMode = this.opts.mode === "fsrs-line" || this.opts.mode === "cycles";
    const counts = this.opts.mode === "fsrs-move" ? this.counts() : { due: 0, fresh: 0 };
    return {
      mode: this.opts.mode,
      rep: c?.rep ?? null,
      fen: last ? keyToFen(last.toKey) : c ? (c.prefix.length ? keyToFen(c.startKey) : c.rep.rootFen) : "",
      moves: all.map((e, i) => ({ san: e.san, mine: c.graph.isMine(e), auto: i < (run?.auto ?? 0), comment: e.comment })),
      lastMove: last?.uci ?? null,
      awaiting: !!ask && !this.finished,
      reveal: ask?.revealed ? { from: ask.target.uci.slice(0, 2), to: ask.target.uci.slice(2, 4), san: ask.target.san } : null,
      tries: ask?.tries ?? 0,
      feedback: this.feedback,
      runEnded: run?.ended ?? null,
      finished: this.finished,
      progress: { done: this.done, total: lineMode ? this.queueTotal : null, ...counts },
      stats: { ...this.stats },
      cycle: { startedAt: this.cycleStartedAt, result: this.cycleResult, history: this.cycleHistory },
      error: this.error,
    };
  }
}
