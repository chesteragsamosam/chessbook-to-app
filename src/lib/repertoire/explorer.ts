import type { ExplorerStats } from "./gaps";
import { positionKey } from "./position";

export type ExplorerSource = "lichess" | "masters";

export type ExplorerParams = {
  source: ExplorerSource;
  /** Lichess games only, e.g. "blitz,rapid,classical" */
  speeds: string;
  /** Lichess games only, rating buckets, e.g. "1600,1800,2000" */
  ratings: string;
};

export const DEFAULT_EXPLORER: ExplorerParams = { source: "lichess", speeds: "blitz,rapid,classical", ratings: "1600,1800,2000,2200" };

const SPEEDS = new Set(["ultraBullet", "bullet", "blitz", "rapid", "classical", "correspondence"]);
const RATINGS = new Set(["0", "1000", "1200", "1400", "1600", "1800", "2000", "2200", "2500"]);

/** Keep only values the explorer accepts, in a stable order, so cache keys stay consistent. */
export function normalizeParams(p: Partial<ExplorerParams>): ExplorerParams {
  const source: ExplorerSource = p.source === "masters" ? "masters" : "lichess";
  if (source === "masters") return { source, speeds: "", ratings: "" };
  const speeds = (p.speeds ?? DEFAULT_EXPLORER.speeds).split(",").filter((s) => SPEEDS.has(s));
  const ratings = (p.ratings ?? DEFAULT_EXPLORER.ratings).split(",").filter((r) => RATINGS.has(r)).sort((a, b) => +a - +b);
  return {
    source,
    speeds: [...SPEEDS].filter((s) => speeds.includes(s)).join(",") || DEFAULT_EXPLORER.speeds,
    ratings: ratings.join(",") || DEFAULT_EXPLORER.ratings,
  };
}

/** Cache key: source | speeds | ratings | position key. */
export function explorerCacheKey(fen: string, p: ExplorerParams): string {
  return `${p.source}|${p.speeds}|${p.ratings}|${positionKey(fen)}`;
}

type RawMove = { uci: string; san: string; white: number; draws: number; black: number };
type RawResponse = { white: number; draws: number; black: number; moves: RawMove[]; opening?: { eco: string; name: string } | null };

export type FetchResult =
  | { status: "ok"; stats: ExplorerStats }
  | { status: "no-token" }
  | { status: "rate-limited" }
  | { status: "error"; message: string };

/** Ask the Lichess opening explorer about a position. It needs a personal API token. */
export async function fetchExplorer(fen: string, p: ExplorerParams, token: string | undefined): Promise<FetchResult> {
  if (!token) return { status: "no-token" };
  const url = new URL(`https://explorer.lichess.ovh/${p.source}`);
  url.searchParams.set("fen", fen);
  url.searchParams.set("moves", "20");
  url.searchParams.set("topGames", "0");
  if (p.source === "lichess") {
    url.searchParams.set("recentGames", "0");
    url.searchParams.set("speeds", p.speeds);
    url.searchParams.set("ratings", p.ratings);
  }
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) return { status: "rate-limited" };
    if (res.status === 401 || res.status === 403) return { status: "error", message: "Lichess rejected the token (LICHESS_TOKEN)" };
    if (!res.ok) return { status: "error", message: `Lichess explorer answered ${res.status}` };
    const raw = (await res.json()) as RawResponse;
    return {
      status: "ok",
      stats: {
        white: raw.white,
        draws: raw.draws,
        black: raw.black,
        opening: raw.opening ?? null,
        moves: (raw.moves ?? []).map((m) => ({ uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black })),
      },
    };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
