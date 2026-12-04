"use client";

import { formatScore, pvToSan, useEngineAnalysis } from "./engine";
import { sideToMove } from "@/lib/repertoire/position";

type Props = {
  fen: string;
  enabled: boolean;
  /** Play the first move of a line (UCI) */
  onPlay?: (uci: string) => void;
};

export function EnginePanel({ fen, enabled, onPlay }: Props) {
  const { lines, done, error } = useEngineAnalysis(fen, enabled, { depth: 22, multiPv: 3 });
  if (!enabled) return null;
  const side = sideToMove(fen);
  return (
    <div className="space-y-1">
      <p className="col-head flex items-center gap-2">
        Stockfish 19 · depth {lines[0]?.depth ?? 0}
        {!done && !error && <span className="animate-pulse" aria-hidden="true">…</span>}
      </p>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <ul>
        {lines.map((l) => {
          const san = pvToSan(fen, l.pv, 8);
          return (
            <li key={l.multipv}>
              <button
                type="button"
                className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-left transition-colors duration-200 ease-brand hover:bg-cloud"
                onClick={() => l.pv[0] && onPlay?.(l.pv[0])}
                title={onPlay ? "Play the first move" : undefined}
              >
                <span className="w-14 shrink-0 font-mono text-sm font-semibold tabular-nums">{formatScore(l, side)}</span>
                <span className="truncate text-[0.9375rem] text-mute">{san.join(" ")}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
