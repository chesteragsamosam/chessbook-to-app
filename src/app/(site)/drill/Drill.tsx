"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { listCyclesAction, loadDrillAction, recordAnswerAction, saveCycleAction } from "@/app/actions";
import { ARROW_MINE, Board, type Arrow } from "@/components/Board";
import { DueDot, SidePill } from "@/components/ui";
import { formatMove, plyNumber } from "@/lib/repertoire/position";
import { DrillSession, type CycleSummary, type DrillMode, type SessionSnapshot } from "@/lib/repertoire/session";
import type { RepertoireSummary } from "@/lib/repertoire/store";

type Props = { reps: RepertoireSummary[]; initialRepIds: number[]; from?: string; initialMode?: DrillMode };

const MODES: { id: DrillMode; name: string; desc: string }[] = [
  {
    id: "fsrs-move",
    name: "Spaced repetition: moves",
    desc: "Each of your moves is a card. The opponent steers toward what is due; a line stops once nothing due is left in it.",
  },
  {
    id: "fsrs-line",
    name: "Spaced repetition: lines",
    desc: "Each line, start to end, is a card. Play the whole line; any mistake fails it and it comes back at the end.",
  },
  {
    id: "cycles",
    name: "Woodpecker cycles",
    desc: "Every line once, against the clock. Each cycle aims for half the time of the one before. No scheduling.",
  },
  {
    id: "free",
    name: "Free practice",
    desc: "Random lines, with replies weighted by how often they are played. Nothing is scheduled; stop when you like.",
  },
];

const formatTime = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Drill({ reps, initialRepIds, from, initialMode }: Props) {
  const [selected, setSelected] = useState<number[]>(initialRepIds.length ? initialRepIds : reps.map((r) => r.id));
  const [mode, setMode] = useState<DrillMode>(initialMode ?? "fsrs-move");
  const [newLimit, setNewLimit] = useState(10);
  const [shuffleLines, setShuffleLines] = useState(true);
  const [useFrom, setUseFrom] = useState(!!from);
  const [session, setSession] = useState<{ engine: DrillSession; targetMs: number | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<{ scope: string; rows: CycleSummary[] } | null>(null);

  const scope = [...selected].sort((a, b) => a - b).join(",");
  const fromApplies = !!from && useFrom && selected.length === 1;
  const rows = history?.scope === scope ? history.rows : [];
  const lastCycle = rows[rows.length - 1];

  useEffect(() => {
    if (mode !== "cycles" || !scope) return;
    let live = true;
    listCyclesAction(scope.split(",").map(Number))
      .then((r) => live && setHistory({ scope, rows: r }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [mode, scope]);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const data = await loadDrillAction(selected);
      const engine = new DrillSession({
        mode,
        reps: data.reps,
        due: data.due,
        weights: data.weights,
        from: fromApplies ? from : undefined,
        newLimit,
        shuffle: shuffleLines,
        seed: Math.floor(Math.random() * 2 ** 31),
        now: () => Date.now(),
        record: async (a) => (await recordAnswerAction({ ...a, mode: mode === "fsrs-line" ? "fsrs-line" : "fsrs-move" })).dueAt,
        saveCycle: async (r) => (await saveCycleAction({ repertoireIds: data.reps.map((x) => x.rep.id), ...r })).history,
        schedule: (fn, ms) => window.setTimeout(fn, ms),
        cancel: (h) => window.clearTimeout(h as number),
      });
      engine.start();
      setSession({ engine, targetMs: mode === "cycles" && lastCycle ? Math.round(lastCycle.durationMs / 2) : null });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  if (session) {
    return (
      <SessionView
        engine={session.engine}
        targetMs={session.targetMs}
        onExit={() => {
          session.engine.dispose();
          setSession(null);
        }}
      />
    );
  }

  if (!reps.length) {
    return (
      <div className="max-w-3xl">
        <p className="eyebrow">Drill</p>
        <h1 className="h2 mt-3">Nothing to drill yet</h1>
        <p className="lede mt-4">
          Drills run on your repertoires. <Link href="/" className="link">Create one first.</Link>
        </p>
      </div>
    );
  }

  const chosen = reps.filter((r) => selected.includes(r.id));
  const due = chosen.reduce((a, r) => a + r.due, 0);
  const unseen = chosen.reduce((a, r) => a + r.unseen, 0);

  return (
    <div className="max-w-4xl space-y-10">
      <header>
        <p className="eyebrow">Drill</p>
        <h1 className="h2 mt-3">Practise your lines</h1>
        <p className="lede mt-4">Pick the repertoires and how to practise. You play your side; the board plays the replies.</p>
      </header>

      <section aria-labelledby="drill-reps" className="space-y-4">
        <h2 id="drill-reps" className="h3">Repertoires</h2>
        <div className="flex flex-wrap gap-2">
          {reps.map((r) => (
            <label key={r.id} className="toggle">
              <input
                type="checkbox"
                checked={selected.includes(r.id)}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
              />
              <span
                aria-hidden="true"
                className={`size-3 rounded-full border border-line-strong ${r.color === "w" ? "bg-white" : "bg-ink"}`}
              />
              <span className="sr-only">{r.color === "w" ? "White:" : "Black:"}</span>
              {r.name}
              {(r.due > 0 || r.unseen > 0) && (
                <span className="flex items-center gap-2 text-sm text-mute">
                  {r.due > 0 && <span className="flex items-center gap-1"><DueDot kind="due" />{r.due} due</span>}
                  {r.unseen > 0 && <span className="flex items-center gap-1"><DueDot kind="new" />{r.unseen} new</span>}
                </span>
              )}
            </label>
          ))}
        </div>
        {from && (
          <label className="choice">
            <input type="checkbox" checked={useFrom} onChange={(e) => setUseFrom(e.target.checked)} />
            Start from the position chosen in the editor
            {useFrom && selected.length !== 1 && <span className="font-medium text-mute">(only with one repertoire selected)</span>}
          </label>
        )}
      </section>

      <fieldset className="space-y-4">
        <legend className="h3">Mode</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {MODES.map((m) => (
            <label
              key={m.id}
              className={`card flex cursor-pointer gap-3 transition-[border-color,box-shadow] duration-200 ease-brand hover:border-accent ${
                mode === m.id ? "border-accent ring-4 ring-accent/15" : ""
              }`}
            >
              <input type="radio" name="mode" className="mt-1 shrink-0" checked={mode === m.id} onChange={() => setMode(m.id)} />
              <span>
                <span className="block font-bold">{m.name}</span>
                <span className="mt-1 block text-[0.9375rem] text-mute">{m.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-labelledby="drill-session" className="space-y-4">
        <h2 id="drill-session" className="h3">Session</h2>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {(mode === "fsrs-move" || mode === "fsrs-line") && (
            <label className="flex items-center gap-3">
              <span className="label">New {mode === "fsrs-move" ? "moves" : "lines"} this session</span>
              <input
                type="number"
                min={0}
                max={200}
                value={newLimit}
                onChange={(e) => setNewLimit(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
                className="input w-24"
              />
            </label>
          )}
          {mode === "cycles" && (
            <label className="choice font-medium">
              <input type="checkbox" checked={shuffleLines} onChange={(e) => setShuffleLines(e.target.checked)} /> Shuffle lines
            </label>
          )}
          {mode === "fsrs-move" && (
            <span className="flex items-center gap-4 text-mute">
              <span className="flex items-center gap-1.5"><DueDot kind="due" />{due} due</span>
              <span className="flex items-center gap-1.5"><DueDot kind="new" />{unseen} never drilled</span>
            </span>
          )}
        </div>
      </section>

      {mode === "cycles" && rows.length > 0 && (
        <section aria-labelledby="drill-cycles" className="card">
          <h2 id="drill-cycles" className="h3">Earlier cycles</h2>
          <CycleTable rows={rows} />
        </section>
      )}

      <div className="space-y-3">
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        <button type="button" className="btn btn-primary" disabled={loading || !selected.length} onClick={start}>
          {loading ? "Loading…" : "Start drill"}
        </button>
      </div>
    </div>
  );
}

function CycleTable({ rows }: { rows: CycleSummary[] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full">
        <thead className="text-left">
          <tr>
            {["Cycle", "Lines", "Mistakes", "Time", "Target", "Date"].map((h) => (
              <th key={h} scope="col" className="col-head py-2 pr-6 font-bold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((r) => {
            const hit = r.targetMs !== null && r.durationMs <= r.targetMs;
            return (
              <tr key={r.cycle} className="border-t border-line">
                <td className="py-2 pr-6 font-semibold">{r.cycle}</td>
                <td className="pr-6">{r.lines}</td>
                <td className="pr-6">{r.mistakes}</td>
                <td className={`pr-6 ${hit ? "font-semibold text-accent" : ""}`}>
                  {formatTime(r.durationMs)}
                  {hit && <span className="sr-only"> (target reached)</span>}
                </td>
                <td className="pr-6 text-mute">{r.targetMs !== null ? formatTime(r.targetMs) : "—"}</td>
                <td className="text-mute">{new Date(r.completedAt).toLocaleDateString()}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A clock that ticks while `active`. */
function useNow(active: boolean): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

const END_TEXT: Record<NonNullable<SessionSnapshot["runEnded"]>["reason"], string> = {
  "line-done": "Line complete.",
  "no-due": "Nothing else due in this line.",
  leaf: "End of the line.",
  cycle: "Back to an earlier position: end of the line.",
};

function SessionView({ engine, targetMs, onExit }: { engine: DrillSession; targetMs: number | null; onExit: () => void }) {
  const s = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  const color = s.rep?.color ?? "w";
  const timing = s.mode === "cycles" && s.cycle.startedAt !== null && !s.finished;
  const now = useNow(timing);
  const elapsed = s.cycle.startedAt !== null && now !== null ? Math.max(0, now - s.cycle.startedAt) : 0;

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if ((ev.target as HTMLElement | null)?.tagName === "INPUT") return;
      if ((ev.key === "Enter" || ev.key === " " || ev.key === "ArrowRight") && s.runEnded) {
        ev.preventDefault();
        engine.next();
      } else if (ev.key === "h" && s.awaiting) {
        engine.reveal();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [engine, s.runEnded, s.awaiting]);

  const arrows: Arrow[] = s.reveal ? [{ startSquare: s.reveal.from, endSquare: s.reveal.to, color: ARROW_MINE }] : [];
  const lastComment = [...s.moves].reverse().find((m) => !m.auto)?.comment ?? null;
  const rootFen = s.rep?.rootFen ?? "";

  let status: { text: string; tone: string };
  if (s.finished) status = { text: s.finished, tone: "text-ink" };
  else if (s.runEnded) status = { text: `${END_TEXT[s.runEnded.reason]}${s.runEnded.mistakes ? ` ${s.runEnded.mistakes} mistake${s.runEnded.mistakes === 1 ? "" : "s"}.` : ""}`, tone: s.runEnded.mistakes ? "text-ink" : "text-accent" };
  else if (s.feedback && s.feedback.kind !== "correct") status = { text: s.feedback.text, tone: s.feedback.kind === "sibling" ? "text-mute" : "text-danger" };
  else if (s.awaiting) status = { text: "Your move.", tone: "text-ink" };
  else status = { text: "…", tone: "text-dim" };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="eyebrow">{MODES.find((m) => m.id === s.mode)?.name}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="h2 min-w-0 break-words">{s.rep?.name ?? "Drill"}</h1>
            {s.rep && <SidePill color={color} />}
          </div>
        </div>
      </header>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Board
            id="drill"
            fen={s.fen || rootFen}
            orientation={color === "w" ? "white" : "black"}
            onMove={(uci) => engine.play(uci)}
            movable={s.awaiting ? color : "none"}
            arrows={arrows}
            lastMove={s.lastMove}
          />
          <p role="status" className={`min-h-7 text-[1.0625rem] font-semibold ${status.tone}`}>{status.text}</p>
          <div className="flex flex-wrap gap-2">
            {s.awaiting && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => engine.reveal()} title="Show the move (h). Counts as a mistake.">
                Show move
              </button>
            )}
            {s.runEnded && !s.finished && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => engine.next()} title="Enter">
                Next line
              </button>
            )}
            {!s.finished && s.mode !== "cycles" && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => engine.skip()}>
                Skip line
              </button>
            )}
            {!s.finished && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => engine.stop()}>
                Stop
              </button>
            )}
          </div>
          <p className="hidden text-sm text-dim md:block">Keys: h shows the move, Enter goes to the next line.</p>
        </div>

        <div className="min-w-0 space-y-5">
          <section aria-labelledby="drill-progress" className="card space-y-5">
            <h2 id="drill-progress" className="sr-only">Progress</h2>
            <dl className="flex flex-wrap gap-x-10 gap-y-5">
              {s.mode === "fsrs-move" && (
                <>
                  <Figure label="Due" value={s.progress.due} dot="due" />
                  <Figure label="New left" value={s.progress.fresh} dot="new" />
                </>
              )}
              {(s.mode === "fsrs-line" || s.mode === "cycles") && (
                <Figure
                  label="Line"
                  value={`${Math.min(s.progress.done + (s.finished || s.runEnded ? 0 : 1), s.progress.total ?? 0)} / ${s.progress.total}`}
                />
              )}
              {s.mode === "cycles" && (
                <Figure
                  label={targetMs !== null ? `Time · target ${formatTime(targetMs)}` : "Time"}
                  value={formatTime(s.cycle.result?.durationMs ?? elapsed)}
                />
              )}
              <Figure
                label="First try"
                value={`${s.stats.asked ? Math.round((100 * s.stats.firstTry) / s.stats.asked) : 100}%`}
              />
            </dl>
            <p className="text-sm text-mute">
              {s.stats.asked} moves asked · {s.stats.lines} {s.stats.lines === 1 ? "line" : "lines"}
            </p>
          </section>

          <section aria-labelledby="drill-line" className="card">
            <h2 id="drill-line" className="col-head">This line</h2>
            <p className="mt-2 leading-8">
              {s.moves.length === 0 && <span className="text-mute">Start position</span>}
              {s.moves.map((m, i) => {
                const { number, side } = plyNumber(rootFen, i);
                return (
                  <span key={i} className={`mr-1.5 ${m.auto ? "text-dim" : m.mine ? "font-semibold" : "text-mute"}`}>
                    {formatMove(m.san, number, side, i === 0)}
                  </span>
                );
              })}
            </p>
            {lastComment && <p className="mt-3 border-l-2 border-accent pl-3 italic text-mute">{lastComment}</p>}
          </section>

          {s.error && <p role="alert" className="text-sm font-medium text-danger">Couldn’t save a review: {s.error}</p>}

          {s.finished && (
            <section aria-labelledby="drill-done" className="card space-y-4 border-accent">
              <h2 id="drill-done" className="h3">{s.finished}</h2>
              <p className="text-mute">
                {s.stats.asked} moves asked, {s.stats.firstTry} right first time, {s.stats.mistakes} mistake{s.stats.mistakes === 1 ? "" : "s"}.
              </p>
              {s.cycle.result && (
                <p className="font-medium">
                  Cycle time {formatTime(s.cycle.result.durationMs)}.
                  {targetMs !== null && (s.cycle.result.durationMs <= targetMs ? " Target reached." : ` The target was ${formatTime(targetMs)}.`)}
                </p>
              )}
              {s.cycle.history && s.cycle.history.length > 0 && <CycleTable rows={s.cycle.history} />}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary btn-sm" onClick={onExit}>New session</button>
                <Link href="/" className="btn btn-quiet btn-sm">Repertoires</Link>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Figure({ label, value, dot }: { label: string; value: string | number; dot?: "due" | "new" }) {
  return (
    <div className="flex flex-col-reverse gap-2">
      <dt className="col-head flex items-center gap-1.5">
        {dot && <DueDot kind={dot} />}
        {label}
      </dt>
      <dd className="stat tabular-nums">{value}</dd>
    </div>
  );
}
