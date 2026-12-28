import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DevSignInButton, SignInButton } from "@/components/auth/auth-buttons";
import { returnPath } from "@/components/auth/return-path";
import { coverFor } from "@/components/keepsake/city-cover";
import { PhotoCredit } from "@/components/keepsake/photo-credit";
import { pageTitle } from "@/components/keepsake/styles";
import { Wordmark } from "@/components/keepsake/wordmark";
import { auth } from "@/lib/auth";
import { isDevLoginEnabled } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

const print = coverFor("kyoto", "login")!;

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

  return (
    <main className="keepsake-paper flex min-h-dvh flex-1 flex-col text-[17px] leading-[1.55]">
      <header className="mx-auto w-full max-w-[1240px] px-5 pt-6 md:px-10 md:pt-7">
        <Wordmark href="/" />
      </header>
      <div className="mx-auto grid w-full max-w-[1240px] flex-1 content-center items-center gap-12 px-5 py-12 md:grid-cols-[1fr_400px] md:px-10 md:py-16">
        <section>
          <h1 className={pageTitle}>Sign in</h1>
          <p className="mt-5 max-w-[32rem] text-[17px] text-ink/80 md:text-[19px]">
            Use your Google account to keep your trips and pick up where you
            left off.
          </p>
          {error && (
            <p role="alert" className="mt-5 text-[15px] text-stamp">
              Sign-in did not finish. Try again.
            </p>
          )}
          <div className="mt-8">
            <SignInButton redirectTo={redirectTo} />
          </div>
          {isDevLoginEnabled() && (
            <div className="mt-8 max-w-[32rem] border-t border-row-edge pt-5">
              <DevSignInButton redirectTo={redirectTo} />
              <p className="mt-2 text-[13px] text-muted">
                Development only. Signs in a fixed local user without Google.
              </p>
            </div>
          )}
        </section>
        <figure className="w-full max-w-[400px] -rotate-2 justify-self-center rounded-photo bg-card p-2.5 shadow-print">
          {/* eslint-disable-next-line @next/next/no-img-element -- static sample photos */}
          <img
            src={print.src}
            alt={print.alt}
            className="block h-[200px] w-full rounded-photo object-cover outline outline-1 -outline-offset-1 outline-black/10 md:h-[480px]"
          />
          <figcaption className="mt-2 text-[11px] text-muted">
            Photo: <PhotoCredit photo={print.photo} />, via Wikimedia Commons
          </figcaption>
        </figure>
      </div>
    </main>
  );
}
