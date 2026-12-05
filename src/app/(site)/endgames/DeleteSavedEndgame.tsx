"use client";

import { useState } from "react";
import { deleteEndgameAction } from "@/app/actions";

/** Delete a saved position, after asking. Its attempt history stays (it's keyed by the position). */
export function DeleteSavedEndgame({ id, name }: { id: number; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) {
    return (
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(true)}>
        Delete…<span className="sr-only"> {name}</span>
      </button>
    );
  }
  return (
    <div role="group" aria-label={`Delete ${name}?`} className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn btn-ink btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await deleteEndgameAction(id);
        }}
      >
        Delete
      </button>
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(false)}>Cancel</button>
    </div>
  );
}
