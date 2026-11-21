import { z } from "zod";

import { PACES } from "@/features/itinerary/contracts";
import { tripFactsSchema } from "@/features/trips/contracts";
import { previewFactsChange } from "@/use-cases/facts-change";

import { json, readBody, withUser } from "../../../../respond";

type Context = { params: Promise<{ tripId: string }> };

const bodySchema = z.object({
  facts: tripFactsSchema.optional(),
  pace: z.enum(PACES).optional(),
});

/**
 * The picks a change to the trip's facts or pace would move off their day,
 * for the trip facts drawer to name before it saves (F2). Changes nothing.
 */
export const POST = withUser<Context>(async (userId, request, context) => {
  const { tripId } = await context.params;
  const body = await readBody(request, bodySchema);
  if ("response" in body) return body.response;
  const displaced = await previewFactsChange(userId, tripId, body.data);
  return displaced ? json({ displaced }) : json({ error: "not_found" }, 404);
});
