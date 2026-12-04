"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { RepGraph } from "@/lib/repertoire/graph";
import { positionKey, sideToMove } from "@/lib/repertoire/position";
import {
  bandLabel, DEFAULT_RECOMMEND, groupByMove, recommend, type MoveGroup, type RecommendSettings,
} from "@/lib/repertoire/recommend";
import { IconCheck, IconHelp, IconNext, IconSliders } from "./icons";
import { Modal } from "./Modal";
import { findTranspositions, useRecommendationData, useRecommendSettings } from "./recommend-client";

type Props = {
  fen: string;
  graph: RepGraph;
  rootFen: string;
  /** UCI moves already in the repertoire here */
  covered: Set<string>;
};

const SPEEDS = ["bullet", "blitz", "rapid", "classical"];
/** Lichess rating buckets: each covers its rating up to the next one; 2500 is 2500 and up. */
const BANDS = [1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
const DEPTHS = [14, 18, 22];

const ICON_BUTTON = "btn btn-icon transition-colors duration-200 ease-brand";

export type Recommendations = ReturnType<typeof useRecommendations>;

/**
 * The recommendations for the current position, and whether they're switched on. Kept by the editor,
 * so the card can sit under the board on a phone and beside it on a wide screen with one engine run.
 */
export function useRecommendations({ fen, graph, rootFen, covered }: Props) {
  const [on, setOn] = useState(false);
  const [settings, update] = useRecommendSettings();
  const side = sideToMove(fen);
  const myMove = graph.isMyTurn(positionKey(fen));
  const active = on && (settings.showFor === "both" || myMove);
  const data = useRecommendationData(fen, active, settings);

  const groups = active
    ? groupByMove(
        recommend(
          {
            side,
            engineTop: data.engineTop,
            extra: data.extra,
            masters: data.masters,
            lichess: data.lichess,
            after: data.after,
            inRepertoire: covered,
            transposes: findTranspositions(graph, rootFen, fen, [...data.engineTop, ...data.extra].map((c) => c.uci), covered),
            bandLabel: bandLabel(settings.ratings),
          },
          settings,
        ),
      )
    : [];
  const working = active && data.status !== null;
  return { on, setOn, settings, update, side, myMove, active, data, groups, working };
}

/**
 * Suggested moves as compact chips: the move and its tags, nothing more. What each tag means is on
 * the Tips page; the settings open in a dialog (RULES.md, rule 1).
 */
export function RecommendationsPanel({ rec, onPlay }: { rec: Recommendations; onPlay: (uci: string) => void }) {
  const { on, setOn, settings, update, side, myMove, active, data, groups, working } = rec;
  const [showSettings, setShowSettings] = useState(false);

  return (
    <div className="space-y-2">
      <div className="-mt-1 flex items-center gap-1">
        <label className="choice mr-auto font-semibold">
          <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
          Recommendations
        </label>
        <Link
          href="/tips#recommendations"
          className={`${ICON_BUTTON} text-mute hover:bg-cloud hover:text-ink`}
          aria-label="What the tags mean"
          title="What the tags mean"
        >
          <IconHelp />
        </Link>
        <button
          type="button"
          className={`${ICON_BUTTON} text-mute hover:bg-cloud hover:text-ink`}
          aria-label="Recommendation settings"
          aria-haspopup="dialog"
          title="Settings"
          onClick={() => setShowSettings(true)}
        >
          <IconSliders />
        </button>
        {/* Inside the header row, so the hidden live region adds no spacing. */}
        <p role="status" className="sr-only">
          {!active ? "" : working ? "Working on recommendations…" : `Recommendations ready: ${groups.length} move${groups.length === 1 ? "" : "s"}.`}
        </p>
      </div>

      {on && !active && (
        <p className="text-sm text-mute">
          On your moves only.{" "}
          <button type="button" className="link" onClick={() => update({ showFor: "both" })}>
            Show both sides
          </button>
        </p>
      )}

      {active && (
        <>
          {!myMove && <p className="col-head">Opponent&apos;s options · {side === "w" ? "White" : "Black"}</p>}
          {groups.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {groups.map((g) => (
                <li key={g.uci} className="max-w-full">
                  <MoveChip group={g} onPlay={onPlay} />
                </li>
              ))}
            </ul>
          )}
          {!working && groups.length === 0 && !data.engineError && <p className="text-sm text-mute">Nothing to recommend here.</p>}
          {data.engineError && <p className="text-xs text-mute">Engine: {data.engineError}</p>}
          {data.explorerNote && <p className="text-xs text-dim">{data.explorerNote}</p>}
          {working && <p className="text-xs text-dim" aria-hidden="true">{data.status}</p>}
        </>
      )}

      <Modal open={showSettings} onClose={() => setShowSettings(false)} title="Recommendation settings">
        <RecSettings settings={settings} update={update} />
      </Modal>
    </div>
  );
}

/** A move with its tags. Tapping plays it; hovering shows the figures behind each tag. */
function MoveChip({ group: g, onPlay }: { group: MoveGroup; onPlay: (uci: string) => void }) {
  const avoid = g.reasons.some((r) => r.kind === "avoid");
  return (
    <button
      type="button"
      onClick={() => onPlay(g.uci)}
      title={g.reasons.map((r) => `${r.label}: ${r.reason}`).join("\n")}
      className={`flex min-h-11 max-w-full flex-col justify-center rounded-xl border bg-white px-2.5 py-1 text-left leading-tight transition-colors duration-200 ease-brand hover:border-accent hover:bg-cloud ${
        avoid ? "border-dashed border-dim" : "border-line-strong"
      }`}
    >
      <span className="flex items-center gap-1 font-semibold">
        {g.san}
        {g.inRepertoire && (
          <>
            <IconCheck className="size-4 text-accent" />
            <span className="sr-only">(in your repertoire)</span>
          </>
        )}
      </span>
      <span className="text-xs font-medium text-mute">
        {g.reasons.map((r, i) => (
          <span key={r.kind}>
            {i > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="sr-only">, </span>
              </>
            )}
            <span className={r.kind === "avoid" ? "font-bold text-ink" : undefined}>{r.label}</span>
          </span>
        ))}
      </span>
    </button>
  );
}

function RecSettings({ settings: s, update }: {
  settings: RecommendSettings;
  update: (patch: Partial<RecommendSettings>) => void;
}) {
  const showFor = useId();
  const bandId = useId();
  const depthId = useId();
  const chosen = s.ratings.split(",").map(Number).filter((n) => BANDS.includes(n)).sort((a, b) => a - b);
  const lo = chosen[0] ?? BANDS[0];
  const hi = chosen[chosen.length - 1] ?? BANDS[BANDS.length - 1];
  const setBand = (a: number, b: number) =>
    update({ ratings: BANDS.filter((n) => n >= Math.min(a, b) && n <= Math.max(a, b)).join(",") });
  const toggle = (list: string, v: string) => {
    const set = new Set(list.split(",").filter(Boolean));
    if (set.has(v)) set.delete(v);
    else set.add(v);
    return [...set].join(",");
  };
  const name = (n: number) => (n === 2500 ? "2500+" : String(n));

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="col-head">Show for</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {([["mine", "My moves"], ["both", "Both sides"]] as const).map(([v, label]) => (
            <label key={v} className="toggle px-3.5">
              <input type="radio" name={showFor} checked={s.showFor === v} onChange={() => update({ showFor: v })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div role="group" aria-labelledby={bandId}>
        <p id={bandId} className="col-head">Rating band (Lichess games)</p>
        <div className="mt-1.5 flex items-center gap-2">
          <select aria-label="From rating" className="input py-2" value={lo} onChange={(e) => setBand(Number(e.target.value), hi)}>
            {BANDS.map((n) => <option key={n} value={n}>{name(n)}</option>)}
          </select>
          <span className="text-sm text-mute">to</span>
          <select aria-label="To rating" className="input py-2" value={hi} onChange={(e) => setBand(lo, Number(e.target.value))}>
            {BANDS.map((n) => <option key={n} value={n}>{name(n)}</option>)}
          </select>
        </div>
      </div>

      <fieldset>
        <legend className="col-head">Speeds</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {SPEEDS.map((v) => (
            <label key={v} className="toggle px-3.5 capitalize">
              <input
                type="checkbox"
                checked={s.speeds.split(",").includes(v)}
                onChange={() => update({ speeds: toggle(s.speeds, v) || s.speeds })}
              />
              {v}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-center gap-3">
        <label htmlFor={depthId} className="col-head">Engine depth</label>
        <select id={depthId} className="input py-2" value={s.depth} onChange={(e) => update({ depth: Number(e.target.value) })}>
          {DEPTHS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      <details className="group/more">
        <summary className="summary text-[0.9375rem]">
          <IconNext className="text-accent transition-transform duration-200 ease-brand group-open/more:rotate-90" />
          Thresholds
        </summary>
        <div className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <NumberField label="Critical: next best loses" unit="pawns" value={s.criticalCp} onCommit={(v) => update({ criticalCp: v })} />
          <NumberField label="Alternative: within" unit="pawns" value={s.altMarginCp} onCommit={(v) => update({ altMarginCp: v })} />
          <NumberField label="Sound: within" unit="pawns" value={s.playableCp} onCommit={(v) => update({ playableCp: v })} />
          <NumberField label="Fewest games per move" unit="games" value={s.minGames} onCommit={(v) => update({ minGames: v })} />
          <NumberField label="Practical: scores better by" unit="%" value={s.practicalEdge} onCommit={(v) => update({ practicalEdge: v })} />
          <NumberField label="Trap: the reply loses" unit="pawns" value={s.trapLossCp} onCommit={(v) => update({ trapLossCp: v })} />
          <NumberField label="Trap: the reply is played by" unit="%" value={s.trapShare} onCommit={(v) => update({ trapShare: v })} />
          <NumberField label="Trap: the move gives up at most" unit="pawns" value={s.trapMaxCostCp} onCommit={(v) => update({ trapMaxCostCp: v })} />
          <NumberField label="Surprise: played by under" unit="%" value={s.surpriseShare} onCommit={(v) => update({ surpriseShare: v })} />
          <NumberField label="Avoid: played by at least" unit="%" value={s.avoidShare} onCommit={(v) => update({ avoidShare: v })} />
          <NumberField label="Avoid: loses at least" unit="pawns" value={s.avoidLossCp} onCommit={(v) => update({ avoidLossCp: v })} />
        </div>
      </details>

      <button type="button" className="btn btn-quiet btn-sm" onClick={() => update(DEFAULT_RECOMMEND)}>Reset to defaults</button>
    </div>
  );
}

type Unit = "pawns" | "%" | "games";

/** The largest value each unit accepts, as typed. */
const MAX: Record<Unit, number> = { pawns: 20, "%": 100, games: 1_000_000 };

/** Stored values are centipawns, fractions or game counts; people edit pawns, percentages and counts. */
const toText = (v: number, unit: Unit) => (unit === "pawns" ? String(+(v / 100).toFixed(2)) : unit === "%" ? String(+(v * 100).toFixed(1)) : String(v));

function fromText(t: string, unit: Unit): number | null {
  const n = Number(t);
  if (t.trim() === "" || !Number.isFinite(n) || n < 0) return null;
  if (n > MAX[unit]) return null;
  if (unit === "pawns") return Math.round(n * 100);
  if (unit === "%") return n / 100;
  return Math.round(n);
}

/** A number input that keeps what is typed (e.g. "0.") and saves each valid value. */
function NumberField({ label, unit, value, onCommit }: { label: string; unit: Unit; value: number; onCommit: (v: number) => void }) {
  const id = useId();
  const [text, setText] = useState(() => toText(value, unit));
  const [seen, setSeen] = useState(value);
  // The value changed elsewhere (loaded from storage, reset): show it.
  if (value !== seen) {
    setSeen(value);
    setText(toText(value, unit));
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">{label}</label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          max={MAX[unit]}
          step={unit === "pawns" ? 0.05 : 1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const v = fromText(e.target.value, unit);
            if (v !== null) {
              setSeen(v);
              onCommit(v);
            }
          }}
          className="input w-24 py-2"
        />
        <span className="text-sm text-mute">{unit}</span>
      </div>
    </div>
  );
}
