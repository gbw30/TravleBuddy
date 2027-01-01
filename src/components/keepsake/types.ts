import type { PlaceKind, PlaceLinks } from "@/features/places/contracts";

import type { SamplePhoto } from "./photo-credit";

/** What a postcard needs to know about a place. Null means unknown, never a guess. */
export type CardPlace = {
  id: string;
  name: string;
  essentials: string;
  summary: string;
  reason: string;
  address: string;
  hours: string | null;
  priceLevel: 1 | 2 | 3 | 4 | null;
  rating: number | null;
  photo: string | null;
  photoCredit: SamplePhoto | null;
  /** Null for a sample place. */
  links: PlaceLinks | null;
  hoursDoubt: string | null;
  /** A place the traveller added by hand: the one kind they may remove. */
  own?: boolean;
  /** Its kind in the data. Missing on the prototype's sample places. */
  kind?: PlaceKind;
  /**
   * Where it sits in the day (TB-CRD-04): its slot when picked, otherwise what
   * picking it would mean. Missing for a place in no slot.
   */
  inDay?: { picked: boolean; text: string };
  /** On the shelf only: why the plan put it there, or null when the traveller saved it. */
  shelfReason?: string | null;
};

/** "Temple · 25 min by train" gives "Temple". */
export function placeKind(place: Pick<CardPlace, "essentials">): string {
  return place.essentials.split(" · ")[0];
}
