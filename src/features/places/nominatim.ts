import tzLookup from "@photostructure/tz-lookup";

import { citySchema, type City, type FoundAddress } from "./contracts";
import { timeLeft, type Deadline } from "./deadline";
import { dietsFromOsmTags, keptTags, kindFromOsmTags } from "./kinds";
import { isPaused, politeFetch, ProviderBusyError } from "./osm-http";
import type { FoundPlace, Point } from "./place-source";

// OpenStreetMap's Nominatim, used as ADR-009 allows: on submit only, one
// request a second, identified, and every result saved by the caller.
const ENDPOINT = "https://nominatim.openstreetmap.org/search";

/** Whether the service asked for a pause: a search now would send nothing. */
export const nominatimPaused = () => isPaused(ENDPOINT);

function timeZoneAt(latitude: number, longitude: number): string | null {
  try {
    return tzLookup(latitude, longitude);
  } catch {
    return null;
  }
}

/**
 * Nominatim's reply as cities. The place's own `name` is used, because the
 * address calls it a city, a province or a municipality depending on the
 * country (Tokyo is a province, Sintra a municipality).
 */
export function citiesFromNominatim(reply: unknown): City[] {
  if (!Array.isArray(reply)) return [];

  const seen = new Set<string>();
  return reply.flatMap((item) => {
    const address = (item?.address ?? {}) as Record<string, unknown>;
    const name = typeof item?.name === "string" ? item.name : "";
    const region = [address.state, address.province, address.county].find(
      (part) => typeof part === "string" && part !== name,
    );
    const latitude = Number(item?.lat);
    const longitude = Number(item?.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const parsed = citySchema.safeParse({
      name,
      region: typeof region === "string" ? region : null,
      country: address.country,
      latitude,
      longitude,
      timeZone: timeZoneAt(latitude, longitude),
    });
    if (!parsed.success) return [];

    const key = `${parsed.data.name}|${parsed.data.region}|${parsed.data.country}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [parsed.data];
  });
}

/** One request, its wait in the queue included. */
const SEARCH_LIMIT_MS = 8_000;

async function search(
  params: Record<string, string>,
  deadline: Deadline = Infinity,
): Promise<unknown> {
  const timeoutMs = timeLeft(deadline, SEARCH_LIMIT_MS);
  if (timeoutMs === 0) throw new ProviderBusyError();
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    format: "jsonv2",
    limit: "5",
    "accept-language": "en",
    ...params,
  }).toString();
  const response = await politeFetch(url, { timeoutMs });
  return response.json();
}

/** Throws when the service cannot be reached or refuses the request. */
export async function searchNominatim(
  query: string,
  deadline?: Deadline,
): Promise<City[]> {
  return citiesFromNominatim(
    await search(
      { q: query, addressdetails: "1", featureType: "city" },
      deadline,
    ),
  );
}

/**
 * Nominatim's reply to a search by name as places. A result of a kind the
 * product does not plan with is kept as a sight: the traveller asked for it.
 */
export function placesFromNominatim(reply: unknown): FoundPlace[] {
  if (!Array.isArray(reply)) return [];
  return reply.flatMap((item) => {
    const extra = (item?.extratags ?? {}) as Record<string, string | undefined>;
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    const latitude = Number(item?.lat);
    const longitude = Number(item?.lon);
    if (
      !name ||
      !item?.osm_type ||
      !item?.osm_id ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      return [];
    }
    const tags = { ...extra, [String(item.category)]: item.type };
    return [
      {
        originRef: `${item.osm_type}/${item.osm_id}`,
        name: name.slice(0, 160),
        kind: kindFromOsmTags(tags) ?? "sight",
        latitude,
        longitude,
        address:
          typeof item.display_name === "string"
            ? item.display_name.slice(0, 240)
            : null,
        openingHours: extra.opening_hours?.slice(0, 400) ?? null,
        notable: Boolean(extra.wikidata || extra.wikipedia),
        ...dietsFromOsmTags(extra),
        tags: keptTags(tags),
        lastEditedAt: null,
      },
    ];
  });
}

/** Places near a point whose name matches. Throws when the service cannot answer. */
export async function searchPlacesByName(
  text: string,
  near: Point,
  deadline?: Deadline,
): Promise<FoundPlace[]> {
  const reach = 0.3;
  return placesFromNominatim(
    await search(
      {
        q: text,
        extratags: "1",
        bounded: "1",
        viewbox: [
          near.longitude - reach,
          near.latitude + reach,
          near.longitude + reach,
          near.latitude - reach,
        ].join(","),
      },
      deadline,
    ),
  );
}

/** Nominatim's reply to an address search. A result with no position or reference is dropped. */
export function addressesFromNominatim(reply: unknown): FoundAddress[] {
  if (!Array.isArray(reply)) return [];
  return reply.flatMap((item) => {
    const label =
      typeof item?.display_name === "string" ? item.display_name.trim() : "";
    const latitude = Number(item?.lat);
    const longitude = Number(item?.lon);
    if (
      !label ||
      !item?.osm_type ||
      !item?.osm_id ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      return [];
    }
    return [
      {
        label: label.slice(0, 240),
        latitude,
        longitude,
        ref: `${item.osm_type}/${item.osm_id}`.slice(0, 80),
      },
    ];
  });
}

/** Addresses in the square around a point. Throws when the service cannot answer. */
export async function searchAddresses(
  text: string,
  square: { west: number; north: number; east: number; south: number },
): Promise<FoundAddress[]> {
  return addressesFromNominatim(
    await search({
      q: text,
      bounded: "1",
      viewbox: [square.west, square.north, square.east, square.south].join(","),
    }),
  );
}
