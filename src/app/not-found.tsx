import Link from "next/link";

import { Wordmark } from "@/components/keepsake/wordmark";
import { buttonLarge, pageTitle } from "@/components/keepsake/styles";

export default function NotFound() {
  return (
    <main className="keepsake-paper travel-paper flex min-h-dvh flex-1 flex-col text-[17px] leading-[1.55]">
      <div className="mx-auto w-full max-w-[1240px] px-5 pt-6 md:px-10 md:pt-7">
        <Wordmark href="/" />
      </div>
      <section className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col items-start justify-center px-5 py-16 md:px-10">
        <h1 className={`max-w-[14ch] ${pageTitle}`}>
          This page is not on the map.
        </h1>
        <p className="mt-5 max-w-[32rem] text-lg text-ink/80 md:text-xl">
          There is nothing at this address.
        </p>
        <Link href="/" className={`mt-8 ${buttonLarge}`}>
          Back to the start
        </Link>
      </section>
    </main>
  );
}
