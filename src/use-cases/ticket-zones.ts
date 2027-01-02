import { ticketLength } from "@/features/itinerary/contracts";
import { findCities } from "@/features/places";
import type { City, Deadline } from "@/features/places/contracts";
import {
  placeKey,
  placeName,
  tripCity,
  type TicketEndZones,
} from "@/features/trips";
import type { CommitmentInput } from "@/features/trips/contracts";

// A ticket end's time zone spans two services: Trips holds the ticket and
// its trip's cities, Places looks a city up.

/** How long saving a ticket waits for the lookup of both its ends together. */
const LOOKUP_WAIT_MS = 5_000;

type EndZone = {
  /** The zone to measure with. */
  zone: string | null;
  /**
   * The zone to save. None for a trip city: reading the ticket fills it in
   * from the trip, so it follows when the traveller corrects the city.
   */
  saved: string | null;
};

/**
 * Finds the time zone of a ticket end: a trip city of the same name, else the
 * zone the end is `known` to have, else a lookup result when it is
 * unambiguous: the only one, or the only one in a country the trip visits.
 * Otherwise, or past the deadline, the zone stays unknown, and so does the
 * ticket's length (TB-ITN-24). Each name is looked up at most once.
 */
export function ticketZones(cities: City[], deadline?: Deadline) {
  const looked = new Map<string, string | null>();
  const countries = new Set(cities.map((city) => city.country));
  return async (end: string, known: string | null = null): Promise<EndZone> => {
    const city = tripCity(end, cities);
    if (city?.timeZone) return { zone: city.timeZone, saved: null };
    if (known || city) return { zone: known, saved: known };
    const key = placeKey(end);
    if (!looked.has(key)) {
      const found = await findCities(placeName(end), deadline);
      const results = found.status === "ok" ? found.cities : [];
      const inTrip = results.filter((city) => countries.has(city.country));
      const only =
        results.length === 1
          ? results[0]
          : inTrip.length === 1
            ? inTrip[0]
            : undefined;
      looked.set(key, only?.timeZone ?? null);
    }
    const zone = looked.get(key) ?? null;
    return { zone, saved: zone };
  };
}

/** The zones of both ends of a ticket: those its clocks are read by, and those to save with it. */
export async function routeZones(
  cities: City[],
  route: { origin: string; destination: string },
  known?: TicketEndZones,
): Promise<{ clocks: TicketEndZones; saved: TicketEndZones }> {
  const zoneOf = ticketZones(cities, Date.now() + LOOKUP_WAIT_MS);
  const origin = await zoneOf(route.origin, known?.originTimeZone);
  const destination = await zoneOf(
    route.destination,
    known?.destinationTimeZone,
  );
  return {
    clocks: {
      originTimeZone: origin.zone,
      destinationTimeZone: destination.zone,
    },
    saved: {
      originTimeZone: origin.saved,
      destinationTimeZone: destination.saved,
    },
  };
}

/** Whether a ticket lands before it leaves, by the clocks of both places (TB-ITN-26). */
export function landsBeforeLeaving(
  ticket: CommitmentInput,
  zones: TicketEndZones,
): boolean {
  const length = ticketLength({
    ...ticket,
    originZone: zones.originTimeZone,
    destinationZone: zones.destinationTimeZone,
  });
  return length !== null && length <= 0;
}
