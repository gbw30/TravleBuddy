import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { KeepsakeNav } from "@/components/keepsake/keepsake-nav";
import { PhotoCredit } from "@/components/keepsake/photo-credit";
import {
  cardTitle,
  headlineCard,
  navLink,
  panel,
  skyBar,
} from "@/components/keepsake/styles";
import { TripPhoto, tripPhoto } from "@/components/keepsake/trip-photo";
import { Wordmark } from "@/components/keepsake/wordmark";
import { usesSamplePlaces } from "@/features/places";
import { auth } from "@/lib/auth";
import { areSignUpsOpen } from "@/lib/env";

import { questionsFor } from "./questions";

export const viewport: Viewport = skyBar;
export const metadata: Metadata = { title: "Questions and answers" };

/** How the site behaves, for a visitor and a traveller alike (TB-ACC-04). */
export default async function QuestionsPage() {
  const signedIn = Boolean((await auth())?.user?.id);
  const { photo } = tripPhoto(undefined, "questions", [{ title: "Train" }]);
  const groups = questionsFor({
    signUpsOpen: areSignUpsOpen(),
    samplePlaces: usesSamplePlaces(),
  });

  return (
    <div className="keepsake-paper travel-paper group/page min-h-dvh flex-1 text-[17px] leading-[1.55]">
      <div className="mx-auto max-w-[1240px] px-5 pb-16 md:px-10">
        <header className="relative z-10 flex items-center gap-x-2.5 pt-6 sm:gap-x-6 md:pt-7">
          <Wordmark href={signedIn ? "/home" : "/"} compactOnPhone={signedIn} />
          <div className="ml-auto flex items-center gap-x-2.5 sm:gap-x-6">
            {signedIn ? (
              <KeepsakeNav
                links={[
                  { href: "/home", label: "Home" },
                  { href: "/trips/new", label: "Create" },
                  { href: "/profile", label: "Profile" },
                ]}
              />
            ) : (
              <nav aria-label="Main">
                <Link href="/login" className={navLink}>
                  Sign in
                </Link>
              </nav>
            )}
          </div>
        </header>
        <main>
          <TripPhoto
            photo={photo}
            className="mt-4 h-[190px] min-[701px]:mt-[22px] min-[701px]:h-[300px]"
          />
          <div
            className={`${headlineCard} -mt-[46px] max-w-[700px] px-5 pt-5 pb-5 min-[701px]:-mt-[92px] min-[701px]:px-10 min-[701px]:pt-8 min-[701px]:pb-7`}
          >
            <h1 className="font-headline text-[38px] leading-[1.02] font-normal tracking-headline text-balance min-[701px]:text-[54px]">
              Questions and answers
            </h1>
            <p className="mt-2.5 max-w-[34rem] text-base text-pretty min-[701px]:text-[18px]">
              How I plan your trip, and what I do with what you tell me.
            </p>
          </div>
          <div className="mt-9 grid max-w-[700px] gap-9 min-[701px]:mt-12 min-[701px]:gap-12">
            {groups.map(({ title, questions }) => (
              <section key={title} aria-label={title}>
                <h2 className={cardTitle}>{title}</h2>
                <div
                  className={`mt-3.5 ${panel} divide-y divide-ink/12 px-5 min-[701px]:px-[30px]`}
                >
                  {questions.map(({ id, question, answer }) => (
                    <div key={id} id={id} className="scroll-mt-6 py-5">
                      <h3 className="font-headline text-[20px] leading-[1.2] font-normal tracking-serif text-balance">
                        {question}
                      </h3>
                      <p className="mt-2 text-[16px] leading-normal text-pretty text-ink/85 min-[701px]:text-[17px]">
                        {answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>
        <footer className="mt-9 text-xs text-muted">
          Photo: <PhotoCredit photo={photo.photo} />, via Wikimedia Commons
        </footer>
      </div>
    </div>
  );
}
