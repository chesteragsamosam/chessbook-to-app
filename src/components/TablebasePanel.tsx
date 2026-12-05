"use client";

import { sideToMove } from "@/lib/repertoire/position";
import {
  TB_MAX_PIECES, categoryLabel, flip, moveDistance, moveOutcome, pieceCount, positionDistance, rankMoves, verdictText,
  type Outcome,
} from "@/lib/endgame/tablebase";
import { useTablebase } from "./tablebase-client";

type Props = {
  fen: string;
  enabled: boolean;
  /** Play a move (UCI) */
  onPlay?: (uci: string) => void;
};

const TAG: Record<Outcome | "unknown", string> = {
  win: "bg-accent text-accent-ink",
  draw: "bg-cloud text-ink",
  loss: "border border-danger text-danger",
  unknown: "bg-cloud text-dim",
};

/** The 7-piece Syzygy tablebase on this position: the result with best play, and every move's. */
export function TablebasePanel({ fen, enabled, onPlay }: Props) {
  const { result, error, loading } = useTablebase(fen, enabled);
  if (!enabled) return null;
  const pieces = pieceCount(fen);
  if (pieces > TB_MAX_PIECES) {
    return (
      <p className="text-sm text-mute">
        The tablebase covers {TB_MAX_PIECES} pieces or fewer; this position has {pieces}. The Engine tab works for any position.
      </p>
    );
  }
  const side = sideToMove(fen);
  return (
    <div className="space-y-2">
      <p className="col-head flex items-center gap-2">
        Syzygy tablebase · {pieces} pieces
        {loading && <span className="animate-pulse" aria-hidden="true">…</span>}
      </p>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {result && (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-bold">{verdictText(result, side)}</span>
            <span className="text-sm text-mute">{positionDistance(result)}</span>
          </p>
          <ul>
            {rankMoves(result).map((m) => {
              const o = moveOutcome(m) ?? "unknown";
              return (
                <li key={m.uci}>
                  <button
                    type="button"
                    className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 text-left transition-colors duration-200 ease-brand hover:bg-cloud"
                    onClick={() => onPlay?.(m.uci)}
                    title={onPlay ? "Play this move" : undefined}
                  >
                    <span className="w-16 shrink-0 font-semibold">{m.san}</span>
                    <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-xs font-bold ${TAG[o]}`}>
                      {categoryLabel(flip(m.category))}
                    </span>
                    <span className="truncate text-sm tabular-nums text-mute">{moveDistance(m)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
