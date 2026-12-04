/**
 * Run the vision model over a book's pages. Already-extracted pages are skipped,
 * so an interrupted run resumes where it stopped.
 *   npm run extract -- <bookId> [--pages 20-40] [--concurrency 4] [--force]
 */
import { parseArgs } from "node:util";
import { and, asc, eq, gte, lte, ne } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { EXTRACT_BACKEND, EXTRACT_MODEL, extractPage } from "../src/lib/extract/page";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { pages: { type: "string" }, concurrency: { type: "string" }, force: { type: "boolean" } },
});
const bookId = positionals[0];
if (!bookId) throw new Error("Usage: npm run extract -- <bookId> [--pages 20-40] [--concurrency 4] [--force]");

const [from, to] = (values.pages ?? "1-100000").split("-").map(Number);
const { pages } = schema;
const todo = await db
  .select()
  .from(pages)
  .where(
    and(
      eq(pages.bookId, bookId),
      gte(pages.pageNumber, from),
      lte(pages.pageNumber, to ?? from),
      values.force ? undefined : ne(pages.status, "extracted"),
    ),
  )
  .orderBy(asc(pages.pageNumber));

console.log(`Extracting ${todo.length} pages of "${bookId}" with ${EXTRACT_MODEL} via ${EXTRACT_BACKEND}`);
let done = 0, failed = 0, cost = 0, consecutiveFailures = 0;
const MAX_CONSECUTIVE_FAILURES = 3;
const queue = [...todo];

async function worker() {
  for (let page = queue.shift(); page; page = queue.shift()) {
    try {
      const r = await extractPage(page.imagePath, page.textLayer);
      cost += r.costUsd;
      await db
        .update(pages)
        .set({
          status: "extracted", extraction: r.extraction, extractionModel: r.model, error: null,
          inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd,
        })
        .where(eq(pages.id, page.id));
      done++;
      consecutiveFailures = 0;
      const e = r.extraction;
      console.log(
        `p${page.pageNumber}: ${e.pageKind}, ${e.diagrams.length} diagrams, ${e.solutions.length} solutions ($${r.costUsd.toFixed(3)})`,
      );
    } catch (err) {
      failed++;
      await db.update(pages).set({ status: "failed", error: String(err) }).where(eq(pages.id, page.id));
      console.error(`p${page.pageNumber}: FAILED ${err}`);
      // Account-level problems (no credits, bad key, rate limits) fail every page the same way:
      // stop instead of burning through the whole queue. Re-running retries failed pages.
      if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES && queue.length) {
        console.error(`Stopping: ${consecutiveFailures} failures in a row. Fix the error above and re-run.`);
        queue.length = 0;
      }
    }
  }
}

await Promise.all(Array.from({ length: Number(values.concurrency ?? (EXTRACT_BACKEND === "api" ? 4 : 2)) }, worker));
console.log(`Done: ${done} extracted, ${failed} failed, $${cost.toFixed(2)} this run`);
