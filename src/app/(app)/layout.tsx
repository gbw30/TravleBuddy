import type { Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { SignOutButton } from "@/components/auth/auth-buttons";
import { KeepsakeNav } from "@/components/keepsake/keepsake-nav";
import { navOnPhoto, quiet, skyBar } from "@/components/keepsake/styles";
import { Wordmark } from "@/components/keepsake/wordmark";

export const viewport: Viewport = skyBar;

const links = [
  { href: "/home", label: "Home" },
  { href: "/trips/new", label: "Create" },
  { href: "/profile", label: "Profile" },
];

/** The signed-in shell: the page, the three areas and sign out. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="keepsake-paper travel-paper group/page min-h-screen flex-1 text-[17px] leading-[1.55]">
      <header className="relative z-10 mx-auto flex max-w-[1240px] items-center gap-x-2.5 px-5 pt-6 sm:gap-x-6 md:px-10 md:pt-7">
        <Wordmark href="/home" compactOnPhone />
        <div
          className={`ml-auto flex items-center gap-x-2.5 sm:gap-x-6 md:gap-x-[30px] ${navOnPhoto}`}
        >
          <KeepsakeNav links={links} />
          <SignOutButton />
        </div>
      </header>
      <div className="mx-auto max-w-[1240px] px-5 pb-24 md:px-10">
        {children}
        <footer className="mt-12 border-t border-ink/12 pt-3">
          <Link href="/questions" className={quiet}>
            Questions and answers
          </Link>
        </footer>
      </div>
    </div>
  );
}
