import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { KeepsakeNav } from "@/components/keepsake/keepsake-nav";
import { navOnPhoto, quiet, skyBar } from "@/components/keepsake/styles";
import { Wordmark } from "@/components/keepsake/wordmark";

export const viewport: Viewport = skyBar;
export const metadata: Metadata = {
  robots: { index: false },
};

export default function PrototypeLayout({ children }: { children: ReactNode }) {
  return (
    <div className="keepsake-paper travel-paper group/page min-h-screen flex-1 text-[17px] leading-[1.55]">
      {/* ink/75, not text-muted: muted is under 4.5:1 on the tint. */}
      <div
        role="note"
        className="relative z-10 bg-tint font-sans text-[13px] text-ink/75"
      >
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 px-5 py-1 md:px-10">
          <p>A sample trip. Nothing here is saved.</p>
          {/* Sign-in sends whoever is signed in on to Home. */}
          <Link href="/login" className={quiet}>
            Plan your own trip
          </Link>
        </div>
      </div>
      <header className="relative z-10 mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-2 px-5 pt-6 md:px-10 md:pt-7">
        <Wordmark href="/prototype" compactOnPhone />
        <div className={`ml-auto ${navOnPhoto}`}>
          <KeepsakeNav
            links={[
              { href: "/prototype", label: "Home" },
              { href: "/prototype/new", label: "Create" },
              { href: "/prototype/profile", label: "Profile" },
            ]}
          />
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-5 pb-24 md:px-10">
        {children}
      </main>
    </div>
  );
}
