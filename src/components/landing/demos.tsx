"use client";
/* eslint-disable @next/next/no-img-element -- static sample photos */

import { useId, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";

import { smallerFiles } from "@/components/keepsake/photo-sizes";
import { quiet } from "@/components/keepsake/styles";
import type { CardPlace } from "@/components/keepsake/types";

import { SplitFlap } from "./split-flap";
import styles from "./story.module.css";

/** The order of an element among its like, for movements that go one by one. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

// The landing page's working samples: fixed data, no requests. They start
// finished. While the scroll story plays it switches elements marked data-on,
// and a sample that has to answer listens for it with `cue`.
const cue = (onCue: (on: boolean) => void) => (el: HTMLElement | null) => {
  const listen = (event: Event) =>
    onCue((event as CustomEvent<boolean>).detail);
  el?.addEventListener("cue", listen);
  return () => el?.removeEventListener("cue", listen);
};

const asked = [
  ["Where would you like to go?", "Tokyo"],
  ["When does the trip start?", "Mon 10 May"],
  ["How many nights?", "3 nights"],
  ["Who is coming?", "2 adults"],
];
const facts = asked.map(([, fact]) => fact);
const answers = ["Relaxed", "Balanced", "Packed"];

/** A pad of questions that tear off as they are answered, and the board that keeps the trip so far. */
export function QuestionDemo() {
  const [answer, setAnswer] = useState<string | null>("Balanced");
  // Once the reader has answered, the story stops answering for them.
  const [answered, setAnswered] = useState(false);
  const [shown, setShown] = useState([true, true, true, true, true]);
  const rows = [...facts, answer ?? ""];

  return (
    <div className={styles.asking}>
      <div className={`${styles.pad} ${styles.rise}`} data-scrub>
        <div className={`${styles.paper} ${styles.sheet}`}>
          <p id="sample-question" className={styles.ask}>
            How packed should the days be?
          </p>
          <div
            role="group"
            aria-labelledby="sample-question"
            className={styles.chips}
            data-on="0.78"
            ref={cue((on) => {
              if (!answered) setAnswer(on ? "Balanced" : null);
            })}
          >
            {answers.map((name) => (
              <button
                key={name}
                type="button"
                className={styles.chip}
                aria-pressed={answer === name}
                onClick={() => {
                  setAnswered(true);
                  setAnswer(name);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        {asked.map(([question, fact], i) => (
          <div
            key={fact}
            aria-hidden
            data-scrub
            className={`${styles.paper} ${styles.sheet} ${styles.torn}`}
            style={nth(i)}
          >
            <b className={styles.ask}>{question}</b>
            <span className={styles.given}>{fact}</span>
          </div>
        ))}
      </div>
      <div
        role="img"
        aria-label={`The trip so far: ${facts.join(", ")}${answer ? `, ${answer.toLowerCase()} pace` : ""}`}
        className={`${styles.board} ${styles.rise}`}
        data-scrub
      >
        {rows.map((row, i) => (
          <div
            key={i}
            data-part={i === 4 ? "pace-row" : undefined}
            data-on={[0.3, 0.41, 0.52, 0.63, 0.8][i]}
            ref={cue((on) =>
              setShown((all) => all.map((was, at) => (at === i ? on : was))),
            )}
          >
            <SplitFlap
              text={shown[i] || (i === 4 && answered) ? row : ""}
              length={10}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A place's photo, at the size of its card wherever it is drawn, so it is loaded once. */
const photoOf = ({ photo }: CardPlace) =>
  photo
    ? {
        src: photo,
        srcSet: smallerFiles(photo),
        sizes: "(orientation: portrait) 38vw, 27vw",
      }
    : {};

/** Three suggestions for one morning. In the story the last one is picked. */
export function PlacesDemo({ places }: { places: CardPlace[] }) {
  const picked = places[places.length - 1];
  return (
    <>
      <ul className={styles.cards}>
        {places.map((place, i) => (
          <li key={place.id} className={styles.dealt} data-scrub style={nth(i)}>
            <PlaceCard place={place} turnsAt={0.36 + i * 0.05} />
            {place === picked && (
              <img
                {...photoOf(place)}
                alt=""
                aria-hidden
                loading="lazy"
                data-scrub
                data-fly-to="hole"
                className={styles.fly}
              />
            )}
          </li>
        ))}
      </ul>
      <div
        data-qa="landing-slot"
        data-scrub
        data-on="0.8"
        className={`${styles.paper} ${styles.slot} ${styles.rise}`}
      >
        <span>Tuesday 11 May</span>
        <span className={styles.time}>10:00</span>
        <span data-part="hole" className={styles.hole}>
          <img {...photoOf(picked)} alt="" loading="lazy" />
        </span>
        <span className={styles.name}>
          <span className={styles.choosing}>Choosing now</span>
          <span className={styles.chosen}>{picked.name}, 8 min ride</span>
        </span>
      </div>
    </>
  );
}

function PlaceCard({ place, turnsAt }: { place: CardPlace; turnsAt: number }) {
  // The cards start turned over, so a page that stands still gives the reasons.
  const [turned, setTurned] = useState(true);
  const [byReader, setByReader] = useState(false);
  const front = useId();
  const back = useId();

  return (
    <article
      data-qa="postcard"
      className={styles.postcard}
      data-on={turnsAt}
      ref={cue((on) => {
        setTurned(on);
        setByReader(false);
      })}
    >
      <button
        type="button"
        aria-pressed={turned}
        aria-label={`${place.name}. ${turned ? "Turn back" : "Turn over for why"}. Flip card`}
        aria-describedby={turned ? back : front}
        className={styles.flip}
        onClick={() => {
          setTurned(!turned);
          setByReader(true);
        }}
      >
        <span className={styles.flipper}>
          <span
            aria-hidden={turned}
            className={`${styles.paper} ${styles.front}`}
          >
            <img
              {...photoOf(place)}
              alt=""
              width={960}
              height={640}
              loading="lazy"
            />
            <span className={styles.name}>{place.name}</span>
            <span id={front} className={styles.meta}>
              {place.essentials}
            </span>
          </span>
          <span
            aria-hidden={!turned}
            className={`${styles.paper} ${styles.back}`}
          >
            <span className={styles.to}>
              {place.name}
              <span className={styles.meta}>{place.essentials}</span>
            </span>
            <span className={styles.postage}>
              <img {...photoOf(place)} alt="" loading="lazy" />
            </span>
            <span className={`${styles.round} ${styles.cancelled}`}>
              Tokyo
              <br />
              May 2027
            </span>
            <span id={back} className={styles.why}>
              {place.reason}
            </span>
          </span>
        </span>
      </button>
      {/* The button's label hides what is on the card, so a card the reader turns is read out here. */}
      <span aria-live="polite" className="sr-only">
        {byReader && turned ? `Why it suits you: ${place.reason}` : ""}
      </span>
    </article>
  );
}

const remembered = [
  ["Vegetarian", "Always.", "You told me."],
  ["Relaxed pace", "I think so,", "from your trip “Kyoto in autumn”."],
];

export function MemoryDemo() {
  const [removed, setRemoved] = useState<string[]>([]);
  const list = useRef<HTMLUListElement>(null);
  const putBack = useRef<HTMLButtonElement>(null);

  // The button that was pressed is gone once it has worked: keep the focus on
  // the one that undoes it, or on the list once everything is back.
  function change(gone: string[]) {
    flushSync(() => setRemoved(gone));
    (putBack.current ?? list.current)?.focus({ preventScroll: true });
  }

  return (
    <div className={styles.labels}>
      <ul ref={list} tabIndex={-1} aria-label="Sample profile entries">
        {remembered.map(([entry, sure, source], i) => (
          <li
            key={entry}
            // Hidden, not taken out: the story keeps hold of the element.
            hidden={removed.includes(entry)}
            data-scrub
            data-sway
            style={nth(i)}
            className={styles.tag}
          >
            <div>
              <h3>{entry}</h3>
              <p>
                {sure} <span>{source}</span>
              </p>
              <button
                type="button"
                aria-label={`Remove ${entry}`}
                onClick={() => change([...removed, entry])}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className={styles.putBack}>
        <p aria-live="polite" className="sr-only">
          {removed.length > 0 && `${removed.at(-1)} removed.`}
        </p>
        {removed.length > 0 && (
          <button
            ref={putBack}
            type="button"
            className={`${quiet} ${styles.onSky}`}
            onClick={() => change([])}
          >
            Put the sample entries back
          </button>
        )}
      </div>
    </div>
  );
}
