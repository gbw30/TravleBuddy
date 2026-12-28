/* eslint-disable @next/next/no-img-element -- static sample photos */
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";

import { PhotoCredit } from "@/components/keepsake/photo-credit";
import { button, buttonLarge, navLink } from "@/components/keepsake/styles";
import { Wordmark } from "@/components/keepsake/wordmark";
import {
  MemoryDemo,
  PlacesDemo,
  QuestionDemo,
} from "@/components/landing/demos";
import { Plane, TakeOff } from "@/components/landing/plane";
import { Story } from "@/components/landing/story";
import styles from "@/components/landing/story.module.css";
import { Words } from "@/components/landing/words";
import { sampleTrip } from "@/features/prototype/sample-trip";
import { auth } from "@/lib/auth";

const photo = (name: string) => `/prototype/photos/${name}.jpg`;

/** The order of an element among its like, for movements that go one by one. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

const bookings = [
  ["14:05", "Flight NH\u00a0212 lands at Haneda", "Mon 10 May", "Transport"],
  ["15:00", "teamLab Planets ticket", "Tue 11 May", "Reservation"],
  ["15:00", "Tea ceremony", "Tue 11 May", "Reservation"],
];

const report = [
  [
    "What I built",
    "4 days in Tokyo, planned around 4 things already decided. I chose 6 places: 4 to see and 2 to eat at.",
  ],
  [
    "What I assumed",
    "Getting around: I will walk short hops and use public transport for the rest.",
  ],
  [
    "What I could not fit",
    "Nezu Museum is on your shelf. You saved it for later.",
  ],
  [
    "Where I was unsure",
    "I do not know the opening hours of Yanaka Cemetery avenue. Check before you go.",
  ],
];

// Only what docs/requirements.md plans: TB-LTR-07, -03 and -08, TB-CRD-04, and
// real places. The last one also says what a traveller gets today.
const comingSoon = [
  "Plan a trip together with the people you travel with.",
  "Start from a ready-made trip, or from one another traveller has shared.",
  "Photos, prices and ratings on the place cards.",
  "A phone app.",
  "Real places in more cities. Today there are a few cities, such as Tokyo, Lisbon and Rome, with sample places.",
];

// Every photo on this page.
const credits = [
  ["Tram line 28 in Alfama, Lisbon", "alfama-tram"],
  ["Senso-ji Temple, Tokyo", "senso-ji"],
  ["Tokyo National Museum", "national-museum"],
  ["Nezu Shrine, Tokyo", "nezu-shrine"],
  ["Fushimi Inari Taisha, Kyoto", "fushimi-inari"],
  ["Meiji Jingu, Tokyo", "meiji-jingu"],
] as const;

/**
 * One scene of the story, styled by its id. It stays put while it plays, unless
 * it is `passing`. `sky` is where the day's sky starts and ends meanwhile (0
 * paper, 1 haze, 2 warm light, 3 dusk, 4 night), and `rest` how far it has to
 * play for its controls to be usable.
 */
function Scene({
  id,
  kind = "pinned",
  sky,
  rest,
  children,
}: {
  id: string;
  kind?: "opening" | "pinned" | "passing";
  sky: string;
  rest?: number;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-scene={kind}
      data-sky={sky}
      data-rest={rest}
      className={`${styles.scene} ${kind === "passing" ? styles.passing : styles.pinned} ${styles[id]}`}
    >
      <div className={styles.stage}>{children}</div>
    </section>
  );
}

function Headline({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <h2 id={`${id}-heading`} className={styles.headline}>
        <Words text={title} />
      </h2>
      {children && <p className={styles.lead}>{children}</p>}
    </div>
  );
}

function Ticket({
  booking: [time, title, day, kind],
  className = "",
  children,
}: {
  booking: string[];
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`${styles.ticket} ${className}`}>
      <span className={styles.time}>{time}</span>
      <span>
        <b className={styles.what}>{title}</b>
        <small className={styles.note}>
          {day}
          <span className={styles.kind}> · {kind}</span>
        </small>
      </span>
      {children}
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
      <header data-part="header" className={styles.header}>
        <Wordmark href="/" />
        <nav aria-label="Main" className={styles.nav}>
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
        <Scene id="opening" kind="opening" sky="0 0.5" rest={0}>
          <TakeOff />
          <div className={styles.hero}>
            <div className={styles.greeting} data-scrub>
              <h1 id="opening-heading" className={styles.title}>
                <Words text="Trips planned the way *you* travel." />
              </h1>
              <p className={styles.lead}>
                TravleBuddy asks a few questions, suggests up to three places
                for each part of the day, and builds your days around what you
                have already booked.
              </p>
              <Actions />
            </div>
            <div className={styles.picture}>
              <figure data-tilt>
                <div className={styles.frame} data-scrub>
                  <img
                    src={photo("alfama-tram")}
                    alt="A tram line curving uphill between tiled houses in Alfama, Lisbon"
                    width={960}
                    height={640}
                    fetchPriority="high"
                  />
                </div>
                <figcaption className={styles.credit}>
                  Alfama, Lisbon. Photo: Sonse, CC BY 2.0, via Wikimedia Commons
                </figcaption>
              </figure>
              <p className={styles.postmark}>
                LISBOA
                <br />
                2027
              </p>
              <Ticket
                booking={[
                  "08:25",
                  "Flight to Lisbon",
                  "Sat 10 July",
                  "already booked",
                ]}
                className={styles.heroTicket}
              >
                <span className={styles.mark}>BOOKED</span>
                <span className={styles.pad} data-part="pad">
                  <Plane className={styles.parked} />
                </span>
              </Ticket>
            </div>
          </div>
          <p aria-hidden className={styles.cue}>
            Scroll
          </p>
        </Scene>

        <Scene id="asks" sky="0.5 1" rest={0.56}>
          <Headline id="asks" title="It asks first, *one* question at a time.">
            Tap an answer or type your own. You can skip any question.
          </Headline>
          <div data-part="zone" className={styles.zone}>
            <QuestionDemo />
          </div>
          <i aria-hidden data-scrub className={styles.cloudBank} />
          <i
            aria-hidden
            data-scrub
            className={`${styles.cloudBank} ${styles.rightBank}`}
          />
        </Scene>

        <Scene id="places" sky="1 1.4" rest={0.48}>
          <Headline
            id="places"
            title="Up to three places, each with its *reason.*"
          >
            Here are three for a morning in Tokyo. Turn a card over to read why
            it was suggested.
          </Headline>
          <div data-part="zone" className={styles.zone}>
            <PlacesDemo
              places={["senso-ji", "national-museum", "nezu-shrine"].map(
                (id) => sampleTrip.places[id],
              )}
            />
          </div>
        </Scene>

        <Scene id="booked" sky="1.4 2">
          <Headline id="booked" title="It plans around what you have *booked.*">
            Add your flights, your stay and your tickets. If two of them clash,
            it tells you and keeps both for you to sort out.
          </Headline>
          <div data-part="zone" className={styles.zone}>
            <div className={`${styles.rig} ${styles.bookedRig}`}>
              <ul aria-label="Sample bookings" className={styles.tickets}>
                {bookings.map((booking, i) => (
                  <li key={booking[1]} data-scrub style={nth(i)}>
                    <Ticket booking={booking}>
                      <span
                        className={styles.mark}
                        data-on={[0.44, 0.55, 0.65][i]}
                      >
                        BOOKED
                      </span>
                    </Ticket>
                  </li>
                ))}
                <li aria-hidden data-scrub className={styles.brace} />
              </ul>
              <p data-scrub className={`${styles.card} ${styles.clash}`}>
                <i aria-hidden>!</i>
                The tea ceremony overlaps with your teamLab Planets ticket. I
                have kept them both; change whichever is wrong.
              </p>
            </div>
          </div>
        </Scene>

        <Scene id="days" sky="2 2">
          <Headline id="days" title="Days you can *follow.*">
            Breakfast, the way from your stay and the places you picked sit in
            time order. What you have not chosen stays open.
          </Headline>
          <div data-part="zone" className={styles.zone}>
            <div className={`${styles.rig} ${styles.dayRig}`} data-scrub>
              <div aria-hidden className={styles.arc}>
                <i className={styles.path} />
                <i className={styles.arm}>
                  <i data-qa="landing-sun" className={styles.sun} />
                </i>
              </div>
              <ol aria-label="Sample day" className={styles.track}>
                <li className={styles.dayStamp} data-on="0.16">
                  TOKYO
                  <br />
                  DAY 2
                </li>
                <li className={`${styles.card} ${styles.stop}`} data-on="0.2">
                  <span className={styles.time}>08:30</span>
                  <b className={styles.what}>Breakfast where you stay</b>
                </li>
                <li className={styles.walk} data-on="0.42">
                  about 8 min by public transport from Hotel Graphy Nezu
                </li>
                <li className={`${styles.card} ${styles.stop}`} data-on="0.5">
                  <span className={styles.time}>10:00</span>
                  <b className={styles.what}>Nezu Shrine</b>
                  <img
                    src={photo("nezu-shrine")}
                    alt=""
                    width={960}
                    height={569}
                    loading="lazy"
                    className={styles.stopPhoto}
                  />
                </li>
                <li
                  className={`${styles.card} ${styles.stop} ${styles.unchosen}`}
                  data-on="0.64"
                >
                  <span className={styles.time}>12:30</span>
                  <b className={styles.what}>Lunch: open</b>
                </li>
                <li
                  className={`${styles.card} ${styles.stop} ${styles.ticketed}`}
                  data-on="0.78"
                >
                  <span className={styles.time}>15:00</span>
                  <b className={styles.what}>teamLab Planets ticket</b>
                  <span className={styles.mark} data-on="0.84">
                    BOOKED
                  </span>
                </li>
              </ol>
            </div>
          </div>
        </Scene>

        <Scene id="photo" sky="2 3 0.49 0.66">
          <div className={styles.bleed} data-scrub>
            <img
              src={photo("fushimi-inari")}
              srcSet={`${photo("fushimi-inari")} 960w, ${photo("fushimi-inari-1920")} 1920w`}
              // An upright window crops it: it is drawn wider than the window.
              sizes="(max-aspect-ratio: 3/2) 150vh, 100vw"
              alt="A path under rows of orange torii gates at Fushimi Inari, Kyoto"
              width={960}
              height={640}
              loading="lazy"
            />
            <i aria-hidden className={styles.scrim} />
            <p aria-hidden className={styles.coordinates}>
              34.97° N · 135.77° E
            </p>
          </div>
          <h2 id="photo-heading" className={styles.caption}>
            <Words text="Slow mornings or full days, the plan follows how *you* like to go." />
          </h2>
        </Scene>

        <Scene id="memory" sky="3 3.2" rest={0.9}>
          <Headline id="memory" title="It remembers, and shows where *from.*">
            It learns a habit only when two finished trips show it. You can
            remove anything it remembers.
          </Headline>
          <div data-part="zone" className={styles.zone}>
            <MemoryDemo />
          </div>
        </Scene>

        <Scene id="quick" kind="passing" sky="3.2 3.8">
          <div className={styles.pair}>
            <div>
              <h2 id="quick-heading" className={styles.headline}>
                <Words text="In a hurry? It can build the *whole* trip." />
              </h2>
              <p className={styles.lead}>
                Choose “Build it for me” and fill in one short brief. It then
                reports what it built and what it assumed.
              </p>
            </div>
            <div className={`${styles.card} ${styles.report}`}>
              <h3>Your trip is built</h3>
              <dl>
                {report.map(([heading, line], i) => (
                  <div key={heading} data-scrub style={nth(i)}>
                    <dt className={styles.label}>{heading}</dt>
                    <dd>{line}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Scene>

        <Scene id="soon" kind="passing" sky="3.8 3.9">
          <div className={styles.pair}>
            <h2 id="soon-heading" className={styles.headline}>
              <Words text="Features coming *soon.*" />
            </h2>
            <ul className={styles.limits}>
              {comingSoon.map((line, i) => (
                <li key={line} data-scrub style={nth(i)}>
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </Scene>

        <Scene id="start" kind="passing" sky="3.9 4">
          <div className={styles.arrival}>
            <div className={styles.keep} data-scrub>
              <div data-tilt className={`${styles.card} ${styles.memento}`}>
                <img
                  src={photo("meiji-jingu")}
                  alt="A tall wooden torii gate among trees at Meiji Jingu, Tokyo"
                  width={960}
                  height={720}
                  loading="lazy"
                />
                <p className={styles.what}>Tokyo</p>
                <p className={styles.note}>
                  Mon 10 to Thu 13 May 2027 · 3&nbsp;nights · 2&nbsp;adults
                </p>
                <p className={styles.postmark}>
                  TOKYO
                  <br />
                  2027
                </p>
              </div>
            </div>
            <div>
              <h2 id="start-heading" className={styles.headline}>
                <Words text="Start with the city you have in *mind.*" />
              </h2>
              <Actions accent />
            </div>
            <div
              aria-hidden
              data-part="runway"
              data-on="0.5"
              className={styles.runway}
            >
              <i data-part="stop" className={styles.stopMark} />
              {Array.from({ length: 24 }, (_, i) => (
                <i key={i} className={styles.light} style={nth(i >> 1)} />
              ))}
            </div>
          </div>
        </Scene>
      </main>

      <footer className={styles.footer}>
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
