import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SidePill } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { CATALOG, GROUPS } from "@/lib/endgame/catalog";
import { endgameProgress, listSavedEndgames, progressKey, type EndgameProgress } from "@/lib/endgame/store";
import { DeleteSavedEndgame } from "./DeleteSavedEndgame";

export const metadata: Metadata = { title: "Endgames" };

export default function EndgamesPage() {
  return (
    <>
      <section className="shell pt-10 pb-8 lg:pt-18 lg:pb-10">
        <p className="eyebrow">Endgames</p>
        <h1 className="h2 mt-3">Endgame training</h1>
        <p className="lede mt-4">
          Play classic endgames against the 7-piece Syzygy tablebase. It defends perfectly and tells you the moment a move
          throws the result away. Or set up any position and train that.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/analysis" className="btn btn-primary">Set up a position</Link>
          <Link href="/tips#endgames" className="btn btn-quiet">How it works</Link>
        </div>
      </section>

      <Suspense
        fallback={
          <div className="shell pb-10">
            <p className="text-dim">Loading endgames…</p>
          </div>
        }
      >
        <Lists />
      </Suspense>
    </>
  );
}

/** The built-in endgames for everyone; your saved positions and progress when signed in. */
async function Lists() {
  const user = await currentUser();
  const [saved, progress] = user
    ? await Promise.all([listSavedEndgames(user.id), endgameProgress(user.id)])
    : [[], {} as Record<string, EndgameProgress>];
  return (
    <div className="shell space-y-12 pb-14 lg:pb-20">
      {!user && (
        <p className="card text-mute">
          <Link href="/signin?next=/endgames" className="link">
            Sign in
          </Link>{" "}
          to save positions and keep track of what you&apos;ve solved. Training works either way.
        </p>
      )}
      {saved.length > 0 && (
        <section aria-labelledby="saved-endgames" className="space-y-5">
          <h2 id="saved-endgames" className="h3">Your positions</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {saved.map((e) => (
              <EndgameCard
                key={e.id}
                name={e.name}
                side={e.side}
                progress={progress[progressKey(e.fen, e.side)]}
                trainHref={`/endgames/train?p=${e.id}`}
                fen={e.fen}
                extra={<DeleteSavedEndgame id={e.id} name={e.name} />}
              />
            ))}
          </ul>
        </section>
      )}

      {GROUPS.map((group) => (
        <section key={group} aria-labelledby={`group-${group}`} className="space-y-5">
          <h2 id={`group-${group}`} className="h3">{group}</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CATALOG.filter((e) => e.group === group).map((e) => (
              <EndgameCard
                key={e.slug}
                name={e.name}
                side={e.side}
                goal={e.goal}
                tip={e.tip}
                progress={progress[progressKey(e.fen, e.side)]}
                trainHref={`/endgames/train?e=${e.slug}`}
                fen={e.fen}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function EndgameCard({ name, side, goal, tip, progress, trainHref, fen, extra }: {
  name: string;
  side: "w" | "b";
  goal?: "win" | "draw";
  tip?: string;
  progress?: EndgameProgress;
  trainHref: string;
  fen: string;
  extra?: React.ReactNode;
}) {
  const named = <span className="sr-only"> {name}</span>;
  return (
    <li className="card flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="h3 min-w-0 break-words">
          <Link href={trainHref} className="rounded-sm transition-colors duration-200 ease-brand hover:text-accent">{name}</Link>
        </h3>
        <Progress p={progress} />
      </div>
      <p className="flex flex-wrap items-center gap-2">
        <span className="sr-only">You play</span>
        <SidePill color={side} />
        {goal && <span className="pill">{goal === "win" ? "Win" : "Draw"}</span>}
      </p>
      {tip && <p className="text-[0.9375rem] text-mute">{tip}</p>}
      <div className="mt-auto flex flex-wrap gap-2">
        <Link href={trainHref} className="btn btn-primary btn-sm">Train{named}</Link>
        <Link href={`/analysis?fen=${encodeURIComponent(fen)}`} className="btn btn-quiet btn-sm">Analyse{named}</Link>
        {extra}
      </div>
    </li>
  );
}

function Progress({ p }: { p?: EndgameProgress }) {
  if (!p) return null;
  if (p.clean) return <span className="pill shrink-0 bg-accent text-accent-ink">Solved</span>;
  if (p.solved) return <span className="pill shrink-0">Solved with help</span>;
  return <span className="pill shrink-0 text-mute">Tried {p.tries}×</span>;
}
