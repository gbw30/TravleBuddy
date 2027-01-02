import { nominatimPaused, searchPlacesByName } from "./nominatim";
import {
  foodQuery,
  foodReach,
  overpassPaused,
  runOverpass,
  sightsQuery,
  sightsReach,
} from "./overpass";
import type { PlaceSource } from "./place-source";

/** OpenStreetMap: the first version's place provider (ADR-009). */
export const osmSource: PlaceSource = {
  origin: "OSM",
  metered: true,
  paused: (names) => (names ? nominatimPaused() : overpassPaused()),
  sights: (city, deadline) =>
    runOverpass(sightsQuery(city), sightsReach(city), deadline),
  foodNear: (_city, point, deadline) =>
    runOverpass(foodQuery(point), foodReach(point), deadline),
  byName: (city, text, deadline) => searchPlacesByName(text, city, deadline),
};
