"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { changeTrip } from "@/lib/trip-api";

import { quiet } from "./styles";
import { useKeepFocus } from "./use-keep-focus";

const words = {
  finish: "Mark the plan as finished",
  reopen: "Reopen the plan",
  restore: "Restore this trip",
};

/** Marks the plan finished, reopens it (TB-HOM-05), or restores an archived trip. */
export function PlanStateButton({
  tripId,
  revision,
  action,
  className = quiet,
}: {
  tripId: string;
  revision: number;
  action: keyof typeof words;
  className?: string;
}) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  // Held until the page has read the trip again, and with it the new state.
  const [reading, startReading] = useTransition();
  const busy = sending || reading;
  useKeepFocus(busy);
  const [problem, setProblem] = useState<string | null>(null);

  async function toggle() {
    setSending(true);
    const result = await changeTrip(tripId, revision, "PATCH", { action });
    setSending(false);
    setProblem(result.ok ? null : result.message);
    startReading(() => router.refresh());
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={toggle}
        className={className}
      >
        {words[action]}
      </button>
      <p
        role="status"
        className="font-sans text-[13px] text-stamp empty:hidden"
      >
        {problem}
      </p>
    </>
  );
}
