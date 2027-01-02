import { commitmentActionSchema } from "@/features/trips/contracts";
import { addTripCommitment } from "@/use-cases/add-commitment";

import { outcomeResponse, readBody, withUser } from "../../../respond";
import { looksUpEnds } from "./looks-up-ends";

type Context = { params: Promise<{ tripId: string }> };

/** Adds a fixed commitment. Answers every commitment of the trip and the clashes among them. */
export const POST = withUser<Context>(async (userId, request, context) => {
  const { tripId } = await context.params;
  const body = await readBody(request, commitmentActionSchema);
  if ("response" in body) return body.response;

  const { commitment, ...control } = body.data;
  return outcomeResponse(
    await addTripCommitment(userId, tripId, commitment, control),
    true,
  );
}, looksUpEnds);
