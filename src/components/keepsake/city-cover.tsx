import { Suitcase } from "./luggage-tag";
import type { SamplePhoto } from "./photo-credit";
import { smallerFiles } from "./photo-sizes";

type Cover = { src: string; alt: string; photo: SamplePhoto };

const coverOf = (photo: SamplePhoto, alt: string): Cover => ({
  src: `/prototype/photos/${photo}.jpg`,
  alt,
  photo,
});

const covers: Record<string, Cover[]> = {
  lisbon: [
    coverOf("alfama-tram", "Tram tracks curving up a cobbled street in Alfama"),
  ],
  kyoto: [
    coverOf(
      "fushimi-inari",
      "A path under rows of orange torii gates at Fushimi Inari",
    ),
  ],
  rome: [
    {
      src: "/prototype/photos/rome-saint-peter-small.jpg",
      alt: "The Tiber with the dome of Saint Peter’s behind it",
      photo: "rome-saint-peter",
    },
  ],
  tokyo: [
    coverOf(
      "senso-ji",
      "Crowds walking up to the main hall of Senso-ji temple",
    ),
    coverOf(
      "meiji-jingu",
      "A tall wooden torii gate among trees at Meiji Jingu",
    ),
    coverOf(
      "nezu-shrine",
      "Red torii gates and a pavilion above a pond at Nezu Shrine",
    ),
    coverOf(
      "yanaka-ginza",
      "Shoppers in the narrow Yanaka Ginza shopping street",
    ),
    coverOf(
      "national-museum",
      "The Tokyo National Museum reflected in its pond",
    ),
  ],
};

/** One of `choices`, always the same one for the same trip. */
export const pickOf = (tripId: string, choices: number) =>
  [...tripId].reduce(
    (sum, char) => (Math.imul(sum, 31) + char.charCodeAt(0)) >>> 0,
    0,
  ) % choices;

/** The photo for a city; where there are several, the trip id always picks the same one. */
export function coverFor(
  city: string | undefined,
  tripId: string,
): Cover | null {
  const choices = city && covers[city.trim().toLowerCase()];
  return choices ? choices[pickOf(tripId, choices.length)]! : null;
}

/** A trip's picture: the city's photo, else a suitcase with the city on its tag. */
export function CityCover({
  city,
  tripId,
  small = false,
  className = "",
}: {
  city: string | undefined;
  tripId: string;
  small?: boolean;
  className?: string;
}) {
  const cover = coverFor(city, tripId);
  if (!cover)
    return (
      <Suitcase
        name={city ?? "Where to?"}
        pick={pickOf(tripId, 3)}
        small={small}
        className={className}
      />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- sizes made by hand
    <img
      src={cover.src}
      srcSet={smallerFiles(cover.src)}
      // A frame of 4:3 crops a wider photo, so it is drawn wider than its
      // frame. A phone has three dots to a pixel; two are enough.
      sizes={
        small
          ? "72px"
          : "(max-width: 639px) 66vw, (max-width: 1023px) 50vw, 300px"
      }
      alt={cover.alt}
      loading="lazy"
      className={`block w-full rounded-photo object-cover outline outline-1 -outline-offset-1 outline-black/10 ${className}`}
    />
  );
}
