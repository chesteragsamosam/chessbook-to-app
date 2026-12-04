import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const createdAt = () =>
  integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`);

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  author: text("author"),
  sourcePath: text("source_path").notNull(),
  pageCount: integer("page_count").notNull(),
  /** processing → review → published */
  status: text("status", { enum: ["processing", "review", "published"] }).notNull().default("processing"),
  createdAt: createdAt(),
});

export const pages = sqliteTable(
  "pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
    /** 1-based, as printed by the PDF viewer (not the book's own page numbers) */
    pageNumber: integer("page_number").notNull(),
    imagePath: text("image_path").notNull(),
    textLayer: text("text_layer"),
    kind: text("kind", { enum: ["text", "scanned"] }).notNull(),
    status: text("status", { enum: ["pending", "extracted", "failed"] }).notNull().default("pending"),
    /** Raw JSON returned by the extraction model (PageExtraction) */
    extraction: text("extraction", { mode: "json" }),
    extractionModel: text("extraction_model"),
    error: text("error"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: real("cost_usd"),
  },
  (t) => [uniqueIndex("pages_book_page").on(t.bookId, t.pageNumber)],
);

/** One per diagram found in the book (puzzle diagrams for exercise books). */
export const diagrams = sqliteTable("diagrams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  pageNumber: integer("page_number").notNull(),
  /** Printed exercise number, if any */
  number: integer("number"),
  section: text("section"),
  caption: text("caption"),
  /** Full FEN after normalization (side to move, castling inferred) */
  fen: text("fen"),
  /** Board as read by the model, before any repair */
  rawBoard: text("raw_board", { mode: "json" }).$type<string[]>(),
  /** Normalized 0–1000 bounding box on the page image */
  bbox: text("bbox", { mode: "json" }).$type<{ x: number; y: number; w: number; h: number }>(),
  status: text("status", { enum: ["ok", "flagged", "fixed"] }).notNull().default("ok"),
});

export const solutions = sqliteTable("solutions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  pageNumber: integer("page_number").notNull(),
  number: integer("number").notNull(),
  /** Game reference line, e.g. "Kasparov – Topalov, Wijk aan Zee 1999" */
  source: text("source"),
  /** Verbatim solution text with variations and comments */
  text: text("text").notNull(),
  /** Main line as SAN tokens, as read by the model */
  rawMainLine: text("raw_main_line", { mode: "json" }).$type<string[]>(),
  /** Main line after validation/repair against the linked diagram */
  mainLine: text("main_line", { mode: "json" }).$type<string[]>(),
  diagramId: integer("diagram_id").references(() => diagrams.id),
  status: text("status", { enum: ["ok", "flagged", "fixed", "unlinked"] }).notNull().default("ok"),
});

export const flags = sqliteTable("flags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bookId: text("book_id").notNull().references(() => books.id, { onDelete: "cascade" }),
  target: text("target", { enum: ["page", "diagram", "solution"] }).notNull(),
  targetId: integer("target_id").notNull(),
  code: text("code").notNull(),
  message: text("message").notNull(),
  resolved: integer("resolved", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Opening repertoire
// ---------------------------------------------------------------------------

/** A named repertoire for one colour, e.g. "Black vs 1.e4: Caro-Kann". */
export const repertoires = sqliteTable("repertoires", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  color: text("color", { enum: ["w", "b"] }).notNull(),
  /** Full FEN the repertoire starts from (normally the initial position) */
  rootFen: text("root_fen").notNull(),
  createdAt: createdAt(),
});

/**
 * One move of a repertoire: an edge between two positions. Positions are keyed by the
 * first four FEN fields, so transpositions share a node.
 */
export const repMoves = sqliteTable(
  "rep_moves",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    repertoireId: integer("repertoire_id").notNull().references(() => repertoires.id, { onDelete: "cascade" }),
    fromKey: text("from_key").notNull(),
    uci: text("uci").notNull(),
    san: text("san").notNull(),
    toKey: text("to_key").notNull(),
    comment: text("comment"),
    nags: text("nags", { mode: "json" }).$type<number[]>(),
    /** Order among the moves from the same position; 0 is the main line */
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("rep_moves_edge").on(t.repertoireId, t.fromKey, t.uci),
    index("rep_moves_from").on(t.repertoireId, t.fromKey),
  ],
);

/** Spaced-repetition state: per move ("move") or per line, keyed by the line's last move ("line"). */
export const repCards = sqliteTable(
  "rep_cards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    repertoireId: integer("repertoire_id").notNull().references(() => repertoires.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["move", "line"] }).notNull(),
    moveId: integer("move_id").notNull().references(() => repMoves.id, { onDelete: "cascade" }),
    /** ts-fsrs card as JSON (dates as ISO strings) */
    state: text("state", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** Epoch milliseconds, copied from the card for queries */
    dueAt: integer("due_at").notNull(),
  },
  (t) => [uniqueIndex("rep_cards_kind_move").on(t.kind, t.moveId), index("rep_cards_due").on(t.repertoireId, t.dueAt)],
);

export const repReviews = sqliteTable("rep_reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cardId: integer("card_id").notNull().references(() => repCards.id, { onDelete: "cascade" }),
  repertoireId: integer("repertoire_id").notNull().references(() => repertoires.id, { onDelete: "cascade" }),
  mode: text("mode").notNull(),
  /** ts-fsrs rating: 1 again, 2 hard, 3 good, 4 easy */
  rating: integer("rating").notNull(),
  mistakes: integer("mistakes").notNull().default(0),
  durationMs: integer("duration_ms"),
  /** Epoch milliseconds */
  reviewedAt: integer("reviewed_at").notNull(),
});

/** One completed Woodpecker-style cycle over a set of repertoires. */
export const repCycles = sqliteTable("rep_cycles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Sorted repertoire ids joined by commas: cycles are numbered per scope */
  scope: text("scope").notNull(),
  cycle: integer("cycle").notNull(),
  lines: integer("lines").notNull(),
  mistakes: integer("mistakes").notNull(),
  durationMs: integer("duration_ms").notNull(),
  targetMs: integer("target_ms"),
  /** Epoch milliseconds */
  completedAt: integer("completed_at").notNull(),
});

/** Lichess opening-explorer responses, so drills and the gap finder work offline once fetched. */
export const explorerCache = sqliteTable("explorer_cache", {
  key: text("key").primaryKey(),
  json: text("json", { mode: "json" }).notNull(),
  /** Epoch milliseconds */
  fetchedAt: integer("fetched_at").notNull(),
});
