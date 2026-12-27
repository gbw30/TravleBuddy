import { PlaceArt, Postmark } from "./place-art";
import { sectionTitle } from "./styles";

type Cover = { src: string; alt: string; credit: string };

// Authors and licences as listed in public/prototype/photos/CREDITS.md.
const photo = (file: string, alt: string, credit: string): Cover => ({
  src: `/prototype/photos/${file}.jpg`,
  alt,
  credit,
});

const covers: Record<string, Cover[]> = {
  lisbon: [
    photo(
      "alfama-tram",
      "Tram tracks curving up a cobbled street in Alfama",
      "Sonse, CC BY 2.0",
    ),
  ],
  kyoto: [
    photo(
      "fushimi-inari",
      "A path under rows of orange torii gates at Fushimi Inari",
      "Basile Morin, CC BY-SA 4.0",
    ),
  ],
  tokyo: [
    photo(
      "senso-ji",
      "Crowds walking up to the main hall of Senso-ji temple",
      "Guilhem Vellut, CC BY 2.0",
    ),
    photo(
      "meiji-jingu",
      "A tall wooden torii gate among trees at Meiji Jingu",
      "Asanagi, CC0",
    ),
    photo(
      "nezu-shrine",
      "Red torii gates and a pavilion above a pond at Nezu Shrine",
      "BWard 1997, CC BY 4.0",
    ),
    photo(
      "yanaka-ginza",
      "Shoppers in the narrow Yanaka Ginza shopping street",
      "Yoshikazu Takada, CC BY 2.0",
    ),
    photo(
      "national-museum",
      "The Tokyo National Museum reflected in its pond",
      "Wiiii, CC BY-SA 3.0",
    ),
  ],
};

/** The photo for a city; where there are several, the trip id always picks the same one. */
export function coverFor(
  city: string | undefined,
  tripId: string,
): Cover | null {
  const choices = city && covers[city.trim().toLowerCase()];
  if (!choices) return null;
  const hash = [...tripId].reduce(
    (sum, char) => (Math.imul(sum, 31) + char.charCodeAt(0)) >>> 0,
    0,
  );
  return choices[hash % choices.length]!;
}

/**
 * A trip's picture: the city's photo, else the city's name as a tag, else
 * (no city yet) the back of a postcard.
 */
export function CityCover({
  city,
  tripId,
  dates,
  name,
  label,
  small = false,
  ring = true,
  className = "",
}: {
  city: string | undefined;
  tripId: string;
  dates: string;
  /** What the postcard back is called, and the word in its postmark. */
  name: string;
  label: string;
  small?: boolean;
  ring?: boolean;
  className?: string;
}) {
  const cover = coverFor(city, tripId);
  if (cover || !city) {
    return (
      <PlaceArt
        place={{
          name: cover?.alt ?? name,
          essentials: label,
          photo: cover?.src ?? null,
        }}
        showPhoto={cover !== null}
        className={className}
      />
    );
  }

  // Hidden from screen readers: the title and dates beside it say the same.
  const tag = `block w-full overflow-hidden rounded-[2px] bg-stamp-paper outline outline-1 -outline-offset-1 outline-black/10 ${className}`;
  if (small) {
    return (
      <span aria-hidden className={`${tag} grid place-items-center px-1`}>
        <span className="line-clamp-2 max-w-full text-center font-serif text-[13px] leading-tight [overflow-wrap:anywhere]">
          {city}
        </span>
      </span>
    );
  }
  return (
    <span aria-hidden data-qa="name-tag" className={`${tag} relative p-5`}>
      <span className={`${sectionTitle} line-clamp-2 [overflow-wrap:anywhere]`}>
        {city}
      </span>
      <span className="mt-2 block font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
        {dates}
      </span>
      <span className="absolute inset-x-5 bottom-4 h-px bg-ink/15 shadow-[0_-10px_0_rgb(29_26_22/0.15)]" />
      {ring && (
        <Postmark
          label={city}
          className="absolute right-5 bottom-5 h-[30%] max-h-24 min-h-14"
        />
      )}
    </span>
  );
}
