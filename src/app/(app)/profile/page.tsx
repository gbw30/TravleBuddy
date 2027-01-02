import type { Metadata } from "next";

import { PhotoCredit } from "@/components/keepsake/photo-credit";
import { ProfileBook } from "@/components/keepsake/profile-book";
import { ownPhoto, TripPhoto } from "@/components/keepsake/trip-photo";
import { listTrips } from "@/features/trips";
import { requireUser } from "@/lib/authorization";
import { getRates } from "@/lib/currency";
import { loadProfile } from "@/use-cases/profile";
import { loadShaped } from "@/use-cases/shaped";
import { loadTraceForm } from "@/use-cases/trace-requests";

export const metadata: Metadata = { title: "Profile" };

/** The personal profile: everything the site believes about the traveller (PRD 12.5). */
export default async function ProfilePage() {
  const userId = await requireUser();
  // The rates are for the daily budget; without them it stays in yen.
  const [profile, rates, shaped, trace, trips] = await Promise.all([
    loadProfile(userId),
    getRates(),
    loadShaped(userId),
    loadTraceForm(userId),
    listTrips(userId),
  ]);
  const { photo, city } = ownPhoto(trips, userId);
  return (
    <main>
      <TripPhoto
        photo={photo}
        className="mt-[22px] h-[400px] max-[700px]:h-[230px]"
      />
      <ProfileBook
        initial={profile}
        rates={rates}
        shaped={shaped}
        trace={trace}
      />
      <p className="mx-auto mt-6 max-w-[66rem] text-[12px] text-muted">
        {city ? `Photo of ${city}: ` : "Photo: "}
        <PhotoCredit photo={photo.photo} />
      </p>
    </main>
  );
}
