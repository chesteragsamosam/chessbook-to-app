/**
 * An endgame training game, independent of React: you play one side, the tablebase plays the other
 * perfectly, and each of your moves is checked against it. Positions with more than 7 pieces (or
 * when the tablebase can't be reached) are played by Stockfish and not checked until they are covered.
 * Reports a snapshot for the UI after every change, like the drill session.
 */
import { Chess } from "chess.js";
import { shuffle, type Rng } from "../repertoire/drill";
import type { Color } from "../repertoire/position";
import {
  holdingMoves, inTablebase, moveOutcome, outcomeOf, outcomeRank, rankMoves, topMoves,
  type Outcome, type TbResult,
} from "./tablebase";

/** What you play for: set by the tablebase's verdict on the start position. */
export type Goal = "win" | "draw" | "defend" | "play";

/** A draw counts as held after this many of your moves (or sooner, by the rules). */
export const HOLD_MOVES = 15;

export type AttemptRecord = {
  goal: "win" | "draw";
  success: boolean;
  mistakes: number;
  hints: number;
  /** Your moves */
  moves: number;
  durationMs: number;
};

export type TrainerOptions = {
  fen: string;
  side: Color;
  endAt?: "promotion";
  hold?: number;
  /** Ask the tablebase; rejects when it can't be reached. */
  probe: (fen: string) => Promise<TbResult>;
  /** Stockfish's move in UCI, for positions the tablebase doesn't cover. */
  engineMove: (fen: string) => Promise<string | null>;
  random: Rng;
  now: () => number;
  delay: (ms: number) => Promise<void>;
  record?: (a: AttemptRecord) => Promise<void>;
  /** The reply never comes faster than this, so it can be seen. */
  replyDelayMs?: number;
  /** In drawn positions, how many of the tablebase's drawing moves to compare for the trickiest. */
  lookahead?: number;
};

export type Verdict = "best" | "good" | "mistake" | null;
export type Ply = { uci: string; san: string; mine: boolean; verdict: Verdict };

export type Phase = "loading" | "mine" | "theirs" | "mistake" | "done";

export type EndReason =
  | "checkmate" | "stalemate" | "insufficient" | "repetition" | "fifty-moves"
  | "held" | "promoted" | "converted" | "stopped";

export type TrainerSnapshot = {
  fen: string;
  side: Color;
  phase: Phase;
  goal: Goal | null;
  moves: Ply[];
  lastMove: string | null;
  /** Your result with best play from here, when the tablebase covers the position */
  outcome: Outcome | null;
  mistakes: number;
  hints: number;
  /** Your moves so far */
  myMoves: number;
  hold: number;
  /** You played on after a mistake: the goal can't be reached any more. */
  failed: boolean;
  feedback: { tone: "good" | "bad" | "info"; text: string } | null;
  hint: { from: string; to: string } | null;
  result: { outcome: Outcome; reason: EndReason; success: boolean | null } | null;
  /** Why moves aren't checked right now, if they aren't */
  unchecked: "too-many-pieces" | "offline" | null;
  error: string | null;
};

const invert = (o: Outcome): Outcome => (o === "win" ? "loss" : o === "loss" ? "win" : "draw");
/** Placement, side, castling, en passant and the halfmove clock: what the tablebase's answer depends on. */
const fenKey = (fen: string) => fen.split(" ").slice(0, 5).join(" ");

/** Only the opponent's king is left, and you still have a queen or a rook: a basic mate. */
function isBasicMate(chess: Chess, me: Color): boolean {
  let mine = false;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.color !== me && sq.type !== "k") return false;
      if (sq.color === me && (sq.type === "q" || sq.type === "r")) mine = true;
    }
  }
  return mine;
}

function bareKing(chess: Chess, color: Color): boolean {
  return chess.board().every((row) => row.every((sq) => !sq || sq.color !== color || sq.type === "k"));
}

function mistakeText(san: string, before: Outcome, after: Outcome): string {
  if (before === "win" && after === "draw") return `${san} lets the win slip: it's a draw now.`;
  if (before === "win") return `${san} turns the win into a loss.`;
  return `${san} loses: with best play you're lost now.`;
}

export class EndgameTrainer {
  private readonly opts: TrainerOptions;
  private game: Chess;
  private plies: Ply[] = [];
  private results = new Map<string, TbResult>();
  private phase: Phase = "loading";
  private goal: Goal | null = null;
  private outcome: Outcome | null = null;
  private mistakes = 0;
  private hints = 0;
  private failed = false;
  private offline = false;
  private feedback: TrainerSnapshot["feedback"] = null;
  private hintMove: TrainerSnapshot["hint"] = null;
  private result: TrainerSnapshot["result"] = null;
  private error: string | null = null;
  private startedAt: number | null = null;
  private readonly startBare: boolean;
  private epoch = 0;
  private listeners = new Set<() => void>();
  private snapshot: TrainerSnapshot;

  constructor(opts: TrainerOptions) {
    this.opts = opts;
    this.game = new Chess(opts.fen);
    this.startBare = bareKing(this.game, opts.side === "w" ? "b" : "w");
    this.snapshot = this.makeSnapshot();
  }

  // ---- public API ---------------------------------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): TrainerSnapshot => this.snapshot;

  start(): void {
    void this.begin(this.epoch);
  }

  /** Your move, in UCI. Returns whether the board should keep it. */
  play(uci: string): boolean {
    if (this.phase !== "mine") return false;
    const fen = this.game.fen();
    const legal = this.game.moves({ verbose: true }).find((m) => m.lan === uci);
    if (!legal) return false;
    const tb = this.results.get(fenKey(fen)) ?? null;
    const before = tb ? outcomeOf(tb.category) : null;
    const entry = tb?.moves.find((m) => m.uci === uci);
    const after = entry ? moveOutcome(entry) : null;
    let verdict: Verdict = null;
    if (tb && before && after) {
      verdict = outcomeRank(after) < outcomeRank(before) ? "mistake" : topMoves(tb).some((m) => m.uci === uci) ? "best" : "good";
    }
    this.game.move(legal);
    this.plies.push({ uci, san: legal.san, mine: true, verdict });
    this.hintMove = null;
    this.feedback = null;
    if (after) this.outcome = after;
    if (verdict === "mistake" && before && after) {
      this.mistakes++;
      this.phase = "mistake";
      this.feedback = { tone: "bad", text: mistakeText(legal.san, before, after) };
      this.emit();
      return true;
    }
    void this.afterMine(this.epoch, !!legal.promotion);
    return true;
  }

  /** After a mistake: take the move back and try again. */
  takeBack(): void {
    if (this.phase !== "mistake") return;
    this.game.undo();
    this.plies.pop();
    const tb = this.results.get(fenKey(this.game.fen()));
    this.outcome = tb ? outcomeOf(tb.category) : this.outcome;
    this.feedback = null;
    this.phase = "mine";
    this.emit();
  }

  /** After a mistake: keep the move and play on. The goal is out of reach now. */
  playOn(): void {
    if (this.phase !== "mistake") return;
    this.failed = true;
    this.feedback = null;
    const last = this.plies[this.plies.length - 1];
    void this.afterMine(this.epoch, last?.uci.length === 5);
  }

  /** Show the tablebase's best move (counted once per position). */
  hint(): void {
    if (this.phase !== "mine") return;
    const tb = this.results.get(fenKey(this.game.fen()));
    const best = tb ? rankMoves(tb)[0] : undefined;
    if (!best) return;
    if (!this.hintMove) this.hints++;
    this.hintMove = { from: best.uci.slice(0, 2), to: best.uci.slice(2, 4) };
    this.emit();
  }

  /** Ask again for a reply that didn't come back. */
  retry(): void {
    if (this.phase !== "theirs" || !this.error) return;
    this.error = null;
    void this.reply(this.epoch);
  }

  /** End the game now; it counts as not reaching the goal. */
  stop(): void {
    if (this.phase === "done") return;
    this.epoch++;
    this.finish(this.outcome ?? "draw", "stopped");
  }

  restart(): void {
    this.epoch++;
    this.game = new Chess(this.opts.fen);
    this.plies = [];
    this.phase = "loading";
    this.goal = null;
    this.outcome = null;
    this.mistakes = 0;
    this.hints = 0;
    this.failed = false;
    this.feedback = null;
    this.hintMove = null;
    this.result = null;
    this.error = null;
    this.startedAt = null;
    this.start();
  }

  /** Ignore whatever is still on its way (a reply, a lookup). Subscribers stay: React may start it again. */
  dispose(): void {
    this.epoch++;
  }

  // ---- the game -------------------------------------------------------------

  private get myTurn(): boolean {
    return this.game.turn() === this.opts.side;
  }

  private async begin(epoch: number): Promise<void> {
    this.emit();
    const tb = await this.lookup();
    if (epoch !== this.epoch) return;
    const o = tb ? outcomeOf(tb.category) : null;
    if (o) {
      const mine = this.myTurn ? o : invert(o);
      this.outcome = mine;
      this.goal = mine === "win" ? "win" : mine === "draw" ? "draw" : "defend";
    } else this.goal = "play";
    if (this.checkEnd()) return;
    if (this.myTurn) this.yourMove();
    else await this.reply(epoch);
  }

  private yourMove(): void {
    this.phase = "mine";
    this.startedAt ??= this.opts.now();
    this.emit();
  }

  /** Look up the current position (when covered), remembering whether the tablebase answered. */
  private async lookup(): Promise<TbResult | null> {
    const fen = this.game.fen();
    const r = await this.probe(fen);
    if (inTablebase(fen)) this.offline = !r;
    if (r) {
      const o = outcomeOf(r.category);
      if (o) this.outcome = this.myTurn ? o : invert(o);
    }
    return r;
  }

  private async probe(fen: string): Promise<TbResult | null> {
    const key = fenKey(fen);
    const known = this.results.get(key);
    if (known) return known;
    if (!inTablebase(fen)) return null;
    try {
      const r = await this.opts.probe(fen);
      this.results.set(key, r);
      return r;
    } catch {
      return null;
    }
  }

  private async afterMine(epoch: number, promoted: boolean): Promise<void> {
    if (this.checkEnd()) return;
    const mine = this.plies.filter((p) => p.mine).length;
    const judged = this.plies[this.plies.length - 1]?.verdict !== null;
    if (!this.failed && judged) {
      if (this.goal === "draw" && this.outcome !== "loss" && mine >= (this.opts.hold ?? HOLD_MOVES)) return this.finish("draw", "held");
      if (this.goal === "win" && this.outcome === "win") {
        if (promoted && this.opts.endAt === "promotion") return this.finish("win", "promoted");
        if (!this.startBare && isBasicMate(this.game, this.opts.side)) return this.finish("win", "converted");
      }
    }
    this.phase = "theirs";
    this.emit();
    await this.lookup();
    if (epoch !== this.epoch) return;
    await this.reply(epoch);
  }

  /** The other side's move: the tablebase's when it covers the position, else Stockfish's. */
  private async reply(epoch: number): Promise<void> {
    this.phase = "theirs";
    this.emit();
    const started = this.opts.now();
    const fen = this.game.fen();
    const tb = this.results.get(fenKey(fen));
    let uci: string | null = null;
    try {
      uci = tb?.moves.length ? await this.pickReply(tb) : await this.opts.engineMove(fen);
    } catch {
      uci = null;
    }
    if (epoch !== this.epoch) return;
    const legal = uci ? this.game.moves({ verbose: true }).find((m) => m.lan === uci) : undefined;
    if (!legal) {
      this.error = "No reply came back.";
      this.emit();
      return;
    }
    const wait = (this.opts.replyDelayMs ?? 400) - (this.opts.now() - started);
    if (wait > 0) await this.opts.delay(wait);
    if (epoch !== this.epoch) return;
    this.game.move(legal);
    this.plies.push({ uci: legal.lan, san: legal.san, mine: false, verdict: null });
    if (this.checkEnd()) return;
    await this.lookup();
    if (epoch !== this.epoch) return;
    this.yourMove();
  }

  /**
   * The tablebase's choice: the fastest win, the slowest loss, or, in a draw, the drawing move that
   * leaves you the fewest moves that hold (of a few tried), so a draw has to be earned.
   */
  private async pickReply(tb: TbResult): Promise<string | null> {
    const top = topMoves(tb);
    if (!top.length) return null;
    const rng = this.opts.random;
    const pick = () => top[Math.floor(rng() * top.length)].uci;
    const lookahead = this.opts.lookahead ?? 4;
    if (moveOutcome(top[0]) !== "draw" || top.length === 1 || lookahead < 2) return pick();
    const fen = this.game.fen();
    const tries = shuffle(top, rng).slice(0, lookahead);
    const scored = await Promise.all(
      tries.map(async (m) => {
        const after = new Chess(fen);
        after.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
        const r = await this.probe(after.fen());
        const share = r?.moves.length ? holdingMoves(r, "draw").length / r.moves.length : 1;
        return { uci: m.uci, share };
      }),
    );
    return scored.reduce((a, b) => (b.share < a.share ? b : a)).uci;
  }

  private checkEnd(): boolean {
    const g = this.game;
    if (g.isCheckmate()) {
      this.finish(g.turn() === this.opts.side ? "loss" : "win", "checkmate");
      return true;
    }
    const reason: EndReason | null = g.isStalemate()
      ? "stalemate"
      : g.isInsufficientMaterial()
        ? "insufficient"
        : g.isThreefoldRepetition()
          ? "repetition"
          : g.isDrawByFiftyMoves()
            ? "fifty-moves"
            : null;
    if (!reason) return false;
    this.finish("draw", reason);
    return true;
  }

  private finish(outcome: Outcome, reason: EndReason): void {
    const goal = this.goal;
    const success =
      goal === "win"
        ? !this.failed && reason !== "stopped" && outcome === "win"
        : goal === "draw"
          ? !this.failed && reason !== "stopped" && outcome !== "loss"
          : null;
    this.result = { outcome, reason, success };
    this.phase = "done";
    this.hintMove = null;
    this.emit();
    if (success !== null && (goal === "win" || goal === "draw") && this.opts.record) {
      const end = this.opts.now();
      this.opts
        .record({
          goal,
          success,
          mistakes: this.mistakes,
          hints: this.hints,
          moves: this.plies.filter((p) => p.mine).length,
          durationMs: Math.max(0, end - (this.startedAt ?? end)),
        })
        .catch((e: unknown) => {
          this.error = `Couldn't save the result: ${e instanceof Error ? e.message : String(e)}`;
          this.emit();
        });
    }
  }

  // ---- snapshot -------------------------------------------------------------

  private emit(): void {
    this.snapshot = this.makeSnapshot();
    for (const fn of this.listeners) fn();
  }

  private makeSnapshot(): TrainerSnapshot {
    const fen = this.game.fen();
    const covered = this.results.has(fenKey(fen));
    const last = this.plies[this.plies.length - 1];
    return {
      fen,
      side: this.opts.side,
      phase: this.phase,
      goal: this.goal,
      moves: [...this.plies],
      lastMove: last?.uci ?? null,
      outcome: this.outcome,
      mistakes: this.mistakes,
      hints: this.hints,
      myMoves: this.plies.filter((p) => p.mine).length,
      hold: this.opts.hold ?? HOLD_MOVES,
      failed: this.failed,
      feedback: this.feedback,
      hint: this.hintMove,
      result: this.result,
      unchecked: covered || this.phase === "loading" ? null : !inTablebase(fen) ? "too-many-pieces" : this.offline ? "offline" : null,
      error: this.error,
    };
  }
}
