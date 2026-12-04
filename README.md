# Chessbook → App

Turn chess PDF books into an interactive local web app: puzzles, Woodpecker cycles,
game stepping and engine analysis. See [PLAN.md](PLAN.md) for the full design.

**Status: Phase 0** — extraction pipeline and eval harness. No UI yet.

## Setup

```bash
npm install
npm run db:migrate
```

Extraction runs through **headless Claude Code** (`claude -p`) by default, using your Claude
subscription: Claude Code must be installed and logged in. Options go in `.env.local` (git-ignored):

```
# Default: claude-code (subscription). "api" uses ANTHROPIC_API_KEY, billed per token.
# EXTRACT_BACKEND=api
# ANTHROPIC_API_KEY=sk-ant-...
# Cheaper model once the eval shows it's accurate enough
# EXTRACT_MODEL=claude-sonnet-5-5
```

With the Claude Code backend, the cost column shows the CLI's notional cost (subscription
usage), not money charged.

## Pipeline

Put your PDF in `books/` (git-ignored). Then:

```bash
# 1. Render pages to data/books/<id>/pages/*.png and store text layers (free, local)
npm run ingest -- books/woodpecker.pdf --id woodpecker --title "The Woodpecker Method"

# 2. Extract a small sample first to check quality and cost per page
npm run extract -- woodpecker --pages 30-35

# 3. Link solutions to diagrams, validate every position and main line, print the report
npm run eval -- woodpecker

# 4. When the sample looks good, run the rest (skips pages already done; resumable)
npm run extract -- woodpecker --concurrency 4
npm run eval -- woodpecker
```

The eval report shows: share of diagrams passing position checks, share of solutions linked to a
diagram, share of main lines fully legal from their diagram, moves auto-repaired, total cost, and
flag counts by reason.

## Development

```bash
npm test          # notation + validator unit tests
npm run typecheck
```

| Path | What |
|---|---|
| `src/lib/pdf/render.ts` | PDF → PNG + text layer (mupdf) |
| `src/lib/extract/` | Claude vision extraction (`page.ts`), output schema, book assembly |
| `src/lib/chess/` | Notation normalization, FEN building, legality checks, move repair |
| `src/lib/db/` | SQLite schema (Drizzle + libsql); DB lives in `data/chessbook.db` |
| `scripts/` | `ingest`, `extract`, `eval`, `migrate` CLIs |
