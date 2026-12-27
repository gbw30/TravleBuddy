"use client";

import { useState } from "react";

import { BuildReportPanel } from "@/components/keepsake/build-report";
import { row, sheet, Sure } from "@/components/keepsake/profile-parts";
import {
  cardTitle,
  chipLarge,
  eyebrow,
  quiet,
} from "@/components/keepsake/styles";
import {
  TOPIC_NAMES,
  sourceWords,
  type ProfileEntry,
} from "@/features/memory/contracts";

// The landing page's working samples: fixed data, no requests.

/** A question the planner asks, with its answer chips. */
export function QuestionDemo() {
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="rounded-card bg-card p-5 shadow-sheet md:p-6">
      <p id="sample-question" className="font-serif text-[19px] italic">
        How packed should the days be?
      </p>
      <div
        role="group"
        aria-labelledby="sample-question"
        className="mt-4 flex flex-wrap gap-2.5"
      >
        {["Relaxed", "Balanced", "Packed"].map((answer) => (
          <button
            key={answer}
            type="button"
            className={chipLarge}
            aria-pressed={picked === answer}
            onClick={() => setPicked(answer)}
          >
            {answer}
          </button>
        ))}
      </div>
    </div>
  );
}

const remembered: (ProfileEntry & { label: string })[] = [
  {
    topic: "dietary_rules",
    value: "vegetarian",
    label: "Vegetarian",
    sureness: "always",
    source: { type: "told" },
  },
  {
    topic: "pace",
    value: "relaxed",
    label: "Relaxed",
    sureness: "think",
    source: { type: "trip", tripId: "sample", tripTitle: "Kyoto in autumn" },
  },
];

export function MemoryDemo() {
  const [entries, setEntries] = useState(remembered);
  return (
    <>
      <ul aria-label="Sample profile entries" className={sheet}>
        {entries.map((entry) => (
          <li key={entry.topic} className={row}>
            <p className={eyebrow}>{TOPIC_NAMES[entry.topic]}</p>
            <h3 className={`mt-1 ${cardTitle}`}>{entry.label}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
              <Sure sureness={entry.sureness} />
              <span>{sourceWords(entry.source)}</span>
              <button
                type="button"
                className={`${quiet} ml-auto`}
                aria-label={`Remove ${entry.label}`}
                onClick={() =>
                  setEntries((list) => list.filter((item) => item !== entry))
                }
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-3 empty:mt-0">
        {entries.length < remembered.length && (
          <button
            type="button"
            className={quiet}
            onClick={() => setEntries(remembered)}
          >
            Put the sample entries back
          </button>
        )}
      </p>
    </>
  );
}

const nothing = () => {};

/** The real report panel as a figure: its controls need a trip, so they are hidden. */
export function ReportDemo() {
  return (
    <div className="[&_a]:hidden [&_button]:hidden [&_p:has(>button)]:hidden [&>section]:mb-0">
      <BuildReportPanel
        tripId="sample"
        headline={false}
        problem={null}
        onChoose={nothing}
        onContinue={nothing}
        onHide={nothing}
        report={{
          building: false,
          days: [],
          built: [
            "3 days in Tokyo, planned around 3 things already decided.",
            "I chose 6 places: 4 to see and 2 to eat at.",
          ],
          assumed: [{ line: "Pace: balanced, as you did not say.", step: 4 }],
          unfitted: [
            {
              line: "Nezu Museum is on your shelf. You saved it for later.",
              slotId: null,
            },
          ],
          unsure: [
            {
              line: "I do not know the opening hours of Yanaka Cemetery avenue. Check before you go.",
              slotId: null,
            },
          ],
        }}
      />
    </div>
  );
}
