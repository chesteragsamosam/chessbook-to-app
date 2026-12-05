"use client";

import { Chess } from "chess.js";
import { useEffect, useState } from "react";

import type { Wdl } from "@/lib/repertoire/score";

export { formatScore } from "@/lib/repertoire/score";
export type { Wdl };

/** One principal variation. Scores are from the side to move's point of view (UCI convention). */
export type EngineLine = { multipv: number; depth: number; cp: number | null; mate: number | null; wdl: Wdl | null; pv: string[] };

export type AnalyzeOptions = {
  depth?: number;
  multiPv?: number;
  /** Only consider these UCI moves (UCI `searchmoves`). */
  searchMoves?: string[];
  onInfo?: (lines: EngineLine[]) => void;
};

type Job = {
  fen: string;
  depth: number;
  multiPv: number;
  searchMoves: string[];
  onInfo?: (lines: EngineLine[]) => void;
  resolve: (lines: EngineLine[]) => void;
  lines: Map<number, EngineLine>;
};

const ENGINE_URL = "/engine/stockfish-19-lite-single.js";

/**
 * Stockfish in a web worker, one search at a time. A new request stops the running search;
 * the stopped search resolves with what it had found so far.
 */
class Engine {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private current: Job | null = null;
  private pending: Job | null = null;

  private init(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = new Promise<void>((resolve, reject) => {
      const w = new Worker(ENGINE_URL);
      this.worker = w;
      w.onerror = (e) => {
        this.ready = null;
        reject(new Error(`Engine failed to load: ${e.message || ENGINE_URL}`));
      };
      w.onmessage = (ev: MessageEvent) => {
        const line = String(ev.data);
        if (line === "uciok") {
          // Win/draw/loss chances alongside each score; builds without the option ignore it.
          w.postMessage("setoption name UCI_ShowWDL value true");
          w.postMessage("isready");
        }
        else if (line === "readyok") resolve();
        else this.onLine(line);
      };
      w.postMessage("uci");
    });
    return this.ready;
  }

  private onLine(line: string) {
    const job = this.current;
    if (!job) return;
    if (line.startsWith("info ") && line.includes(" pv ") && line.includes(" score ")) {
      if (line.includes(" lowerbound") || line.includes(" upperbound")) return;
      const t = line.split(" ");
      const num = (name: string) => {
        const i = t.indexOf(name);
        return i >= 0 ? Number(t[i + 1]) : null;
      };
      const si = t.indexOf("score");
      const kind = t[si + 1];
      const value = Number(t[si + 2]);
      const wi = t.indexOf("wdl");
      const wdl: Wdl | null = wi >= 0 ? [Number(t[wi + 1]), Number(t[wi + 2]), Number(t[wi + 3])] : null;
      const parsed: EngineLine = {
        multipv: num("multipv") ?? 1,
        depth: num("depth") ?? 0,
        cp: kind === "cp" ? value : null,
        mate: kind === "mate" ? value : null,
        wdl: wdl && wdl.every(Number.isFinite) ? wdl : null,
        pv: t.slice(t.indexOf("pv") + 1),
      };
      job.lines.set(parsed.multipv, parsed);
      job.onInfo?.(sorted(job.lines));
    } else if (line.startsWith("bestmove")) {
      this.current = null;
      job.resolve(sorted(job.lines));
      const next = this.pending;
      this.pending = null;
      if (next) this.start(next);
    }
  }

  private start(job: Job) {
    this.current = job;
    const w = this.worker!;
    w.postMessage(`setoption name MultiPV value ${job.multiPv}`);
    w.postMessage(`position fen ${job.fen}`);
    w.postMessage(`go depth ${job.depth}${job.searchMoves.length ? ` searchmoves ${job.searchMoves.join(" ")}` : ""}`);
  }

  async analyze(fen: string, opts: AnalyzeOptions = {}): Promise<EngineLine[]> {
    await this.init();
    return new Promise<EngineLine[]>((resolve) => {
      const job: Job = {
        fen,
        depth: opts.depth ?? 18,
        multiPv: opts.multiPv ?? 3,
        searchMoves: opts.searchMoves ?? [],
        onInfo: opts.onInfo,
        resolve,
        lines: new Map(),
      };
      if (!this.current) return this.start(job);
      // Replace any queued request and stop the running one; bestmove starts the next.
      this.pending?.resolve(sorted(this.pending.lines));
      this.pending = job;
      this.worker!.postMessage("stop");
    });
  }

  stop() {
    if (this.pending) {
      this.pending.resolve([]);
      this.pending = null;
    }
    if (this.current) this.worker?.postMessage("stop");
  }
}

function sorted(lines: Map<number, EngineLine>): EngineLine[] {
  return [...lines.values()].sort((a, b) => a.multipv - b.multipv);
}

/**
 * Each slot is its own worker, so searches in one slot never cancel another's.
 * "main" serves the engine panel and the gap finder; "recommend" the recommendations card.
 */
export type EngineSlot = "main" | "recommend";

const engines = new Map<EngineSlot, Engine>();
export function getEngine(slot: EngineSlot = "main"): Engine {
  let e = engines.get(slot);
  if (!e) engines.set(slot, (e = new Engine()));
  return e;
}

/** Stockfish's move in a position (UCI), or null when it has none. Used to play the other side. */
export async function bestMove(fen: string, depth = 14): Promise<string | null> {
  const lines = await getEngine("main").analyze(fen, { depth, multiPv: 1 });
  return lines[0]?.pv[0] ?? null;
}

/** Turn a UCI principal variation into SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: string[], max = 10): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv.slice(0, max)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

/** Live analysis of a position while `enabled`; restarts when the position changes. */
export function useEngineAnalysis(fen: string, enabled: boolean, opts: { depth?: number; multiPv?: number } = {}) {
  const [result, setResult] = useState<{ fen: string; lines: EngineLine[]; done: boolean; error?: string }>({ fen: "", lines: [], done: false });
  const { depth = 20, multiPv = 3 } = opts;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getEngine()
      .analyze(fen, { depth, multiPv, onInfo: (lines) => live && setResult({ fen, lines, done: false }) })
      .then((lines) => live && setResult({ fen, lines, done: true }))
      .catch((e: unknown) => live && setResult({ fen, lines: [], done: true, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [fen, enabled, depth, multiPv]);
  // Results for another position (or from before the engine was switched on) are stale.
  return enabled && result.fen === fen ? result : { fen, lines: [] as EngineLine[], done: false, error: undefined };
}
