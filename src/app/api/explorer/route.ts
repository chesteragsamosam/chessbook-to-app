import type { NextRequest } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { explorerCacheKey, fetchExplorer, normalizeParams, type ExplorerSource } from "@/lib/repertoire/explorer";
import { isValidFen } from "@/lib/repertoire/position";
import { EXPLORER_TTL_MS, getExplorerCache, putExplorerCache } from "@/lib/repertoire/store";

/**
 * GET /api/explorer?fen=…&source=lichess|masters&speeds=…&ratings=…[&cacheOnly=1]
 * Proxies the Lichess opening explorer with the server's LICHESS_TOKEN and caches answers in SQLite.
 * Signed-in users only: the pages that use it need an account, and the token is the server's.
 */
export async function GET(request: NextRequest) {
  if (!(await currentUser())) {
    return Response.json({ status: "error", message: "Sign in to use the opening explorer" }, { status: 401 });
  }
  const q = request.nextUrl.searchParams;
  const fen = q.get("fen") ?? "";
  if (!isValidFen(fen)) return Response.json({ status: "error", message: "Invalid FEN" }, { status: 400 });
  const params = normalizeParams({
    source: (q.get("source") as ExplorerSource | null) ?? undefined,
    speeds: q.get("speeds") ?? undefined,
    ratings: q.get("ratings") ?? undefined,
  });
  const key = explorerCacheKey(fen, params);

  const cached = await getExplorerCache(key);
  if (cached && Date.now() - cached.fetchedAt < EXPLORER_TTL_MS) {
    return Response.json({ status: "ok", cached: true, stats: cached.stats });
  }
  if (q.get("cacheOnly") === "1") return Response.json({ status: "miss" });

  const result = await fetchExplorer(fen, params, process.env.LICHESS_TOKEN);
  if (result.status === "ok") {
    await putExplorerCache(key, result.stats);
    return Response.json({ status: "ok", cached: false, stats: result.stats });
  }
  // Stale data is better than nothing when Lichess can't be reached.
  if (cached) return Response.json({ status: "ok", cached: true, stale: true, stats: cached.stats });
  return Response.json(result, { status: result.status === "rate-limited" ? 429 : 200 });
}
