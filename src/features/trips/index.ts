// The Trips service interface: trips, their facts, and fixed commitments.
// Browser code imports ./contracts instead.
export {
  addCommitment,
  commitmentsFull,
  removeCommitment,
  updateCommitment,
  type CommitmentsResult,
  type TicketEndZones,
} from "./commitment-store";
export {
  advanceTripRevision,
  lockTripForAction,
  tripForAction,
} from "./revision";
export { placeName } from "./contracts";
export { factsFromTickets, placeKey, titleForRoute, tripCity } from "./tickets";
export { findEditable, type Refused } from "./trip-access";
export { todayIn } from "./trip-state";
export {
  createTrip,
  getTrip,
  listFinishedTrips,
  listTrips,
  removeTrip,
  renameTrip,
  saveTripFacts,
  setPlanFinished,
  setPlanningMode,
  setTripArchived,
  datesBackwards,
  type NewTrip,
} from "./trip-store";
