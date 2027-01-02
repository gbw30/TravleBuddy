import type { CardDto } from "@/features/recommendations/contracts";

import { PhotoCredit, type SamplePhoto } from "./photo-credit";

/** Which kinds of place a trip shows, in its plan, on its shelf or as suggestions. */
export function placeOrigins(cards: Pick<CardDto, "origin">[]) {
  const has = (origin: CardDto["origin"]) =>
    cards.some((card) => card.origin === origin);
  return { samples: has("SAMPLE"), listings: has("OSM") };
}

type Origins = ReturnType<typeof placeOrigins>;

/** A warning under the trip's name while any of its places is a sample (TB-DSN-11). */
export function SampleLine({ samples, listings }: Origins) {
  if (!samples) return null;
  return (
    <p
      data-qa="sample-line"
      className="mt-[5px] font-sans text-[13px] leading-[1.45] max-[701px]:mt-[3px] max-[701px]:text-[12.5px] max-[701px]:leading-[1.4]"
    >
      <strong className="font-semibold">
        This trip uses {listings && "some "}sample places.
      </strong>{" "}
      Their hours and positions are examples, so don’t travel by this plan.
    </p>
  );
}

const credit = "font-sans text-[11px] text-muted";

const PhotoBy = ({ photo }: { photo: SamplePhoto }) => (
  <>
    Photo: <PhotoCredit photo={photo} />.
  </>
);

/** The photograph's credit on its own, where no places are shown. */
export function PhotoLine({ photo }: { photo: SamplePhoto }) {
  return (
    <p className={credit}>
      <PhotoBy photo={photo} />
    </p>
  );
}

/** Where the places come from: a map is credited only for what came from it. */
export function PlaceCredit({
  samples,
  listings,
  photo,
}: Origins & { photo?: SamplePhoto }) {
  return (
    <p className={credit}>
      {samples
        ? `${listings ? "Some places" : "Places"} are samples, not real listings. `
        : ""}
      {listings || !samples
        ? `${listings && samples ? "Other place" : "Place"} data © OpenStreetMap contributors. `
        : ""}
      Travel times and visit lengths are estimates.{" "}
      {photo && <PhotoBy photo={photo} />}
    </p>
  );
}
