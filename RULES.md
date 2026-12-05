# Rules

Rules for anyone changing this app, people and AI agents alike. Rule 1 comes first: when something
doesn't fit, cut or move the thing, never the rule.

## Rule 1: the dashboard never scrolls

The dashboard is the repertoire editor (`/rep/[id]`): the board and what you work with next to it.
The other board pages, the analysis board (`/analysis`) and the endgame trainer (`/endgames/train`),
follow the same rule.

- **Everything fits in 100% of the viewport height**, on every screen: phones in portrait and
  landscape, tablets, laptops, desktops. The page itself never scrolls, so the board never leaves
  the screen.
- **Only what matters while working is on screen**: the board, its toolbar, and one panel with tabs
  (Suggest, Move, Explorer, Engine). On wide screens the move tree is shown too; on phones it's hidden.
- **Settings and occasional tools live in menus and dialogs**, never inline on the page: the ☰ menu
  (navigation, Drill, Find gaps, PGN import and export, repertoire settings, "Add moves I play"),
  and a dialog per panel for its settings (e.g. recommendation settings).
- **The board shrinks to make room**, not the other way round. Its size is computed from the
  viewport (`dvh`) by `BOARD_SIZE` in `src/components/board-page.tsx`, shared by every board page; if
  you add anything to a board column, update that reserve.
- **Long content scrolls inside its own panel** (explorer table, move tree, a tab's content), never
  the page. Keep panels compact so that's rare: short labels, tags instead of sentences, no
  explanations. Explanations go on the Tips page (`/tips`).
- **Titles are tiny or hidden.** On phones the repertoire name is only in the menu.
- Check it before you finish: at 375×553 (a small phone with browser bars), 390×664, 844×390
  (landscape), 768×1024, 1280×720 and 1440×900, `document.documentElement.scrollHeight` must equal
  `innerHeight`, with every tab open.

## Other rules

- Mobile first: design for a phone in portrait, then widen.
- Touch targets are at least 44×44 px.
- Brand colours and components are in `src/app/globals.css` and `docs/BRAND-PROMPT.md`.
- Everything saved belongs to an account. Store functions (`src/lib/*/store.ts`) take the user's id first
  and treat another user's row as not found; pages that need an account call `requireUser`, server
  actions call `actionUser`. Analysis and endgame training must keep working signed out.
