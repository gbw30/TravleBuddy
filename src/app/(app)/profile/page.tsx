import type { Metadata } from "next";

import { ProfileBook } from "@/components/keepsake/profile-book";
import { requireUser } from "@/lib/authorization";
import { getRates } from "@/lib/currency";
import { loadProfile } from "@/use-cases/profile";
import { loadShaped } from "@/use-cases/shaped";

export const metadata: Metadata = { title: "Profile" };

/** The personal profile: everything the site believes about the traveller (PRD 12.5). */
export default async function ProfilePage() {
  const userId = await requireUser();
  // The rates are for the daily budget; without them it stays in yen.
  const [profile, rates, shaped] = await Promise.all([
    loadProfile(userId),
    getRates(),
    loadShaped(userId),
  ]);
  return (
    <main>
      <ProfileBook initial={profile} rates={rates} shaped={shaped} />
    </main>
  );
}
