import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/lib/auth/session";
import { catalogEntry, nextEntry } from "@/lib/endgame/catalog";
import { checkSetup } from "@/lib/endgame/setup";
import { getSavedEndgame } from "@/lib/endgame/store";
import { sideToMove } from "@/lib/repertoire/position";
import { TrainerView, type TrainerStart } from "./TrainerView";

export const metadata: Metadata = { title: "Endgame training" };

/**
 * Train one endgame against the tablebase: ?e=<slug> (built-in), ?p=<id> (saved), or
 * ?fen=<fen>&side=w|b[&name=…] (any position, e.g. from the analysis board).
 */
export default function TrainPage({ searchParams }: PageProps<"/endgames/train">) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Suspense fallback={<p className="p-4 text-dim">Loading endgame…</p>}>
        <Loader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function Loader({ searchParams }: Pick<PageProps<"/endgames/train">, "searchParams">) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]);
  const params = { e: str(sp.e), p: str(sp.p), fen: str(sp.fen), side: str(sp.side), name: str(sp.name) };
  const here = `/endgames/train?${new URLSearchParams(Object.entries(params).filter((kv): kv is [string, string] => !!kv[1]))}`;
  const signIn = `/signin?next=${encodeURIComponent(here)}`;
  // A saved position is someone's: it needs their account.
  if (params.p && !user) redirect(signIn);
  const start = await resolve(user?.id ?? null, params.e, params.p, params.fen, params.side, params.name);
  if (!start) notFound();
  return <TrainerView key={`${start.fen}|${start.side}`} start={start} signInHref={user ? null : signIn} />;
}

async function resolve(
  userId: number | null,
  slug?: string,
  savedId?: string,
  fen?: string,
  side?: string,
  name?: string,
): Promise<TrainerStart | null> {
  if (slug) {
    const e = catalogEntry(slug);
    if (!e) return null;
    const next = nextEntry(e.slug);
    return { name: e.name, fen: e.fen, side: e.side, endAt: e.endAt, tip: e.tip, next: next ? { slug: next.slug, name: next.name } : null };
  }
  if (savedId) {
    const id = Number(savedId);
    if (!Number.isInteger(id) || id <= 0 || userId === null) return null;
    const saved = await getSavedEndgame(userId, id);
    return saved && { name: saved.name, fen: saved.fen, side: saved.side };
  }
  if (fen) {
    const check = checkSetup(fen.slice(0, 120));
    if (!check.ok) return null;
    const s = side === "w" || side === "b" ? side : sideToMove(check.fen);
    return { name: name?.trim().slice(0, 120) || "Your position", fen: check.fen, side: s };
  }
  return null;
}
