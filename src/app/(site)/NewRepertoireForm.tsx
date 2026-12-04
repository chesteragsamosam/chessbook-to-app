"use client";

import { useActionState, useState } from "react";
import { IconNext } from "@/components/icons";
import { createRepertoireAction } from "@/app/actions";

export function NewRepertoireForm() {
  const [state, formAction, pending] = useActionState(createRepertoireAction, {});
  const [pgn, setPgn] = useState("");
  const [fileNote, setFileNote] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setPgn(text);
    setFileNote(`${file.name} (${Math.round(text.length / 1024)} KB)`);
  }

  return (
    <form action={formAction} className="card space-y-6">
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex flex-col gap-2">
          <label htmlFor="rep-name" className="label">
            Name
          </label>
          <input id="rep-name" name="name" required maxLength={120} placeholder="e.g. Sicilian Najdorf" className="input" />
        </div>
        <fieldset>
          <legend className="label">I play</legend>
          <div className="mt-2 flex gap-2">
            <label className="toggle">
              <input type="radio" name="color" value="w" defaultChecked /> White
            </label>
            <label className="toggle">
              <input type="radio" name="color" value="b" /> Black
            </label>
          </div>
        </fieldset>
      </div>

      <details className="group border-t border-line pt-3">
        <summary className="summary">
          <IconNext className="text-accent transition-transform duration-200 ease-brand group-open:rotate-90" />
          Start from a PGN file <span className="font-normal text-dim">(optional)</span>
        </summary>
        <div className="mt-3 space-y-3">
          <label className="flex flex-col gap-2">
            <span className="label">PGN file</span>
            <input type="file" accept=".pgn,text/plain" onChange={(e) => onFile(e.target.files?.[0])} className="file-input" />
          </label>
          {fileNote && <p className="text-sm text-mute">Loaded {fileNote}</p>}
          <label className="flex flex-col gap-2">
            <span className="label">Or paste PGN</span>
            <textarea
              name="pgn"
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              rows={6}
              placeholder="Variations, comments and several games are all merged into one repertoire."
              className="input w-full font-mono text-sm"
            />
          </label>
        </div>
      </details>

      <details className="group border-t border-line pt-3">
        <summary className="summary">
          <IconNext className="text-accent transition-transform duration-200 ease-brand group-open:rotate-90" />
          Start from another position <span className="font-normal text-dim">(optional)</span>
        </summary>
        <label className="mt-3 flex flex-col gap-2">
          <span className="label">FEN</span>
          <input name="rootFen" placeholder="Leave empty for the normal start" className="input w-full font-mono text-sm" />
        </label>
      </details>

      {state?.error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Creating…" : "Create repertoire"}
      </button>
    </form>
  );
}
