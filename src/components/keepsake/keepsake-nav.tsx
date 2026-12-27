"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { navLink } from "./styles";

export type NavLink = { href: string; label: string };

/** The three areas of the app. Discover joins them in a later stage (TB-ACC-02). */
export function KeepsakeNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex gap-2 sm:gap-6 md:gap-[30px]">
      {links.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={`group ${navLink} aria-[current=page]:text-ink`}
        >
          {/* The underline sits on the words, not at the foot of the touch target. */}
          <span className="border-b-[1.5px] border-transparent py-1.5 group-aria-[current=page]:border-ink">
            {label}
          </span>
        </Link>
      ))}
    </nav>
  );
}
