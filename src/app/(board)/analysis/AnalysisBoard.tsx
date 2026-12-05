"use client";

import Link from "next/link";
import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { defaultPieces } from "react-chessboard";
import { saveEndgameAction } from "@/app/actions";
import { Board } from "@/components/Board";
import { AppNav, BOARD_SIZE, IconButton, MENU_ITEM, PAGE, PANEL } from "@/components/board-page";
import { EnginePanel } from "@/components/EnginePanel";
import { IconCheck, IconErase, IconFirst, IconFlip, IconLast, IconMenu, IconNext, IconPrev } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { SetupBoard } from "@/components/SetupBoard";
import { TablebasePanel } from "@/components/TablebasePanel";
import { useTablebase } from "@/components/tablebase-client";
import {
  CASTLING, PIECES, START_BOARD, castlingAllowed, checkSetup, parseBoard, setupFromFen, setupToFen,
  type Castling, type PieceCode, type Setup, type Tool,
} from "@/lib/endgame/setup";
import { inTablebase, positionDistance, verdictText } from "@/lib/endgame/tablebase";
import { formatMove, moveNumberOf, playUci, sideToMove, START_FEN, type Color, type PlayedMove } from "@/lib/repertoire/position";

type Tab = "setup" | "tablebase" | "engine";
const TABS: { id: Tab; label: string }[] = [
  { id: "setup", label: "Setup" },
  { id: "tablebase", label: "Tablebase" },
  { id: "engine", label: "Engine" },
];

type Dialog = "menu" | "train" | null;

const PIECE_NAMES: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const pieceName = (p: PieceCode) => `${p[0] === "w" ? "White" : "Black"} ${PIECE_NAMES[p[1]]}`;

const CASTLING_LABEL: Record<Castling, string> = { K: "White O-O", Q: "White O-O-O", k: "Black O-O", q: "Black O-O-O" };

export function AnalysisBoard({ initialFen, signedIn }: { initialFen?: string; signedIn: boolean }) {
  const [setup, setSetupState] = useState<Setup>(() => setupFromFen(initialFen ?? "") ?? setupFromFen(START_FEN)!);
  const startValid = !!initialFen && checkSetup(initialFen).ok;
  const [tab, setTab] = useState<Tab>(() => (!startValid ? "setup" : inTablebase(initialFen!) ? "tablebase" : "engine"));
  const [tool, setTool] = useState<Tool | null>(null);
  const [line, setLine] = useState<PlayedMove[]>([]);
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(() => setup.turn === "b");
  const [dialog, setDialog] = useState<Dialog>(null);
  const tabsId = useId();

  const check = checkSetup(setupToFen(setup));
  const rootFen = check.ok ? check.fen : null;
  const fen = ply > 0 ? line[ply - 1].fen : rootFen;
  const editing = tab === "setup" || !rootFen;
  const orientation = flipped ? "black" : "white";

  /** A new setup starts a new line. */
  function setSetup(next: Setup) {
    setSetupState(next);
    setLine([]);
    setPly(0);
  }

  function selectTab(t: Tab) {
    // Editing starts from the position on the board, not the one the line began in.
    if (t === "setup" && ply > 0 && fen) {
      const here = setupFromFen(fen);
      if (here) setSetup(here);
    }
    setTab(t);
  }

  function onMove(uci: string): boolean {
    if (!fen) return false;
    const m = playUci(fen, uci);
    if (!m) return false;
    if (line[ply]?.uci === m.uci) setPly(ply + 1);
    else {
      setLine([...line.slice(0, ply), m]);
      setPly(ply + 1);
    }
    return true;
  }

  const back = () => setPly((p) => Math.max(0, p - 1));
  const forward = () => setPly((p) => Math.min(line.length, p + 1));

  useEffect(() => {
    function onKey(ev: globalThis.KeyboardEvent) {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (t?.closest('[role="tablist"], dialog')) return;
      const actions: Record<string, () => void> = {
        ArrowLeft: back,
        ArrowRight: forward,
        Home: () => setPly(0),
        End: () => setPly(line.length),
        f: () => setFlipped((v) => !v),
      };
      const fn = actions[ev.key];
      if (fn && (ev.key === "f" || !editing)) {
        ev.preventDefault();
        fn();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onTabKey(ev: KeyboardEvent<HTMLDivElement>) {
    const i = TABS.findIndex((t) => t.id === tab);
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: TABS.length - 1 }[ev.key];
    if (next === undefined) return;
    ev.preventDefault();
    const t = TABS[(next + TABS.length) % TABS.length].id;
    selectTab(t);
    document.getElementById(`${tabsId}-tab-${t}`)?.focus();
  }

  const invalid = <p className="text-sm text-mute">Set up a legal position first: {check.ok ? "" : check.error}</p>;
  const tabContent: Record<Tab, ReactNode> = {
    setup: <SetupTools setup={setup} onSetup={setSetup} tool={tool} onTool={setTool} error={check.ok ? null : check.error} onTrain={() => setDialog("train")} />,
    tablebase: fen ? <TablebasePanel fen={fen} enabled={tab === "tablebase"} onPlay={onMove} /> : invalid,
    engine: fen ? <EnginePanel fen={fen} enabled={tab === "engine"} onPlay={onMove} /> : invalid,
  };

  return (
    <div className={PAGE}>
      <div className="flex shrink-0 flex-col items-center gap-2">
        <div className={BOARD_SIZE}>
          {editing || !fen ? (
            <SetupBoard id="analysis-setup" placement={setup.placement} orientation={orientation} tool={tool} onChange={(placement) => setSetup({ ...setup, placement })} />
          ) : (
            <Board id="analysis" fen={fen} orientation={orientation} onMove={onMove} lastMove={ply > 0 ? line[ply - 1].uci : null} />
          )}
        </div>
        <div className="flex w-full items-center justify-between gap-1">
          <IconButton label="Menu" onClick={() => setDialog("menu")} haspopup><IconMenu /></IconButton>
          <div className="flex items-center gap-1">
            <IconButton label="Start (Home)" onClick={() => setPly(0)} disabled={editing || ply === 0}><IconFirst /></IconButton>
            <IconButton label="Back (←)" onClick={back} disabled={editing || ply === 0}><IconPrev /></IconButton>
            <IconButton label="Forward (→)" onClick={forward} disabled={editing || ply >= line.length}><IconNext /></IconButton>
            <IconButton label="End (End)" onClick={() => setPly(line.length)} disabled={editing || ply >= line.length}><IconLast /></IconButton>
          </div>
          <IconButton label="Flip board (f)" onClick={() => setFlipped((v) => !v)}><IconFlip /></IconButton>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 wide:gap-3">
        <h1 className="text-lg font-bold max-lg:sr-only">Analysis board</h1>

        {!editing && line.length > 0 && rootFen && (
          <div className="flex shrink-0 items-center gap-2 rounded-xl border border-line py-1 pr-1 pl-3">
            <ol aria-label="Moves played" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto whitespace-nowrap text-sm">
              {line.map((m, i) => {
                const label = moveLabel(rootFen, i, m.san);
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => setPly(i + 1)}
                      aria-current={ply === i + 1 ? "step" : undefined}
                      className={`min-h-9 rounded-md px-1.5 font-semibold transition-colors duration-200 ease-brand hover:bg-cloud ${ply === i + 1 ? "bg-cloud text-accent" : ""}`}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ol>
            <button type="button" className="btn btn-quiet btn-sm px-4" onClick={() => { setLine([]); setPly(0); }}>Clear</button>
          </div>
        )}

        <div className={PANEL}>
          <div role="tablist" aria-label="Panels" className="flex shrink-0 border-b border-line" onKeyDown={onTabKey}>
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`${tabsId}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`${tabsId}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => selectTab(t.id)}
                className={`-mb-px min-h-11 flex-1 border-b-2 px-2 text-sm font-semibold transition-colors duration-200 ease-brand ${
                  tab === t.id ? "border-accent text-accent" : "border-transparent text-mute hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {TABS.map((t) => (
            <div
              key={t.id}
              id={`${tabsId}-panel-${t.id}`}
              role="tabpanel"
              aria-labelledby={`${tabsId}-tab-${t.id}`}
              hidden={tab !== t.id}
              className="relative min-h-0 flex-1 overflow-y-auto p-3"
            >
              {tabContent[t.id]}
            </div>
          ))}
        </div>
      </div>

      <Modal variant="drawer" open={dialog === "menu"} onClose={() => setDialog((d) => (d === "menu" ? null : d))} title="Analysis board">
        <BoardMenu fen={fen} onOpen={setDialog} />
      </Modal>
      <Modal open={dialog === "train"} onClose={() => setDialog((d) => (d === "train" ? null : d))} title="Train this position">
        {fen ? <TrainDialog fen={fen} open={dialog === "train"} signedIn={signedIn} /> : invalid}
      </Modal>
    </div>
  );
}

function moveLabel(rootFen: string, i: number, san: string): string {
  const start = moveNumberOf(rootFen);
  const offset = (start.side === "b" ? 1 : 0) + i;
  const number = start.number + Math.floor(offset / 2);
  return formatMove(san, number, offset % 2 === 0 ? "w" : "b", i === 0);
}

/** The Setup tab: pieces to place, side to move, castling, FEN, and the way to training. */
function SetupTools({ setup, onSetup, tool, onTool, error, onTrain }: {
  setup: Setup;
  onSetup: (s: Setup) => void;
  tool: Tool | null;
  onTool: (t: Tool | null) => void;
  error: string | null;
  onTrain: () => void;
}) {
  const fen = setupToFen(setup);
  const [draft, setDraft] = useState<string | null>(null);
  const [fenError, setFenError] = useState<string | null>(null);
  const allowed = castlingAllowed(setup.placement);
  const sideName = useId();

  function loadFen() {
    const next = setupFromFen(draft ?? fen);
    if (!next) return setFenError("That isn't a FEN.");
    setFenError(null);
    setDraft(null);
    onSetup(next);
  }

  const toolButton = (t: Tool, label: string, icon: ReactNode) => (
    <button
      key={t}
      type="button"
      aria-pressed={tool === t}
      aria-label={label}
      title={label}
      onClick={() => onTool(tool === t ? null : t)}
      className={`flex size-11 items-center justify-center rounded-lg border transition-colors duration-200 ease-brand ${
        tool === t ? "border-accent bg-cloud" : "border-line hover:border-line-strong"
      }`}
    >
      {icon}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <div role="group" aria-label="Piece to place: tap a square" className="grid grid-cols-6 gap-1">
          {PIECES.map((p) => toolButton(p, `Place ${pieceName(p)}`, <span className="size-9">{defaultPieces[p]()}</span>))}
        </div>
        {toolButton("erase", "Clear squares", <IconErase />)}
      </div>

      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Side to move</legend>
        {(["w", "b"] as Color[]).map((c) => (
          <label key={c} className="toggle min-h-10 px-3 text-sm">
            <input type="radio" name={sideName} checked={setup.turn === c} onChange={() => onSetup({ ...setup, turn: c })} />
            {c === "w" ? "White" : "Black"} to move
          </label>
        ))}
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-x-3">
        <legend className="col-head mb-1">Castling</legend>
        {CASTLING.map((c) => (
          <label key={c} className={`choice text-sm ${allowed[c] ? "" : "text-dim"}`}>
            <input
              type="checkbox"
              disabled={!allowed[c]}
              checked={allowed[c] && setup.castling.includes(c)}
              onChange={(e) => onSetup({ ...setup, castling: e.target.checked ? [...setup.castling, c] : setup.castling.filter((x) => x !== c) })}
            />
            {CASTLING_LABEL[c]}
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-quiet btn-sm px-4" onClick={() => onSetup({ placement: parseBoard(START_BOARD)!, turn: "w", castling: [...CASTLING] })}>
          Start position
        </button>
        <button type="button" className="btn btn-quiet btn-sm px-4" onClick={() => onSetup({ ...setup, placement: {}, castling: [] })}>
          Empty board
        </button>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="setup-fen" className="col-head">FEN</label>
        <div className="flex gap-2">
          <input
            id="setup-fen"
            value={draft ?? fen}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadFen()}
            spellCheck={false}
            className="input min-w-0 flex-1 px-3 py-2 font-mono text-xs"
          />
          <button type="button" className="btn btn-quiet btn-sm px-4" disabled={draft === null} onClick={loadFen}>Load</button>
        </div>
        {fenError && <p role="alert" className="text-sm font-medium text-danger">{fenError}</p>}
      </div>

      {/* Below the controls, so the palette doesn't move while the position is being built. */}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary btn-sm" disabled={!!error} aria-haspopup="dialog" onClick={onTrain}>
          Train or save…
        </button>
        <p role="status" className="text-sm font-medium text-danger">{error}</p>
      </div>
    </div>
  );
}

/** The ☰ menu: this position's tools, then the rest of the app. */
function BoardMenu({ fen, onOpen }: { fen: string | null; onOpen: (d: Dialog) => void }) {
  const [copied, setCopied] = useState(false);
  const close = () => onOpen(null);
  return (
    <div className="space-y-5">
      <section aria-labelledby="menu-position" className="space-y-1">
        <h3 id="menu-position" className="col-head px-3">This position</h3>
        <ul>
          <li>
            <button type="button" className={MENU_ITEM} aria-haspopup="dialog" disabled={!fen} onClick={() => onOpen("train")}>Train or save…</button>
          </li>
          <li>
            <button
              type="button"
              className={MENU_ITEM}
              disabled={!fen}
              onClick={async () => {
                if (!fen) return;
                await navigator.clipboard.writeText(fen);
                setCopied(true);
              }}
            >
              {copied ? "FEN copied" : "Copy FEN"}
            </button>
          </li>
        </ul>
      </section>
      <AppNav onNavigate={close} />
      <p className="px-3 text-sm text-dim">Keys: ← → to step, Home and End, f to flip. Right-click a piece to remove it while setting up.</p>
    </div>
  );
}

/** Pick a side and start training this position, or save it to the endgame list. */
function TrainDialog({ fen, open, signedIn }: { fen: string; open: boolean; signedIn: boolean }) {
  const [side, setSide] = useState<Color>(sideToMove(fen));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { result } = useTablebase(fen, open);
  const sideName = useId();
  const trainHref = `/endgames/train?${new URLSearchParams({ fen, side, ...(name.trim() ? { name: name.trim() } : {}) })}`;

  async function save() {
    setBusy(true);
    setError(null);
    const res = await saveEndgameAction({ name, fen, side });
    setBusy(false);
    if (res.error || !res.id) return setError(res.error ?? "Couldn't save");
    setSaved(res.id);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-mute">
        {!inTablebase(fen)
          ? "More than 7 pieces: Stockfish plays the other side, and the tablebase checks your moves once 7 pieces are left."
          : result
            ? `${verdictText(result, sideToMove(fen))}${positionDistance(result) ? ` · ${positionDistance(result)}` : ""}. The tablebase plays the other side perfectly.`
            : "Asking the tablebase…"}
      </p>
      <fieldset className="flex flex-wrap items-center gap-2">
        <legend className="label mb-2">I play</legend>
        {(["w", "b"] as Color[]).map((c) => (
          <label key={c} className="toggle">
            <input type="radio" name={sideName} checked={side === c} onChange={() => setSide(c)} />
            {c === "w" ? "White" : "Black"}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <label htmlFor="endgame-name" className="label">Name <span className="font-normal text-dim">(to save it)</span></label>
        <input id="endgame-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Rook and f-pawn" className="input" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={saved ? `/endgames/train?p=${saved}` : trainHref} className="btn btn-primary btn-sm">Start training</Link>
        {signedIn ? (
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy || !name.trim() || saved !== null} onClick={save}>
            {busy ? "Saving…" : "Save to my endgames"}
          </button>
        ) : (
          <Link href={`/signin?next=${encodeURIComponent(`/analysis?fen=${fen}`)}`} className="btn btn-quiet btn-sm">
            Sign in to save
          </Link>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {saved !== null && (
        <p role="status" className="flex items-start gap-2 text-sm font-medium">
          <IconCheck className="mt-0.5 size-4 shrink-0 text-accent" />
          <span>Saved. It&apos;s under <Link href="/endgames" className="link">Endgames</Link>.</span>
        </p>
      )}
    </div>
  );
}
