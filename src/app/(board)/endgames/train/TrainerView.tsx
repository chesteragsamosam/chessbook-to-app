"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { recordEndgameAttemptAction } from "@/app/actions";
import { ARROW_MINE, Board, type Arrow } from "@/components/Board";
import { AppNav, BOARD_SIZE, IconButton, MENU_ITEM, PAGE, PANEL } from "@/components/board-page";
import { bestMove } from "@/components/engine";
import { IconBulb, IconFlip, IconMenu, IconRestart, IconUndo } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { probeTablebase } from "@/components/tablebase-client";
import { SidePill } from "@/components/ui";
import { EndgameTrainer, type EndReason, type TrainerSnapshot } from "@/lib/endgame/session";
import { formatMove, moveNumberOf, type Color } from "@/lib/repertoire/position";

export type TrainerStart = {
  name: string;
  fen: string;
  side: Color;
  endAt?: "promotion";
  tip?: string;
  /** The next built-in endgame */
  next?: { slug: string; name: string } | null;
};

const REASON: Record<EndReason, string> = {
  checkmate: "Checkmate.",
  stalemate: "Stalemate.",
  insufficient: "Draw: no mating material left.",
  repetition: "Draw by threefold repetition.",
  "fifty-moves": "Draw by the 50-move rule.",
  held: "Draw held.",
  promoted: "Promoted: the rest is technique.",
  converted: "A bare king against your queen or rook: a basic mate from here.",
  stopped: "Stopped.",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function resultText(s: TrainerSnapshot): string {
  const r = s.result!;
  const reason = r.reason === "checkmate" ? (r.outcome === "win" ? "Checkmate." : "Checkmated.") : REASON[r.reason];
  if (r.success === null) return reason;
  if (!r.success) return `${reason} Not solved.`;
  const help = [s.mistakes && plural(s.mistakes, "mistake"), s.hints && plural(s.hints, "hint")].filter(Boolean).join(" and ");
  return help ? `${reason} Solved, with ${help}.` : `${reason} Solved cleanly!`;
}

function goalLabel(s: TrainerSnapshot): string {
  switch (s.goal) {
    case "win": return "Goal: win";
    case "draw": return `Goal: hold the draw · ${Math.min(s.myMoves, s.hold)}/${s.hold}`;
    case "defend": return "Lost: hold out";
    case "play": return "Play it out";
    default: return "…";
  }
}

function status(s: TrainerSnapshot): { text: string; tone: string } {
  if (s.phase === "done") return { text: resultText(s), tone: s.result?.success ? "text-accent" : "text-ink" };
  if (s.phase === "loading") return { text: "Asking the tablebase…", tone: "text-dim" };
  if (s.error) return { text: s.error, tone: "text-danger" };
  if (s.feedback) return { text: s.feedback.text, tone: s.feedback.tone === "bad" ? "text-danger" : "text-ink" };
  if (s.phase === "theirs") return { text: "…", tone: "text-dim" };
  if (s.moves.length === 0 || (s.moves.length === 1 && !s.moves[0].mine)) {
    const opening: Record<string, string> = {
      win: "Your move. Win this.",
      draw: "Your move. Hold the draw.",
      defend: "Lost with best play. See how long you last.",
      play: "Your move.",
    };
    return { text: opening[s.goal ?? "play"], tone: "text-ink" };
  }
  return { text: "Your move.", tone: "text-ink" };
}

/** `signInHref` is null when signed in; signed out, attempts aren't saved and the panel says where to sign in. */
export function TrainerView({ start, signInHref }: { start: TrainerStart; signInHref: string | null }) {
  const [trainer] = useState(
    () =>
      new EndgameTrainer({
        fen: start.fen,
        side: start.side,
        endAt: start.endAt,
        probe: probeTablebase,
        engineMove: (fen) => bestMove(fen, 14),
        random: Math.random,
        now: Date.now,
        delay: (ms) => new Promise((r) => setTimeout(r, ms)),
        record: signInHref ? undefined : (a) => recordEndgameAttemptAction({ ...a, fen: start.fen, side: start.side }),
      }),
  );
  const s = useSyncExternalStore(trainer.subscribe, trainer.getSnapshot, trainer.getSnapshot);
  const [flipped, setFlipped] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    trainer.start();
    return () => trainer.dispose();
  }, [trainer]);

  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.closest("dialog"))) return;
      if (ev.key === "f") setFlipped((v) => !v);
      else if (ev.key === "h") trainer.hint();
      else if (ev.key === "Backspace") trainer.takeBack();
      else return;
      ev.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trainer]);

  const orientation = (start.side === "w") !== flipped ? "white" : "black";
  const arrows: Arrow[] = s.hint ? [{ startSquare: s.hint.from, endSquare: s.hint.to, color: ARROW_MINE }] : [];
  const st = status(s);
  const canHint = s.phase === "mine" && s.unchecked === null;

  return (
    <div className={PAGE}>
      <div className="flex shrink-0 flex-col items-center gap-2">
        <div className={BOARD_SIZE}>
          <Board
            id="trainer"
            fen={s.fen}
            orientation={orientation}
            onMove={(uci) => trainer.play(uci)}
            movable={s.phase === "mine" ? start.side : "none"}
            arrows={arrows}
            lastMove={s.lastMove}
          />
        </div>
        <div className="flex w-full items-center justify-between gap-1">
          <IconButton label="Menu" onClick={() => setMenu(true)} haspopup><IconMenu /></IconButton>
          <div className="flex items-center gap-1">
            <IconButton label="Take back (Backspace)" onClick={() => trainer.takeBack()} disabled={s.phase !== "mistake"}><IconUndo /></IconButton>
            <IconButton label="Hint (h)" onClick={() => trainer.hint()} disabled={!canHint}><IconBulb /></IconButton>
            <IconButton label="Start again" onClick={() => trainer.restart()}><IconRestart /></IconButton>
          </div>
          <IconButton label="Flip board (f)" onClick={() => setFlipped((v) => !v)}><IconFlip /></IconButton>
        </div>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 wide:gap-3">
        <div className={PANEL}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 truncate text-base font-bold">{start.name}</h1>
              <SidePill color={start.side} />
              <span className="pill">{goalLabel(s)}</span>
            </div>

            <p role="status" className={`min-h-7 text-[1.0625rem] font-semibold ${st.tone}`}>{st.text}</p>

            <div className="flex flex-wrap gap-2">
              {s.phase === "mistake" && (
                <>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => trainer.takeBack()}>Take back</button>
                  <button type="button" className="btn btn-quiet btn-sm px-4" onClick={() => trainer.playOn()}>Play on</button>
                </>
              )}
              {s.phase === "theirs" && s.error && (
                <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => trainer.retry()}>Try again</button>
              )}
              {s.phase === "done" && (
                <>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => trainer.restart()}>Start again</button>
                  {start.next && (
                    <Link href={`/endgames/train?e=${start.next.slug}`} className="btn btn-quiet btn-sm px-4">Next: {start.next.name}</Link>
                  )}
                  <Link href={`/analysis?fen=${encodeURIComponent(s.fen)}`} className="btn btn-quiet btn-sm px-4">Analyse</Link>
                </>
              )}
            </div>

            {s.unchecked && (
              <p className="text-sm text-mute">
                {s.unchecked === "too-many-pieces"
                  ? "More than 7 pieces: Stockfish plays, and moves are checked once 7 are left."
                  : "The tablebase can't be reached: Stockfish plays, and moves aren't checked."}
              </p>
            )}

            <Moves start={start} s={s} />

            <p className="text-sm text-dim">
              {plural(s.mistakes, "mistake")} · {plural(s.hints, "hint")}
              {s.failed && " · played on after a mistake"}
              {signInHref && (
                <>
                  {" · "}
                  <Link href={signInHref} className="link">Sign in</Link> to save progress
                </>
              )}
            </p>
            {start.tip && (
              <p className="border-l-2 border-accent pl-3 text-sm text-mute">{start.tip}</p>
            )}
          </div>
        </div>
      </div>

      <Modal variant="drawer" open={menu} onClose={() => setMenu(false)} title={start.name}>
        <div className="space-y-5">
          <section aria-labelledby="menu-endgame" className="space-y-1">
            <h3 id="menu-endgame" className="col-head px-3">This endgame</h3>
            <ul>
              <li><Link href="/endgames" className={MENU_ITEM} onClick={() => setMenu(false)}>All endgames</Link></li>
              <li>
                <Link href={`/analysis?fen=${encodeURIComponent(s.fen)}`} className={MENU_ITEM} onClick={() => setMenu(false)}>Analyse this position</Link>
              </li>
              <li>
                <Link href={`/analysis?fen=${encodeURIComponent(start.fen)}`} className={MENU_ITEM} onClick={() => setMenu(false)}>Edit the start position</Link>
              </li>
              {s.phase !== "done" && (
                <li>
                  <button type="button" className={MENU_ITEM} onClick={() => { trainer.stop(); setMenu(false); }}>Give up</button>
                </li>
              )}
            </ul>
          </section>
          <AppNav onNavigate={() => setMenu(false)} />
          <p className="px-3 text-sm text-dim">Keys: h for a hint, Backspace takes back a mistake, f flips the board.</p>
        </div>
      </Modal>
    </div>
  );
}

/** The game so far: your moves in bold, mistakes struck through. */
function Moves({ start, s }: { start: TrainerStart; s: TrainerSnapshot }) {
  if (!s.moves.length) return null;
  const root = moveNumberOf(start.fen);
  return (
    <ol aria-label="Moves" className="flex flex-wrap gap-x-1.5 leading-7">
      {s.moves.map((m, i) => {
        const offset = (root.side === "b" ? 1 : 0) + i;
        const label = formatMove(m.san, root.number + Math.floor(offset / 2), offset % 2 === 0 ? "w" : "b", i === 0);
        const tone = !m.mine ? "text-mute" : m.verdict === "mistake" ? "font-semibold text-danger line-through" : "font-semibold";
        return (
          <li key={i} className={tone}>
            {label}
            {m.mine && m.verdict === "mistake" && <span className="sr-only"> (mistake)</span>}
          </li>
        );
      })}
    </ol>
  );
}
