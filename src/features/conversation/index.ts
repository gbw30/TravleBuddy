// The Conversation service's server interface: the script, the saved
// conversation, the rule-based reader and the AI model boundary. Shapes live in `./contracts`, which browser
// code imports directly.
export {
  appendMessages,
  lastQuestionTopic,
  readLastMessage,
  readConversation,
  readSkippedFacts,
  skipFact,
  type NewMessage,
} from "./conversation-store";
export {
  costUsd,
  monthlyCapUsd,
  underCap,
  usageMonth,
  type TokenUsage,
} from "./model/budget";
export { aiMode, modelCall, wordingMode, type ModelCall } from "./model/mode";
export { addUsage, readUsage } from "./model/usage-store";
export {
  MODEL,
  readTypedInput,
  type ModelReading,
  type TypedInput,
} from "./model/read-typed";
export {
  checkWording,
  CLAIM_WORDS,
  type WordingCheck,
} from "./model/word-check";
export { wordSentences, WORDING_BUDGET_MS, type Wording } from "./model/word";
export { readAnswerByRule } from "./read-answer";
export {
  allowedValues,
  nextQuestion,
  QUESTIONS,
  readiness,
  TASTE_DEFAULTS,
  type Readiness,
  type ScriptState,
} from "./script";
export {
  decide,
  decideDifference,
  OFFER_ASK,
  OFFER_ASKS,
  intentOfTap,
  labelsOf,
  readinessNote,
  stateAfter,
  type Change,
  type Decision,
} from "./turn";
export {
  readCardWordings,
  readWordings,
  recordWordings,
  RETRIED,
  type CardWording,
  type ShownWording,
  type WordingRow,
} from "./wording-store";
