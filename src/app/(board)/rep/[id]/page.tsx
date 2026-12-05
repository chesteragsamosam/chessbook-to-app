import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { getEditorData } from "@/lib/repertoire/store";
import { RepEditor } from "./RepEditor";

export default function RepertoirePage({ params, searchParams }: PageProps<"/rep/[id]">) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Suspense fallback={<p className="p-4 text-dim">Loading repertoire…</p>}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Editor({ params, searchParams }: PageProps<"/rep/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const repId = Number(id);
  if (!Number.isInteger(repId) || repId <= 0) notFound();
  const user = await requireUser(`/rep/${repId}`);
  const data = await getEditorData(user.id, repId);
  if (!data) notFound();
  // ?at=<position key>&play=<uci> opens the editor at a position, e.g. from the gap finder.
  const at = typeof sp.at === "string" ? sp.at : undefined;
  const play = typeof sp.play === "string" ? sp.play : undefined;
  return (
    <RepEditor
      key={`${data.rep.id}|${at ?? ""}|${play ?? ""}`}
      rep={data.rep}
      initialEdges={data.edges}
      due={data.due}
      now={data.now}
      at={at}
      play={play}
    />
  );
}
