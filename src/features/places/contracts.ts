// What the Places service returns. Safe to import in the browser.
import { z } from "zod";

import type { PlaceKind } from "./kinds";

export {
  ANSWER_ROOM_MS,
  BUILD_ROOM_MS,
  deadlineOf,
  timeLeft,
  type Deadline,
} from "./deadline";

export const citySchema = z.object({
  name: z.string().trim().min(1).max(80),
  region: z.string().trim().max(80).nullable(),
  country: z.string().trim().min(1).max(80),
  // Null only on trips made before city lookup existed.
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  timeZone: z.string().max(64).nullable(),
});
export type City = z.infer<typeof citySchema>;

/** A saved place. A null fact is unknown, never a guess (TB-TRU-05). */
export type PlaceDto = {
  id: string;
  /** SAMPLE and USER places are shown as such (TB-TRU-01). */
  origin: "OSM" | "SAMPLE" | "USER";
  name: string;
  kind: PlaceKind;
  /** The city it was saved for: lower-case "name|country". */
  cityKey: string;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  /** In OpenStreetMap's notation, as the provider wrote it. */
  openingHours: string | null;
  notable: boolean;
  /**
   * Dietary rules the listing says it serves, and those it says it does
   * not. A rule in neither list is unknown: most listings say nothing.
   */
  serves: string[];
  servesNot: string[];
  /** The provider's own reference, such as "node/123". Null for a traveller's own place. */
  originRef: string | null;
  /** The OpenStreetMap tags its facts were read from; empty when none. */
  tags: Record<string, string>;
  /** The element's last edit on the map, ISO. */
  lastEditedAt: string | null;
  /** When this row was last fetched, ISO. Null: fetched before provenance was kept. */
  fetchedAt: string | null;
  /** A quiet line when the hours may not be true; null when there is no reason to doubt them. */
  hoursDoubt: string | null;
};

/** An address search: what the traveller typed, near their city. Sent in a body, so it stays out of request logs. */
export const addressSearchSchema = z.object({
  query: z.string().max(500),
  near: z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
});

/** An address the provider found, shown by its label until the traveller confirms it. */
export type FoundAddress = {
  label: string;
  latitude: number;
  longitude: number;
  /** The provider's own reference, such as "way/123". */
  ref: string;
};

/** "unavailable" means the lookup could not be reached, not that nothing matched. */
export type CityLookupOutcome =
  | { status: "ok"; cities: City[] }
  | { status: "unavailable" };

/** "Sintra, Lisbon, Portugal" */
export function cityLabel(city: Pick<City, "name" | "region" | "country">) {
  return [city.name, city.region, city.country].filter(Boolean).join(", ");
}

export {
  isMealKind,
  kindLabel,
  PLACE_KINDS,
  visitMinutes,
  type PlaceKind,
} from "./kinds";
export {
  hoursDoubt,
  isOpenFor,
  parseOpeningHours,
  type WeeklyHours,
} from "./opening-hours";
export {
  distanceKm,
  TRAVEL_MEANS,
  directionsUrl,
  legOf,
  walkWords,
  travelEstimate,
  type Leg,
  type TravelEstimate,
  type WalkOption,
  type TravelMeans,
} from "./travel";

/** The cities whose position is known: a place or an address is looked up near one. */
export function positionedCities(entries: { city: City }[]): City[] {
  return entries
    .map((entry) => entry.city)
    .filter((city) => city.latitude !== null && city.longitude !== null);
}

/** The key places are saved under for a city. */
export function cityKeyOf(city: Pick<City, "name" | "country">): string {
  return `${city.name}|${city.country}`.toLowerCase();
}
export { placeLinks, type PlaceLinks } from "./links";
export {
  EVERY_SAVED_PLACE,
  savedView,
  settledChoice,
  toggledFilter,
  type SavedChoice,
  type SavedFilter,
  type SavedPlace,
  type SavedTab,
} from "./saved-view";
