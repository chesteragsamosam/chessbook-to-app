import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Serves the Stockfish web-worker build straight from node_modules, so no copy has to live in
 * public/. The .js loader fetches its .wasm from the same folder, which this route also serves.
 */
const FILES: Record<string, string> = {
  "stockfish-19-lite-single.js": "text/javascript; charset=utf-8",
  "stockfish-19-lite-single.wasm": "application/wasm",
};

export async function GET(_req: Request, ctx: RouteContext<"/engine/[file]">) {
  const { file } = await ctx.params;
  const type = FILES[file];
  if (!type) return new Response("Not found", { status: 404 });
  const body = await readFile(join(process.cwd(), "node_modules", "stockfish", "bin", file));
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
