<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Rule 1: the dashboard never scrolls

The repertoire editor (`/rep/[id]`) must fit in 100% of the viewport height on every screen. The page
never scrolls and the board never leaves the screen. Settings and occasional tools (PGN import and
export, repertoire settings, panel settings) go in menus and dialogs, never inline. Hide or shrink
anything that isn't needed while working. Read `RULES.md` before changing any UI.
