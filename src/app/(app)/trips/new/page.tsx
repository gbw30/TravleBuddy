import type { Metadata } from "next";

import { StartTrip } from "@/components/keepsake/start-trip";
import { requireUser } from "@/lib/authorization";

export const metadata: Metadata = { title: "Create" };

export default async function NewTripPage() {
  await requireUser();
  return (
    <main>
      <StartTrip />
    </main>
  );
}
