import papers from "./papers.module.css";
import { smallerFiles } from "./photo-sizes";
import { PostageStamp } from "./postage-stamp";
import { dayLines, Postmark } from "./postmark";
import { placeKind, type CardPlace } from "./types";

/**
 * A place's photo. Where there is none, the back of a postcard, never a
 * made-up picture: its stamp names the kind of place, its postmark the city
 * and the day it is offered for.
 */
export function PlaceArt({
  place,
  showPhoto,
  kindBeside = false,
  sizes = "300px",
  className = "",
}: {
  place: Pick<CardPlace, "name" | "essentials" | "photo" | "offeredFor">;
  showPhoto: boolean;
  /** The words beside it name the kind already, so it is not said twice. */
  kindBeside?: boolean;
  /** How wide the photo is drawn, as in `img`. A card's width when absent. */
  sizes?: string;
  className?: string;
}) {
  if (showPhoto && place.photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- sizes made by hand
      <img
        src={place.photo}
        srcSet={smallerFiles(place.photo)}
        sizes={sizes}
        alt={place.name}
        loading="lazy"
        className={`block w-full rounded-[2px] object-cover outline outline-1 -outline-offset-1 outline-black/10 ${className}`}
      />
    );
  }

  const { offeredFor } = place;
  return (
    <span
      data-qa="postcard-back"
      role="img"
      aria-label={`${place.name}${kindBeside ? "" : `, ${placeKind(place)}`}. No photo yet`}
      className={`${papers.postcardBack} w-full ${className}`}
    >
      <span className={papers.ruled} />
      <PostageStamp word={placeKind(place)} />
      {offeredFor && (
        <Postmark
          lines={dayLines(offeredFor.city, offeredFor.date)}
          spoken=""
          pressed
          className="[--d:76px]"
        />
      )}
    </span>
  );
}
