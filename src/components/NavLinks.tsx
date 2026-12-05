"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Repertoires", match: (p: string) => p === "/" || p.startsWith("/rep") },
  { href: "/drill", label: "Drill", match: (p: string) => p.startsWith("/drill") },
  { href: "/endgames", label: "Endgames", match: (p: string) => p.startsWith("/endgames") || p.startsWith("/analysis") },
];

/** The main navigation, marking the current section. */
export function NavLinks() {
  const pathname = usePathname();
  return <NavList active={LINKS.find((l) => l.match(pathname))?.href ?? null} />;
}

/** The links themselves; also the Suspense fallback while the pathname is unknown. */
export function NavList({ active }: { active: string | null }) {
  return (
    <ul className="flex items-center gap-0.5 sm:gap-2">
      {LINKS.map((l) => (
        <li key={l.href}>
          <Link
            href={l.href}
            aria-current={l.href === active ? "page" : undefined}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-[0.9375rem] font-semibold transition-colors duration-200 ease-brand sm:px-4 ${
              l.href === active ? "bg-cloud text-accent" : "text-mute hover:text-ink"
            }`}
          >
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
