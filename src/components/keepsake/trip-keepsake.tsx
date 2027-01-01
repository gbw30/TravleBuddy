import type { TripFacts } from "@/features/trips/contracts";

import { CityCover, coverFor } from "./city-cover";
import { Stamp } from "./day-stamp";
import { dateRange } from "./format";
import { PhotoCredit } from "./photo-credit";

const paper = "rounded-photo bg-stamp-paper px-6";
const stampBox =
  "grid h-[62px] w-[52px] place-items-center rounded-photo border-[1.5px] border-dashed border-ink/30 text-center font-mono text-[11px] leading-snug text-muted";
const invitation = (
  <p className="font-serif text-[28px] leading-[1.12] italic">
    Your next trip
    <br />
    starts here.
  </p>
);

/** Waves, a postmark and a dashed route, drawn behind the keepsakes. */
export function PostalMarks() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 560 640"
      fill="none"
      className="absolute -inset-x-10 -top-5 bottom-0 stroke-terracotta/35"
    >
      {[120, 138, 156, 174, 192].map((y) => (
        <path
          key={y}
          d={`M0 ${y}c70-30 140 30 210 0s140-30 210 0 140 30 210 0`}
        />
      ))}
      <circle cx="470" cy="150" r="62" />
      <circle cx="470" cy="150" r="54" />
      <path d="M20 600C140 470 300 440 520 520" strokeDasharray="3 7" />
    </svg>
  );
}

/** A postcard waiting to be written. The caller places, sizes and tilts it. */
export function BlankPostcard({ className }: { className: string }) {
  return (
    <div aria-hidden className={`${className} ${paper} pt-6 pb-8 shadow-print`}>
      <span className={`absolute top-[18px] right-[18px] ${stampBox}`}>
        PLACE STAMP HERE
      </span>
      {invitation}
      <span className="mt-4 block h-7 w-[62%] border-y border-ink/10 bg-[linear-gradient(var(--color-row-edge),var(--color-row-edge))] bg-[length:100%_1px] bg-center bg-no-repeat" />
    </div>
  );
}

// The draft is half-typed: a count is NaN or negative for a moment, and a year
// such as 0202 or 20270 (which Intl throws on) passes through a date input.
const entered = (n: number | null): n is number =>
  Number.isInteger(n) && n! > 0;
const usable = (date: string | null): date is string =>
  /^2\d{3}-\d{2}-\d{2}$/.test(date ?? "") && !Number.isNaN(Date.parse(date!));
const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** The dates, or else the rough length and month; empty when neither is known. */
function whenLabel(facts: TripFacts): string {
  const { startDate: start, endDate: end, lengthNights, timeOfYear } = facts;
  if (usable(start)) {
    const last = usable(end) && end >= start ? end : null;
    return dateRange(start, last).toUpperCase();
  }
  const length =
    entered(lengthNights) && `about ${count(lengthNights, "night")}`;
  const month =
    entered(timeOfYear) &&
    timeOfYear <= 12 &&
    new Intl.DateTimeFormat("en-GB", {
      month: "short",
      timeZone: "UTC",
    }).format(Date.UTC(2000, timeOfYear - 1));
  return [length, month].filter(Boolean).join(" · ").toUpperCase();
}

/**
 * The trip so far, as keepsakes beside the form: the first city's print and a
 * postcard that is written as the traveller answers. Only what was entered
 * shows. The form says the same, so all but the photo's credit is hidden from
 * screen readers.
 */
export function TripKeepsake({
  tripId,
  facts,
}: {
  tripId: string;
  facts: TripFacts;
}) {
  const city = facts.cities[0]?.city.name;
  const when = whenLabel(facts);
  const { adults, children } = facts;
  const who = [
    entered(adults) && count(adults, "adult"),
    entered(children) && count(children, "child", "children"),
  ]
    .filter(Boolean)
    .join(", ");
  const more = facts.cities.length - 4;
  const rows = [
    ...facts.cities
      .slice(0, 4)
      .map(({ city, nights }) =>
        entered(nights) ? `${city.name}, ${count(nights, "night")}` : city.name,
      ),
    ...(more > 0 ? [`and ${more} more`] : []),
    ...(who ? [who] : []),
  ];
  const photo = coverFor(city, tripId)?.photo;

  return (
    // flow-root keeps the first card's top margin inside.
    <div data-qa="trip-keepsake" className="relative flow-root min-h-[560px]">
      <PostalMarks />
      {!city && !when && !who ? (
        <BlankPostcard className="relative mt-24 w-[90%] -rotate-[4deg]" />
      ) : (
        <>
          {city && (
            <div
              key={city}
              className="rise relative ml-auto w-[82%] rotate-[2.5deg] rounded-photo bg-card p-2.5 shadow-print motion-reduce:animate-none!"
            >
              <div aria-hidden>
                <CityCover
                  city={city}
                  tripId={tripId}
                  dates=""
                  name={city}
                  label={city}
                  className="aspect-[4/3.2]"
                />
              </div>
              {photo && (
                <p className="mt-1.5 text-right text-[11px] text-muted">
                  Photo: <PhotoCredit photo={photo} />
                </p>
              )}
            </div>
          )}
          <div
            aria-hidden
            className={`relative w-[90%] -rotate-3 ${city ? "mt-6" : "mt-24"} ${paper} pt-5 pb-7 shadow-print`}
          >
            <div className="flex min-h-[62px] items-start justify-end">
              {when ? (
                <span className="stamp-in inline-block motion-reduce:animate-none!">
                  <Stamp label={when} spoken="" />
                </span>
              ) : (
                <span className={stampBox}>PLACE STAMP HERE</span>
              )}
            </div>
            {rows.length > 0
              ? rows.map((row, i) => (
                  <p
                    key={i}
                    className="border-b border-ink/10 py-1.5 font-serif text-[19px] leading-tight italic [overflow-wrap:anywhere]"
                  >
                    {row}
                  </p>
                ))
              : invitation}
          </div>
        </>
      )}
    </div>
  );
}
