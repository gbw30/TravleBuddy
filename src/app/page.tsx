/* eslint-disable @next/next/no-img-element -- static sample photos */
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";

import { DayStamp } from "@/components/keepsake/day-stamp";
import { ItineraryRow } from "@/components/keepsake/itinerary-row";
import { Postmark } from "@/components/keepsake/place-art";
import { Postcard } from "@/components/keepsake/postcard";
import {
  button,
  buttonLarge,
  pageTitle,
  quietLarge,
  sectionTitle,
} from "@/components/keepsake/styles";
import { TicketStub } from "@/components/keepsake/ticket-stub";
import { Wordmark } from "@/components/keepsake/wordmark";
import {
  MemoryDemo,
  QuestionDemo,
  ReportDemo,
} from "@/components/landing/demos";
import { sampleTrip } from "@/features/prototype/sample-trip";
import { auth } from "@/lib/auth";

const rise = (i: number) => ({ "--i": i }) as CSSProperties;

const wrap = "mx-auto w-full max-w-[1240px] px-5 md:px-10";
const lead = "mt-4 max-w-[32rem] text-[17px] text-ink/80 md:text-[19px]";
const print = "rounded-photo bg-card p-3 shadow-print";
const photo =
  "block w-full rounded-photo object-cover outline outline-1 -outline-offset-1 outline-black/10";

// Every photo on this page, as listed in public/prototype/photos/CREDITS.md.
const credits = [
  ["Tram line 28 in Alfama, Lisbon", "Sonse, CC BY 2.0"],
  ["Senso-ji Temple, Tokyo", "Guilhem Vellut, CC BY 2.0"],
  ["Tokyo National Museum", "Wiiii, CC BY-SA 3.0"],
  ["Nezu Shrine, Tokyo", "BWard 1997, CC BY 4.0"],
  ["Fushimi Inari Taisha, Kyoto", "Basile Morin, CC BY-SA 4.0"],
];

const notYet = [
  "It does not book anything. You book, and it plans around it.",
  "It has no map.",
  "It cannot export a trip.",
  "The places are samples for now.",
];

function Actions({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-7 gap-y-3 ${className}`}>
      <Link href="/login" className={buttonLarge}>
        Sign in
      </Link>
      <Link href="/prototype" className={quietLarge}>
        See a sample trip
      </Link>
    </div>
  );
}

function Heading({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <h2 id={id} className={sectionTitle}>
        {title}
      </h2>
      <p className={lead}>{children}</p>
    </>
  );
}

export default async function Landing() {
  const session = await auth();
  if (session?.user?.id) redirect("/home");

  return (
    <div className="keepsake-paper flex min-h-dvh flex-1 flex-col text-[17px] leading-[1.55]">
      <header
        className={`${wrap} flex flex-wrap items-center justify-between gap-x-3 gap-y-3 pt-6 md:pt-7`}
      >
        <Wordmark href="/" />
        <nav aria-label="Main" className="flex items-center gap-4 sm:gap-7">
          <Link href="/prototype" className={quietLarge}>
            A sample trip
          </Link>
          <Link href="/login" className={button}>
            Sign in
          </Link>
        </nav>
      </header>

      <main>
        <section
          aria-labelledby="opening-heading"
          className={`${wrap} grid items-center gap-12 pt-12 pb-16 md:grid-cols-2 md:gap-14 md:pb-24`}
        >
          <div>
            <h1
              id="opening-heading"
              className={`rise ${pageTitle} lg:text-[76px]`}
              style={rise(0)}
            >
              Trips planned the <br className="max-[360px]:hidden" />
              way <em>you</em> travel.
            </h1>
            <p className={`rise ${lead}`} style={rise(1)}>
              TravleBuddy asks a few questions, suggests up to three places for
              each part of the day, and builds your days around what you have
              already booked.
            </p>
            <div className="rise mt-8" style={rise(2)}>
              <Actions />
            </div>
          </div>
          <figure className="rise mx-auto w-full max-w-[520px]" style={rise(3)}>
            <div className={`${print} ml-3 rotate-2 md:ml-10`}>
              <img
                src="/prototype/photos/alfama-tram.jpg"
                alt="A tram line curving uphill between tiled houses in Alfama, Lisbon"
                width={960}
                height={640}
                className={`${photo} aspect-[3/2] h-auto`}
              />
            </div>
            <div className="relative -mt-6 flex items-end justify-between">
              <div className="w-[min(360px,90%)] -rotate-2">
                <TicketStub
                  time="08:25"
                  title="Flight to Lisbon"
                  note="Sat 10 July · already booked"
                />
              </div>
              <span aria-hidden className="absolute -top-24 right-0 sm:-top-9">
                <Postmark
                  label="Lisboa 2027"
                  className="block w-[92px] bg-stamp-paper/90"
                />
              </span>
            </div>
            <figcaption className="mt-6 text-right text-[11px] text-muted">
              Alfama, Lisbon. Photo: Sonse, CC BY 2.0, via Wikimedia Commons
            </figcaption>
          </figure>
        </section>

        <section aria-labelledby="asks-heading" className={wrap}>
          <div
            className="rise grid items-center gap-8 border-t border-row-edge py-16 md:grid-cols-2 md:gap-14"
            style={rise(4)}
          >
            <div>
              <Heading
                id="asks-heading"
                title="It asks first, one question at a time."
              >
                Tap an answer or type your own. You can skip any question.
              </Heading>
            </div>
            <QuestionDemo />
          </div>
        </section>

        <section
          aria-labelledby="places-heading"
          className={`${wrap} rise pt-8 pb-24`}
          style={rise(5)}
        >
          <Heading
            id="places-heading"
            title="Up to three places, each with its reason."
          >
            Here are three for a morning in Tokyo. Turn a card over to read why
            it was suggested.
          </Heading>
          <ul className="mt-10 grid gap-6 md:grid-cols-3 md:gap-8">
            {["senso-ji", "national-museum", "nezu-shrine"].map((id, index) => (
              <li
                key={id}
                className={
                  [
                    "md:-rotate-1",
                    "md:translate-y-8 md:rotate-1",
                    "md:-rotate-[0.5deg]",
                  ][index]
                }
              >
                <Postcard place={sampleTrip.places[id]} showPhoto />
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="booked-heading"
          className="rise keepsake-desk py-20 [--notch:var(--color-desk)]"
          style={rise(6)}
        >
          <div
            className={`${wrap} grid items-center gap-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-16`}
          >
            <div className="md:order-last">
              <Heading
                id="booked-heading"
                title="It plans around what you have booked."
              >
                Add your flights, your stay and your tickets. If two of them
                clash, it tells you and keeps both for you to sort out.
              </Heading>
            </div>
            <ul aria-label="Sample bookings" className="grid gap-4">
              <li className="-rotate-1">
                <TicketStub
                  time="14:05"
                  title="Flight NH 212 lands at Haneda"
                  note="Mon 10 May · Transport"
                />
              </li>
              <li className="rotate-[0.6deg]">
                <TicketStub
                  time="15:00"
                  title="teamLab Planets ticket"
                  note="Tue 11 May · Reservation"
                />
              </li>
              <li>
                <TicketStub
                  time="15:30"
                  title="Tea ceremony"
                  note="Tue 11 May · Reservation"
                />
                <p className="mt-2 text-[13px] font-medium text-stamp">
                  Overlaps with teamLab Planets ticket. I have kept them both;
                  change whichever is wrong.
                </p>
              </li>
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="days-heading"
          className={`${wrap} rise py-24 text-center [&>p]:mx-auto`}
          style={rise(7)}
        >
          <Heading id="days-heading" title="Days you can follow.">
            <span className="block">
              Breakfast, the way from your stay and the places you picked sit in
              time order. What you have not chosen stays open.
            </span>
          </Heading>
          <div className="mx-auto mt-10 max-w-[600px] rounded-sheet bg-card p-4 text-left shadow-sheet md:p-6">
            <p className="mb-4">
              <DayStamp city="Tokyo" day={2} />
            </p>
            <ol aria-label="Sample day" className="grid gap-2.5">
              <li>
                <ItineraryRow
                  time="08:30"
                  title="Breakfast where you stay"
                  variant="wander"
                />
              </li>
              <li>
                <p className="relative py-1 pl-[5.6rem] text-[13px] text-muted before:absolute before:inset-y-0 before:left-[2.45rem] before:border-l-[1.5px] before:border-dotted before:border-ink/25">
                  about 8 min on foot from Hotel Graphy Nezu
                </p>
                <ItineraryRow time="10:00" title="Nezu Shrine" variant="item" />
              </li>
              <li>
                <ItineraryRow time="12:30" title="Lunch" variant="open" />
              </li>
            </ol>
          </div>
        </section>

        <figure className="rise" style={rise(8)}>
          <img
            src="/prototype/photos/fushimi-inari.jpg"
            alt="A path under rows of orange torii gates at Fushimi Inari, Kyoto"
            width={960}
            height={640}
            className="block h-[320px] w-full object-cover md:h-[520px]"
          />
          <figcaption className={`${wrap} pt-8`}>
            <p className={`max-w-[22ch] ${sectionTitle}`}>
              Slow mornings or full days, the plan follows how you like to go.
            </p>
          </figcaption>
        </figure>

        <section
          aria-labelledby="memory-heading"
          className={`${wrap} rise grid items-center gap-10 py-24 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-20`}
          style={rise(9)}
        >
          <div className="lg:order-last">
            <Heading
              id="memory-heading"
              title="It remembers, and shows where from."
            >
              It learns a habit only after it shows up in two finished trips.
              You can remove anything it remembers.
            </Heading>
          </div>
          <div>
            <MemoryDemo />
          </div>
        </section>

        <section
          aria-labelledby="quick-heading"
          className={`${wrap} rise pb-24`}
          style={rise(10)}
        >
          <Heading
            id="quick-heading"
            title="In a hurry? It can build the whole trip."
          >
            Give it the essentials with Quick plan. It then reports what it
            built and what it assumed.
          </Heading>
          <div className="mt-10 md:ml-auto md:max-w-[860px]">
            <ReportDemo />
          </div>
        </section>

        <section
          aria-labelledby="not-yet-heading"
          className={`${wrap} rise border-t border-row-edge py-16`}
          style={rise(11)}
        >
          <h2 id="not-yet-heading" className={sectionTitle}>
            What it does not do yet.
          </h2>
          <ul className="mt-6 grid gap-x-14 md:grid-cols-2">
            {notYet.map((line) => (
              <li
                key={line}
                className="border-b border-row-edge py-4 text-[19px]"
              >
                {line}
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="start-heading"
          className="rise bg-tint px-5 py-24 text-center"
          style={rise(12)}
        >
          <h2 id="start-heading" className={sectionTitle}>
            Start with the city you have in mind.
          </h2>
          <Actions className="mt-8 justify-center" />
        </section>
      </main>

      <footer className={`${wrap} py-8 text-[13px] text-muted`}>
        <p>Photographs, via Wikimedia Commons:</p>
        <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          {credits.map(([subject, credit]) => (
            <li key={subject}>
              {subject}: {credit}
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
