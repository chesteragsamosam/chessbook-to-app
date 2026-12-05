import type { Metadata } from "next";
import Link from "next/link";
import { IconNext } from "@/components/icons";
import { DEFAULT_RECOMMEND as D, REC_LABELS, type RecKind } from "@/lib/repertoire/recommend";

export const metadata: Metadata = { title: "Tips" };

const pawns = (cp: number) => (cp / 100).toFixed(2);
const pct = (f: number) => `${+(f * 100).toFixed(1)}%`;

/** What each recommendation tag means, in the order tags appear, with the default thresholds. */
const TAGS: [RecKind, string][] = [
  ["best", `Stockfish's first choice, at the depth set in the settings (default ${D.depth}).`],
  ["alternative", `Another engine move within ${pawns(D.altMarginCp)} of the best.`],
  ["critical", `The only good move: the next best loses at least ${pawns(D.criticalCp)}.`],
  ["masters", "Played most often in master games."],
  ["popular", "Played most often in Lichess games at your rating band and speeds."],
  [
    "score",
    `Scores best for the side to move (a win counts 1, a draw ½), in games at your band or, when there are too few, in master games. ` +
      `A move needs ${D.minGames} games, and a few lucky games can't beat a large sample.`,
  ],
  ["safest", "Of the sound moves, the one that loses the fewest games. With no game data, the one where Stockfish sees the smallest chance of losing."],
  ["practical", `The engine prefers another move, but players at your band score at least ${pct(D.practicalEdge)} more with this one, and it's still sound.`],
  ["fighting", "In a balanced position, the sound move that wins most often: for games where a draw isn't enough."],
  [
    "trap",
    `The opponent's common reply (played by ${pct(D.trapShare)} or more at your band) is a mistake that loses at least ${pawns(D.trapLossCp)}. ` +
      `The move itself may give up a little, up to ${pawns(D.trapMaxCostCp)}, as gambits do, but less than the mistake gives back.`,
  ],
  ["hard", "Only one reply holds, and most players at your band don't find it."],
  ["surprise", `Within ${pawns(D.altMarginCp)} of the best, but played by under ${pct(D.surpriseShare)} of players at your band.`],
  ["simple", "Opponents answer with 3 moves or fewer in 90% of games, so there's less to prepare."],
  ["transposes", "Reaches a position already in your repertoire by another move order: nothing new to learn."],
  ["avoid", `A common move (${pct(D.avoidShare)} or more at your band) that loses at least ${pawns(D.avoidLossCp)}. Its chip has a dashed outline.`],
];

const FAQ: [string, string][] = [
  [
    "How do I use recommendations?",
    "In a repertoire, open the Suggest tab and tick Recommendations. Tap a move to play it; with “Add moves I play” on (in the ☰ menu), it's added to your repertoire. " +
      "A ✓ means the move is already in it. On a computer, hover over a move to see the figures behind its tags.",
  ],
  ["Why do some moves have several tags?", "Each tag is a separate reason to play the move. A move that fits several gets one chip with all of them."],
  ["Why don't I see every tag?", "A tag only appears when it applies. Many positions have no Critical move, no Trap and nothing to Avoid."],
  [
    "Where does the data come from?",
    "Stockfish runs in your browser. Games come from the Lichess opening explorer: master games, and Lichess games at the rating band and speeds in the settings.",
  ],
  [
    "Why does it take a while?",
    "For a new position the engine also checks the opponent's replies to several moves, which Trap, Hard to meet and Low maintenance need. " +
      "Tags appear as the data arrives, usually within a minute. Game lookups are kept for 30 days, so positions you've seen before are faster.",
  ],
  [
    "Why do I only see engine tags?",
    "Tags from games need a Lichess token (LICHESS_TOKEN in .env.local). Lichess also limits how fast the app can ask; the Suggest tab says when that happens.",
  ],
  [
    "Can I see the opponent's options?",
    "Yes: in the recommendation settings (the sliders button on the Suggest tab), set Show for to Both sides. On the opponent's move you'll see their best tries, the traps they can set and their common mistakes.",
  ],
  [
    "Can I change when a tag appears?",
    "Yes: in the recommendation settings, under Thresholds. Reset to defaults brings back the values on this page.",
  ],
  [
    "Where are PGN import, Drill and the other tools?",
    "In the ☰ menu under the board: Drill, Find gaps, PGN import and export, rename or delete, and “Add moves I play”. The editor keeps everything on one screen, so tools open there.",
  ],
  [
    "What do the arrows and keys do?",
    "Blue arrows are your prepared moves, navy arrows the opponent's replies you've prepared. On a keyboard, ← and → step through the moves, Home and End jump to the start and the end of the main line, and f flips the board.",
  ],
];

/** Accounts: what needs one, and how sign-in works. */
const ACCOUNT_FAQ: [string, string][] = [
  [
    "Do I need an account?",
    "Only to keep things. The analysis board and endgame training work without one, but nothing is saved. Repertoires, drills, saved positions and endgame progress belong to your account, so they follow you to any device.",
  ],
  [
    "How can I sign in?",
    "With Lichess, with an email and password, or with Google where the site has it set up. Lichess and Google only tell the app who you are; it never sees those passwords.",
  ],
  [
    "Can I use more than one way to sign in?",
    "Yes. Under Account (your initial, top right), connect Lichess or Google or add a password, and each of them opens the same account. You can remove one as long as another is left. A login already used by another account can only move over if that account has nothing saved.",
  ],
  [
    "I forgot my password.",
    "There's no reset by email yet. If you've connected Lichess or Google, sign in with that, then under Account remove the password and add a new one. Without a second way in, the account can't be recovered, so connecting one is worth it.",
  ],
];

/** Endgame training and the tablebase, in the order people ask. */
const ENDGAME_FAQ: [string, string][] = [
  [
    "What is the tablebase?",
    "The 7-piece Syzygy tablebase: the exact result of every position with 7 pieces or fewer, kings included. The app asks the free Lichess tablebase server, so it needs an internet connection.",
  ],
  [
    "How does endgame training work?",
    "You play one side and the tablebase plays the other, perfectly: it wins as fast as it can and defends as long as it can. Your goal comes from the tablebase's verdict on the start position: win it, or hold the draw.",
  ],
  [
    "What counts as a mistake?",
    "A move that changes the result: a win that becomes a draw or a loss, or a draw that becomes a loss. Slow moves that still win are fine. After a mistake you can take it back and try again (it still counts), or play on, which ends the attempt as not solved.",
  ],
  [
    "When is an endgame solved?",
    "A win is solved at checkmate, or earlier once only a bare king is left against your queen or rook (in the Lucena position, when you promote). A draw is solved by a draw by the rules (stalemate, repetition, no mating material, the 50-move rule) or by holding it for 15 of your moves.",
  ],
  [
    "Can I train my own positions?",
    "Yes. Open the analysis board (Endgames, then “Set up a position”), place the pieces, then “Train or save…”. Training works for anyone; saving needs an account, and saved positions appear under Endgames with your progress. With more than 7 pieces, Stockfish plays the other side until 7 are left.",
  ],
  [
    "What do the tablebase's words mean?",
    "Win, Draw and Loss are with best play under the 50-move rule. A cursed win would win without that rule but is a draw with it; a blessed loss is the other side of it. Mate in N counts your moves; DTZ is the number of half-moves until the next capture or pawn move, shown when the distance to mate isn't known (6 and 7 pieces).",
  ],
];

export default function TipsPage() {
  return (
    <div className="shell max-w-3xl space-y-10 py-8 lg:py-12">
      <header>
        <p className="eyebrow">Tips</p>
        <h1 className="h2 mt-3">Recommendations, explained</h1>
        <p className="lede mt-4">
          In the repertoire editor, each suggested move comes with short tags. Here&apos;s what they mean and how the app decides.
        </p>
        <p className="mt-4">
          <Link href="/" className="link">Your repertoires</Link>
        </p>
      </header>

      <section id="recommendations" aria-labelledby="tags-heading" className="scroll-mt-6 space-y-4">
        <h2 id="tags-heading" className="h3">The tags</h2>
        <p className="text-mute">
          <span className="font-semibold text-ink">Sound</span> means within {pawns(D.playableCp)} of the engine&apos;s best move.{" "}
          <span className="font-semibold text-ink">Your band</span> is the Lichess rating range in the settings. Every number below can be
          changed there.
        </p>
        <dl className="card divide-y divide-line p-0 lg:p-0">
          {TAGS.map(([kind, text]) => (
            <div key={kind} className="px-5 py-3.5 sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-4 lg:px-6">
              <dt className="font-semibold">{REC_LABELS[kind]}</dt>
              <dd className="text-mute">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="endgames" aria-labelledby="endgames-heading" className="scroll-mt-6 space-y-4">
        <h2 id="endgames-heading" className="h3">Endgames and the tablebase</h2>
        <FaqList items={ENDGAME_FAQ} />
      </section>

      <section id="accounts" aria-labelledby="accounts-heading" className="scroll-mt-6 space-y-4">
        <h2 id="accounts-heading" className="h3">Accounts</h2>
        <FaqList items={ACCOUNT_FAQ} />
      </section>

      <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-6 space-y-4">
        <h2 id="faq-heading" className="h3">Questions</h2>
        <FaqList items={FAQ} />
      </section>
    </div>
  );
}

/** Questions that open in place, one card per list. */
function FaqList({ items }: { items: [string, string][] }) {
  return (
    <div className="card divide-y divide-line py-1 lg:py-1">
      {items.map(([q, a]) => (
        <details key={q} className="group py-1">
          <summary className="summary py-1.5">
            <IconNext className="shrink-0 text-accent transition-transform duration-200 ease-brand group-open:rotate-90" />
            {q}
          </summary>
          <p className="pb-3 pl-7 text-mute">{a}</p>
        </details>
      ))}
    </div>
  );
}
