import Link from "next/link";
import { Suspense } from "react";
import { DueDot, SidePill } from "@/components/ui";
import { currentUser } from "@/lib/auth/session";
import { listRepertoires, type RepertoireSummary } from "@/lib/repertoire/store";
import { NewRepertoireForm } from "./NewRepertoireForm";

export default function Home() {
  return (
    <>
      <section className="shell pt-10 pb-10 lg:pt-18 lg:pb-14">
        <p className="eyebrow">Opening repertoire</p>
        <h1 className="h2 mt-3">Your repertoires</h1>
        <p className="lede mt-4">
          Build lines on the board or from PGN. Drill them with spaced repetition. Find the replies you haven&apos;t
          prepared.
        </p>
      </section>

      <Suspense
        fallback={
          <div className="shell pb-10">
            <p className="text-dim">Loading repertoires…</p>
          </div>
        }
      >
        <Overview />
      </Suspense>
    </>
  );
}

/** Reads the session, so it streams in behind the page's Suspense boundary. */
async function Overview() {
  const user = await currentUser();
  if (!user) return <SignedOut />;
  const reps = await listRepertoires(user.id);
  return (
    <>
      <Repertoires reps={reps} />
      <NewRepertoire />
    </>
  );
}

function SignedOut() {
  return (
    <div className="shell space-y-6 pb-14 lg:pb-20">
      <div className="card flex flex-wrap items-center justify-between gap-6">
        <p className="max-w-prose text-mute">
          Sign in to build your repertoires and drill them. They&apos;re saved to your account, so they follow you to any
          device.
        </p>
        <Link href="/signin" className="btn btn-primary">
          Sign in
        </Link>
      </div>
      <p className="text-mute">
        No account needed to{" "}
        <Link href="/endgames" className="link">
          train endgames
        </Link>{" "}
        or use the{" "}
        <Link href="/analysis" className="link">
          analysis board
        </Link>
        .
      </p>
    </div>
  );
}

function NewRepertoire() {
  return (
      <section aria-labelledby="new-repertoire" className="section-compact bg-cloud">
        <div className="shell grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-16">
          <div>
            <p className="eyebrow">New</p>
            <h2 id="new-repertoire" className="h2 mt-3">
              Start a repertoire
            </h2>
            <p className="lede mt-4">
              Start empty and build it on the board, or bring a PGN file. Variations, comments and several games all
              merge into one tree.
            </p>
          </div>
          <NewRepertoireForm />
        </div>
      </section>
  );
}

function Repertoires({ reps }: { reps: RepertoireSummary[] }) {
  if (!reps.length) {
    return (
      <div className="shell pb-10 lg:pb-18">
        <p className="card text-mute">No repertoire yet. Create one below, from scratch or from a PGN file.</p>
      </div>
    );
  }
  const sum = (k: "due" | "unseen" | "myMoves") => reps.reduce((a, r) => a + r[k], 0);
  const due = sum("due");
  return (
    <>
      <section aria-labelledby="today" className="on-dark">
        <div className="shell flex flex-wrap items-end justify-between gap-8 py-10 lg:py-14">
          <div>
            <h2 id="today" className="eyebrow">
              Today
            </h2>
            <dl className="mt-5 flex flex-wrap gap-x-14 gap-y-6">
              <Stat label="Due for review" value={due} />
              <Stat label="Not drilled yet" value={sum("unseen")} />
              <Stat label="Your moves" value={sum("myMoves")} />
            </dl>
          </div>
          <Link href="/drill" className="btn btn-primary">
            {due ? "Review what's due" : "Start a drill"}
          </Link>
        </div>
      </section>

      <section aria-labelledby="all-repertoires" className="section-compact">
        <div className="shell">
          <h2 id="all-repertoires" className="h3">
            {reps.length} {reps.length === 1 ? "repertoire" : "repertoires"}
          </h2>
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {reps.map((r) => (
              <RepertoireCard key={r.id} r={r} />
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col-reverse gap-2">
      <dt className="text-sm font-semibold text-haze">{label}</dt>
      <dd className="stat">{value.toLocaleString("en")}</dd>
    </div>
  );
}

function RepertoireCard({ r }: { r: RepertoireSummary }) {
  const named = <span className="sr-only"> {r.name}</span>;
  return (
    <li className="card flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <h3 className="h3 min-w-0 break-words">
          <Link href={`/rep/${r.id}`} className="rounded-sm transition-colors duration-200 ease-brand hover:text-accent">
            {r.name}
          </Link>
        </h3>
        <SidePill color={r.color} />
      </div>
      <dl className="grid grid-cols-3 gap-4">
        <CardStat label="Due" value={r.due} dot="due" />
        <CardStat label="New" value={r.unseen} dot="new" />
        <CardStat label="Moves" value={r.moves} />
      </dl>
      <div className="mt-auto flex flex-wrap gap-2">
        <Link href={`/drill?rep=${r.id}`} className="btn btn-primary btn-sm">
          Drill{named}
        </Link>
        <Link href={`/rep/${r.id}`} className="btn btn-quiet btn-sm">
          Open{named}
        </Link>
        <Link href={`/rep/${r.id}/gaps`} className="btn btn-quiet btn-sm">
          Find gaps{named}
        </Link>
      </div>
    </li>
  );
}

function CardStat({ label, value, dot }: { label: string; value: number; dot?: "due" | "new" }) {
  return (
    <div className="flex flex-col-reverse gap-1.5">
      <dt className="col-head flex items-center gap-1.5">
        {dot && <DueDot kind={dot} />}
        {label}
      </dt>
      <dd className="text-2xl leading-none font-extrabold tracking-[-0.02em]">{value.toLocaleString("en")}</dd>
    </div>
  );
}
