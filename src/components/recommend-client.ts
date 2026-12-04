"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { gamesOf, type ExplorerStats } from "@/lib/repertoire/gaps";
import type { RepGraph } from "@/lib/repertoire/graph";
import { formatMove, playUci, plyNumber } from "@/lib/repertoire/position";
import { DEFAULT_RECOMMEND, type AfterMove, type Candidate, type RecommendSettings } from "@/lib/repertoire/recommend";
import { engineValue } from "@/lib/repertoire/score";
import { getEngine, type EngineLine } from "./engine";
import { fetchStats, type ExplorerResponse, type ExplorerSettings } from "./explorer-client";

// ── Settings, kept in localStorage ────────────────────────────────────────────

const STORAGE_KEY = "caissa.recommend";
const RATINGS = new Set(["0", "1000", "1200", "1400", "1600", "1800", "2000", "2200", "2500"]);
const SPEEDS = new Set(["ultraBullet", "bullet", "blitz", "rapid", "classical", "correspondence"]);

/** Keep only well-formed values from stored settings; anything else falls back to the default. */
function sanitize(raw: unknown): RecommendSettings {
  const out: RecommendSettings = { ...DEFAULT_RECOMMEND };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(out) as (keyof RecommendSettings)[]) {
    const v = r[k];
    if (typeof v === "number" && typeof out[k] === "number" && Number.isFinite(v) && v >= 0) (out[k] as number) = v;
  }
  if (r.showFor === "mine" || r.showFor === "both") out.showFor = r.showFor;
  const list = (v: unknown, valid: Set<string>) =>
    typeof v === "string" ? v.split(",").filter((x) => valid.has(x)).join(",") : "";
  out.ratings = list(r.ratings, RATINGS) || DEFAULT_RECOMMEND.ratings;
  out.speeds = list(r.speeds, SPEEDS) || DEFAULT_RECOMMEND.speeds;
  return out;
}

let snapshot: { raw: string | null; value: RecommendSettings } | null = null;
const listeners = new Set<() => void>();

function readSettings(): RecommendSettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode, blocked cookies): use the defaults.
  }
  if (snapshot?.raw === raw) return snapshot.value;
  let value = DEFAULT_RECOMMEND;
  if (raw) {
    try {
      value = sanitize(JSON.parse(raw));
    } catch {
      value = DEFAULT_RECOMMEND;
    }
  }
  snapshot = { raw, value };
  return value;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Recommendation settings, shared by every open editor and remembered between visits. */
export function useRecommendSettings(): [RecommendSettings, (patch: Partial<RecommendSettings>) => void] {
  const settings = useSyncExternalStore(subscribe, readSettings, () => DEFAULT_RECOMMEND);
  const update = useCallback((patch: Partial<RecommendSettings>) => {
    const next = sanitize({ ...readSettings(), ...patch });
    const raw = JSON.stringify(next);
    try {
      localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // Not saved, but still applied for this visit.
    }
    snapshot = { raw, value: next };
    for (const l of listeners) l();
  }, []);
  return [settings, update];
}

// ── Gathering data for one position ───────────────────────────────────────────

export type RecommendData = {
  engineTop: Candidate[];
  extra: Candidate[];
  masters: ExplorerStats | null;
  lichess: ExplorerStats | null;
  after: Record<string, AfterMove>;
  /** Why explorer data is missing, if it is */
  explorerNote: string | null;
  engineError: string | null;
  /** What is being worked on; null when finished */
  status: string | null;
};

const EMPTY: RecommendData = {
  engineTop: [], extra: [], masters: null, lichess: null, after: {},
  explorerNote: null, engineError: null, status: "Starting…",
};

/** Moves played at least this often are scored by the engine even when it doesn't rank them. */
const EXPLORER_SHARE = 0.03;
/** At most this many explorer moves per source are scored that way. */
const EXPLORER_MOVES = 6;
/** Replies played at least this often are scored for the trap check. */
const REPLY_SHARE = 0.05;
/** Candidates whose replies are checked, and the most a candidate may give up to be one. */
const MAX_CHECKED = 6;
const CANDIDATE_MAX_COST = 300;
/** Wait this long after the position changes before starting, so stepping through moves stays cheap. */
const DEBOUNCE_MS = 500;

const NOTES: Partial<Record<ExplorerResponse["status"], string>> = {
  "no-token": "Engine only: add LICHESS_TOKEN to .env.local for tags from games.",
  "rate-limited": "Lichess is rate-limiting, so some tags from games are missing. Try again in a minute.",
};

const statsOf = (r: ExplorerResponse | null) => (r?.status === "ok" ? r.stats : null);
const noteOf = (r: ExplorerResponse | null) =>
  !r || r.status === "ok" ? null : (NOTES[r.status] ?? (r.status === "error" ? `Explorer: ${r.message}` : null));

/** Engine lines as candidates with SAN; lines without a move are dropped. */
function toCandidates(fen: string, lines: EngineLine[]): Candidate[] {
  const out: Candidate[] = [];
  for (const l of lines) {
    const uci = l.pv[0];
    const m = uci ? playUci(fen, uci) : null;
    if (m) out.push({ uci: m.uci, san: m.san, cp: l.cp, mate: l.mate, wdl: l.wdl });
  }
  return out;
}

/** The most played moves with at least `minShare` of the games, most played first. */
function topMoves(st: ExplorerStats | null, n: number, minShare = 0): string[] {
  if (!st) return [];
  const total = st.moves.reduce((a, m) => a + gamesOf(m), 0);
  if (!total) return [];
  return [...st.moves]
    .sort((a, b) => gamesOf(b) - gamesOf(a))
    .filter((m) => gamesOf(m) / total >= minShare)
    .slice(0, n)
    .map((m) => m.uci);
}

/** Moves the side to move scores best with, at least `minGames` each. */
function topScorers(st: ExplorerStats | null, side: "w" | "b", n: number, minGames: number): string[] {
  if (!st) return [];
  const score = (m: ExplorerStats["moves"][number]) => ((side === "w" ? m.white : m.black) + m.draws / 2) / gamesOf(m);
  return st.moves
    .filter((m) => gamesOf(m) >= minGames)
    .sort((a, b) => score(b) - score(a))
    .slice(0, n)
    .map((m) => m.uci);
}

const unique = (xs: string[]) => [...new Set(xs)];

/**
 * Collect what recommendations need for a position, in stages so rows fill in as data arrives:
 * 1. master games, Lichess games at the band, and the engine's top 5 (in parallel);
 * 2. engine scores for moves people play that the engine didn't rank;
 * 3. for a few candidates, the opponent's replies: who plays what, and how good each is.
 * Uses its own engine worker so the Engine panel keeps working. Restarts when the position or the data settings change.
 */
export function useRecommendationData(fen: string, enabled: boolean, s: RecommendSettings): RecommendData {
  const runKey = `${fen}|${s.ratings}|${s.speeds}|${s.depth}`;
  const [result, setResult] = useState<{ key: string; data: RecommendData } | null>(null);
  const { ratings, speeds, depth, minGames } = s;
  // The run that last finished. Effects re-run when the page is shown again (after visiting Tips, say)
  // or the card is switched back on; a finished run for the same position and settings is kept.
  const finished = useRef<string | null>(null);

  useEffect(() => {
    const runId = `${runKey}|${minGames}`;
    if (!enabled || finished.current === runId) return;
    finished.current = null;
    let live = true;
    const ctrl = new AbortController();
    const engine = getEngine("recommend");
    let data: RecommendData = EMPTY;
    const push = (patch: Partial<RecommendData>) => {
      if (!live) return;
      data = { ...data, ...patch };
      setResult({ key: runKey, data });
    };
    const lichessSettings: ExplorerSettings = { source: "lichess", speeds, ratings };
    const side = fen.split(" ")[1] === "b" ? "b" : "w";
    const ignoreAbort = (e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") return null;
      throw e;
    };

    async function run() {
      push({ status: "Looking up games and starting the engine…" });

      // 1. Explorer and engine together
      let lastDepth = 0;
      const mastersP = fetchStats(fen, { source: "masters", speeds: "", ratings: "" }, { signal: ctrl.signal }).catch(ignoreAbort);
      const lichessP = fetchStats(fen, lichessSettings, { signal: ctrl.signal }).catch(ignoreAbort);
      const engineP = engine
        .analyze(fen, {
          depth,
          multiPv: 5,
          onInfo: (lines) => {
            const d = lines[0]?.depth ?? 0;
            if (d > lastDepth) {
              lastDepth = d;
              push({ status: `Engine: depth ${d} of ${depth}…` });
            }
          },
        })
        .catch((e: unknown) => {
          push({ engineError: e instanceof Error ? e.message : String(e) });
          return [] as EngineLine[];
        });
      const [mr, lr] = await Promise.all([
        mastersP.then((r) => (push({ masters: statsOf(r) }), r)),
        lichessP.then((r) => (push({ lichess: statsOf(r) }), r)),
      ]);
      push({ explorerNote: noteOf(lr) ?? noteOf(mr) });
      const top = toCandidates(fen, await engineP);
      if (!live) return;
      push({ engineTop: top });
      if (!top.length) return push({ status: null });

      // 2. Moves people play that the engine didn't rank
      const ranked = new Set(top.map((c) => c.uci));
      const wanted = unique([
        ...topMoves(data.lichess, EXPLORER_MOVES, EXPLORER_SHARE),
        ...topMoves(data.masters, EXPLORER_MOVES, EXPLORER_SHARE),
      ]).filter((u) => !ranked.has(u));
      let extra: Candidate[] = [];
      if (wanted.length) {
        push({ status: `Scoring ${wanted.length} move${wanted.length === 1 ? "" : "s"} people play…` });
        extra = toCandidates(fen, await engine.analyze(fen, { depth: Math.max(10, depth - 2), multiPv: wanted.length, searchMoves: wanted }));
        if (!live) return;
        push({ extra });
      }

      // 3. The opponent's replies to a few candidates
      const evals = new Map([...top, ...extra].map((c) => [c.uci, c]));
      const bestValue = engineValue(top[0]);
      const affordable = (u: string) => {
        const c = evals.get(u);
        return !!c && bestValue - engineValue(c) <= CANDIDATE_MAX_COST;
      };
      const candidates = unique([
        ...top.slice(0, 3).map((c) => c.uci),
        ...topMoves(data.lichess, 3),
        ...topMoves(data.masters, 2),
        ...topScorers(data.lichess, side, 2, minGames),
      ])
        .filter(affordable)
        .slice(0, MAX_CHECKED);
      const replyDepth = Math.max(10, depth - 4);
      for (const [i, uci] of candidates.entries()) {
        const move = playUci(fen, uci);
        if (!move) continue;
        push({ status: `Checking replies to ${move.san} (${i + 1} of ${candidates.length})…` });
        const [res, lines] = await Promise.all([
          fetchStats(move.fen, lichessSettings, { signal: ctrl.signal }).catch(ignoreAbort),
          engine.analyze(move.fen, { depth: replyDepth, multiPv: 4 }),
        ]);
        if (!live) return;
        const stats = statsOf(res);
        let replies = toCandidates(move.fen, lines);
        const known = new Set(replies.map((r) => r.uci));
        const common = topMoves(stats, 8, REPLY_SHARE).filter((u) => !known.has(u));
        if (common.length) {
          const more = await engine.analyze(move.fen, { depth: replyDepth, multiPv: common.length, searchMoves: common });
          if (!live) return;
          replies = [...replies, ...toCandidates(move.fen, more)];
        }
        if (res && res.status !== "ok" && !data.explorerNote) push({ explorerNote: noteOf(res) });
        push({ after: { ...data.after, [uci]: { stats, replies } } });
      }
      push({ status: null });
      if (live) finished.current = runId;
    }

    const timer = setTimeout(() => {
      run().catch((e: unknown) => push({ status: null, engineError: e instanceof Error ? e.message : String(e) }));
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      ctrl.abort();
      engine.stop();
    };
  }, [enabled, fen, runKey, ratings, speeds, depth, minGames]);

  // Data for another position or other settings is stale.
  return enabled && result?.key === runKey ? result.data : EMPTY;
}

// ── Transpositions ────────────────────────────────────────────────────────────

/** "1. d4 d5 2. Nf3", keeping only the last moves of long lines. */
function lineText(rootFen: string, sans: string[], keep = 10): string {
  const from = Math.max(0, sans.length - keep);
  const parts = sans.slice(from).map((san, i) => {
    const { number, side } = plyNumber(rootFen, from + i);
    return formatMove(san, number, side, i === 0);
  });
  return (from > 0 ? "… " : "") + parts.join(" ");
}

/**
 * Candidate moves that reach a position the repertoire already has by another move order,
 * with the repertoire line that gets there.
 */
export function findTranspositions(graph: RepGraph, rootFen: string, fen: string, ucis: Iterable<string>, inRepertoire: ReadonlySet<string>) {
  const out: Record<string, string> = {};
  for (const uci of ucis) {
    if (inRepertoire.has(uci)) continue;
    const m = playUci(fen, uci);
    const path = m && graph.pathTo(m.key);
    if (path?.length) out[uci] = lineText(rootFen, path.map((e) => e.san));
  }
  return out;
}
