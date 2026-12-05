/**
 * Pieces shared by the full-screen board pages (repertoire editor, analysis board, endgame trainer):
 * one screen high, never scrolling (RULES.md, rule 1).
 */
import Link from "next/link";
import type { ReactNode } from "react";

/*
 * The board's size. The page is one screen and never scrolls, so the board gives way to everything else.
 * Stacked (phones, portrait tablets): the full width, but leaving 17.25rem of height for the page
 *   padding (1rem), the toolbar (2.75rem), two gaps (1rem) and the panel's minimum (12.5rem), and at
 *   most 62% of the height, so a portrait tablet keeps a usable panel (phones hit the width first).
 * Side by side (`wide`): leaving 5.25rem of height for the padding (2rem), the toolbar and a gap, and
 *   31rem of width for the panel column; at most 50rem.
 * Anything added to the board column must be added to these reserves.
 */
export const BOARD_SIZE =
  "w-[min(100%,calc(100dvh_-_17.25rem),62dvh)] wide:w-[min(50rem,calc(100dvh_-_5.25rem),calc(100vw_-_31rem))]";

/** The page: board column and panel column, stacked on phones and side by side when wide. */
export const PAGE =
  "mx-auto flex min-h-0 w-full max-w-[90rem] flex-1 flex-col gap-2 px-2 py-2 sm:px-4 wide:flex-row wide:gap-6 wide:py-4 lg:px-6";

/** The panel column's bordered box. */
export const PANEL = "flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line";

export function IconButton({ label, onClick, disabled, haspopup, pressed, children }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  haspopup?: boolean;
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`btn btn-icon ${pressed ? "bg-accent text-accent-ink hover:bg-accent-deep" : "btn-quiet"}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-haspopup={haspopup ? "dialog" : undefined}
      aria-pressed={pressed}
      title={label}
    >
      {children}
    </button>
  );
}

export const MENU_ITEM =
  "flex min-h-11 w-full items-center rounded-lg px-3 text-left font-medium transition-colors duration-200 ease-brand hover:bg-cloud";

/** The app's sections, for the ☰ menus of the board pages (which have no site header). */
export function AppNav({ onNavigate, extra }: { onNavigate: () => void; extra?: ReactNode }) {
  return (
    <nav aria-labelledby="menu-app" className="space-y-1">
      <h3 id="menu-app" className="col-head px-3">CAISSA</h3>
      <ul>
        {extra}
        <li><Link href="/" className={MENU_ITEM} onClick={onNavigate}>All repertoires</Link></li>
        <li><Link href="/drill" className={MENU_ITEM} onClick={onNavigate}>Drill everything</Link></li>
        <li><Link href="/endgames" className={MENU_ITEM} onClick={onNavigate}>Endgames</Link></li>
        <li><Link href="/analysis" className={MENU_ITEM} onClick={onNavigate}>Analysis board</Link></li>
        <li><Link href="/tips" className={MENU_ITEM} onClick={onNavigate}>Tips</Link></li>
        {/* Signed out, settings sends you to sign in and back. */}
        <li><Link href="/settings" className={MENU_ITEM} onClick={onNavigate}>Account</Link></li>
      </ul>
    </nav>
  );
}
