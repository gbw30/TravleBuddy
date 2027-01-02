// The Recommendations service interface: which places are offered for a
// slot, why, and the record of what the traveller did with each card.
// Browser code imports ./contracts instead.
export {
  readCardRecord,
  readDiscards,
  readPresented,
  recordBuilt,
  recordCard,
  recordDiscards,
  recordPresented,
} from "./card-store";
export { deniedRules, eatenAt, mayEatAt } from "./contracts";
export { OWN_SEARCH, whoChose, type WhoChose } from "./who-chose";
export {
  INTEREST_KINDS,
  noHistory,
  noTaste,
  proposeCards,
  toCard,
  toOwnCard,
  type CardHistory,
  type CardTaste,
  type HardLimits,
  type ProposeInput,
} from "./propose";
