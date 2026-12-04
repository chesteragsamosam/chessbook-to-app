/**
 * Ingest a PDF: render every page to PNG and store its text layer.
 *   npm run ingest -- books/woodpecker.pdf [--id woodpecker] [--title "The Woodpecker Method"] [--dpi 200]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { eq, sql } from "drizzle-orm";
import { DATA_DIR, db, schema } from "../src/lib/db";
import { metadata, openPdf, renderPage } from "../src/lib/pdf/render";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    id: { type: "string" }, title: { type: "string" }, author: { type: "string" }, dpi: { type: "string" },
    force: { type: "boolean" },
  },
});
const pdfPath = positionals[0];
if (!pdfPath) throw new Error("Usage: npm run ingest -- <file.pdf> [--id slug] [--title ...]");

const id = values.id ?? basename(pdfPath, ".pdf").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const doc = openPdf(pdfPath);
const meta = metadata(doc);
const outDir = join(DATA_DIR, "books", id, "pages");
mkdirSync(outDir, { recursive: true });

const existing = await db.select().from(schema.books).where(eq(schema.books.id, id));
if (values.force || !existing.length) {
  // --force discards every page's extraction, which costs API money to redo.
  for (const t of [schema.flags, schema.solutions, schema.diagrams, schema.pages]) {
    await db.delete(t).where(eq(t.bookId, id));
  }
  await db.delete(schema.books).where(eq(schema.books.id, id));
  await db.insert(schema.books).values({
    id,
    title: values.title ?? meta.title ?? id,
    author: values.author ?? meta.author,
    sourcePath: pdfPath,
    pageCount: meta.pageCount,
  });
}

// Resume: skip pages already rendered (an earlier run may have stopped part-way).
const done = new Set(
  (await db.select({ n: schema.pages.pageNumber }).from(schema.pages).where(eq(schema.pages.bookId, id))).map((r) => r.n),
);
if (done.size) console.log(`Resuming "${id}": ${done.size}/${meta.pageCount} pages already rendered`);

let scanned = 0;
for (let n = 1; n <= meta.pageCount; n++) {
  if (done.has(n)) continue;
  const page = renderPage(doc, n, Number(values.dpi ?? 200));
  const imagePath = join(outDir, `${String(n).padStart(4, "0")}.png`);
  writeFileSync(imagePath, page.png);
  if (page.kind === "scanned") scanned++;
  await db.insert(schema.pages).values({
    bookId: id, pageNumber: n, imagePath, textLayer: page.text || null, kind: page.kind,
  });
  if (n % 25 === 0 || n === meta.pageCount) process.stdout.write(`\rRendered ${n}/${meta.pageCount}`);
}
const [{ total, scans }] = await db
  .select({ total: sql<number>`count(*)`, scans: sql<number>`sum(case when ${schema.pages.kind} = 'scanned' then 1 else 0 end)` })
  .from(schema.pages)
  .where(eq(schema.pages.bookId, id));
console.log(`\nBook "${id}": ${total}/${meta.pageCount} pages rendered (${scans} without a text layer, ${scanned} this run) → ${outDir}`);
