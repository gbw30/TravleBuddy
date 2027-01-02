import {
  TRACE_NO_ADDRESS,
  TRACE_TOO_MANY,
  traceRequestSchema,
} from "@/features/memory/contracts";
import { askForTrace, tracePlaces } from "@/use-cases/trace-requests";

import { json, readBody, withUser } from "../../respond";

/** The places of one of the traveller's trips (`?tripId=`), for the form that asks about one. */
export const GET = withUser(async (userId, request) => {
  const tripId = traceRequestSchema.shape.tripId.safeParse(
    new URL(request.url).searchParams.get("tripId"),
  );
  if (!tripId.success) {
    return json({ error: "invalid_request", issues: tripId.error.issues }, 422);
  }
  const places = await tracePlaces(userId, tripId.data);
  return places ? json({ places }) : json({ error: "not_found" }, 404);
});

/** Asks where a fact about a place comes from. A person answers by email (TB-TRU-08). */
export const POST = withUser(async (userId, request) => {
  const body = await readBody(request, traceRequestSchema);
  if ("response" in body) return body.response;
  const outcome = await askForTrace(userId, body.data);
  if (outcome === "not_found") return json({ error: "not_found" }, 404);
  if (outcome === "no_address") {
    return json({ error: "refused", message: TRACE_NO_ADDRESS }, 409);
  }
  if (outcome === "too_many") {
    return json({ error: "refused", message: TRACE_TOO_MANY }, 409);
  }
  return json({ sent: true }, 201);
});
