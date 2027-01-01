import type { Prisma } from "@/generated/prisma/client";

export function buildTripOwnerWhere(userId: string, tripId: string) {
  return {
    id: tripId,
    userId,
  };
}

/**
 * The address of an account, for an answer that goes only to its owner
 * (TB-TRU-09). Null when it has none. It lives here because a command can't
 * load authorization.ts, which needs a page's request.
 */
export async function accountEmail(
  client: Prisma.TransactionClient,
  userId: string,
): Promise<string | null> {
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  return user?.email || null;
}
