"use client";
/* eslint-disable @next/next/no-img-element -- static sample photos */

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { priceLabel } from "@/components/keepsake/postcard";
import { quiet } from "@/components/keepsake/styles";
import type { CardPlace } from "@/components/keepsake/types";
import {
  SURENESS_WORDS,
  TOPIC_NAMES,
  sourceWords,
  type ProfileEntry,
} from "@/features/memory/contracts";

import { SplitFlap } from "./split-flap";
import styles from "./story.module.css";

// The landing page's working samples: fixed data, no requests. They start
// finished. While the scroll story plays it switches elements marked data-on,
// and a sample that has to answer listens for it with `cue`.
const cue = (onCue: (on: boolean) => void) => (el: HTMLElement | null) => {
  const listen = (event: Event) =>
    onCue((event as CustomEvent<boolean>).detail);
  el?.addEventListener("cue", listen);
  return () => el?.removeEventListener("cue", listen);
};

const facts = ["Tokyo", "Mon 10 May", "3 nights", "2 adults"];
const answers = ["Relaxed", "Balanced", "Packed"];

/** A question the planner asks, and the board that keeps the trip so far. */
export function QuestionDemo() {
  const [answer, setAnswer] = useState<string | null>("Balanced");
  // Once the reader has answered, the story stops answering for them.
  const [answered, setAnswered] = useState(false);
  const [shown, setShown] = useState([true, true, true, true, true]);
  const rows = [...facts, answer ?? ""];

  return (
    <div
      className={`${styles.rig} ${styles.askRig}`}
      data-answered={answered || undefined}
    >
      <div className={`${styles.card} ${styles.question}`} data-scrub>
        <p id="sample-question" className={styles.ask}>
          How packed should the days be?
        </p>
        <div
          role="group"
          aria-labelledby="sample-question"
          className={styles.chips}
          data-on="0.64"
          ref={cue((on) => {
            if (!answered) setAnswer(on ? "Balanced" : null);
          })}
        >
          {answers.map((name) => (
            <span key={name} className={styles.chipSpot}>
              <button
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
              {name === "Balanced" && (
                <>
                  <i aria-hidden className={styles.tap} data-scrub />
                  <i
                    aria-hidden
                    className={styles.slip}
                    data-scrub
                    data-fly-to="pace-row"
                  >
                    {name}
                  </i>
                </>
              )}
            </span>
          ))}
        </div>
      </div>
      <div
        role="img"
        aria-label={`The trip so far: ${facts.join(", ")}${answer ? `, ${answer.toLowerCase()} pace` : ""}`}
        className={styles.board}
        data-scrub
      >
        {rows.map((row, i) => (
          <div
            key={i}
            data-part={i === 4 ? "pace-row" : undefined}
            // The last row waits for the answer to land on it.
            data-on={[0.37, 0.42, 0.47, 0.52, 0.79][i]}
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

/** Three suggestions for one morning. In the story the last one is picked. */
export function PlacesDemo({ places }: { places: CardPlace[] }) {
  const picked = places.length - 1;
  // The card last used is in front where they overlap. Not by its focus, which
  // Safari does not give to a button that is tapped.
  const [front, setFront] = useState<number>();
  return (
    <div className={`${styles.rig} ${styles.placesRig}`}>
      <ul className={styles.cards}>
        {places.map((place, i) => (
          <li
            key={place.id}
            className={styles.dealt}
            data-scrub
            data-front={i === front || undefined}
            onClick={() => setFront(i)}
            onFocus={() => setFront(i)}
          >
            {i === picked ? (
              <div
                className={styles.fly}
                data-scrub
                data-fly-to="slot-photo"
                data-on="0.78"
              >
                <PlaceCard place={place} picked />
              </div>
            ) : (
              <PlaceCard place={place} />
            )}
          </li>
        ))}
      </ul>
      <div
        data-qa="landing-slot"
        data-scrub
        data-on="0.85"
        className={`${styles.card} ${styles.slot}`}
      >
        <span className={styles.slotDay}>TUE 11 MAY · MORNING</span>
        <span className={styles.slotTime}>10:00</span>
        <span data-part="slot-photo" className={styles.slotPhoto} />
        <span className={styles.slotName}>
          <i className={styles.open}>Open</i>
          <i className={styles.filled}>{places[picked].name}</i>
        </span>
      </div>
    </div>
  );
}

function PlaceCard({
  place,
  picked = false,
}: {
  place: CardPlace;
  picked?: boolean;
}) {
  // One card starts turned over, so a page that stands still shows a reason too.
  const [turned, setTurned] = useState(picked);
  const [byReader, setByReader] = useState(false);
  const front = useId();
  const blurb = useId();
  const back = useId();

  return (
    <article
      data-qa="postcard"
      data-tilt
      className={styles.postcard}
      data-on={picked ? "0.5 0.7" : undefined}
      ref={cue((on) => {
        setTurned(on);
        setByReader(false);
      })}
    >
      <button
        type="button"
        aria-pressed={turned}
        // The name carries the visible cue, so voice control can say it (WCAG 2.5.3).
        aria-label={`${place.name}. ${turned ? "Turn back" : "Turn over for why"}. Flip card`}
        aria-describedby={turned ? back : `${front} ${blurb}`}
        className={styles.flip}
        onClick={() => {
          setTurned(!turned);
          setByReader(true);
        }}
      >
        <span className={styles.flipper}>
          <span aria-hidden={turned} className={styles.face}>
            <img
              src={place.photo ?? undefined}
              alt=""
              width={960}
              height={640}
              loading="lazy"
              className={styles.facePhoto}
            />
            <span className={styles.faceText}>
              <span className={styles.name}>{place.name}</span>
              <span id={front} className={styles.meta}>
                {place.essentials} · {priceLabel(place.priceLevel)}
              </span>
              <span id={blurb} className={styles.blurb}>
                {place.summary}
              </span>
              <span className={styles.hint}>TURN OVER FOR WHY</span>
            </span>
          </span>
          <span aria-hidden={!turned} className={styles.faceBack}>
            <span className={styles.hint}>WHY IT SUITS YOU</span>
            <span id={back} className={styles.why}>
              {place.reason}
            </span>
            <span className={styles.meta}>{place.name}</span>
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

const remembered: (ProfileEntry & { label: string })[] = [
  {
    topic: "dietary_rules",
    value: "vegetarian",
    label: "Vegetarian",
    sureness: "always",
    source: { type: "told" },
  },
  {
    topic: "pace",
    value: "relaxed",
    label: "Relaxed",
    sureness: "think",
    source: { type: "trip", tripId: "sample", tripTitle: "Kyoto in autumn" },
  },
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
    <div className={`${styles.rig} ${styles.memoryRig}`}>
      <ul
        ref={list}
        tabIndex={-1}
        aria-label="Sample profile entries"
        className={styles.entries}
      >
        {remembered.map((entry, i) => (
          <li
            key={entry.topic}
            // Hidden, not taken out: the story keeps hold of the element.
            hidden={removed.includes(entry.label)}
            data-on={[0.5, 0.68][i]}
            className={`${styles.card} ${styles.entry}`}
          >
            <p className={styles.label}>{TOPIC_NAMES[entry.topic]}</p>
            <h3 className={styles.value}>{entry.label}</h3>
            <p className={styles.source}>
              <span className={styles.sure}>
                {SURENESS_WORDS[entry.sureness]}
              </span>
              {sourceWords(entry.source)}
            </p>
            <button
              type="button"
              className={`${quiet} ${styles.remove}`}
              aria-label={`Remove ${entry.label}`}
              onClick={() => change([...removed, entry.label])}
            >
              Remove
            </button>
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
