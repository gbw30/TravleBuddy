import Link from "next/link";

import { sampleTrip } from "@/features/prototype/sample-trip";

import { addDays, dateRange, longDayLabel, weekdayName } from "./format";
import { LuggageTag } from "./luggage-tag";
import { PhotoCredit } from "./photo-credit";
import { PostageStamp } from "./postage-stamp";
import { dayLines, Postmark } from "./postmark";
import { buttonLarge, headlineCard, quietLarge, sectionTitle } from "./styles";
import { TicketStub } from "./ticket-stub";
import { TripPhoto, tripPhoto } from "./trip-photo";
import { essentialFacts, placeKind } from "./types";

// Everything about the sample day comes from the sample trip itself, which
// "Look around" opens: the day it asks about first, with the same three places.
const choosing = sampleTrip.slots.find(
  ({ id }) => id === sampleTrip.fillOrder[0],
)!;
const places = sampleTrip.proposals[choosing.id]![0]!.map(
  (id) => sampleTrip.places[id]!,
);
const day = sampleTrip.days.find((entry) => entry.day === choosing.day)!;
const date = addDays(sampleTrip.startDate, day.day - 1);
const dates = dateRange(
  sampleTrip.startDate,
  addDays(sampleTrip.startDate, sampleTrip.days.length - 1),
  "long",
);
const entryOf = (slotId: string) =>
  sampleTrip.initial.find((entry) => entry.slotId === slotId)!;
const daySlots = sampleTrip.slots.filter((slot) => slot.day === day.day);
const openSlots = (slots: { id: string }[]) =>
  slots.filter(({ id }) => entryOf(id).type === "open").length;
const numberWord = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
const { photo } = tripPhoto(day.city, "sample");

const doubts = [
  [
    "How much is there to fill in?",
    "Where, roughly when and for how long, and how many of you. You can skip the other questions, and I tell you what I assumed.",
  ],
  [
    "What if nothing is booked?",
    "Start anyway. Add bookings when you have them, and I plan around their times.",
  ],
  [
    "Can it be changed later?",
    "Yes. Move, swap or remove anything that isn’t booked, and undo your last change.",
  ],
];

const rowBox =
  "flex flex-wrap items-center gap-x-3 rounded-[3px] px-3 py-3 sm:gap-x-4 sm:px-4";
const rowTime = "w-[50px] shrink-0 font-serif text-[18px]";
const rowName = "block font-serif text-[18px] leading-[1.35]";
const rowNote = "block text-[13.5px] leading-[1.45] text-muted";

/** One part of the sample day. To read, not to use: nothing in it is a control. */
function DayRow({ slot }: { slot: (typeof daySlots)[number] }) {
  const entry = entryOf(slot.id);
  if (entry.type !== "item") {
    const asked = slot === choosing;
    return (
      <li className={`${rowBox} border-[1.5px] border-dashed border-ink/40`}>
        <span className={rowTime}>{slot.start}</span>
        <span className="min-w-0 flex-[1_1_60%] sm:flex-1">
          <span className={rowName}>{slot.label}, still open</span>
          {asked && (
            <span className={rowNote}>
              {numberWord[places.length]} places fit. See them below.
            </span>
          )}
        </span>
        {asked && (
          <span className="mt-2 ml-[62px] flex basis-3/5 sm:m-0 sm:basis-auto">
            {places.map((place) => (
              <PostageStamp key={place.id} word={placeKind(place)} small />
            ))}
          </span>
        )}
      </li>
    );
  }

  const place = sampleTrip.places[entry.placeId]!;
  return (
    <>
      {slot.travelIn && (
        <li className="pl-[74px] text-[13.5px] leading-tight text-muted sm:pl-[82px]">
          about {slot.travelIn.minutes} min{" "}
          {slot.travelIn.means === "Walk"
            ? "on foot"
            : `by ${slot.travelIn.means.toLowerCase()}`}
        </li>
      )}
      {entry.locked ? (
        <li>
          <TicketStub
            time={slot.start}
            title={place.name.replace(/ TOKYO$/, "")}
            note={`Your ticket is for ${slot.start}`}
            reservation
          />
        </li>
      ) : (
        <li className={`${rowBox} border border-ink/15`}>
          <span className={rowTime}>{slot.start}</span>
          <span className="min-w-0 flex-1">
            <span className={rowName}>
              {slot.label} at {place.name}
            </span>
            <span className={rowNote}>{placeKind(place)}, already chosen</span>
          </span>
        </li>
      )}
    </>
  );
}

/** The sample day on its sheet. Its label comes first, for the eye and the ear. */
function SampleDay() {
  return (
    <section
      data-qa="sample-day"
      aria-labelledby="sample-label sample-title"
      className={`${headlineCard} mt-[26px] lg:mt-0`}
    >
      <p className="rounded-t-[4px] bg-kraft px-[18px] py-2.5 text-[14px] leading-normal md:px-[30px]">
        <strong id="sample-label" className="font-semibold">
          Sample trip.
        </strong>{" "}
        Plan and times are examples.
      </p>
      {/* The day is in words below. */}
      <Postmark
        lines={dayLines(day.city, date)}
        spoken=""
        className="absolute top-[54px] -right-2 [--d:84px] md:top-[22px] md:[--d:104px] xl:-right-[26px]"
      />
      <div className="px-[18px] py-5 md:px-[30px] md:pt-6 md:pb-[30px]">
        <h2
          id="sample-title"
          className="pr-[70px] font-headline text-[26px] leading-[1.1] tracking-serif md:text-[30px]"
        >
          {sampleTrip.title}
        </h2>
        <p className="mt-[7px] pr-[66px] text-[14px] leading-normal text-muted">
          {dates}. Flight, hotel and one ticket are booked.{" "}
          {numberWord[openSlots(sampleTrip.slots)]} parts of the days are still
          open.
        </p>
        <p className="mt-[18px] flex items-baseline justify-between gap-3 border-t border-ink/15 pt-3.5 text-[15px]">
          <span>
            <strong className="mr-1.5 font-semibold">Day {day.day}</strong>{" "}
            {longDayLabel(date)}
          </span>
          <span className="text-[14px] text-muted">
            {openSlots(daySlots)} open
          </span>
        </p>
        <ol className="mt-3 grid gap-[9px]">
          {daySlots.map((slot) => (
            <DayRow key={slot.id} slot={slot} />
          ))}
        </ol>
      </div>
    </section>
  );
}

/**
 * Home before the first trip (TB-HOM-07): one day of the sample trip, as if it
 * were the traveller's own, and one call to start theirs.
 */
export function FirstTrip({
  hasArchived,
  samplePlaces,
}: {
  /** Every trip is archived, so the next one is not their first. */
  hasArchived: boolean;
  /** The site plans with sample places, so a plan is not to travel by. */
  samplePlaces: boolean;
}) {
  const call = (
    <Link href="/trips/new" className={buttonLarge}>
      {hasArchived ? "Plan a trip" : "Plan your first trip"}
    </Link>
  );

  return (
    <>
      <TripPhoto photo={photo} className="mt-[22px] h-[210px] lg:h-[470px]" />
      <div className="relative -mt-[46px] items-start lg:-mt-[400px] lg:grid lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-7 xl:grid-cols-[minmax(0,1fr)_520px] xl:gap-11">
        <div
          className={`${headlineCard} px-[22px] pt-[26px] pb-[22px] md:px-11 md:pt-[42px] md:pb-10 lg:mt-[150px] lg:px-8 xl:px-11`}
        >
          <h1 className="text-[38px] leading-[1.12] tracking-headline text-balance min-[360px]:text-[44px] lg:text-[clamp(44px,4.5vw,64px)]">
            Picture <em className="pen">your</em> {weekdayName(date)} in{" "}
            {day.city}.
          </h1>
          <p className="mt-8 text-[17px] text-pretty text-ink/80 md:text-[19px]">
            Say your hotel is in Nezu, you hold a teamLab ticket for three
            o’clock, and the morning is still free. This is how that day looks
            while I plan it with you.
          </p>
          <div className="mt-[22px] flex flex-wrap items-center gap-x-6 gap-y-2 md:mt-[30px]">
            {call}
            {/* Prefetched, the sample trip would bring its photos along. */}
            <Link
              href="/prototype/trip"
              prefetch={false}
              className={quietLarge}
            >
              Look around this sample trip
            </Link>
          </div>
        </div>
        <SampleDay />
      </div>

      <section aria-labelledby="places-heading" className="pt-[70px] lg:pt-24">
        <h2 id="places-heading" className={sectionTitle}>
          {numberWord[places.length]} places for that free{" "}
          {choosing.label.toLowerCase()}
        </h2>
        <p className="mt-3.5 max-w-[43rem] text-[17px] text-ink/80">
          I say why each one suits you. Pick one, ask for others, or let me fill
          the open parts. In this sample, the reasons are written for someone
          who likes museums, quiet places and slow mornings.
        </p>
        <ul className="mt-[26px] grid gap-5 lg:mt-[38px] lg:grid-cols-3 lg:gap-[26px]">
          {places.map((place, i) => (
            <li
              key={place.id}
              className={`min-w-0 rounded-[4px] border-[10px] border-card bg-postcard px-3.5 pt-3.5 pb-5 shadow-print ${["lg:-rotate-[1.1deg]", "lg:-translate-y-2", "lg:rotate-1"][i]}`}
            >
              <div className="relative min-h-[112px] pr-[152px]">
                <h3 className="text-[20px] leading-[1.12] min-[360px]:text-[23px]">
                  {place.name}
                </h3>
                <p className="mt-[7px] text-[14px] text-muted">
                  {/* For the eye, the stamp says the kind. */}
                  <span className="sr-only">{placeKind(place)}. </span>
                  {essentialFacts(place).slice(1).join(". ")}
                </p>
                {/* Beside the stamp: over its colour a postmark cannot be read. */}
                <Postmark
                  lines={dayLines(day.city, date)}
                  spoken=""
                  pressed
                  className="absolute top-6 right-[74px] [--d:76px]"
                />
                <PostageStamp
                  word={placeKind(place)}
                  className="absolute top-0 right-0"
                />
              </div>
              <p className="mt-1.5 bg-[repeating-linear-gradient(#0000_0_29px,rgb(29_26_22/0.17)_29px_30px)] font-serif text-[18px] leading-[30px] italic">
                {place.reason}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="own-heading"
        className="mt-14 border-t border-ink/20 lg:mt-[84px] lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-[60px]"
      >
        <div className="relative h-[178px] lg:order-last lg:h-auto">
          <LuggageTag
            title="Where to?"
            size="large"
            blank
            className="absolute! top-[34px] left-1.5 rotate-3 [--string:64px] lg:top-[90px] lg:left-0 lg:[--string:128px]"
          >
            <p>No city or dates yet</p>
          </LuggageTag>
        </div>
        <div className="pt-7 lg:pt-[52px]">
          <h2 id="own-heading" className={sectionTitle}>
            Now choose a city of your own
          </h2>
          <dl className="mt-[26px] max-w-[46rem]">
            {doubts.map(([question, answer]) => (
              <div
                key={question}
                className="grid gap-x-7 gap-y-1 border-b border-ink/15 py-[15px] lg:grid-cols-[15.5rem_minmax(0,1fr)]"
              >
                <dt className="font-serif text-[19px] leading-[1.35]">
                  {question}
                </dt>
                <dd className="text-[16px] text-ink/80">{answer}</dd>
              </div>
            ))}
          </dl>
          {samplePlaces && (
            <p data-qa="sample-line" className="mt-[26px] text-[16px]">
              For now the places are samples: try out the planning, but don’t
              travel by the plan yet.
            </p>
          )}
          <div className="mt-6">{call}</div>
        </div>
      </section>

      <p className="mt-14 font-sans text-[12.5px] text-muted">
        Photo: <PhotoCredit photo={photo.photo} />
      </p>
    </>
  );
}
