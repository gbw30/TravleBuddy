import {
  placeName,
  type CommitmentDto,
  type TicketInput,
  type TicketMode,
} from "./contracts";

export type TicketFacts = {
  startDate: string | null;
  endDate: string | null;
  /** The places the trip stays in, in order. `place` is the text the traveller typed. */
  stops: { place: string; nights: number | null }[];
};

/** "Tokyo (HND)" and " tokyo " are the same place. */
export function placeKey(place: string): string {
  return placeName(place).toLowerCase();
}

const nightsBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/**
 * What booked tickets already decide (TB-STA-03): the trip starts when the
 * first one arrives, visits each destination in order, and ends when the last
 * one leaves for home.
 */
export function factsFromTickets(tickets: TicketInput[]): TicketFacts {
  if (tickets.length === 0)
    return { startDate: null, endDate: null, stops: [] };

  const ordered = [...tickets].sort((a, b) =>
    `${a.departDate}T${a.departTime}`.localeCompare(
      `${b.departDate}T${b.departTime}`,
    ),
  );
  const home = placeKey(ordered[0].from);
  const last = ordered[ordered.length - 1];
  const returnsHome = ordered.length > 1 && placeKey(last.to) === home;
  const legs = returnsHome ? ordered.slice(0, -1) : ordered;

  const stops = legs.map((ticket, index) => {
    const next = ordered[index + 1];
    const nights = next
      ? nightsBetween(ticket.arriveDate, next.departDate)
      : null;
    return {
      place: placeName(ticket.to),
      nights: nights !== null && nights > 0 ? nights : null,
    };
  });

  return {
    startDate: ordered[0].arriveDate,
    endDate: returnsHome ? last.departDate : null,
    stops,
  };
}

const modeWord: Record<TicketInput["mode"], string> = {
  FLIGHT: "Flight",
  TRAIN: "Train",
  BUS: "Bus",
  FERRY: "Ferry",
};

/** As long as a commitment's title may be. */
const MAX_TITLE = 160;

/** "Flight · New York (JFK) → Tokyo (HND)" */
export function ticketTitle(ticket: Pick<TicketInput, "mode" | "from" | "to">) {
  const title = `${modeWord[ticket.mode]} · ${ticket.from} → ${ticket.to}`;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
}

type Route = { mode: TicketMode; origin: string; destination: string };

/**
 * The title of a ticket whose route or type may have changed. One made from
 * the old route is made again from the new one, or is the type alone once the
 * route is gone. One the traveller wrote is theirs and stays.
 */
export function titleForRoute(
  title: string,
  before: Route,
  mode: TicketMode,
  ends: { origin: string; destination: string } | null,
): string {
  const made = (route: Route) =>
    ticketTitle({
      mode: route.mode,
      from: route.origin,
      to: route.destination,
    });
  if (title !== made(before)) return title;
  return ends ? made({ ...ends, mode }) : modeWord[mode];
}

/** The trip city a ticket end names, if it names one. */
export function tripCity<C extends { name: string }>(
  end: string,
  cities: C[],
): C | undefined {
  const key = placeKey(end);
  return cities.find((city) => city.name.toLowerCase() === key);
}

/**
 * A ticket end saved with no zone takes the zone of a trip city of the same
 * name when it is read. Nothing else is guessed.
 */
export function withCityZones(
  commitments: CommitmentDto[],
  cities: { name: string; timeZone: string | null }[],
): CommitmentDto[] {
  const zoneOf = (end: string, zone: string | null) =>
    zone ?? tripCity(end, cities)?.timeZone ?? null;
  return commitments.map((commitment) =>
    commitment.transport
      ? {
          ...commitment,
          transport: {
            ...commitment.transport,
            originZone: zoneOf(
              commitment.transport.origin,
              commitment.transport.originZone,
            ),
            destinationZone: zoneOf(
              commitment.transport.destination,
              commitment.transport.destinationZone,
            ),
          },
        }
      : commitment,
  );
}
