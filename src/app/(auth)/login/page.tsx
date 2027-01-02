import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DevSignInButton, SignInButton } from "@/components/auth/auth-buttons";
import { returnPath } from "@/components/auth/return-path";
import { LuggageTag } from "@/components/keepsake/luggage-tag";
import { PhotoCredit } from "@/components/keepsake/photo-credit";
import {
  buttonLarge,
  headlineCard,
  quiet,
  quietLarge,
  skyBar,
} from "@/components/keepsake/styles";
import { TripPhoto, tripPhoto } from "@/components/keepsake/trip-photo";
import { Wordmark } from "@/components/keepsake/wordmark";
import { homeTrips } from "@/features/prototype/sample-home";
import { auth } from "@/lib/auth";
import { areSignUpsOpen, isDevLoginEnabled } from "@/lib/env";

export const viewport: Viewport = skyBar;
export const metadata: Metadata = { title: "Sign in" };

const words = {
  open: {
    title: "Sign in",
    lead: "Use your Google account to keep your trips and pick up where you left off.",
  },
  // While production takes no new sign-ups (TB-ACC-03). No date, no promise.
  closed: {
    title: "TravleBuddy isn’t open yet",
    lead: "You can’t make an account right now. You can look through a sample trip, or read what TravleBuddy does on the front page.",
    sample: "See a sample trip",
    front: "Go to the front page",
    access: "Do you already have access?",
    refused: "That Google account has no access yet. Nothing was saved.",
  },
};

// The trip that "See a sample trip" opens.
const sample = homeTrips[0]!;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await auth();

  if (session?.user?.id) {
    redirect("/home");
  }

  const { error, callbackUrl } = await searchParams;
  const redirectTo = returnPath(callbackUrl);
  const open = areSignUpsOpen();
  const { title, lead } = open ? words.open : words.closed;
  // Turned away because it isn't open is an answer, not a failure.
  const refused = !open && error === "AccessDenied";
  // Open: a journey without a city yet. Closed: the sample trip, named as one.
  const { photo } = tripPhoto(
    open ? undefined : "Tokyo",
    "login",
    open ? [{ title: "Flight" }] : [],
  );

  return (
    <main className="keepsake-paper travel-paper min-h-dvh flex-1 text-[17px] leading-[1.55]">
      <div className="mx-auto max-w-[1240px] px-5 pb-8 md:px-10">
        <header className="pt-6 md:pt-7">
          <Wordmark href="/" />
        </header>
        <TripPhoto
          photo={photo}
          className="mt-4 h-[230px] min-[701px]:mt-[22px] min-[701px]:h-[600px]"
        >
          <div className="absolute top-[42px] right-5 rotate-3 min-[701px]:top-[120px] min-[701px]:right-[max(40px,calc(50vw-540px))]">
            <LuggageTag
              title={open ? "Where to?" : "Tokyo"}
              blank={open}
              size="large"
              className="[--string:260px]"
            >
              {!open && (
                <>
                  <p>{sample.dates}</p>
                  <p>A sample trip</p>
                </>
              )}
            </LuggageTag>
          </div>
        </TripPhoto>
        {/* On a wide window never so short that the credit runs up into the photograph. */}
        <div className="-mt-[46px] min-[701px]:-mt-[340px] min-[701px]:min-h-[366px]">
          <section
            className={`${headlineCard} px-5 pt-6 pb-5 min-[701px]:w-[min(660px,60%)] min-[701px]:px-12 min-[701px]:pt-[42px] min-[701px]:pb-[38px]`}
          >
            <h1 className="font-headline text-[38px] leading-[1.02] font-normal tracking-headline text-balance max-[341px]:text-[33px] min-[701px]:text-[46px] lg:text-[60px]">
              {title}
            </h1>
            <p className="mt-2.5 max-w-[31rem] text-base min-[701px]:mt-4 min-[701px]:text-[18px]">
              {lead}
            </p>
            {refused ? (
              <p role="status" className="mt-4 text-[15px] font-semibold">
                {words.closed.refused}
              </p>
            ) : (
              error && (
                <p role="alert" className="mt-4 text-[15px] text-stamp">
                  Sign-in did not finish. Try again.
                </p>
              )
            )}
            {open ? (
              <div className="mt-5 min-[701px]:mt-[26px]">
                <SignInButton redirectTo={redirectTo} />
              </div>
            ) : (
              <>
                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-1.5 min-[701px]:mt-[26px]">
                  <Link
                    href="/prototype"
                    prefetch={false}
                    className={buttonLarge}
                  >
                    {words.closed.sample}
                  </Link>
                  <Link href="/" className={quietLarge}>
                    {words.closed.front}
                  </Link>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-x-3 border-t border-ink/15 pt-2 text-[15px] text-muted min-[701px]:mt-[22px] min-[701px]:pt-3">
                  <p>{words.closed.access}</p>
                  <SignInButton
                    redirectTo={redirectTo}
                    className={quietLarge}
                  />
                </div>
              </>
            )}
            {isDevLoginEnabled() && (
              <div className="mt-5 border-t border-ink/15 pt-3">
                <DevSignInButton redirectTo={redirectTo} />
                <p className="text-[13px] text-muted">
                  Development only. Signs in a fixed local user without Google.
                </p>
              </div>
            )}
          </section>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 text-xs text-muted min-[701px]:mt-[26px]">
          <p>
            Photo: <PhotoCredit photo={photo.photo} />, via Wikimedia Commons
          </p>
          <Link href="/questions" className={quiet}>
            Questions and answers
          </Link>
        </div>
      </div>
    </main>
  );
}
