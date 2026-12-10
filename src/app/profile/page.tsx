"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Settings } from "lucide-react";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { useAuth } from "@/features/auth/AuthContext";
import { useBirdieBoss } from "@/features/account/birdieBoss";
import { AvatarFrame } from "@/features/cosmetics/AvatarFrame";
import { frameById } from "@/features/cosmetics/frames";
import { useCosmetics } from "@/features/cosmetics/useCosmetics";
import { getSupabaseClient } from "@/lib/supabase/client";
import { BrandHeaderMark } from "@/features/trip/components/Brand";
import { AccountMenu } from "@/features/account/AccountMenu";
import { useProfile } from "@/features/profile/useProfile";
import { ProfileStatsView } from "@/features/profile/ProfileStatsView";

// Profile is about you: your bird, your record, your people, your trips.
// Everything about how the app behaves lives in Settings (the gear).

type Profile = {
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  city: string | null;
  state: string | null;
  avatar_id: string | null;
  founding_flock?: boolean | null;
};

export default function ProfilePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const { isBoss } = useBirdieBoss();
  const { frameId } = useCosmetics();

  // Membership moved to Settings. A Stripe return still aimed here (a
  // checkout started before this change) lands on the right screen.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("upgraded");
    if (v) router.replace(`/settings/membership?upgraded=${encodeURIComponent(v)}`);
  }, [router]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/");
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    (async () => {
      let p = await supabase
        .from("profiles")
        .select("first_name,last_name,username,city,state,avatar_id,founding_flock")
        .eq("id", user.id)
        .maybeSingle();
      // Older database without the founding column.
      if (p.error) {
        p = (await supabase
          .from("profiles")
          .select("first_name,last_name,username,city,state,avatar_id")
          .eq("id", user.id)
          .maybeSingle()) as typeof p;
      }
      if (active) setProfile((p.data as Profile) ?? null);
    })();
    return () => {
      active = false;
    };
  }, [user, loading, router]);

  if (loading || !user) {
    return <LoadingScreen />;
  }

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ");
  const location = [profile?.city, profile?.state].filter(Boolean).join(", ") || null;

  return (
    <div className="min-h-screen bg-[#f7f6f1]">
      <header className="relative z-50 border-b border-sand-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <BrandHeaderMark />
          <div className="flex items-center gap-2">
            <Link
              href="/settings"
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-sand-100 bg-white text-fairway-900 shadow-sm"
            >
              <Settings className="h-5 w-5" />
            </Link>
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-5 py-8">
        {/* Hero */}
        <div className="overflow-hidden rounded-3xl border border-line shadow-sm">
          <div className="relative bg-gradient-to-br from-fairway-900 to-fairway-700 px-6 py-7">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 85% -10%, rgba(243,181,10,.35), transparent 55%)",
              }}
            />
            <div className="relative flex flex-col items-center text-center">
              <AvatarFrame
                frameId={frameId}
                avatarId={profile?.avatar_id}
                name={fullName || user.email}
                size={108}
              />
              <h1 className="mt-3 font-anton text-3xl tracking-tight text-white">
                {fullName || "Your profile"}
              </h1>
              <p className="text-sm font-semibold text-mint">
                {profile?.username ? `@${profile.username}` : ""}
                {profile?.username && location ? " · " : ""}
                {location ?? ""}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                {isBoss ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1d1402] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-accent">
                    👑 Birdie Boss
                  </span>
                ) : null}
                {profile?.founding_flock ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                    🪶 Founding Flock
                  </span>
                ) : null}
                <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                  {frameById(frameId).name} border
                </span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-[1fr_auto]">
            <button
              type="button"
              onClick={() => router.push("/locker")}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-accent to-[#e09a06] px-5 py-4 font-black text-[#1d1402] transition active:brightness-95"
            >
              Change look
              <ChevronRight className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => router.push("/profile/edit")}
              className="border-l border-[#e09a06] bg-[#fff7e0] px-5 py-4 font-black text-[#1d1402] transition active:brightness-95"
            >
              Edit profile
            </button>
          </div>
        </div>

        {/* Their golf: record, scoring, partners and rivals, every tournament. */}
        <MyGolf userId={user.id} />
      </main>
    </div>
  );
}

function MyGolf({ userId }: { userId: string }) {
  const prof = useProfile(userId);
  return (
    <section>
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-xs font-black uppercase tracking-wide text-slate-400">Your golf</h2>
        <Link href="/friends" className="text-xs font-black text-fairway-900">
          Friends ›
        </Link>
      </div>
      {prof.loading && !prof.data ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-28 animate-pulse rounded-3xl bg-white" />
          <div className="h-40 animate-pulse rounded-3xl bg-white" />
        </div>
      ) : prof.data && prof.data.access === "full" ? (
        <ProfileStatsView stats={prof.data.stats} self viewerId={prof.data.viewerId} subjectName={prof.data.identity.name} />
      ) : (
        <div className="rounded-3xl border border-sand-200 bg-white p-4">
          <p className="text-[13px] font-bold text-slate-500">{prof.error ?? "Your stats couldn't load."}</p>
          <button type="button" onClick={prof.reload} className="mt-2 text-[13px] font-black text-fairway-900">
            Try again
          </button>
        </div>
      )}
    </section>
  );
}
