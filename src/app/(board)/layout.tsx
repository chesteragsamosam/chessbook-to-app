/**
 * The dashboard (the repertoire editor): exactly one screen high, no site header, and the page never
 * scrolls. Navigation lives in the editor's ☰ menu. See RULES.md, rule 1.
 */
export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return (
    // relative + overflow-hidden: nothing inside, not even absolutely positioned text, can make the page scroll.
    <main id="main" tabIndex={-1} className="relative flex h-dvh flex-col overflow-hidden outline-none">
      {children}
    </main>
  );
}
