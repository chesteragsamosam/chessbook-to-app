"use client";

import { useEffect, useState } from "react";
import { inTablebase, type TbCategory, type TbMove, type TbResult } from "@/lib/endgame/tablebase";

/**
 * The Lichess tablebase, asked straight from the browser: it allows cross-origin requests and needs no
 * token, so there's no proxy. Answers are kept in memory for the session (they never change).
 */
const API = "https://tablebase.lichess.ovh/standard";
const MAX_CACHED = 1000;

export class TablebaseError extends Error {
  constructor(message: string, readonly kind: "rate-limited" | "unavailable" | "invalid") {
    super(message);
  }
}

const cache = new Map<string, Promise<TbResult>>();

/** Placement, side, castling, en passant and the halfmove clock: the answer depends on all of them. */
const keyOf = (fen: string) => fen.split(" ").slice(0, 5).join(" ");

/** The tablebase's verdict on a position with 7 pieces or fewer. Rejects with a TablebaseError. */
export function probeTablebase(fen: string): Promise<TbResult> {
  const key = keyOf(fen);
  const known = cache.get(key);
  if (known) {
    cache.delete(key);
    cache.set(key, known);
    return known;
  }
  const p = request(fen);
  cache.set(key, p);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!);
  // A failure isn't an answer: forget it so the next call asks again.
  p.catch(() => cache.delete(key));
  return p;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request(fen: string, attempt = 0): Promise<TbResult> {
  let res: Response;
  try {
    res = await fetch(`${API}?fen=${encodeURIComponent(fen)}`, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new TablebaseError("The tablebase can't be reached.", "unavailable");
  }
  if (res.status === 429) {
    if (attempt < 2) {
      await sleep(1500 * (attempt + 1));
      return request(fen, attempt + 1);
    }
    throw new TablebaseError("The tablebase is busy. Try again in a minute.", "rate-limited");
  }
  if (res.status === 400 || res.status === 404) throw new TablebaseError("The tablebase doesn't cover this position.", "invalid");
  if (!res.ok) throw new TablebaseError(`The tablebase answered ${res.status}.`, "unavailable");
  return normalize(await res.json());
}

type Raw = Partial<Omit<TbMove, "uci" | "san">> & { uci?: string; san?: string; moves?: Raw[] };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const category = (v: unknown): TbCategory => (typeof v === "string" ? (v as TbCategory) : "unknown");

function normalize(raw: Raw): TbResult {
  return {
    category: category(raw.category),
    dtz: num(raw.dtz),
    dtm: num(raw.dtm),
    checkmate: !!raw.checkmate,
    stalemate: !!raw.stalemate,
    insufficient_material: !!raw.insufficient_material,
    moves: (raw.moves ?? []).map((m) => ({
      uci: String(m.uci ?? ""),
      san: String(m.san ?? ""),
      category: category(m.category),
      dtz: num(m.dtz),
      dtm: num(m.dtm),
      zeroing: !!m.zeroing,
      checkmate: !!m.checkmate,
      stalemate: !!m.stalemate,
      insufficient_material: !!m.insufficient_material,
    })),
  };
}

export type TablebaseState = { result: TbResult | null; error: string | null; loading: boolean };

/** The tablebase's answer for a position while `enabled`; nothing for positions it doesn't cover. */
export function useTablebase(fen: string, enabled: boolean): TablebaseState {
  const [state, setState] = useState<{ fen: string; result: TbResult | null; error: string | null }>({ fen: "", result: null, error: null });
  const covered = enabled && inTablebase(fen);
  useEffect(() => {
    if (!covered) return;
    let live = true;
    probeTablebase(fen)
      .then((result) => live && setState({ fen, result, error: null }))
      .catch((e: unknown) => live && setState({ fen, result: null, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [fen, covered]);
  if (!covered) return { result: null, error: null, loading: false };
  // An answer for another position is stale.
  return state.fen === fen ? { result: state.result, error: state.error, loading: false } : { result: null, error: null, loading: true };
}
