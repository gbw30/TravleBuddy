/* eslint-disable @next/next/no-img-element -- static sample photos */
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";

import { PhotoCredit } from "@/components/keepsake/photo-credit";
import { smallerFiles } from "@/components/keepsake/photo-sizes";
import { button, buttonLarge, navLink } from "@/components/keepsake/styles";
import { Wordmark } from "@/components/keepsake/wordmark";
import {
  MemoryDemo,
  PlacesDemo,
  QuestionDemo,
} from "@/components/landing/demos";
import { Glyph, type GlyphName } from "@/components/landing/glyph";
import { Plane } from "@/components/landing/plane";
import { Story } from "@/components/landing/story";
import { skyOf } from "@/components/landing/story-sky";
import styles from "@/components/landing/story.module.css";
import { sampleTrip } from "@/features/prototype/sample-trip";
import { auth } from "@/lib/auth";

const photo = (name: string) => `/prototype/photos/${name}.jpg`;

/** The order of an element among its like, for movements that go one by one. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

const bookings = [
  ["14:05", "Flight NH\u00a0212 lands at Haneda", "Monday 10 May", 0.3],
  ["15:00", "teamLab Planets ticket", "Tuesday 11 May", 0.36],
  ["15:00", "Tea ceremony", "Tuesday 11 May", 0.6],
] as const;

type Stop = {
  time: string;
  name: string;
  picture?: GlyphName;
  /** How to get to the next stop. */
  onward?: [GlyphName, string];
};
const day: Stop[] = [
  {
    time: "08:30",
    name: "Breakfast where you stay",
    picture: "coffee",
    onward: ["train", "8 min ride"],
  },
  { time: "10:00", name: "Nezu Shrine", onward: ["people", "9 min on foot"] },
  {
    time: "12:30",
    name: "Lunch, still open",
    picture: "cutlery",
    onward: ["train", "35 min by train"],
  },
  {
    time: "15:00",
    name: "teamLab Planets",
    picture: "star",
    onward: ["train", "25 min by train"],
  },
  { time: "19:00", name: "Dinner at Itosho", picture: "leaf" },
];

// Only what docs/requirements.md plans: TB-LTR-07, -03 and -08, TB-CRD-04, and
// real places. The line under them says what a traveller gets today.
const comingSoon = [
  "Plan a trip together with the people you travel with",
  "Start from a ready-made trip, or a shared one",
  "Photos, prices and ratings on place cards",
  "A phone app",
  "Real places in more cities",
];

// Every photo on this page.
const credits = [
  ["Tram line 28 in Alfama, Lisbon", "alfama-tram"],
  ["The Tiber at dusk, Rome", "rome-tiber"],
  ["Tokyo Tower at night", "tokyo-tower"],
  ["Senso-ji Temple, Tokyo", "senso-ji"],
  ["Tokyo National Museum", "national-museum"],
  ["Nezu Shrine, Tokyo", "nezu-shrine"],
  ["Fushimi Inari Taisha, Kyoto", "fushimi-inari"],
  ["Meiji Jingu, Tokyo", "meiji-jingu"],
] as const;

/**
 * One scene of the story, styled by its id. It stays put while it plays. `rest`
 * is how far it has to play for its controls to be usable, and `backdrop` fills
 * the window behind what the scene says.
 */
function Scene({
  id,
  rest,
  backdrop,
  children,
}: {
  id: string;
  rest?: number;
  backdrop?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-scene={id === "opening" ? "opening" : "pinned"}
      data-name={id}
      data-rest={rest}
      className={`${styles.scene} ${styles[id]}`}
      style={skyOf(id) as CSSProperties}
    >
      <div className={styles.stage}>
        {backdrop}
        <div data-fit className={styles.fit}>
          {children}
        </div>
      </div>
    </section>
  );
}

function Headline({
  id,
  title,
  children,
}: {
  id: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`${styles.head} ${styles.rise}`} data-scrub>
      <h2 id={`${id}-heading`} className={styles.headline}>
        {title}
      </h2>
      {children && <p className={styles.lead}>{children}</p>}
    </div>
  );
}

function Ticket({
  booking: [time, title, day],
  className = "",
  children,
}: {
  booking: readonly [string, string, string, ...unknown[]];
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`${styles.ticket} ${className}`}>
      <div>
        <span className={styles.time}>{time}</span>
        <span className={styles.what}>
          <b>{title}</b>
          {day}
        </span>
        {children}
      </div>
    </div>
  );
}

function Actions({ accent = false }: { accent?: boolean }) {
  return (
    <div className={styles.actions}>
      <Link
        href="/login"
        className={`${buttonLarge} ${accent ? styles.primary : ""}`}
      >
        Sign in
      </Link>
      {/* Prefetched, the sample trip would bring its photos along. */}
      <Link
        href="/prototype"
        prefetch={false}
        className={`${buttonLarge} ${styles.ghost}`}
      >
        See a sample trip
      </Link>
    </div>
  );
}

export default async function Landing() {
  const session = await auth();
  if (session?.user?.id) redirect("/home");

  return (
    <Story>
      <header
        data-part="header"
        className={styles.header}
        style={skyOf("opening") as CSSProperties}
      >
        <Wordmark href="/" />
        <nav aria-label="Main" className={styles.nav}>
          {/* On a phone there is no room beside the others: it is in the footer, and on the sign-in page. */}
          <Link
            href="/questions"
            className={`${navLink} ${styles.navLink} max-md:hidden`}
          >
            Questions
          </Link>
          <Link
            href="/prototype"
            prefetch={false}
            className={`${navLink} ${styles.navLink}`}
          >
            A sample trip
          </Link>
          <Link href="/login" className={`${button} ${styles.pill}`}>
            Sign in
          </Link>
        </nav>
      </header>

      <main>
        <Scene id="opening" rest={0}>
          <div className={styles.greeting} data-scrub>
            <h1 id="opening-heading" className={styles.title}>
              Trips planned the way <em>you</em> travel.
            </h1>
            <p className={styles.lead}>
              TravleBuddy asks a few questions, suggests up to three places for
              each part of the day, and builds your days around what you have
              already booked.
            </p>
            <Actions />
          </div>
          <div className={styles.pile}>
            {(
              [
                [
                  "rome-tiber",
                  "The Tiber and Sant'Angelo bridge in Rome at dusk",
                ],
                ["tokyo-tower", "Tokyo Tower lit up over the city at night"],
                [
                  "alfama-tram",
                  "A tram line curving uphill between tiled houses in Alfama, Lisbon",
                ],
              ] as const
            ).map(([name, alt], i) => (
              <div
                key={name}
                data-scrub
                className={`${styles.paper} ${styles.print}`}
                style={nth(i)}
              >
                <img
                  src={photo(name)}
                  alt={alt}
                  width={960}
                  height={640}
                  fetchPriority={name === "alfama-tram" ? "high" : undefined}
                />
              </div>
            ))}
            <p className={`${styles.round} ${styles.postmark}`} data-scrub>
              Lisbon
              <br />
              2027
            </p>
            <div className={styles.heroTicket} data-scrub>
              <Ticket
                booking={["08:25", "Flight to Lisbon", "Saturday 10 July"]}
              >
                <span className={styles.stamp}>Booked</span>
                <span className={styles.stand} data-part="pad">
                  <Plane className={styles.parked} />
                </span>
              </Ticket>
            </div>
          </div>
        </Scene>

        <Scene id="asks" rest={0.76}>
          <Headline id="asks" title="It asks first, one question at a time." />
          <QuestionDemo />
        </Scene>

        <Scene id="places" rest={0.6}>
          <Headline
            id="places"
            title="Up to three places, each with its reason."
          />
          <PlacesDemo
            places={["senso-ji", "national-museum", "nezu-shrine"].map(
              (id) => sampleTrip.places[id],
            )}
          />
        </Scene>

        <Scene id="booked">
          <Headline id="booked" title="It plans around what you have booked.">
            Add your flights, your stay and your tickets, and the days are built
            around them.
          </Headline>
          <ul aria-label="Sample bookings" className={styles.tickets}>
            {bookings.map((booking, i) => (
              <li key={booking[1]} data-scrub style={nth(i)}>
                <Ticket booking={booking}>
                  <span className={styles.stamp} data-on={booking[3]}>
                    Booked
                  </span>
                </Ticket>
              </li>
            ))}
          </ul>
          <p data-scrub className={`${styles.clash} ${styles.rise}`}>
            The tea ceremony overlaps with your teamLab ticket. I have kept them
            both; change whichever is wrong.
          </p>
        </Scene>

        <Scene id="days">
          <Headline id="days" title="Days you can follow." />
          <div className={styles.strip}>
            <ol aria-label="Sample day" data-scrub className={styles.track}>
              {day.flatMap(({ time, name, picture, onward }, i) => [
                <li key={time} data-sway className={styles.stop} style={nth(i)}>
                  <div className={styles.paper}>
                    {picture ? (
                      <span className={`${styles.picture} ${styles[picture]}`}>
                        <Glyph name={picture} />
                      </span>
                    ) : (
                      <img
                        src={photo("nezu-shrine")}
                        srcSet={smallerFiles(photo("nezu-shrine"))}
                        // The story is laid out by the window's shape.
                        sizes="(orientation: portrait) 78vw, 31vw"
                        alt=""
                        width={960}
                        height={569}
                        loading="lazy"
                        className={styles.picture}
                      />
                    )}
                    <span className={styles.time}>{time}</span>
                    <b className={styles.name}>{name}</b>
                    {picture === "star" && (
                      <span className={styles.stamp} data-on="0.62">
                        Booked
                      </span>
                    )}
                  </div>
                </li>,
                onward && (
                  <li
                    key={`${time} onward`}
                    className={styles.onward}
                    style={nth(i)}
                  >
                    <Glyph name={onward[0]} />
                    {onward[1]}
                  </li>
                ),
              ])}
              <li aria-hidden className={styles.string}>
                <svg viewBox="0 0 2060 80" preserveAspectRatio="none">
                  <path d="M0 6 Q90 32 180 26 Q370 60 560 34 Q750 60 940 32 Q1130 60 1320 34 Q1510 60 1700 26 Q1900 40 2060 4" />
                </svg>
              </li>
            </ol>
          </div>
        </Scene>

        <Scene
          id="photo"
          backdrop={
            <div className={styles.shot} data-scrub>
              <img
                data-scrub
                src={photo("fushimi-inari")}
                srcSet={`${photo("fushimi-inari")} 960w, ${photo("fushimi-inari-1920")} 1920w`}
                // An upright window crops it: it is drawn wider than the window.
                sizes="(max-aspect-ratio: 3/2) 168vh, 112vw"
                alt="A path under rows of orange torii gates at Fushimi Inari, Kyoto"
                width={960}
                height={640}
                loading="lazy"
              />
            </div>
          }
        >
          <div
            className={`${styles.paper} ${styles.caption} ${styles.rise}`}
            data-scrub
          >
            <h2 id="photo-heading" className={styles.headline}>
              Slow mornings or full days, the plan follows how <em>you</em> like
              to go.
            </h2>
          </div>
        </Scene>

        <Scene id="memory" rest={0.6}>
          <Headline id="memory" title="It remembers, and shows where from.">
            It learns a habit only when two finished trips show it. You can
            remove anything it remembers.
          </Headline>
          <MemoryDemo />
        </Scene>

        <Scene id="quick">
          <Headline id="quick" title="In a hurry? It can build the whole trip.">
            Fill in one short brief. It then reports what it built and what it
            assumed.
          </Headline>
          <p
            className={`${styles.paper} ${styles.brief} ${styles.rise}`}
            data-scrub
          >
            <span className="sr-only">
              4 days in Tokyo, slow mornings, one temple dinner
            </span>
            <span aria-hidden data-part="typed">
              4 days in Tokyo, slow mornings, one temple dinner
            </span>
          </p>
          <div className={`${styles.letter} ${styles.rise}`} data-scrub>
            <div className={styles.panel}>
              <h3>What I built</h3>
              <p>
                4 days in Tokyo, planned around 4 things already decided. I
                chose 6 places: 4 to see and 2 to eat at.
              </p>
            </div>
            <div className={styles.panel} data-scrub>
              <h3>What I assumed</h3>
              <p>
                I will walk short hops and use public transport for the rest.
              </p>
              <h3>What I could not fit</h3>
              <p>Nezu Museum is on your shelf. You saved it for later.</p>
            </div>
            <div className={styles.panel} data-scrub>
              <h3>Where I was unsure</h3>
              <p>
                I do not know the opening hours of Yanaka Cemetery avenue. Check
                before you go.
              </p>
            </div>
          </div>
        </Scene>

        <Scene id="soon">
          <Headline id="soon" title="Features coming soon" />
          <div className={styles.passport} data-scrub>
            <ul>
              {comingSoon.map((line, i) => (
                <li key={line} data-on={0.34 + i * 0.1}>
                  {line}
                </li>
              ))}
            </ul>
            <p>
              Today there are a few cities, such as Tokyo, Lisbon and Rome, with
              sample places.
            </p>
          </div>
        </Scene>

        <Scene
          id="start"
          backdrop={
            <div aria-hidden data-part="runway" className={styles.runway}>
              {Array.from({ length: 22 }, (_, i) => (
                <i key={i} data-scrub style={nth(i >> 1)} />
              ))}
            </div>
          }
        >
          <div
            data-scrub
            className={`${styles.paper} ${styles.memento} ${styles.rise}`}
          >
            <img
              src={photo("meiji-jingu")}
              srcSet={smallerFiles(photo("meiji-jingu"))}
              sizes="(max-width: 700px) 40vw, (orientation: portrait) 50vw, 29vw"
              alt="A tall wooden torii gate among trees at Meiji Jingu, Tokyo"
              width={960}
              height={720}
              loading="lazy"
            />
            <p className={styles.name}>Tokyo</p>
            <p className={styles.meta}>10 to 13 May 2027</p>
            <p className={styles.round} data-on="0.42">
              Tokyo
              <br />
              2027
            </p>
          </div>
          <div className={styles.rise} data-scrub>
            <h2 id="start-heading" className={styles.headline}>
              Start with the city you have in mind.
            </h2>
            <Actions accent />
          </div>
        </Scene>
      </main>

      <footer className={styles.footer}>
        <p className="mb-4 text-[15px]">
          <Link
            href="/questions"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Questions and answers
          </Link>
        </p>
        <p>Photographs, via Wikimedia Commons, resized and cropped:</p>
        <ul>
          {credits.map(([subject, photo]) => (
            <li key={photo}>
              {subject}: <PhotoCredit photo={photo} />
            </li>
          ))}
        </ul>
      </footer>
    </Story>
  );
}
