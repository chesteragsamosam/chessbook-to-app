"use client";

import { Fragment, type ReactNode } from "react";
import type { Edge, RepGraph } from "@/lib/repertoire/graph";
import { nagText, plyNumber } from "@/lib/repertoire/position";
import { DueDot } from "./ui";

type Props = {
  graph: RepGraph;
  rootFen: string;
  /** Edge ids from the root to the current position */
  path: number[];
  onSelect: (path: number[]) => void;
  /** Due time of my moves' cards (missing = never reviewed) */
  due?: Record<number, number>;
  now?: number;
};

/**
 * The repertoire as PGN-style text: main line inline, alternatives in parentheses.
 * A position already written out elsewhere (a transposition) is shown once; later
 * arrivals get a "transposes" link instead of repeating the whole subtree.
 */
export function MoveTree({ graph, rootFen, path, onSelect, due, now }: Props) {
  const onPath = new Set(path);
  const current = path[path.length - 1];
  const written = new Set<string>();

  const move = (e: Edge, prefix: Edge[], ply: number, forceNumber: boolean): ReactNode => {
    const { number, side } = plyNumber(rootFen, ply);
    const ids = [...prefix.map((p) => p.id), e.id];
    const mine = graph.isMine(e);
    const dueAt = due?.[e.id];
    const dot = !mine || !due ? null : dueAt === undefined ? "new" : now !== undefined && dueAt <= now ? "due" : null;
    const isCurrent = e.id === current;
    return (
      <span key={`m${e.id}-${ids.length}`} className="inline">
        {side === "w" ? (
          <span className="ml-1 text-dim">{number}.</span>
        ) : forceNumber ? (
          <span className="ml-1 text-dim">{number}…</span>
        ) : null}
        <button
          type="button"
          onClick={() => onSelect(ids)}
          aria-current={isCurrent ? "true" : undefined}
          className={`ml-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors duration-200 ease-brand ${
            isCurrent
              ? "bg-accent text-white"
              : `${onPath.has(e.id) ? "font-bold" : ""} ${mine ? "font-medium text-ink" : "text-mute"} hover:bg-cloud`
          }`}
          title={dot === "new" ? "Not drilled yet" : dot === "due" ? "Due for review" : undefined}
        >
          {e.san}
          {nagText(e.nags)}
          {dot && (
            <>
              <DueDot kind={dot} inverse={isCurrent} />
              <span className="sr-only">{dot === "due" ? "(due)" : "(new)"}</span>
            </>
          )}
        </button>
        {e.comment && <span className="ml-1 text-[0.9375rem] italic text-mute">{e.comment}</span>}
      </span>
    );
  };

  /** Write the moves from `key` on; `ply` is the ply of the first of them. */
  const line = (key: string, prefix: Edge[], ply: number, forceNumber: boolean): ReactNode[] => {
    const kids = graph.children(key);
    if (!kids.length) return [];
    if (written.has(key)) {
      const target = graph.pathTo(key);
      return [
        <button
          key={`t${key}-${prefix.length}`}
          type="button"
          className="link ml-1.5 text-[0.9375rem]"
          onClick={() => target && onSelect(target.map((e) => e.id))}
          title="This position is reached by another move order; its moves are written there"
        >
          ⇄ transposes
        </button>,
      ];
    }
    written.add(key);
    const [main, ...alts] = kids;
    const out: ReactNode[] = [move(main, prefix, ply, forceNumber)];
    for (const alt of alts) {
      out.push(
        <span key={`v${alt.id}-${prefix.length}`} className="my-1 ml-2 block border-l-2 border-line pl-3">
          <span className="text-dim">(</span>
          {move(alt, prefix, ply, true)}
          {line(alt.toKey, [...prefix, alt], ply + 1, false)}
          <span className="text-dim">)</span>
        </span>,
      );
    }
    out.push(...line(main.toKey, [...prefix, main], ply + 1, alts.length > 0));
    return out;
  };

  const content = line(graph.rootKey, [], 0, true);
  return (
    <div className="leading-8">
      {content.length ? (
        content.map((n, i) => <Fragment key={i}>{n}</Fragment>)
      ) : (
        <p className="text-mute">No moves yet. Play a move on the board to start, or import a PGN.</p>
      )}
    </div>
  );
}
