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

      <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-6 space-y-4">
        <h2 id="faq-heading" className="h3">Questions</h2>
        <div className="card divide-y divide-line py-1 lg:py-1">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-1">
              <summary className="summary py-1.5">
                <IconNext className="shrink-0 text-accent transition-transform duration-200 ease-brand group-open:rotate-90" />
                {q}
              </summary>
              <p className="pb-3 pl-7 text-mute">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
