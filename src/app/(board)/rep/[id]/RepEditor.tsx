"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  addMoveAction, deleteMoveAction, deleteRepertoireAction, exportPgnAction, importPgnAction,
  promoteMoveAction, renameRepertoireAction, setCommentAction,
} from "@/app/actions";
import { ARROW_MINE, ARROW_THEIRS, Board, type Arrow } from "@/components/Board";
import { EnginePanel } from "@/components/EnginePanel";
import { ExplorerPanel } from "@/components/ExplorerPanel";
import { IconCheck, IconFirst, IconFlip, IconLast, IconMenu, IconNext, IconPrev } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { MoveTree } from "@/components/MoveTree";
import { RecommendationsPanel, useRecommendations } from "@/components/RecommendationsPanel";
import { DueDot, SidePill } from "@/components/ui";
import { RepGraph, type Edge } from "@/lib/repertoire/graph";
import { formatMove, keyToFen, nagText, playUci, plyNumber, positionKey, type PlayedMove } from "@/lib/repertoire/position";
import type { Repertoire } from "@/lib/repertoire/store";

type Props = {
  rep: Repertoire;
  initialEdges: Edge[];
  /** Due time of each of my moves' cards */
  due: Record<number, number>;
  now: number;
  at?: string;
  play?: string;
};

type Tab = "suggest" | "move" | "explorer" | "engine";
const TABS: { id: Tab; label: string }[] = [
  { id: "suggest", label: "Suggest" },
  { id: "move", label: "Move" },
  { id: "explorer", label: "Explorer" },
  { id: "engine", label: "Engine" },
];

type Dialog = "menu" | "pgn" | "settings" | null;

/*
 * The board's size. RULES.md, rule 1: the dashboard is one screen and never scrolls, so the board
 * gives way to everything else.
 * Stacked (phones, portrait tablets): the full width, but leaving 17.25rem of height for the page
 *   padding (1rem), the toolbar (2.75rem), two gaps (1rem) and the panel's minimum (12.5rem), and at
 *   most 62% of the height, so a portrait tablet keeps a usable panel (phones hit the width first).
 * Side by side (`wide`): leaving 5.25rem of height for the padding (2rem), the toolbar and a gap, and
 *   31rem of width for the panel column; at most 50rem.
 * Anything added to the board column must be added to these reserves.
 */
const BOARD_SIZE =
  "w-[min(100%,calc(100dvh_-_17.25rem),62dvh)] wide:w-[min(50rem,calc(100dvh_-_5.25rem),calc(100vw_-_31rem))]";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function initialPosition(graph: RepGraph, rootFen: string, at?: string, play?: string) {
  let path: Edge[] = [];
  if (at) path = graph.pathTo(at) ?? [];
  let extra: PlayedMove[] = [];
  if (play && (!at || path.length || at === graph.rootKey)) {
    const key = path.length ? path[path.length - 1].toKey : graph.rootKey;
    const m = playUci(path.length ? keyToFen(key) : rootFen, play);
    if (m) {
      const hit = graph.children(key).find((e) => e.uci === m.uci);
      if (hit) path = [...path, hit];
      else extra = [m];
    }
  }
  return { path: path.map((e) => e.id), extra };
}

export function RepEditor({ rep, initialEdges, due, now, at, play }: Props) {
  const rootKey = positionKey(rep.rootFen);
  const [edges, setEdges] = useState(initialEdges);
  const graph = useMemo(() => new RepGraph(edges, rootKey, rep.color), [edges, rootKey, rep.color]);
  const [start] = useState(() => initialPosition(new RepGraph(initialEdges, rootKey, rep.color), rep.rootFen, at, play));
  const [path, setPath] = useState<number[]>(start.path);
  const [extra, setExtra] = useState<PlayedMove[]>(start.extra);
  const [record, setRecord] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [tab, setTab] = useState<Tab>("suggest");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tabsId = useId();

  // The path as edges, cut where it stops matching the graph (e.g. after a delete).
  const pathEdges = useMemo(() => {
    const out: Edge[] = [];
    let key = rootKey;
    for (const id of path) {
      const e = graph.edge(id);
      if (!e || e.fromKey !== key) break;
      out.push(e);
      key = e.toKey;
    }
    return out;
  }, [graph, path, rootKey]);
  const ids = pathEdges.map((e) => e.id);
  const baseKey = pathEdges.length ? pathEdges[pathEdges.length - 1].toKey : rootKey;
  const baseFen = pathEdges.length ? keyToFen(baseKey) : rep.rootFen;
  const fen = extra.length ? extra[extra.length - 1].fen : baseFen;
  const current = extra.length ? null : (pathEdges[pathEdges.length - 1] ?? null);
  const children = extra.length ? [] : graph.children(baseKey);
  const covered = new Set(children.map((e) => e.uci));
  const rec = useRecommendations({ fen, graph, rootFen: rep.rootFen, covered });
  const lastMove = extra.length ? extra[extra.length - 1].uci : (current?.uci ?? null);
  const orientation = (rep.color === "w") !== flipped ? "white" : "black";

  const arrows: Arrow[] = children.map((e) => ({
    startSquare: e.uci.slice(0, 2),
    endSquare: e.uci.slice(2, 4),
    color: graph.isMine(e) ? ARROW_MINE : ARROW_THEIRS,
  }));

  function goTo(next: number[]) {
    setPath(next);
    setExtra([]);
    setError(null);
  }

  async function save(moves: PlayedMove[], fromKey: string, prefix: number[]) {
    setBusy(true);
    setError(null);
    try {
      const added: Edge[] = [];
      let key = fromKey;
      for (const m of moves) {
        const e = await addMoveAction(rep.id, key, m.uci);
        added.push(e);
        key = e.toKey;
      }
      setEdges((prev) => {
        const have = new Set(prev.map((e) => e.id));
        return [...prev, ...added.filter((e) => !have.has(e.id))];
      });
      setPath([...prefix, ...added.map((e) => e.id)]);
      setExtra([]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function onMove(uci: string): boolean {
    if (busy) return false;
    const m = playUci(fen, uci);
    if (!m) return false;
    if (!extra.length) {
      const hit = children.find((e) => e.uci === m.uci);
      if (hit) {
        goTo([...ids, hit.id]);
        return true;
      }
    }
    const moves = [...extra, m];
    setExtra(moves);
    if (record) void save(moves, baseKey, ids);
    return true;
  }

  function back() {
    if (extra.length) setExtra(extra.slice(0, -1));
    else if (ids.length) goTo(ids.slice(0, -1));
  }
  function forward() {
    const main = children[0];
    if (main) goTo([...ids, main.id]);
  }
  function toEnd() {
    const out = [...ids];
    const seen = new Set([baseKey]);
    for (let key = baseKey; ; ) {
      const main = graph.children(key)[0];
      if (!main || seen.has(main.toKey)) break;
      out.push(main.id);
      seen.add(main.toKey);
      key = main.toKey;
    }
    goTo(out);
  }

  useEffect(() => {
    function onKey(ev: globalThis.KeyboardEvent) {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      // Arrow keys move between tabs in the tab list, and dialogs have their own controls.
      if (t?.closest('[role="tablist"], dialog')) return;
      const actions: Record<string, () => void> = {
        ArrowLeft: back,
        ArrowRight: forward,
        Home: () => goTo([]),
        End: toEnd,
        f: () => setFlipped((v) => !v),
      };
      const fn = actions[ev.key];
      if (fn) {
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
    setTab(t);
    document.getElementById(`${tabsId}-tab-${t}`)?.focus();
  }

  const tabContent: Record<Tab, ReactNode> = {
    suggest: <RecommendationsPanel rec={rec} onPlay={onMove} />,
    move:
      extra.length > 0 ? (
        <p className="text-sm text-mute">These moves aren&apos;t in the repertoire yet. Add or discard them above.</p>
      ) : (
        <Position
          key={current?.id ?? "root"}
          rep={rep}
          graph={graph}
          current={current}
          ply={pathEdges.length - 1}
          moves={children}
          ids={ids}
          onGo={goTo}
          onEdges={setEdges}
          onError={setError}
          canPractise={graph.countReachable(baseKey, (e) => graph.isMine(e)) > 0}
          practiseHref={`/drill?rep=${rep.id}&from=${encodeURIComponent(baseKey)}`}
        />
      ),
    explorer: <ExplorerPanel fen={fen} enabled={tab === "explorer"} covered={covered} onPlay={onMove} />,
    engine: <EnginePanel fen={fen} enabled={tab === "engine"} onPlay={onMove} />,
  };

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[90rem] flex-1 flex-col gap-2 px-2 py-2 sm:px-4 wide:flex-row wide:gap-6 wide:py-4 lg:px-6">
      {/* The board and its toolbar */}
      <div className="flex shrink-0 flex-col items-center gap-2">
        <div className={BOARD_SIZE}>
          <Board id="editor" fen={fen} orientation={orientation} onMove={onMove} arrows={arrows} lastMove={lastMove} movable={busy ? "none" : undefined} />
        </div>
        <div className="flex w-full items-center justify-between gap-1">
          <IconButton label="Menu" onClick={() => setDialog("menu")} haspopup><IconMenu /></IconButton>
          <div className="flex items-center gap-1">
            <IconButton label="Start (Home)" onClick={() => goTo([])}><IconFirst /></IconButton>
            <IconButton label="Back (←)" onClick={back}><IconPrev /></IconButton>
            <IconButton label="Forward along the main line (→)" onClick={forward} disabled={!children.length}><IconNext /></IconButton>
            <IconButton label="End of the main line (End)" onClick={toEnd}><IconLast /></IconButton>
          </div>
          <IconButton label="Flip board (f)" onClick={() => setFlipped((v) => !v)}><IconFlip /></IconButton>
        </div>
      </div>

      {/* Everything else: one panel, plus the move tree and a small title on wide screens */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 wide:gap-3">
        <div className="flex items-center gap-2 max-lg:sr-only">
          <h1 className="min-w-0 truncate text-lg font-bold">{rep.name}</h1>
          <SidePill color={rep.color} />
        </div>

        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        {extra.length > 0 && (
          <div className="flex shrink-0 items-center gap-2 rounded-xl border border-dashed border-line-strong py-1 pr-1 pl-3">
            <p className="min-w-0 flex-1 truncate text-sm">
              <span className="text-mute">Not saved: </span>
              <span className="font-semibold">
                {extra.map((m, i) => {
                  const { number, side } = plyNumber(rep.rootFen, pathEdges.length + i);
                  return <span key={i} className="mr-1">{formatMove(m.san, number, side, i === 0)}</span>;
                })}
              </span>
            </p>
            <button type="button" className="btn btn-primary btn-sm px-4" disabled={busy} onClick={() => save(extra, baseKey, ids)}>
              {busy ? "Saving…" : "Add"}
            </button>
            <button type="button" className="btn btn-quiet btn-sm px-4" disabled={busy} onClick={() => setExtra([])}>Discard</button>
          </div>
        )}

        <section aria-labelledby="moves-heading" className="hidden min-h-0 flex-[2] flex-col rounded-2xl border border-line px-4 py-3 lg:flex">
          <div className="flex shrink-0 items-baseline justify-between gap-4">
            <h2 id="moves-heading" className="text-sm font-bold">Moves</h2>
            <p className="flex items-center gap-3 text-xs text-dim">
              <span className="flex items-center gap-1.5"><DueDot kind="due" /> due</span>
              <span className="flex items-center gap-1.5"><DueDot kind="new" /> not drilled yet</span>
            </p>
          </div>
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
            <MoveTree graph={graph} rootFen={rep.rootFen} path={ids} onSelect={goTo} due={due} now={now} />
          </div>
        </section>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line lg:flex-[3]">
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
                onClick={() => setTab(t.id)}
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
              // relative: absolutely positioned children (sr-only text) are clipped here, not added to the page height.
              className="relative min-h-0 flex-1 overflow-y-auto p-3"
            >
              {tabContent[t.id]}
            </div>
          ))}
        </div>
      </div>

      <Modal variant="drawer" open={dialog === "menu"} onClose={() => setDialog((d) => (d === "menu" ? null : d))} title={rep.name}>
        <EditorMenu rep={rep} record={record} onRecord={setRecord} onOpen={setDialog} />
      </Modal>
      <Modal open={dialog === "pgn"} onClose={() => setDialog((d) => (d === "pgn" ? null : d))} title="PGN import and export">
        <PgnTools rep={rep} onEdges={setEdges} />
      </Modal>
      <Modal open={dialog === "settings"} onClose={() => setDialog((d) => (d === "settings" ? null : d))} title="Repertoire settings">
        <Settings rep={rep} />
      </Modal>
    </div>
  );
}

function IconButton({ label, onClick, disabled, haspopup, children }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  haspopup?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="btn btn-quiet btn-icon"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-haspopup={haspopup ? "dialog" : undefined}
      title={label}
    >
      {children}
    </button>
  );
}

const MENU_ITEM = "flex min-h-11 w-full items-center rounded-lg px-3 text-left font-medium transition-colors duration-200 ease-brand hover:bg-cloud";

/** The ☰ menu: this repertoire's tools, the "Add moves I play" setting, and the rest of the app. */
function EditorMenu({ rep, record, onRecord, onOpen }: {
  rep: Repertoire;
  record: boolean;
  onRecord: (v: boolean) => void;
  onOpen: (d: Dialog) => void;
}) {
  const close = () => onOpen(null);
  return (
    <div className="space-y-5">
      <section aria-labelledby="menu-rep" className="space-y-1">
        <div className="flex items-center justify-between gap-2 px-3">
          <h3 id="menu-rep" className="col-head">This repertoire</h3>
          <SidePill color={rep.color} />
        </div>
        <ul>
          <li><Link href={`/drill?rep=${rep.id}`} className={MENU_ITEM} onClick={close}>Drill</Link></li>
          <li><Link href={`/rep/${rep.id}/gaps`} className={MENU_ITEM} onClick={close}>Find gaps</Link></li>
          <li>
            <button type="button" className={MENU_ITEM} aria-haspopup="dialog" onClick={() => onOpen("pgn")}>PGN import and export</button>
          </li>
          <li>
            <button type="button" className={MENU_ITEM} aria-haspopup="dialog" onClick={() => onOpen("settings")}>Rename or delete</button>
          </li>
        </ul>
        <label className="choice px-3 font-medium">
          <input type="checkbox" checked={record} onChange={(e) => onRecord(e.target.checked)} /> Add moves I play
        </label>
        <p className="px-3 text-sm text-dim">When off, moves you play are only previewed until you add them.</p>
      </section>

      <nav aria-labelledby="menu-app" className="space-y-1">
        <h3 id="menu-app" className="col-head px-3">CAISSA</h3>
        <ul>
          <li><Link href="/" className={MENU_ITEM} onClick={close}>All repertoires</Link></li>
          <li><Link href="/drill" className={MENU_ITEM} onClick={close}>Drill everything</Link></li>
          <li><Link href="/tips" className={MENU_ITEM} onClick={close}>Tips</Link></li>
        </ul>
      </nav>

      <p className="px-3 text-sm text-dim">Keys: ← → to step, Home and End, f to flip.</p>
    </div>
  );
}

type PositionProps = {
  rep: Repertoire;
  graph: RepGraph;
  current: Edge | null;
  ply: number;
  /** Moves from the current position */
  moves: readonly Edge[];
  ids: number[];
  onGo: (path: number[]) => void;
  onEdges: (fn: (prev: Edge[]) => Edge[]) => void;
  onError: (e: string | null) => void;
  canPractise: boolean;
  practiseHref: string;
};

/** The Move tab: where you are, the moves from here, and the selected move's comment and actions. */
function Position({ rep, graph, current, ply, moves: children, ids, onGo, onEdges, onError, canPractise, practiseHref }: PositionProps) {
  const [comment, setComment] = useState(current?.comment ?? "");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const deleteCount = current && confirming ? graph.deletionSet(current.id).length : 0;
  const siblings = current ? graph.children(current.fromKey) : [];

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    onError(null);
    try {
      await fn();
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const saveComment = () =>
    run(async () => {
      if (!current) return;
      await setCommentAction(rep.id, current.id, comment);
      const text = comment.trim() || null;
      onEdges((prev) => prev.map((e) => (e.id === current.id ? { ...e, comment: text } : e)));
    });

  const promote = () =>
    run(async () => {
      if (!current) return;
      const sorts = new Map((await promoteMoveAction(rep.id, current.id)).map((s) => [s.id, s.sort]));
      onEdges((prev) => prev.map((e) => (sorts.has(e.id) ? { ...e, sort: sorts.get(e.id)! } : e)));
    });

  const remove = () =>
    run(async () => {
      if (!current) return;
      const gone = new Set(await deleteMoveAction(rep.id, current.id));
      onEdges((prev) => prev.filter((e) => !gone.has(e.id)));
      onGo(ids.slice(0, -1));
    });

  const label = current
    ? (() => {
        const { number, side } = plyNumber(rep.rootFen, ply);
        return formatMove(current.san, number, side, true) + nagText(current.nags);
      })()
    : "Start position";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold">{label}</h2>
        {current && <span className="pill">{graph.isMine(current) ? "Your move" : "Opponent's move"}</span>}
        {canPractise && (
          <Link href={practiseHref} className="btn btn-quiet btn-sm ml-auto px-4" title="Practise from here">Practise</Link>
        )}
      </div>

      {children.length ? (
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="col-head">Next</h3>
          {children.map((e, i) => (
            <button
              key={e.id}
              type="button"
              onClick={() => onGo([...ids, e.id])}
              className={`btn btn-sm border-[1.5px] bg-white px-4 hover:bg-cloud ${graph.isMine(e) ? "border-accent text-accent" : "border-ink text-ink"}`}
              title={e.comment ?? undefined}
            >
              {e.san}
              {nagText(e.nags)}
              {i === 0 && children.length > 1 && <span className="text-xs font-semibold text-dim">main</span>}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-mute">
          {graph.isMyTurn(current?.toKey ?? graph.rootKey)
            ? "Your move here isn't prepared yet. Play it on the board."
            : "No reply from the opponent prepared yet. Play one on the board."}
        </p>
      )}

      {current && (
        <>
          <div className="flex gap-2">
            <label htmlFor="move-comment" className="sr-only">Comment</label>
            <textarea
              id="move-comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              placeholder="Comment: what to remember about this move"
              className="input min-w-0 flex-1 py-2 text-sm"
            />
            <button type="button" className="btn btn-quiet btn-sm self-start px-4" disabled={busy || comment === (current.comment ?? "")} onClick={saveComment}>
              Save
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {siblings[0]?.id !== current.id && (
              <button type="button" className="btn btn-quiet btn-sm px-4" disabled={busy} onClick={promote}>Make main line</button>
            )}
            {!confirming ? (
              <button type="button" className="btn btn-quiet btn-sm px-4" disabled={busy} onClick={() => setConfirming(true)}>Delete…</button>
            ) : (
              <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">
                  Delete {current.san}
                  {deleteCount === 2 ? " and the move after it" : deleteCount > 2 ? ` and the ${deleteCount - 1} moves after it` : ""}?
                </span>
                <button type="button" className="btn btn-ink btn-sm px-4" disabled={busy} onClick={remove}>Delete</button>
                <button type="button" className="btn btn-quiet btn-sm px-4" onClick={() => setConfirming(false)}>Cancel</button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function PgnTools({ rep, onEdges }: { rep: Repertoire; onEdges: (edges: Edge[]) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function doImport() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await importPgnAction(rep.id, text);
    setBusy(false);
    if (res.error || !res.summary || !res.edges) return setError(res.error ?? "Import failed");
    onEdges(res.edges);
    setText("");
    const s = res.summary;
    setNotice(
      `Imported ${s.games} game${s.games === 1 ? "" : "s"}: ${s.added} new move${s.added === 1 ? "" : "s"}` +
        (s.commented ? `, ${s.commented} comment${s.commented === 1 ? "" : "s"} added` : "") +
        (s.skipped.length ? `. Skipped: ${s.skipped.slice(0, 3).join("; ")}${s.skipped.length > 3 ? "…" : ""}` : "."),
    );
  }

  async function doExport() {
    setError(null);
    try {
      const { name, pgn } = await exportPgnAction(rep.id);
      const url = URL.createObjectURL(new Blob([pgn], { type: "application/x-chess-pgn" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name.replace(/[^\w\- ]+/g, "_").trim() || "repertoire"}.pgn`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="space-y-4">
      <label className="flex flex-col gap-2">
        <span className="label">PGN file</span>
        <input
          type="file"
          accept=".pgn,text/plain"
          className="file-input"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setText(await f.text());
          }}
        />
      </label>
      <label className="flex flex-col gap-2">
        <span className="label">Or paste PGN</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          placeholder="Moves, variations and comments merge into this repertoire"
          className="input w-full font-mono text-sm"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !text.trim()} onClick={doImport}>
          {busy ? "Importing…" : "Merge into repertoire"}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={doExport}>Download as PGN</button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {notice && (
        <p role="status" className="flex items-start gap-2 text-sm font-medium">
          <IconCheck className="mt-0.5 size-4 shrink-0 text-accent" />
          {notice}
        </p>
      )}
    </div>
  );
}

function Settings({ rep }: { rep: Repertoire }) {
  const [name, setName] = useState(rep.name);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="rep-rename" className="label">Name</label>
        <div className="flex gap-2">
          <input id="rep-rename" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="input min-w-0 flex-1" />
          <button
            type="button"
            className="btn btn-quiet btn-sm self-center"
            disabled={busy || !name.trim() || name === rep.name}
            onClick={async () => {
              setBusy(true);
              await renameRepertoireAction(rep.id, name);
              setBusy(false);
            }}
          >
            Rename
          </button>
        </div>
      </div>
      {!confirming ? (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(true)}>Delete repertoire…</button>
      ) : (
        <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Delete “{rep.name}”, its moves and its review history?</span>
          <button
            type="button"
            className="btn btn-ink btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await deleteRepertoireAction(rep.id);
            }}
          >
            Delete
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}
