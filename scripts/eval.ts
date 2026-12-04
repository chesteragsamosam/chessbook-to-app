/**
 * Assemble a book from its extracted pages and print the quality report.
 * Every prompt/model change should be judged against these numbers.
 *   npm run eval -- <bookId> [--json]
 */
import { parseArgs } from "node:util";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "../src/lib/db";
import { assembleBook } from "../src/lib/extract/assemble";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: "boolean" } } });
const bookId = positionals[0];
if (!bookId) throw new Error("Usage: npm run eval -- <bookId>");

const s = await assembleBook(bookId);

const [pageStats] = await db
  .select({
    total: sql<number>`count(*)`,
    extracted: sql<number>`sum(case when ${schema.pages.status} = 'extracted' then 1 else 0 end)`,
    failed: sql<number>`sum(case when ${schema.pages.status} = 'failed' then 1 else 0 end)`,
    cost: sql<number>`coalesce(sum(${schema.pages.costUsd}), 0)`,
  })
  .from(schema.pages)
  .where(eq(schema.pages.bookId, bookId));

const flagCounts = await db
  .select({ code: schema.flags.code, n: sql<number>`count(*)` })
  .from(schema.flags)
  .where(eq(schema.flags.bookId, bookId))
  .groupBy(schema.flags.code)
  .orderBy(sql`count(*) desc`);

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "n/a");
const report = {
  book: bookId,
  pages: { total: pageStats.total, extracted: pageStats.extracted, failed: pageStats.failed },
  diagrams: { total: s.diagrams, valid: s.diagrams ? s.diagramsValid / s.diagrams : null },
  solutions: {
    total: s.solutions,
    linked: s.solutions ? s.solutionsLinked / s.solutions : null,
    replayed: s.solutionsLinked ? s.solutionsReplayed / s.solutionsLinked : null,
  },
  movesRepaired: s.movesRepaired,
  costUsd: pageStats.cost,
  flags: Object.fromEntries(flagCounts.map((f) => [f.code, f.n])),
};

if (values.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`\n== ${bookId} ==`);
  console.log(`Pages      ${pageStats.extracted}/${pageStats.total} extracted, ${pageStats.failed} failed`);
  console.log(`Diagrams   ${s.diagrams} read, ${pct(s.diagramsValid, s.diagrams)} pass position checks`);
  console.log(`Solutions  ${s.solutions} read, ${pct(s.solutionsLinked, s.solutions)} linked to a diagram`);
  console.log(`           ${pct(s.solutionsReplayed, s.solutionsLinked)} of linked main lines fully legal (${s.movesRepaired} moves auto-repaired)`);
  console.log(`Cost       $${pageStats.cost.toFixed(2)} total`);
  if (flagCounts.length) {
    console.log("Flags");
    for (const f of flagCounts) console.log(`  ${String(f.n).padStart(5)}  ${f.code}`);
  }
}
