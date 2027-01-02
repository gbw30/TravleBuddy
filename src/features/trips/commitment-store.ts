import type { Prisma } from "@/generated/prisma/client";

import { findClashes } from "./clashes";
import {
  TIME_SHAPES,
  type Clash,
  type CommitmentDto,
  type CommitmentInput,
} from "./contracts";
import { withCityZones } from "./tickets";
import { findEditable, type Refused } from "./trip-access";

type Tx = Prisma.TransactionClient;

/** More than a trip can hold; a guard against a runaway client, not a product limit. */
const MAX_COMMITMENTS = 100;

/** Whether a trip already holds as many commitments as it may. */
export const commitmentsFull = (count: number): boolean =>
  count >= MAX_COMMITMENTS;

export const commitmentSelect = {
  id: true,
  kind: true,
  title: true,
  date: true,
  startTime: true,
  endDate: true,
  endTime: true,
  timeShape: true,
  reference: true,
  note: true,
  transportMode: true,
  origin: true,
  destination: true,
  originTimeZone: true,
  destinationTimeZone: true,
  latitude: true,
  longitude: true,
  locatedRef: true,
  locatedAddress: true,
} satisfies Prisma.FixedCommitmentSelect;

export const commitmentOrder = [
  { date: "asc" },
  { startTime: "asc" },
  { createdAt: "asc" },
] satisfies Prisma.FixedCommitmentOrderByWithRelationInput[];

export type CommitmentRow = Prisma.FixedCommitmentGetPayload<{
  select: typeof commitmentSelect;
}>;

const dateOnly = (value: Date | null) =>
  value ? value.toISOString().slice(0, 10) : null;
const asDate = (value: string | null) =>
  value ? new Date(`${value}T00:00:00Z`) : null;

const toShape = (value: string | null) =>
  TIME_SHAPES.find((shape) => shape === value) ?? null;

export function toCommitmentDto(row: CommitmentRow): CommitmentDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    date: dateOnly(row.date),
    startTime: row.startTime,
    endDate: dateOnly(row.endDate),
    endTime: row.endTime,
    timeShape: toShape(row.timeShape),
    reference: row.reference,
    note: row.note,
    located:
      row.latitude !== null &&
      row.longitude !== null &&
      row.locatedRef &&
      row.locatedAddress
        ? {
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
            ref: row.locatedRef,
            address: row.locatedAddress,
          }
        : null,
    transportMode: row.transportMode,
    transport:
      row.transportMode && row.origin && row.destination
        ? {
            mode: row.transportMode,
            origin: row.origin,
            destination: row.destination,
            originZone: row.originTimeZone,
            destinationZone: row.destinationTimeZone,
          }
        : null,
  };
}

/** Every commitment of the trip after a change, with the clashes among them. */
export type CommitmentsResult = {
  commitments: CommitmentDto[];
  clashes: Clash[];
};

async function currentCommitments(
  tx: Tx,
  tripId: string,
): Promise<CommitmentsResult> {
  const rows = await tx.fixedCommitment.findMany({
    where: { tripId },
    select: commitmentSelect,
    orderBy: commitmentOrder,
  });
  const cities = await tx.tripDestination.findMany({
    where: { tripId },
    select: { city: true, timeZone: true },
  });
  const commitments = withCityZones(
    rows.map(toCommitmentDto),
    cities.map(({ city, timeZone }) => ({ name: city, timeZone })),
  );
  // Both sides of a clash are kept: the traveller decides (TB-FIX-06).
  return { commitments, clashes: findClashes(commitments) };
}

function rowData(input: CommitmentInput) {
  return {
    kind: input.kind,
    title: input.title,
    date: asDate(input.date),
    startTime: input.startTime,
    endDate: asDate(input.endDate),
    endTime: input.endTime,
    timeShape: input.timeShape,
    reference: input.reference,
    note: input.note,
    latitude: input.located?.latitude ?? null,
    longitude: input.located?.longitude ?? null,
    locatedRef: input.located?.ref ?? null,
    locatedAddress: input.located?.address ?? null,
    transportMode: input.transportMode,
  };
}

/** The time zone of each end of a ticket, as far as it is known. */
export type TicketEndZones = {
  originTimeZone: string | null;
  destinationTimeZone: string | null;
};

/**
 * A ticket's route. Ends that were not sent stay as they are. An end that was
 * sent is saved with the zone found for it or with none, never with the zone
 * of the end before it. Anything but a ticket has no route.
 */
function routeData(input: CommitmentInput, zones?: TicketEndZones) {
  if (input.kind === "TRANSPORT" && input.origin === undefined) {
    return { ...zones };
  }
  const routed = input.origin && input.destination;
  return {
    origin: input.origin ?? null,
    destination: input.destination ?? null,
    originTimeZone: (routed && zones?.originTimeZone) || null,
    destinationTimeZone: (routed && zones?.destinationTimeZone) || null,
  };
}

export async function addCommitment(
  tx: Tx,
  userId: string,
  tripId: string,
  input: CommitmentInput,
  zones?: TicketEndZones,
): Promise<Refused | "too_many" | CommitmentsResult> {
  const refused = await findEditable(tx, userId, tripId);
  if (refused) return refused;
  if (commitmentsFull(await tx.fixedCommitment.count({ where: { tripId } }))) {
    return "too_many";
  }
  await tx.fixedCommitment.create({
    data: { ...rowData(input), ...routeData(input, zones), tripId },
  });
  return currentCommitments(tx, tripId);
}

export async function updateCommitment(
  tx: Tx,
  userId: string,
  tripId: string,
  commitmentId: string,
  input: CommitmentInput,
  zones?: TicketEndZones,
): Promise<Refused | CommitmentsResult> {
  const refused = await findEditable(tx, userId, tripId);
  if (refused) return refused;
  const updated = await tx.fixedCommitment.updateMany({
    where: { id: commitmentId, tripId },
    data: { ...rowData(input), ...routeData(input, zones) },
  });
  if (updated.count !== 1) return "not_found";
  return currentCommitments(tx, tripId);
}

export async function removeCommitment(
  tx: Tx,
  userId: string,
  tripId: string,
  commitmentId: string,
): Promise<Refused | CommitmentsResult> {
  const refused = await findEditable(tx, userId, tripId);
  if (refused) return refused;
  const deleted = await tx.fixedCommitment.deleteMany({
    where: { id: commitmentId, tripId },
  });
  if (deleted.count !== 1) return "not_found";
  return currentCommitments(tx, tripId);
}
