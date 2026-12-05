import Link from "next/link";
import { Suspense } from "react";
import { AccountLink } from "@/components/AccountLink";
import { Mark } from "@/components/Mark";
import { NavLinks, NavList } from "@/components/NavLinks";

/** Pages with the site header: repertoires, drill, gaps, tips. The editor has its own full-screen layout. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-paper">
        {/* Phones: 1rem sides instead of 1.5rem, so the header fits at 360px. */}
        <div className="shell flex h-18 items-center justify-between gap-2 max-sm:px-4 sm:gap-4">
          <Link href="/" className="-mx-1 flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-lg px-1">
            <Mark size={34} />
            {/* Phones: the mark alone, so the section links and the account control fit beside it. */}
            <span className="text-[1.375rem] font-bold tracking-[0.06em] text-ink max-sm:sr-only">CAISSA</span>
          </Link>
          <div className="flex items-center gap-0.5 sm:gap-2">
            <nav aria-label="Main">
              {/* usePathname suspends on routes with unknown params, e.g. /rep/[id]/gaps */}
              <Suspense fallback={<NavList active={null} />}>
                <NavLinks />
              </Suspense>
            </nav>
            {/* Reads the session: streams in after the rest of the header. */}
            <Suspense fallback={<span aria-hidden="true" className="inline-block size-11" />}>
              <AccountLink />
            </Suspense>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
        {children}
      </main>
    </>
  );
}
