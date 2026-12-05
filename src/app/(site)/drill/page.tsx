import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import type { DrillMode } from "@/lib/repertoire/session";
import { listRepertoires } from "@/lib/repertoire/store";
import { Drill } from "./Drill";

export const metadata: Metadata = { title: "Drill" };

const MODES: readonly DrillMode[] = ["fsrs-move", "fsrs-line", "cycles", "free"];

export default function DrillPage({ searchParams }: PageProps<"/drill">) {
  return (
    <div className="shell py-8 lg:py-12">
      <Suspense fallback={<p className="text-dim">Loading…</p>}>
        <DrillLoader searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function DrillLoader({ searchParams }: Pick<PageProps<"/drill">, "searchParams">) {
  const sp = await searchParams;
  const user = await requireUser("/drill");
  const reps = await listRepertoires(user.id);
  const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
  const repIds = list(sp.rep).map(Number).filter((n) => reps.some((r) => r.id === n));
  const from = typeof sp.from === "string" ? sp.from : undefined;
  const mode = MODES.find((m) => m === sp.mode);
  return <Drill reps={reps} initialRepIds={repIds} from={from} initialMode={mode} />;
}
