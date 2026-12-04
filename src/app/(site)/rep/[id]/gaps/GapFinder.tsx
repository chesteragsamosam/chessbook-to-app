"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatScore, getEngine, pvToSan } from "@/components/engine";
import { DEFAULT_SETTINGS, fetchStats, type ExplorerSettings } from "@/components/explorer-client";
import { findGaps, type EngineLine, type ExplorerStats, type Gap } from "@/lib/repertoire/gaps";
import { RepGraph, type Edge } from "@/lib/repertoire/graph";
import { formatMove, keyToFen, plyNumber, positionKey, sideToMove } from "@/lib/repertoire/position";
import type { Repertoire } from "@/lib/repertoire/store";

type Props = { rep: Repertoire; edges: Edge[] };

const SPEEDS = ["bullet", "blitz", "rapid", "classical"];
const RATINGS = ["1000", "1200", "1400", "1600", "1800", "2000", "2200", "2500"];
const KIND: Record<Gap["kind"], string> = {
  uncovered: "Reply not prepared",
  engine: "Engine reply not covered",
  "no-reply": "Line stops on their move",
};
/** Positions reached less often than this aren't worth asking Lichess about. */
const MIN_REACH = 0.002;

type Scope = { graph: RepGraph; maxPlies: number; includeLineEnds: boolean };

/** The most likely opponent position (given what we know so far) that we have no explorer data for. */
function nextToFetch({ graph, maxPlies, includeLineEnds }: Scope, stats: Map<string, ExplorerStats>, tried: Set<string>) {
  const { opponentNodes } = findGaps(graph, { stats: (k) => stats.get(k), maxPlies, includeLineEnds });
  let best: (typeof opponentNodes)[number] | null = null;
  for (const n of opponentNodes) {
    if ((!n.prepared && !includeLineEnds) || stats.has(n.key) || tried.has(n.key) || n.reach < MIN_REACH) continue;
    if (!best || n.reach > best.reach) best = n;
  }
  return best;
}

const sleep = (ms: number, stop: { current: boolean }) =>
  new Promise<void>((resolve) => {
    const end = Date.now() + ms;
    const tick = () => (stop.current || Date.now() >= end ? resolve() : setTimeout(tick, 250));
    tick();
  });

const pct = (x: number) => `${(100 * x).toFixed(x < 0.01 ? 2 : 1)}%`;

export function GapFinder({ rep, edges }: Props) {
  const graph = useMemo(() => new RepGraph(edges, positionKey(rep.rootFen), rep.color), [edges, rep.rootFen, rep.color]);
  const [settings, setSettings] = useState<ExplorerSettings>(DEFAULT_SETTINGS);
  const [minShare, setMinShare] = useState(5);
  const [maxPlies, setMaxPlies] = useState(24);
  const [includeLineEnds, setIncludeLineEnds] = useState(false);
  const [budget, setBudget] = useState(40);
  const [useEngine, setUseEngine] = useState(true);
  const [engineDepth, setEngineDepth] = useState(16);
  const [enginePositions, setEnginePositions] = useState(15);
  const [stats, setStats] = useState<{ settings: ExplorerSettings; map: Map<string, ExplorerStats> } | null>(null);
  const [engine, setEngine] = useState<Map<string, EngineLine[]>>(() => new Map());
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const stop = useRef(false);

  const explorer = stats?.settings === settings ? stats.map : null;

  // Show what earlier scans already cached, without calling Lichess.
  useEffect(() => {
    let live = true;
    (async () => {
      const map = new Map<string, ExplorerStats>();
      const tried = new Set<string>();
      for (let i = 0; i < 400 && live; i++) {
        const next = nextToFetch({ graph, maxPlies, includeLineEnds }, map, tried);
        if (!next) break;
        tried.add(next.key);
        const r = await fetchStats(keyToFen(next.key), settings, { cacheOnly: true }).catch(() => null);
        if (r?.status === "ok") map.set(next.key, r.stats);
      }
      if (live) setStats({ settings, map });
    })();
    return () => {
      live = false;
    };
  }, [graph, settings, maxPlies, includeLineEnds]);

  const result = useMemo(
    () =>
      findGaps(graph, {
        stats: (k) => explorer?.get(k),
        engine: (k) => engine.get(k),
        minShare: minShare / 100,
        maxPlies,
        includeLineEnds,
      }),
    [graph, explorer, engine, minShare, maxPlies, includeLineEnds],
  );

  const describe = (path: Edge[]) => {
    const parts = path.map((e, i) => {
      const { number, side } = plyNumber(rep.rootFen, i);
      return formatMove(e.san, number, side, i === 0);
    });
    if (!parts.length) return "Start";
    if (parts.length <= 10) return parts.join(" ");
    const tail = path.slice(-8).map((e, j) => {
      const i = path.length - 8 + j;
      const { number, side } = plyNumber(rep.rootFen, i);
      return formatMove(e.san, number, side, j === 0);
    });
    return `… ${tail.join(" ")}`;
  };

  async function scan() {
    stop.current = false;
    setRunning(true);
    const scope = { graph, maxPlies, includeLineEnds };
    const map = new Map(explorer ?? []);
    const tried = new Set<string>();
    let fetched = 0;
    let note: string | null = null;
    try {
      while (!stop.current && fetched < budget) {
        const next = nextToFetch(scope, map, tried);
        if (!next) break;
        tried.add(next.key);
        setStatus(`Opening explorer: ${describe(next.path)}`);
        const r = await fetchStats(keyToFen(next.key), settings);
        if (r.status === "ok") {
          map.set(next.key, r.stats);
          setStats({ settings, map: new Map(map) });
          if (!r.cached) {
            fetched++;
            await sleep(500, stop);
          }
        } else if (r.status === "rate-limited") {
          tried.delete(next.key);
          setStatus("Lichess asked to slow down; waiting a minute…");
          await sleep(61_000, stop);
        } else if (r.status === "no-token") {
          note = "The Lichess explorer needs LICHESS_TOKEN in .env.local (create one at lichess.org/account/oauth/token). Engine results only.";
          break;
        } else if (r.status === "error") {
          note = `Explorer: ${r.message}`;
        }
      }

      if (useEngine && !stop.current) {
        const done = new Map(engine);
        const { opponentNodes } = findGaps(graph, { stats: (k) => map.get(k), maxPlies, includeLineEnds });
        const targets = opponentNodes
          .filter((n) => (n.prepared || includeLineEnds) && !done.has(n.key))
          .sort((a, b) => b.reach - a.reach)
          .slice(0, enginePositions);
        for (const [i, n] of targets.entries()) {
          if (stop.current) break;
          setStatus(`Engine ${i + 1}/${targets.length}: ${describe(n.path)}`);
          const fen = keyToFen(n.key);
          const lines = await getEngine().analyze(fen, { depth: engineDepth, multiPv: 4 });
          done.set(
            n.key,
            lines.filter((l) => l.pv[0]).map((l) => ({ uci: l.pv[0], san: pvToSan(fen, l.pv, 1)[0] ?? l.pv[0], cp: l.cp, mate: l.mate })),
          );
          setEngine(new Map(done));
        }
      }
    } catch (e) {
      note = e instanceof Error ? e.message : String(e);
    } finally {
      setRunning(false);
      setStatus(note ?? (stop.current ? "Stopped." : "Done."));
    }
  }

  const toggle = (list: string, v: string) => {
    const set = new Set(list.split(",").filter(Boolean));
    if (set.has(v)) set.delete(v);
    else set.add(v);
    return [...set].join(",");
  };

  const prepared = result.opponentNodes.filter((n) => n.prepared).length;

  return (
    <div className="space-y-8">
      <section aria-labelledby="scan-settings" className="card space-y-6">
        <h2 id="scan-settings" className="sr-only">Scan settings</h2>
        <div className="grid gap-8 md:grid-cols-2">
          <fieldset className="min-w-0 space-y-3" disabled={running}>
            <legend className="h3">Opening explorer</legend>
            <div className="flex flex-wrap gap-2 pt-1">
              {(["lichess", "masters"] as const).map((src) => (
                <label key={src} className="toggle">
                  <input type="radio" name="explorer-source" checked={settings.source === src} onChange={() => setSettings({ ...settings, source: src })} />
                  {src === "lichess" ? "Lichess games" : "Master games"}
                </label>
              ))}
            </div>
            {settings.source === "lichess" && (
              <>
                <div role="group" aria-labelledby="speeds-label">
                  <p id="speeds-label" className="col-head">Speeds</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {SPEEDS.map((s) => (
                      <label key={s} className="toggle capitalize">
                        <input
                          type="checkbox"
                          checked={settings.speeds.split(",").includes(s)}
                          onChange={() => setSettings({ ...settings, speeds: toggle(settings.speeds, s) || settings.speeds })}
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                </div>
                <div role="group" aria-labelledby="ratings-label">
                  <p id="ratings-label" className="col-head">Ratings</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {RATINGS.map((r) => (
                      <label key={r} className="toggle">
                        <input
                          type="checkbox"
                          checked={settings.ratings.split(",").includes(r)}
                          onChange={() => setSettings({ ...settings, ratings: toggle(settings.ratings, r) || settings.ratings })}
                        />
                        {r}
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}
            <label className="flex flex-wrap items-center gap-x-3 gap-y-2">
              Ask Lichess about up to
              <input type="number" min={1} max={500} value={budget} onChange={(e) => setBudget(Math.max(1, Number(e.target.value) || 1))} className="input w-24" />
              new positions per scan
            </label>
          </fieldset>

          <fieldset className="min-w-0 space-y-3">
            <legend className="h3">What counts as a gap</legend>
            <label className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
              Replies played in at least
              <span className="flex items-center gap-2">
                <input type="number" min={0} max={100} value={minShare} onChange={(e) => setMinShare(Math.max(0, Number(e.target.value) || 0))} className="input w-20" />% of games
              </span>
            </label>
            <label className="flex flex-wrap items-center gap-x-3 gap-y-2">
              Look up to
              <input type="number" min={2} max={60} value={maxPlies} onChange={(e) => setMaxPlies(Math.max(2, Number(e.target.value) || 2))} className="input w-20" />
              plies deep
            </label>
            <label className="choice">
              <input type="checkbox" checked={includeLineEnds} onChange={(e) => setIncludeLineEnds(e.target.checked)} />
              Also list replies where a line ends on my move
            </label>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label className="choice">
                <input type="checkbox" checked={useEngine} onChange={(e) => setUseEngine(e.target.checked)} /> Engine: check the
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={enginePositions}
                onChange={(e) => setEnginePositions(Math.max(1, Number(e.target.value) || 1))}
                className="input w-20"
                aria-label="Number of positions to analyse"
              />
              likeliest positions at depth
              <input
                type="number"
                min={8}
                max={30}
                value={engineDepth}
                onChange={(e) => setEngineDepth(Math.max(8, Math.min(30, Number(e.target.value) || 8)))}
                className="input w-20"
                aria-label="Engine depth"
              />
            </div>
          </fieldset>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-line pt-5">
          {!running ? (
            <button type="button" className="btn btn-primary" onClick={scan} disabled={!graph.size}>Scan</button>
          ) : (
            <button type="button" className="btn btn-ink" onClick={() => (stop.current = true)}>Stop</button>
          )}
          <span className="text-sm text-mute">
            {explorer?.size ?? 0} positions with explorer data · {engine.size} analysed · {prepared} opponent positions prepared
          </span>
        </div>
        {status && <p role="status" className="font-medium">{status}</p>}
      </section>

      {!graph.size ? (
        <p className="text-mute">This repertoire has no moves yet.</p>
      ) : result.gaps.length === 0 ? (
        <p className="text-mute">No gaps found{explorer?.size || engine.size ? "" : " yet. Run a scan to fetch explorer data and engine lines"}.</p>
      ) : (
        <section aria-labelledby="gap-list" className="card px-0 lg:px-0">
          <h2 id="gap-list" className="h3 px-6 lg:px-7.5">
            {result.gaps.length} {result.gaps.length === 1 ? "gap" : "gaps"}
            {result.gaps.length > 150 && <span className="text-base font-normal text-mute"> (first 150 shown)</span>}
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full">
              <thead className="text-left">
                <tr>
                  <th scope="col" className="col-head py-2 pr-4 pl-6 font-bold lg:pl-7.5">#</th>
                  <th scope="col" className="col-head pr-4 font-bold">Gap</th>
                  <th scope="col" className="col-head pr-4 font-bold">After</th>
                  <th scope="col" className="col-head pr-4 font-bold">Their move</th>
                  <th scope="col" className="col-head pr-4 text-right font-bold">Played</th>
                  <th scope="col" className="col-head pr-4 text-right font-bold" title="Chance of reaching the position, from the opponents' choices">Reached</th>
                  <th scope="col" className="col-head pr-4 text-right font-bold" title="Chance per game of meeting this gap">Per game</th>
                  <th scope="col" className="col-head pr-4 text-right font-bold">Engine</th>
                  <th scope="col" className="pr-6 lg:pr-7.5"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="text-[0.9375rem]">
                {result.gaps.slice(0, 150).map((g, i) => (
                  <tr key={`${g.kind}|${g.key}|${g.move?.uci ?? ""}`} className="border-t border-line">
                    <td className="py-2 pr-4 pl-6 text-dim lg:pl-7.5">{i + 1}</td>
                    <td className="pr-4">{KIND[g.kind]}</td>
                    <td className="pr-4 font-mono text-sm text-mute">{describe(g.path)}</td>
                    <td className="pr-4 font-semibold">{g.move?.san ?? "—"}</td>
                    <td className="pr-4 text-right tabular-nums">
                      {g.share !== undefined ? `${pct(g.share)} (${g.games?.toLocaleString()})` : ""}
                    </td>
                    <td className="pr-4 text-right tabular-nums">{pct(g.reach)}</td>
                    <td className="pr-4 text-right font-semibold tabular-nums">{pct(g.score)}</td>
                    <td className="pr-4 text-right font-mono text-sm tabular-nums">{g.engine ? formatScore(g.engine, sideToMove(g.key)) : ""}</td>
                    <td className="pr-6 lg:pr-7.5">
                      <Link
                        href={`/rep/${rep.id}?at=${encodeURIComponent(g.key)}${g.move ? `&play=${g.move.uci}` : ""}`}
                        className="btn btn-quiet btn-sm"
                      >
                        Open<span className="sr-only"> gap {i + 1}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
