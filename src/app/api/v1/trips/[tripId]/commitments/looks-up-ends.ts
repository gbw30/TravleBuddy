import { commitmentInputSchema } from "@/features/trips/contracts";

/**
 * A ticket sent with both its ends counts as a lookup, because each may be
 * looked up in the city search (TB-SYS-16). Any other save is only an API call.
 */
export async function looksUpEnds(request: Request) {
  const body = await request
    .clone()
    .json()
    .catch(() => null);
  const { data } = commitmentInputSchema.safeParse(body?.commitment);
  return data?.origin && data.destination ? ("lookups" as const) : null;
}
