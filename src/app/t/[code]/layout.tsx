import type { Metadata } from "next";
import { getAdminClient } from "@/lib/server/push";

// The join link is the first thing every invited player sees - usually as a
// text message preview. Show the tournament's own name on it.
export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const joinCode = decodeURIComponent(code).trim().toUpperCase();
  const admin = getAdminClient();
  type TripPreview = { name?: string; location?: string; dates?: string };
  let trip: TripPreview | null = null;
  if (admin && /^[A-Z0-9-]{2,24}$/.test(joinCode)) {
    const { data } = await admin.from("trips").select("name,location,dates").eq("join_code", joinCode).maybeSingle();
    trip = (data as TripPreview | null) ?? null;
  }
  const title = trip?.name ? `Join ${trip.name} on TourneyBirdie` : "Join the tournament on TourneyBirdie";
  const where = [trip?.location, trip?.dates].filter(Boolean).join(" · ");
  const description = `${where ? `${where}. ` : ""}Tap to join with code ${joinCode} - pick your bird, set your handicap, and you're in.`;
  return {
    // The browser tab just names the tournament; the "Join ..." wording is
    // for the link preview people see in a text.
    title: trip?.name ? `${trip.name} - TourneyBirdie` : "TourneyBirdie",
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [{ url: "/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: ["/og.png"] },
  };
}

export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return children;
}
