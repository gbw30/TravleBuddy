import type { CardDto } from "@/features/recommendations/contracts";

/** Which kinds of place a trip shows, in its plan, on its shelf or as suggestions. */
export function placeOrigins(cards: Pick<CardDto, "origin">[]) {
  const has = (origin: CardDto["origin"]) =>
    cards.some((card) => card.origin === origin);
  return { samples: has("SAMPLE"), listings: has("OSM") };
}

type Origins = ReturnType<typeof placeOrigins>;

/** One line under the trip's name while any of its places is a sample (TB-DSN-11). */
export function SampleLine({ samples, listings }: Origins) {
  if (!samples) return null;
  return (
    <p
      data-qa="sample-line"
      className="mb-6 rounded-sheet border border-row-edge bg-card px-[18px] py-2.5 font-sans text-[15px] leading-normal"
    >
      <strong className="font-semibold">
        This trip uses {listings && "some "}sample places.
      </strong>{" "}
      Their hours and positions are examples, so don’t travel by this plan.
    </p>
  );
}

/** Where the places come from: a map is credited only for what came from it. */
export function PlaceCredit({ samples, listings }: Origins) {
  return (
    <p className="font-sans text-[11px] text-muted">
      {samples
        ? `${listings ? "Some places" : "Places"} are samples, not real listings. `
        : ""}
      {listings || !samples
        ? `${listings && samples ? "Other place" : "Place"} data © OpenStreetMap contributors. `
        : ""}
      Travel times and visit lengths are estimates.
    </p>
  );
}
