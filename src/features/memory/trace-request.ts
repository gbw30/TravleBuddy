// What the form "Ask where a place fact comes from" asks for (TB-TRU-08), and
// how long a request is kept (TB-TRU-10). Safe to import in the browser.
import { z } from "zod";

export const TRACE_TITLE = "Ask where a place fact comes from";

/** The kinds of fact a traveller can ask about, in the order the form shows them. */
export const TRACE_ABOUT = ["hours", "food", "reason", "other"] as const;
export type TraceAbout = (typeof TRACE_ABOUT)[number];
export const TRACE_ABOUT_LABELS: Record<TraceAbout, string> = {
  hours: "Opening hours",
  food: "Food rules",
  reason: "The reason on its card",
  other: "Something else",
};

export const TRACE_NOTE_HINT = "Don’t include personal details.";
/** For an account the answer could not be sent to. */
export const TRACE_NO_ADDRESS =
  "Your account has no email address, so nobody could answer a question from here.";
/** For an account with TRACE_OPEN_MAX requests open. */
export const TRACE_TOO_MANY =
  "Five of your questions are still waiting for an answer. You can ask another one when one of them has been answered.";
/** The longest note, in characters. */
export const TRACE_NOTE_MAX = 300;

/** An open request is overdue after this many days. It is not deleted. */
export const TRACE_OVERDUE_DAYS = 30;
/** A request is deleted this many days after its answer. */
export const TRACE_KEPT_DAYS = 90;
/** The most requests one account can have open at once, over all its trips. */
export const TRACE_OPEN_MAX = 5;

export const traceRequestSchema = z.object({
  tripId: z.string().min(1).max(80),
  placeId: z.string().min(1).max(80),
  about: z.enum(TRACE_ABOUT),
  note: z
    .string()
    .trim()
    .max(TRACE_NOTE_MAX)
    .nullish()
    .transform((value) => value || null),
});
export type TraceRequestInput = z.infer<typeof traceRequestSchema>;

/** A trip or a place as the form names it. */
export type TraceChoice = { id: string; name: string };
/** What the page hands the form. The places are fetched once a trip is chosen. */
export type TraceFormData = {
  /** The traveller's trips, latest first. */
  trips: TraceChoice[];
  /** Where the answer goes. Null: the account has no address, so none can be sent. */
  email: string | null;
};
