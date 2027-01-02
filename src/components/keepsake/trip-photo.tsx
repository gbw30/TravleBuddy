import type { ReactNode } from "react";

import type { SamplePhoto } from "./photo-credit";
import { pickOf } from "./city-cover";

export type WidePhoto = {
  photo: SamplePhoto;
  alt: string;
  /** Which part stays in sight when the photo is tall, and when it is a strip. */
  tall: string;
  strip: string;
};

const cities: Record<string, WidePhoto> = {
  tokyo: {
    photo: "tokyo-shinjuku",
    alt: "The towers of Shinjuku with Mount Fuji behind them",
    tall: "50% 30%",
    strip: "50% 41%",
  },
  kyoto: {
    photo: "kyoto-arashiyama",
    alt: "The Togetsukyo bridge over the river at Arashiyama, below wooded hills",
    tall: "50% 50%",
    strip: "50% 50%",
  },
  lisbon: {
    photo: "lisbon-castle",
    alt: "Lisbon’s castle hill in evening light",
    tall: "50% 45%",
    strip: "50% 50%",
  },
  rome: {
    photo: "rome-saint-peter",
    alt: "The Tiber with the dome of Saint Peter’s behind it",
    tall: "50% 40%",
    strip: "50% 40%",
  },
};
const wing: WidePhoto = {
  photo: "journey-wing",
  alt: "An aeroplane’s wing over fields in low sun",
  tall: "50% 30%",
  strip: "50% 26%",
};
const rails: WidePhoto = {
  photo: "journey-rails",
  alt: "Railway tracks curving along the sea",
  tall: "50% 70%",
  strip: "50% 70%",
};

/**
 * The photograph of a trip: its first city's. Where there is none, a picture
 * of the journey, never of another city: a wing for a trip with a flight,
 * rails for one with a train, and otherwise always the same one for a trip.
 */
export function tripPhoto(
  city: string | undefined,
  tripId: string,
  bookings: { title: string }[] = [],
): { photo: WidePhoto; ofCity: boolean } {
  const own = city && cities[city.trim().toLowerCase()];
  if (own) return { photo: own, ofCity: true };
  const has = (word: string) =>
    bookings.some(({ title }) => title.startsWith(word));
  const photo = has("Flight")
    ? wing
    : has("Train")
      ? rails
      : [wing, rails][pickOf(tripId, 2)]!;
  return { photo, ofCity: false };
}

/**
 * The photograph of a traveller's own trips: the first city of theirs there is
 * one of, past trips first, or else a picture of a journey. `city` is null then.
 */
export function ownPhoto(
  trips: { id: string; cities: string[]; state: string; archived: boolean }[],
  userId: string,
): { photo: WidePhoto; city: string | null } {
  const own = trips
    .filter((trip) => !trip.archived)
    .sort((a, b) => Number(b.state === "past") - Number(a.state === "past"))
    .map(({ id, cities: [city] }) => ({ city, ...tripPhoto(city, id) }))
    .find(({ ofCity }) => ofCity);
  return own?.city
    ? { photo: own.photo, city: own.city }
    : { photo: tripPhoto(undefined, userId).photo, city: null };
}

/**
 * The photograph at the top of a screen, from edge to edge of the window.
 * Nothing is written on it: what lies on it, `children`, has its own paper.
 * The caller gives its height, so the page does not move when it arrives.
 */
export function TripPhoto({
  photo,
  shape = "tall",
  className,
  children,
}: {
  photo: WidePhoto;
  shape?: "tall" | "strip";
  className: string;
  children?: ReactNode;
}) {
  const file = (size: string) => `/prototype/photos/${photo.photo}-${size}.jpg`;
  return (
    <div
      data-qa="trip-photo"
      data-shape={shape}
      className={`relative mx-[calc(50%-50vw)] overflow-hidden bg-sky ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- two sizes, both made by hand */}
      <img
        src={file("wide")}
        srcSet={`${file("small")} 900w, ${file("wide")} 2000w`}
        // A phone's screen has three dots to a pixel; two are enough for a
        // photo, and keep it at the small file.
        sizes="(max-width: 700px) 66vw, 100vw"
        fetchPriority="high"
        alt={photo.alt}
        className="size-full object-cover"
        style={{ objectPosition: photo[shape] }}
      />
      {children}
    </div>
  );
}
