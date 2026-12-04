# Graph Report - chessbook-to-app  (2026-12-04)

## Corpus Check
- Corpus is ~11,751 words - fits in a single context window. You may not need a graph.

## Summary
- 313 nodes · 534 edges · 11 communities
- Extraction: 92% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 40 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Plan Specs & Agent Rules
- Dependencies & Build Config
- Notation & Move Validation
- CAISSA Brand & Mockups
- Extraction Backends
- Ingest, Eval & DB Scripts
- Pipeline Architecture Docs
- TypeScript Config
- Next.js App Shell
- npm Scripts
- SQLite Data Model

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 16 edges
2. `Data model (SQLite)` - 13 edges
3. `scripts` - 12 edges
4. `Logo: Board Core (final) - C ring with 2x2 chessboard core and circuit line` - 11 edges
5. `Chessbook to App (chess PDF to interactive local web app)` - 10 edges
6. `drizzle-orm` - 9 edges
7. `assembleBook()` - 9 edges
8. `Self-contained bundler page (manifest, template, page_order, six iframe boards)` - 9 edges
9. `CAISSA color palette` - 9 edges
10. `Website - Home board (1440x4150)` - 9 edges

## Surprising Connections (you probably didn't know these)
- `worker()` --calls--> `extractPage()`  [EXTRACTED]
  scripts/extract.ts → src/lib/extract/page.ts
- `Status: Phase 0 (extraction pipeline and eval harness, no UI yet)` --references--> `Phase 0: Foundation and eval harness`  [INFERRED]
  README.md → PLAN.md
- `Headless Claude Code extraction backend (claude -p, default)` --conceptually_related_to--> `Claude vision LLM extraction via Anthropic API with own key in .env.local`  [AMBIGUOUS]
  README.md → PLAN.md
- `API extraction backend (EXTRACT_BACKEND=api, ANTHROPIC_API_KEY)` --implements--> `Claude vision LLM extraction via Anthropic API with own key in .env.local`  [INFERRED]
  README.md → PLAN.md
- `Eval report (diagrams passing checks, solutions linked, main lines legal, repairs, cost, flags by reason)` --conceptually_related_to--> `Eval harness (per-book % legal moves, % valid FENs, % diagram/move match, cost)`  [INFERRED]
  README.md → PLAN.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Chessbook extraction pipeline stages (ingest to review)** — plan_ingest_stage, plan_page_extraction_stage, plan_normalize_stage, plan_validate_repair_stage, plan_stitch_stage, plan_review_ui [EXTRACTED 1.00]
- **Woodpecker diagram trust checks (legality, solution replay, engine sanity, second pass)** — plan_diagram_fen_legality_checks, plan_solution_replay, plan_engine_sanity_check, plan_second_pass_diagram [EXTRACTED 1.00]
- **CAISSA website mockup boards sharing one design system** — caissa_logo_concepts_website_home, caissa_logo_concepts_website_case_study, caissa_logo_concepts_website_about_contact, caissa_logo_concepts_website_mobile, caissa_logo_concepts_website_design_system [EXTRACTED 1.00]

## Communities (11 total, 0 thin omitted)

### Community 0 - "Plan Specs & Agent Rules"
Cohesion: 0.07
Nodes (48): generate-agent-files.js (written by next dev), node_modules/next/dist/docs/ guides, Claude vision LLM extraction via Anthropic API with own key in .env.local, Assumed defaults (stack, DB, error handling, MVP, reader, models), Chessbook to App (chess PDF to interactive local web app), chess.js, Cheaper-model-first, escalate only pages that fail validation, Cycle sets (one section or mixed set, shuffled or book order, stats per set) (+40 more)

### Community 1 - "Dependencies & Build Config"
Cohesion: 0.06
Nodes (44): eslintConfig, allowScripts, esbuild@0.18.20, esbuild@0.25.12, esbuild@0.28.2, dependencies, @anthropic-ai/sdk@^1.14.0, chess.js@^1.4.0 (+36 more)

### Community 2 - "Notation & Move Validation"
Cohesion: 0.10
Nodes (25): FIGURINES, firstMoveOf(), normalizeToken(), NotationLang, PIECE_LETTERS, tokenizeLine(), buildFen(), checkPosition() (+17 more)

### Community 3 - "CAISSA Brand & Mockups"
Cohesion: 0.12
Nodes (34): CAISSA Logo Concepts (bundled brand and website mockup page), accent theme prop (default #1662F0; options #0A4FD1, #0E7BEA, #2D5BFF), App icon and favicon (the 2x2 board alone), CAISSA Information Technology Services brand, Brand sheet v1.2 (Direction A3-iii, board core, navy dark), Self-contained bundler page (manifest, template, page_order, six iframe boards), Business card (3.5 x 2 in, navy reversed front, white details back), Cloud #EEF4FF (+26 more)

### Community 4 - "Extraction Backends"
Cohesion: 0.11
Nodes (26): zod@^4.6.7, zod, [from, to], queue, { values, positionals }, worker(), extractViaApi(), PRICES (+18 more)

### Community 5 - "Ingest, Eval & DB Scripts"
Cohesion: 0.09
Nodes (20): drizzle-orm, report, { values, positionals }, doc, done, meta, outDir, { values, positionals } (+12 more)

### Community 6 - "Pipeline Architecture Docs"
Cohesion: 0.13
Nodes (22): Extraction block types (heading, prose, moves, diagram, exercise/solution), books/ and data/ git-ignored directories, Confusable move repair (B/8, l/1, S/5, piece letter, missing x, file; accept only if one legal candidate), Ingest stage (render pages to PNG, pull text layer, classify text vs scanned), mupdf (or pdfjs-dist) PDF page rendering, Normalize stage (figurine to SAN, foreign piece letters, 0-0 to O-O, NAG glyphs), Page extraction stage (Claude vision with strict JSON schema, parallel, cached prompt), Pipeline architecture (PDF to Ingest to Extraction to Normalize to Validate to Stitch to Review to Library) (+14 more)

### Community 7 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 8 - "Next.js App Shell"
Cohesion: 0.17
Nodes (6): nextConfig, next@16.4.6, next, geistMono, geistSans, metadata

### Community 9 - "npm Scripts"
Cohesion: 0.17
Nodes (12): scripts, build, db:generate, db:migrate, dev, eval, extract, ingest (+4 more)

### Community 10 - "SQLite Data Model"
Cohesion: 0.35
Nodes (11): block table (chapter, order, type, payload JSON, source page and bounding box), book table (title, author, file, status), chapter table (book, order, title), Data model (SQLite), exercise table (position, prompt, solution line, difficulty), flag table (block or move ref, reason, resolved), game table (chapter, PGN with variations, headers), job table (book, stage, progress, error; resumable background processing) (+3 more)

## Ambiguous Edges - Review These
- `Headless Claude Code extraction backend (claude -p, default)` → `Claude vision LLM extraction via Anthropic API with own key in .env.local`  [AMBIGUOUS]
  README.md · relation: conceptually_related_to

## Knowledge Gaps
- **9 isolated node(s):** `node_modules/next/dist/docs/ guides`, `generate-agent-files.js (written by next dev)`, `Cycle sets (one section or mixed set, shuffled or book order, stats per set)`, `ts-fsrs (FSRS scheduling)`, `Phase 4: Polish (position search, keyboard nav, dark mode, re-extract page)` (+4 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 100 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Chessbook to App (chess PDF to interactive local web app)` connect `Plan Specs & Agent Rules` to `SQLite Data Model`, `CAISSA Brand & Mockups`, `Pipeline Architecture Docs`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `Logo: Board Core (final) - C ring with 2x2 chessboard core and circuit line` (e.g. with `Chessboard-grid motif with circuit path (hero art and case-study thumbnails)` and `Name meaning: Caissa goddess of chess; C.A = Chester Agsamosam, I.S.S.A = Intelligent Software, System and Automation`) actually correct?**
  _`Logo: Board Core (final) - C ring with 2x2 chessboard core and circuit line` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `node_modules/next/dist/docs/ guides`, `generate-agent-files.js (written by next dev)`, `Cycle sets (one section or mixed set, shuffled or book order, stats per set)` to the rest of the system?**
  _9 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Plan Specs & Agent Rules` be split into smaller, more focused modules?**
  _Cohesion score 0.06561085972850679 - nodes in this community are weakly interconnected._
- **Why does `drizzle-orm` connect `Ingest, Eval & DB Scripts` to `Dependencies & Build Config`, `Notation & Move Validation`, `Extraction Backends`?**
  _High betweenness centrality (0.074) - this node is a cross-community bridge._
- **Should `Dependencies & Build Config` be split into smaller, more focused modules?**
  _Cohesion score 0.058279370952821465 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Headless Claude Code extraction backend (claude -p, default)` and `Claude vision LLM extraction via Anthropic API with own key in .env.local`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._