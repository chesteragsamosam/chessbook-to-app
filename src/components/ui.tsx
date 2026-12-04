/** Small presentational pieces shared by the pages. */

/** Which side a repertoire is for. */
export function SidePill({ color }: { color: "w" | "b" }) {
  return (
    <span className="pill shrink-0">
      <span
        aria-hidden="true"
        className={`size-3 rounded-full border border-line-strong ${color === "w" ? "bg-white" : "bg-ink"}`}
      />
      {color === "w" ? "White" : "Black"}
    </span>
  );
}

/** Marks one of my moves as due for review (filled) or never drilled (ring). `inverse` is for use on Trust Blue. */
export function DueDot({ kind, inverse = false }: { kind: "due" | "new"; inverse?: boolean }) {
  const tone =
    kind === "due"
      ? inverse ? "bg-white" : "bg-accent"
      : inverse ? "shadow-[inset_0_0_0_1.5px_var(--color-white)]" : "shadow-[inset_0_0_0_1.5px_var(--color-accent)]";
  return <span aria-hidden="true" className={`inline-block size-2 shrink-0 rounded-full ${tone}`} />;
}
