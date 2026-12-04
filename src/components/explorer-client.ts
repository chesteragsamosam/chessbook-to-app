"use client";

import type { ExplorerStats } from "@/lib/repertoire/gaps";

export type ExplorerSettings = { source: "lichess" | "masters"; speeds: string; ratings: string };

export const DEFAULT_SETTINGS: ExplorerSettings = { source: "lichess", speeds: "blitz,rapid,classical", ratings: "1600,1800,2000,2200" };

export type ExplorerResponse =
  | { status: "ok"; stats: ExplorerStats; cached: boolean; stale?: boolean }
  | { status: "miss" }
  | { status: "no-token" }
  | { status: "rate-limited" }
  | { status: "error"; message: string };

/** Ask our /api/explorer proxy (cached in SQLite, token added on the server). */
export async function fetchStats(fen: string, s: ExplorerSettings, opts: { cacheOnly?: boolean; signal?: AbortSignal } = {}): Promise<ExplorerResponse> {
  const q = new URLSearchParams({ fen, source: s.source, speeds: s.speeds, ratings: s.ratings });
  if (opts.cacheOnly) q.set("cacheOnly", "1");
  try {
    const res = await fetch(`/api/explorer?${q}`, { signal: opts.signal });
    return (await res.json()) as ExplorerResponse;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
