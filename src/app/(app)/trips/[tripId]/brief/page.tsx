import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BriefSteps } from "@/components/keepsake/brief-steps";
import { requireUser } from "@/lib/authorization";
import { openingStep } from "@/use-cases/brief-view";
import { loadBrief } from "@/use-cases/save-brief";

export const metadata: Metadata = { title: "Trip brief" };

/** The trip brief of Quick plan (PRD 11.1). `?step=3` opens it at a step. */
export default async function BriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ step?: string | string[] }>;
}) {
  const userId = await requireUser();
  const { tripId } = await params;
  const { step } = await searchParams;
  const brief = await loadBrief(userId, tripId);
  if (!brief) notFound();
  // An archived trip refuses changes; its page says how to restore it.
  if (brief.archived) redirect(`/trips/${tripId}`);

  return (
    <main className="py-8 md:py-12">
      <BriefSteps
        key={tripId}
        initial={brief}
        startAt={openingStep(
          brief,
          typeof step === "string" ? step : undefined,
        )}
      />
    </main>
  );
}
