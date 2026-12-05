# Chessbook → App: Plan

Turn any chess PDF (text-based or scanned) into an interactive local web app with
game stepping, puzzles, engine analysis, and spaced-repetition drills.

> **Priority change (2026-12-04):** the **opening repertoire** is now the core of the app and is
> built first. The PDF pipeline below stays as a secondary feature (puzzles / Woodpecker later).

## Opening repertoire (core feature)

### Decided specs

| Area | Decision |
|---|---|
| Sources | Import PGN files (with variations, comments, NAGs) · build and edit lines on the board |
| Structure | Any number of **named repertoires**, each with a colour (e.g. "White: 1.e4", "Black vs 1.d4: KID") |
| Modes | **Drill trainer** · **tree browser/editor** · **gap finder** |
| Scheduling | Chosen per session: **FSRS per move** · **FSRS per line** · **cycles** (Woodpecker-style, time target halves each cycle) · **free practice** (no scheduling) |
| Opponent replies in drills | **Due-first, then weighted**: prefer replies whose subtree has due cards, otherwise weight by how often the reply is played (Lichess stats when cached, else equal) |
| Gap data | Lichess opening explorer (needs a personal token, `LICHESS_TOKEN` in `.env.local`) + local Stockfish; Stockfish-only when no token |
| PDF pipeline | Kept as is, secondary |

### Design

- **Positions, not move lists.** Each repertoire is a set of moves (edges) between positions. A position is keyed by
  the first four FEN fields (placement, side, castling, en-passant only when a capture is legal), so transpositions merge
  into one node and share their cards. Walks over the graph guard against cycles (e.g. Nf3 Nf6 Ng1 Ng8).
- **Your moves vs theirs.** A move is "mine" when the side to move matches the repertoire colour. Only my moves get
  cards; the opponent's moves are what the app plays against me.
- **Cards.** `move` cards (one per my-move edge) for FSRS-per-move; `line` cards (one per line, keyed by the line's last
  edge) for FSRS-per-line. Card state is ts-fsrs (FSRS-7) JSON plus a `due_at` column for queries.
- **Drill walk.** From the root, the app plays opponent moves (by the reply policy) and waits for mine. Several
  repertoire moves in one position: the due one (else the main one) is asked; playing the sibling is not a mistake.
  Wrong move → mistake recorded, retry; second miss or "Show" reveals the move. Grading (FSRS modes): due/new card
  played right first time → Good; any mistake → Again; a right move on a card that isn't due changes nothing.
  In FSRS-per-move a line stops once no due cards remain further down. Cycles and free practice don't touch FSRS.
- **Gap finder.** Walks the tree; at opponent-to-move positions lists explorer moves (≥ share threshold) and engine
  candidates the repertoire doesn't answer; at my-to-move positions with no move flags "no reply prepared". Gaps are
  ranked by **reach probability** (product of opponent move shares along the path) × move share. "Add" opens the
  editor at that position.
- **Explorer proxy.** `/api/explorer` adds the token server-side and caches responses in SQLite, so drills reuse the
  stats offline.
- **Engine.** Stockfish 19 lite single-threaded WASM (`public/engine/`, copied from `node_modules` before dev/build) in a
  web worker; no cross-origin-isolation headers needed.

### Data model (added tables)

- `repertoires` (name, colour, root FEN)
- `rep_moves` (repertoire, from key, uci, san, to key, comment, NAGs, sibling order); unique per (repertoire, from, uci)
- `rep_cards` (repertoire, kind move|line, edge, FSRS JSON, due_at)
- `rep_reviews` (card, mode, rating, mistakes, time)
- `rep_cycles` (repertoires, cycle number, lines, mistakes, time, target)
- `explorer_cache` (source + params + position key → JSON, fetched_at)
- `users`, `auth_accounts` (provider lichess|google|password, subject, scrypt hash for passwords), `sessions`
  (SHA-256 of the cookie token, expiry), `login_throttle`; `user_id` on `repertoires`, `rep_cycles`,
  `endgame_positions`, `endgame_attempts`

### Build order

1. ✅ Schema, position/PGN/tree/drill/FSRS logic with unit tests (`src/lib/repertoire/*`)
2. ✅ Repertoire list (`/`), tree browser/editor (`/rep/[id]`), PGN import/export, engine and explorer panels
3. ✅ Drill trainer (`/drill`) with the four session modes; session logic in `src/lib/repertoire/session.ts`
4. ✅ Gap finder (`/rep/[id]/gaps`) with the explorer proxy (`/api/explorer`) and Stockfish (`/engine/[file]`)
5. ✅ Endgames: a catalogue (`/endgames`) and trainer (`/endgames/train`) against the Lichess 7-piece Syzygy
   tablebase, and an analysis board with a position editor (`/analysis`); logic in `src/lib/endgame/*`
6. ✅ Accounts: sign in with Lichess, Google or email + password (`/signin`), link them in `/settings`;
   repertoires, drills and saved endgames belong to an account. Analysis and endgame training work signed out
   and save nothing. Pre-account data goes to `CAISSA_OWNER`. Logic in `src/lib/auth/*`
7. Later: stats page, keyboard shortcuts everywhere, importing openings from book PDFs, password reset by email

## Decided specs

| Area | Decision |
|---|---|
| Features | Step through games · Solve puzzles · Engine analysis · Spaced-repetition drills |
| Input | Mixed: text-layer PDFs and scanned PDFs |
| Extraction | Vision LLM (Claude) + chess-rules validation |
| Audience | Anyone can sign up; each account sees only its own data. Hosted (Vercel or Cloudflare + Turso) or local |
| First book | *The Woodpecker Method* (Axel Smith & Hans Tikkanen): English, algebraic notation, PGN export |
| LLM | Anthropic API directly, with your own key in `.env.local` |
| UI style | Minimal: plain board, neutral colours, little chrome |

## Assumed defaults (override any of these)

| Area | Default | Why |
|---|---|---|
| Stack | Next.js + TypeScript, one app | UI and pipeline share types; chess.js and Stockfish WASM are JS-native |
| DB | SQLite (better-sqlite3 + Drizzle) | Local, zero-setup, a single file per library |
| Error handling | Review screen before a book is "published" | LLM misreads are certain; fixing them on a board is fast |
| MVP | Pipeline + **puzzles + Woodpecker cycles** | The first book is an exercise book (≈1,128 puzzles) whose method is repeating cycles at increasing speed |
| Reader | Reflowed chapters, original page one click away | Clickable moves feel native; the page image allows a quick check |
| Models | Claude Opus 5.5 for extraction (`EXTRACT_MODEL` env to switch, e.g. to `claude-sonnet-5-5`) | Start with the most accurate model; downgrade only if the eval shows Sonnet holds up on this book |

## Woodpecker book specifics

- **Layout:** pages of puzzle diagrams (several per page) in three difficulty sections (easy, intermediate,
  advanced), with the solutions printed in a separate part of the book and keyed by puzzle number.
  → Extraction treats it as an *exercise book*: diagrams and solutions are extracted separately, then
  linked by number in the stitching stage.
- **Diagram is the source of truth.** Most puzzles have no moves leading up to them, so the move-sequence
  cross-check doesn't apply. Each diagram FEN gets:
  - legality checks (kings, pawn ranks, side to move from the caption; the side **not** to move must not be in check)
  - a **solution replay**: the solution line must be legal from that FEN. If it isn't, the FEN is suspect and the
    cropped diagram is re-read by the stronger model.
  - an engine sanity check: Stockfish should judge the book's first move as clearly best, or close to it.
- **Solutions** include main lines, side lines and prose, so they are stored as PGN with variations and comments.
- **Woodpecker cycle mode** (replaces generic spaced repetition for this book):
  - Cycle 1: solve every puzzle in a section, tracking time and accuracy
  - Cycles 2–7: the same set again, with the time target roughly halved each cycle, as in the book
  - Show stats per cycle (total time, accuracy, slowest and most-missed puzzles)
  - A spaced-repetition queue of missed puzzles stays available as an extra mode
- **Puzzle mode:** board set to the puzzle's position; you play the moves and the app answers with the defending moves from the
  book's line. Any other move is checked by the engine: "also wins" or "wrong". Then the book's full
  solution and comments are shown.
- **Test corpus:** Woodpecker comes first. Later add one scanned book and one book of annotated
  games so the general pipeline gets tested on other layouts.

## Architecture

```
PDF ──► Ingest ──► Page extraction (LLM) ──► Normalize ──► Validate/repair ──► Stitch ──► Review UI ──► Library
         │            │                                      │                                         │
   render PNGs   JSON blocks per page                 chess.js replay                     Reader · Puzzles · Drills
   + text layer  (prose, moves, diagrams,             FEN sanity checks                   Stockfish WASM (web worker)
                  exercises, solutions)               auto-fix confusables
```

### Pipeline stages

1. **Ingest**: save the PDF, render each page to PNG (~200 DPI) with `mupdf` (or `pdfjs-dist`),
   and pull the text layer when one exists. Classify each page as text-based or scanned.
2. **Page extraction**: send each page image (plus its text layer as a hint) to Claude vision
   with a strict JSON schema. Pages run in parallel with a concurrency limit, and the long
   system prompt is cached. Block types:
   - `heading`, `prose` (with inline move references)
   - `moves`: move numbers, SAN tokens, annotations (`!?`, `+-`), nested variations, comments
   - `diagram`: bounding box, FEN guess, side to move, caption ("White to play")
   - `exercise` / `solution`: number, prompt, and a link to its diagram
3. **Normalize**: figurine notation → SAN; foreign piece letters (German K D T L S, French R D T F C,
   etc.); `0-0` → `O-O`; strip NAG glyphs into annotations.
4. **Validate & repair**:
   - Replay every line with chess.js from the start position or the nearest preceding diagram.
   - When a move is illegal, try fixes for common misreads (`B↔8`, `l↔1`, `S↔5`, wrong piece letter,
     a missing capture `x`, a wrong file), and accept a fix only if exactly one candidate is legal.
   - Check each diagram FEN: one king per side, no pawns on the 1st or 8th rank, a plausible piece count. Cross-check the diagram
     against the position the move sequence reaches at that point. If they disagree, re-crop the diagram and run a second,
     diagram-only LLM pass.
   - Flag anything that can't be fixed confidently, along with the reason.
5. **Stitch**: join games and variations that run across pages, build chapters, link exercises to
   solutions (often printed at the end of the chapter), and output PGN for each game.
6. **Review UI**: a three-pane view with the page image, the extracted content, and an interactive board.
   Flags are listed first, and you can fix one by making the move or setting up the position on the board. Publish when the book is clean.

### Data model (SQLite)

- `book` (title, author, file, status: processing / review / published)
- `page` (book, number, image path, text layer, kind, extraction JSON, status)
- `chapter` (book, order, title)
- `block` (chapter, order, type, payload JSON, source page and bounding box)
- `game` (chapter, PGN with variations, headers)
- `position` (FEN, source block): diagrams and key positions
- `exercise` (position, prompt, solution line, difficulty)
- `flag` (block or move ref, reason, resolved)
- `review_card` (exercise or opening line, FSRS state, due date) via `ts-fsrs`
- `job` (book, stage, progress, error): processing runs in the background so it can be resumed

### Frontend

- Board: `react-chessboard` (or `chessground`) with `chess.js`
- Engine: Stockfish WASM in a web worker, on demand (eval bar, best line, multi-PV)
- Reader: reflowed chapter text; clicking a move updates the board; diagrams load as you scroll
- Puzzles: start from the exercise's position, check your moves against the solution line,
  let the engine accept alternative wins, then show the book's explanation
- Drills: an FSRS queue of exercises and opening lines (play the book's move to pass)

## Phases

**Phase 0: Foundation and eval harness**
- Scaffold Next.js, SQLite and Drizzle, and add the Anthropic SDK (key read from `.env.local`)
- Build a test corpus of 3–5 of your own PDFs (one text-based, one scanned, one figurine notation,
  one exercise book)
- Eval script that reports, per book, the % of moves that are legal, the % of diagram FENs that are valid,
  the % of diagrams that match the move sequence, and the cost
  → Every later prompt change is measured against this

**Phase 1: MVP (exercise books, run on Woodpecker)**
- Upload → ingest → extraction of diagrams and solutions → validate/repair → link by puzzle number → review UI
- Library page, puzzle mode with engine check, Woodpecker cycle mode with timing and stats
- Stockfish analysis on any puzzle after solving it; PGN export (puzzles with FEN and solutions)

**Phase 2: Game books**
- Reflowed reader with the game viewer, moves spanning pages, and annotations and variations

**Phase 3: Spaced-repetition drills**
- FSRS cards from missed puzzles and opening lines; daily review queue

**Phase 4: Polish**
- Position search across all books (by FEN), a "same position in other books" link,
  keyboard navigation, dark mode, re-extracting a single page

## Risks

| Risk | Mitigation |
|---|---|
| Vision LLMs misread diagrams | Cross-check against the move-derived position; second pass on the cropped diagram; manual setup on the board in review; later, an optional dedicated board-recognition model |
| Games spanning pages, solutions far from exercises | A separate stitching stage that runs over the whole book after the per-page extraction |
| Cost on 400-page books | Skip blank or index pages, cache prompts, use a cheaper model first and escalate only pages that fail validation |
| Descriptive notation in older books (P-K4) | Detect it and convert during normalization; leave it until after the MVP unless your books need it |
| Copyright | Local and personal only; nothing is uploaded except page images sent to the API for extraction |

## Settled

- **Cycle sets:** the user chooses when starting a cycle: one section (easy / intermediate / advanced) or a
  mixed set (any combination of sections, shuffled or in book order). Stats are kept per set.
- **Book files:** PDFs go in `books/` (git-ignored); page renders and the SQLite DB go in `data/` (git-ignored).
