import Link from "next/link";
import { Suspense } from "react";
import { Mark } from "@/components/Mark";
import { NavLinks, NavList } from "@/components/NavLinks";

/** Pages with the site header: repertoires, drill, gaps, tips. The editor has its own full-screen layout. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-paper">
        <div className="shell flex h-18 items-center justify-between gap-4">
          <Link href="/" className="-mx-1 flex min-h-11 items-center gap-2.5 rounded-lg px-1">
            <Mark size={34} />
            <span className="text-[1.375rem] font-bold tracking-[0.06em] text-ink">CAISSA</span>
          </Link>
          <nav aria-label="Main">
            {/* usePathname suspends on routes with unknown params, e.g. /rep/[id]/gaps */}
            <Suspense fallback={<NavList active={null} />}>
              <NavLinks />
            </Suspense>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
    </>
  );
}
