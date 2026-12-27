"use client";

import Link from "next/link";

import { Wordmark } from "@/components/keepsake/wordmark";
import {
  buttonLarge,
  pageTitle,
  quietLarge,
} from "@/components/keepsake/styles";

export default function ErrorPage({
  unstable_retry,
}: {
  unstable_retry: () => void;
}) {
  return (
    <main className="keepsake-paper flex min-h-dvh flex-1 flex-col text-[17px] leading-[1.55]">
      <div className="mx-auto w-full max-w-[1240px] px-5 pt-6 md:px-10 md:pt-7">
        <Wordmark href="/" />
      </div>
      <section className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col items-start justify-center px-5 py-16 md:px-10">
        <h1 className={`max-w-[14ch] ${pageTitle}`}>
          Something went <em>wrong.</em>
        </h1>
        <p className="mt-5 max-w-[32rem] text-lg text-ink/80 md:text-xl">
          This page could not be shown.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-6">
          <button
            type="button"
            className={buttonLarge}
            onClick={() => unstable_retry()}
          >
            Try again
          </button>
          <Link href="/" className={quietLarge}>
            Back to the start
          </Link>
        </div>
      </section>
    </main>
  );
}
