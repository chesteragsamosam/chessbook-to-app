import type { Metadata } from "next";
import { Suspense } from "react";
import { currentUser } from "@/lib/auth/session";
import { AnalysisBoard } from "./AnalysisBoard";

export const metadata: Metadata = { title: "Analysis board" };

/** Set up any position, then analyse it with the tablebase or Stockfish, or train it. ?fen= opens a position. */
export default function AnalysisPage({ searchParams }: PageProps<"/analysis">) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Suspense fallback={<p className="p-4 text-dim">Loading board…</p>}>
        <Loader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Loader({ searchParams }: Pick<PageProps<"/analysis">, "searchParams">) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]);
  const fen = typeof sp.fen === "string" ? sp.fen.slice(0, 120) : undefined;
  return <AnalysisBoard key={fen ?? ""} initialFen={fen} signedIn={user !== null} />;
}
