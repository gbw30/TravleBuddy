import Link from "next/link";
import type { ReactNode } from "react";

import type { BuildReport, ReportLine } from "@/use-cases/plan-snapshot";

import { dayLabel } from "./format";
import { buttonSecond, cardTitle, panel, quiet, sectionTitle } from "./styles";

/** One line of the report, with what can be done about it at its end. */
function Line({ line, children }: { line: string; children?: ReactNode }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-1">
      <span>{line}</span>
      {children}
    </li>
  );
}

function Part({
  title,
  id,
  none,
  children,
}: {
  title: string;
  /** The first part's heading takes the focus from the link above the days. */
  id?: string;
  none: string;
  children: ReactNode[];
}) {
  return (
    <div className="border-t border-ink/12 pt-[18px] pb-3.5 first:border-t-0">
      <h3
        id={id}
        tabIndex={id ? -1 : undefined}
        className="scroll-mt-6 font-headline text-[22px] leading-[1.1] tracking-serif"
      >
        {title}
      </h3>
      {children.length === 0 ? (
        <p className="mt-2">{none}</p>
      ) : (
        <ul className="mt-2">{children}</ul>
      )}
    </div>
  );
}

/**
 * The agent's report of a finished build, beside the days (PRD 11.4). What it
 * built is the line under the plan's headline. An archived trip cannot change,
 * so its report offers nothing to change.
 */
export function PlanReport({
  tripId,
  report,
  readOnly,
  onChoose,
  onHide,
}: {
  tripId: string;
  report: BuildReport;
  readOnly: boolean;
  onChoose: (slotId: string) => void;
  onHide: () => void;
}) {
  const choosable = ({ line, slotId }: ReportLine) => (
    <Line key={line} line={line}>
      {slotId && !readOnly && (
        <button
          type="button"
          className={quiet}
          aria-label={`Let me choose. ${line}`}
          onClick={() => onChoose(slotId)}
        >
          Let me choose
        </button>
      )}
    </Line>
  );
  return (
    <section
      data-qa="build-report"
      data-building={false}
      aria-label="About this plan"
      className={`${panel} px-[18px] pt-1 pb-5 text-[14px] leading-[1.45] min-[701px]:px-6`}
    >
      <Part
        id="report-heading"
        title="What I assumed"
        none="Nothing: you answered everything I went by."
      >
        {report.assumed.map(({ line, step }) => (
          <Line key={line} line={line}>
            {!readOnly && (
              <Link
                href={`/trips/${tripId}/brief?step=${step}`}
                className={quiet}
                aria-label={`Change. ${line}`}
              >
                Change
              </Link>
            )}
          </Line>
        ))}
      </Part>
      <Part title="What I could not fit" none="Nothing was left over.">
        {report.unfitted.map(choosable)}
      </Part>
      <Part title="Where I was unsure" none="Nowhere this time.">
        {report.unsure.map(choosable)}
      </Part>
      {!readOnly && (
        <p className="border-t border-ink/12 pt-4">
          <button type="button" className={buttonSecond} onClick={onHide}>
            Hide this report
          </button>
        </p>
      )}
    </section>
  );
}

/** A Quick plan build on the trip page while it runs (PRD 11.3). */
export function BuildProgress({
  report,
  problem,
  onContinue,
  headline = true,
}: {
  report: BuildReport;
  /** Why the build stopped, when it did. */
  problem: string | null;
  onContinue: () => void;
  /** False while a question is the page's headline. */
  headline?: boolean;
}) {
  const working = report.days.find((day) => !day.built)?.day;
  return (
    <section
      data-qa="build-report"
      data-building
      aria-labelledby="report-heading"
      className={`${panel} mb-12 p-6 max-[701px]:mt-4 md:p-8`}
    >
      <h2 id="report-heading" className={headline ? sectionTitle : cardTitle}>
        Building your trip
      </h2>
      <p className="mt-3 text-[17px] text-ink/80">
        One day at a time. You can leave and come back; I keep what is built.
      </p>
      <ol aria-live="polite" className="mt-5 space-y-2 text-[15px]">
        {report.days.map((day) => (
          <li
            key={day.day}
            className="flex flex-wrap justify-between gap-x-4 rounded-photo border border-ink/10 px-4 py-2.5"
          >
            <span>{`Day ${day.day}, ${dayLabel(day.date)}`}</span>
            <span className="font-sans text-[13px] text-muted">
              {day.built
                ? "built"
                : day.day === working && !problem
                  ? "working on it…"
                  : "to come"}
            </span>
          </li>
        ))}
      </ol>
      {problem && (
        <p role="alert" className="mt-4 text-[15px] text-stamp">
          {problem}{" "}
          <button type="button" className={quiet} onClick={onContinue}>
            Continue building
          </button>
        </p>
      )}
    </section>
  );
}
