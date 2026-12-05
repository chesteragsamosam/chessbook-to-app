import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getEdges, getRepertoire } from "@/lib/repertoire/store";
import { GapFinder } from "./GapFinder";

export const metadata: Metadata = { title: "Find gaps" };

export default function GapsPage({ params }: PageProps<"/rep/[id]/gaps">) {
  return (
    <div className="shell py-8 lg:py-12">
      <Suspense fallback={<p className="text-dim">Loading repertoire…</p>}>
        <Gaps params={params} />
      </Suspense>
    </div>
  );
}

async function Gaps({ params }: Pick<PageProps<"/rep/[id]/gaps">, "params">) {
  const { id } = await params;
  const repId = Number(id);
  if (!Number.isInteger(repId) || repId <= 0) notFound();
  const user = await requireUser(`/rep/${repId}/gaps`);
  const rep = await getRepertoire(user.id, repId);
  if (!rep) notFound();
  const edges = await getEdges(user.id, repId);
  return (
    <div className="space-y-8">
      <header>
        <p className="eyebrow">Gap finder</p>
        <h1 className="h2 mt-3">Gaps in {rep.name}</h1>
        <p className="lede mt-4">
          Lists the replies people play that you haven&apos;t prepared, strong engine replies you haven&apos;t covered,
          and lines that stop on the opponent&apos;s move. Ranked by how often you&apos;d meet them.
        </p>
        <p className="mt-4">
          <Link href={`/rep/${rep.id}`} className="link">
            Back to the repertoire
          </Link>
        </p>
      </header>
      <GapFinder rep={rep} edges={edges} />
    </div>
  );
}
