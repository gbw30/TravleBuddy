import type { CardRecord } from "./card-store";

// Who chose a place that is in the plan, from the record of cards and what a
// Quick plan build put where (TB-RSN-05). Pure. "You chose this" is the most
// the traveller can be told, so a doubt always goes to the lesser claim.

/**
 * - `agent`: a build chose it, and it is still where the build put it.
 * - `traveller`: they found it by their own search, or added it by hand.
 * - `suggested`: the agent showed it on a card, and the traveller picked it.
 * - `moved`: a build chose it, and the traveller put it where it is now.
 * - `unknown`: the record cannot tell, so nothing may be claimed.
 */
export type WhoChose =
  | "agent"
  | "traveller"
  | "suggested"
  | "moved"
  | "unknown";

/** Where a card was shown when it answered the traveller's own search or entry, not a slot's proposal. */
export const OWN_SEARCH = "search";

const BUILD = "build:";
/** Where a place is recorded that a build put in this slot itself. */
export const buildSlot = (slotId: string) => `${BUILD}${slotId}`;

/** One time a place was put in a slot, by a build or by the traveller's pick. */
type Take = { slotId: string; at: number; by: "build" | "pick" | "unclear" };

/**
 * Who chose the place now in `slotId`. What counts is the take that put it
 * there, and for a pick how the place had come up by then. Moves and undos
 * are not recorded, so where more than one take can have led to the slot,
 * something is claimed only if it is true of each.
 */
export function whoChose(
  {
    slotId,
    placeId,
    own,
    standsIn,
  }: {
    slotId: string;
    placeId: string;
    /** The traveller entered the place by hand. */
    own: boolean;
    /** Every slot that holds the place now. */
    standsIn: string[];
  },
  /**
   * What the build's progress says it put where, by slot; null when the trip
   * never had a build. It forgets places that were moved, and is all there is
   * of a build from before `recordBuilt`.
   */
  built: Record<string, string> | null,
  /** The record of this place, and of every place in `built`. */
  record: CardRecord[],
): WhoChose {
  const events = record
    .filter((event) => event.placeId === placeId)
    .map((event) => ({ ...event, at: event.createdAt.getTime() }))
    .sort((a, b) => a.at - b.at);
  const isBuild = (event: { slotId: string }) => event.slotId.startsWith(BUILD);

  const unrecorded = Object.entries(built ?? {}).filter(
    ([slot, id]) =>
      !record.some(
        (event) => event.placeId === id && event.slotId === buildSlot(slot),
      ),
  );
  /** Every build is on record, so a place without one was never built. */
  const allRecorded =
    built === null || (unrecorded.length === 0 && record.some(isBuild));
  const unrecordedHere = unrecorded.flatMap(([slot, id]) =>
    id === placeId ? [slot] : [],
  );

  const takes: Take[] = [
    ...unrecordedHere.map(
      (slot): Take => ({
        slotId: slot,
        at: -Infinity,
        by: "build",
      }),
    ),
    ...events.flatMap((event): Take[] =>
      event.action === "PICKED"
        ? [
            {
              slotId: event.slotId,
              at: event.at,
              // A build and a pick for one slot, and no telling which was last.
              by: unrecordedHere.includes(event.slotId) ? "unclear" : "pick",
            },
          ]
        : isBuild(event)
          ? [
              {
                slotId: event.slotId.slice(BUILD.length),
                at: event.at,
                by: "build",
              },
            ]
          : [],
    ),
  ];

  const says = (take: Take): WhoChose => {
    if (take.by === "unclear") return "unknown";
    if (take.by === "build") return take.slotId === slotId ? "agent" : "moved";
    const before = events.filter(
      (event) => event.action === "PRESENTED" && event.at <= take.at,
    );
    // Shown on a card by then: a suggestion, even if they had found it too.
    if (before.some((e) => !isBuild(e) && e.slotId !== OWN_SEARCH))
      return "suggested";
    // Searches were not recorded at first. Without any build, a place never
    // shown can only be the traveller's own find.
    const found =
      own || built === null || before.some((e) => e.slotId === OWN_SEARCH);
    if (before.some(isBuild)) return found ? "unknown" : "moved";
    return found && allRecorded ? "traveller" : "unknown";
  };

  const lastAt = (slot: string) =>
    takes.filter((take) => take.slotId === slot).at(-1);
  const here = lastAt(slotId);
  // The last take of another slot that still holds the place explains that
  // slot, not this one.
  const explained = new Set(
    standsIn.filter((slot) => slot !== slotId).map(lastAt),
  );
  const others = takes.filter((take) => !explained.has(take));
  const led = here
    ? [here, ...others.filter((t) => t.slotId !== slotId && t.at > here.at)]
    : others.length > 0
      ? others
      : takes;
  const claims = new Set(led.map(says));
  return claims.size === 1 ? [...claims][0] : "unknown";
}
