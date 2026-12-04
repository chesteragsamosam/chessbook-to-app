"use client";

import { useEffect, useId, useState } from "react";
import { gamesOf, type ExplorerStats } from "@/lib/repertoire/gaps";
import { DEFAULT_SETTINGS, fetchStats, type ExplorerResponse, type ExplorerSettings } from "./explorer-client";
import { IconCheck } from "./icons";

type Props = {
  fen: string;
  enabled: boolean;
  /** UCI moves already in the repertoire here */
  covered: Set<string>;
  onPlay: (uci: string) => void;
};

type Source = ExplorerSettings["source"];

const SOURCES: { id: Source; label: string }[] = [
  { id: "lichess", label: "Lichess games" },
  { id: "masters", label: "Master games" },
];

const MESSAGES: Record<string, string> = {
  "no-token": "Add LICHESS_TOKEN to .env.local to use the Lichess opening explorer (lichess.org/account/oauth/token).",
  "rate-limited": "Lichess is rate-limiting requests. Try again in a minute.",
};

/** Identifies one answer: the same position from the other source is a different answer. */
const answerId = (fen: string, source: Source) => `${source}|${fen}`;

/** What people play in this position, from the Lichess opening explorer (online games or master games). */
export function ExplorerPanel({ fen, enabled, covered, onPlay }: Props) {
  const [source, setSource] = useState<Source>("lichess");
  const [result, setResult] = useState<{ id: string; data: ExplorerResponse } | null>(null);
  const groupName = useId();

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    fetchStats(fen, { ...DEFAULT_SETTINGS, source }, { signal: ctrl.signal })
      .then((data) => setResult({ id: answerId(fen, source), data }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [fen, enabled, source]);

  if (!enabled) return null;
  const data = result?.id === answerId(fen, source) ? result.data : null;
  return (
    <div className="space-y-3">
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Games to show</legend>
        {SOURCES.map((s) => (
          <label key={s.id} className="toggle">
            <input
              type="radio"
              name={groupName}
              value={s.id}
              checked={source === s.id}
              onChange={() => setSource(s.id)}
            />
            {s.label}
          </label>
        ))}
      </fieldset>
      {data ? <Answer data={data} source={source} covered={covered} onPlay={onPlay} /> : <p className="text-sm text-dim">Loading explorer…</p>}
    </div>
  );
}

function Answer({
  data,
  source,
  covered,
  onPlay,
}: {
  data: ExplorerResponse;
  source: Source;
  covered: Set<string>;
  onPlay: (uci: string) => void;
}) {
  if (data.status !== "ok") {
    return <p className="text-sm text-mute">{data.status === "error" ? data.message : MESSAGES[data.status] ?? "No data"}</p>;
  }
  const stats: ExplorerStats = data.stats;
  const total = stats.moves.reduce((a, m) => a + gamesOf(m), 0);
  if (!total) {
    return <p className="text-sm text-mute">{source === "masters" ? "No master games reach this position." : "No games in this position."}</p>;
  }
  return (
    <div>
      {stats.opening && (
        <p className="mb-2 text-sm text-mute">
          <span className="font-semibold text-ink">{stats.opening.eco}</span> {stats.opening.name}
        </p>
      )}
      <table className="w-full">
        <caption className="sr-only">Moves played in this position</caption>
        <thead>
          <tr className="text-left">
            <th scope="col" className="col-head pb-1 font-bold">Move</th>
            <th scope="col" className="col-head pb-1 text-right font-bold">Share</th>
            <th scope="col" className="col-head pb-1 text-right font-bold">Games</th>
            <th scope="col" className="col-head pb-1 pl-3 font-bold">
              <span className="sr-only">White, draw, Black</span>
              <span aria-hidden="true">W · D · B</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {stats.moves.slice(0, 10).map((m) => {
            const n = gamesOf(m);
            const mine = covered.has(m.uci);
            return (
              <tr key={m.uci} className="border-t border-line">
                <td>
                  <button
                    type="button"
                    className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold transition-colors duration-200 ease-brand hover:bg-cloud"
                    onClick={() => onPlay(m.uci)}
                  >
                    {m.san}
                    {mine && (
                      <>
                        <IconCheck className="size-4 text-accent" />
                        <span className="sr-only">(in your repertoire)</span>
                      </>
                    )}
                  </button>
                </td>
                <td className="text-right text-sm tabular-nums text-mute">{((100 * n) / total).toFixed(1)}%</td>
                <td className="text-right text-sm tabular-nums text-mute">{n.toLocaleString()}</td>
                <td className="w-28 pl-3">
                  <div
                    className="flex h-2.5 overflow-hidden rounded-full border border-line-strong"
                    title={`White ${m.white} · draws ${m.draws} · Black ${m.black}`}
                  >
                    <div className="bg-white" style={{ width: `${(100 * m.white) / n}%` }} />
                    <div className="bg-haze-dim" style={{ width: `${(100 * m.draws) / n}%` }} />
                    <div className="bg-ink" style={{ width: `${(100 * m.black) / n}%` }} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {data.stale && <p className="mt-2 text-sm text-dim">Cached data. Lichess is unreachable.</p>}
    </div>
  );
}
