"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { noteIn, type AssumedCity } from "@/features/itinerary/contracts";
import type { CommitmentDto } from "@/features/trips/contracts";
import { callApi, changeTripAt } from "@/lib/trip-api";

import { longDayAndMonth } from "./format";
import { quiet } from "./styles";

type Decided = {
  tripId: string;
  commitments: CommitmentDto[];
};
type Corrections = Decided & {
  /** Notes the one just corrected, until its row in the other city is drawn. */
  move: (commitmentId: string) => void;
  /** Whether that is this one. True once. */
  hasMoved: (commitmentId: string) => boolean;
};

const Corrections = createContext<Corrections | null>(null);

/** Lets the rows of the plan inside it correct a city the plan assumed. */
export function CityCorrections({
  tripId,
  commitments,
  children,
}: Decided & { children: ReactNode }) {
  const moving = useRef<string | null>(null);
  const value = useMemo(
    () => ({
      tripId,
      commitments,
      move: (commitmentId: string) => {
        moving.current = commitmentId;
      },
      hasMoved: (commitmentId: string) => {
        if (moving.current !== commitmentId) return false;
        moving.current = null;
        return true;
      },
    }),
    [tripId, commitments],
  );
  return <Corrections value={value}>{children}</Corrections>;
}

/** The change that says a thing is in `city`: all it holds, with the city added to its note. */
export function inCity(c: CommitmentDto, city: string) {
  return {
    kind: c.kind,
    title: c.title,
    date: c.date,
    startTime: c.startTime,
    endDate: c.endDate,
    endTime: c.endTime,
    timeShape: c.timeShape ?? null,
    reference: c.reference,
    note: noteIn(c.note, city),
    located: c.located,
  };
}

/**
 * Saves that a booking is in `other`. The change holds the whole booking, so
 * it is read again first: it is saved only over what the page shows, at the
 * revision just read, and never over a newer edit (TB-SYS-07).
 */
export async function saveInCity(
  tripId: string,
  shown: CommitmentDto,
  other: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const read = await callApi<{
    brief: { revision: number; commitments: CommitmentDto[] };
  }>(`/api/v1/trips/${tripId}/brief`, { method: "GET" });
  if (!read.ok) return read;
  const { revision, commitments } = read.data.brief;
  const now = commitments.find(({ id }) => id === shown.id);
  const held = (c: CommitmentDto) => JSON.stringify(inCity(c, other));
  if (!now || held(now) !== held(shown)) {
    return {
      ok: false,
      message:
        "This booking has changed. I have loaded the latest version; check it and press again.",
    };
  }
  return changeTripAt(
    tripId,
    revision,
    "PATCH",
    { commitment: inCity(now, other) },
    `/commitments/${shown.id}`,
  );
}

/**
 * Whether a row is the one that can move to the other city: the row of the
 * booking's own date, or the one that says it has no room. A stay's check-out
 * is a second row, which stays where it is.
 */
export const isMovingRow = (
  commitment: CommitmentDto | undefined,
  date: string | null,
) => date === null || commitment?.date === date;

/**
 * The row of something decided. Corrected to the other city it is drawn again
 * under another day, or under what has no room there: that day opens, and the
 * keyboard's focus follows it there. `date` is the day the row is on.
 */
export function useMovedRow(
  commitmentId: string,
  date: string | null,
  assumed: boolean,
) {
  const row = useRef<HTMLLIElement>(null);
  const corrections = useContext(Corrections);
  useEffect(() => {
    if (!row.current || assumed || !corrections) return;
    const its = corrections.commitments.find(({ id }) => id === commitmentId);
    if (!isMovingRow(its, date) || !corrections.hasMoved(commitmentId)) return;
    const active = document.activeElement;
    // The traveller has gone on to something else meanwhile.
    if (active && active !== document.body) return;
    const day = row.current.closest("details");
    if (day) day.open = true;
    row.current.tabIndex = -1;
    row.current.focus();
  });
  return row;
}

function Correct({
  commitment,
  other,
  tripId,
  move,
}: {
  commitment: CommitmentDto;
  other: string;
} & Pick<Corrections, "tripId" | "move">) {
  const router = useRouter();
  const [state, setState] = useState<"ready" | "saving" | "saved">("ready");
  const [problem, setProblem] = useState<string | null>(null);

  const words =
    state === "ready" ? `It is in ${other}` : `Moving it to ${other}`;

  async function correct() {
    if (state !== "ready") return;
    setState("saving");
    setProblem(null);
    const result = await saveInCity(tripId, commitment, other);
    if (result.ok) {
      move(commitment.id);
      setState("saved");
    } else {
      setProblem(result.message);
      setState("ready");
    }
    router.refresh();
  }

  return (
    <>
      {/* Never off, so that it keeps the keyboard's focus while it saves. */}
      <button
        type="button"
        aria-disabled={state !== "ready"}
        aria-label={`${words}: ${commitment.title}`}
        className={`${quiet} aria-disabled:no-underline`}
        onClick={() => void correct()}
      >
        {words}
      </button>
      <span role="alert" className="basis-full text-stamp empty:hidden">
        {problem}
      </span>
    </>
  );
}

/**
 * Under something decided on a date lived in two cities, when nothing says in
 * which: where the plan put it, and the way to say it is the other (TB-ITN-26).
 */
export function AssumedCityLine({
  commitmentId,
  ticket,
  city,
  other,
  date,
  byNote,
  readOnly,
}: AssumedCity & {
  commitmentId: string;
  ticket: boolean;
  readOnly: boolean;
}) {
  const corrections = useContext(Corrections);
  const commitment = corrections?.commitments.find(
    ({ id }) => id === commitmentId,
  );
  return (
    <div
      data-qa="assumed-city"
      className="mt-1 flex flex-wrap items-center gap-x-3 px-4 font-sans text-[13px] leading-[1.45] text-ink/80 [overflow-wrap:anywhere]"
    >
      <p>
        I put this in {city}. You are in both cities on {longDayAndMonth(date)}.
        {!readOnly &&
          !byNote &&
          (ticket
            ? ` If it leaves from ${other}, say so under Already decided.`
            : ` If it is in ${other}, name only that city in its title and note, under Already decided.`)}
      </p>
      {!readOnly && byNote && corrections && commitment && (
        <Correct
          commitment={commitment}
          other={other}
          tripId={corrections.tripId}
          move={corrections.move}
        />
      )}
    </div>
  );
}
