"use client";

// Someone's golf profile: who they are, your record against them, and their
// career - for friends and anyone who's played a tournament with them.

import { fmtHcp } from "@/lib/format";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/AuthContext";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { BrandHeaderMark } from "@/features/trip/components/Brand";
import { AccountMenu } from "@/features/account/AccountMenu";
import { AvatarFrame } from "@/features/cosmetics/AvatarFrame";
import { getSupabaseClient } from "@/lib/supabase/client";
import { removeFriendship, respondToRequest, sendFriendRequest } from "@/lib/supabase/friends";
import { useProfile } from "@/features/profile/useProfile";
import { ProfileStatsView } from "@/features/profile/ProfileStatsView";

export default function UserProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading } = useAuth();
  const router = useRouter();
  const prof = useProfile(user ? id : null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  if (loading) return <LoadingScreen />;
  if (!user) {
    if (typeof window !== "undefined") router.replace("/");
    return <LoadingScreen />;
  }
  if (user.id === id) {
    if (typeof window !== "undefined") router.replace("/profile");
    return <LoadingScreen />;
  }

  async function friendAction(kind: "add" | "accept" | "remove") {
    const sb = getSupabaseClient();
    if (!sb || !user || !prof.data) return;
    setBusy(true);
    setNote(null);
    if (kind === "add") {
      const r = await sendFriendRequest(sb, user.id, id);
      if (!r.ok) setNote(r.error ?? "Couldn't send the request.");
    } else if (kind === "accept" && prof.data.friendshipId) {
      if (!(await respondToRequest(sb, prof.data.friendshipId, true))) setNote("Couldn't accept - try again.");
    } else if (kind === "remove" && prof.data.friendshipId) {
      if (!confirm("Remove this friend?")) {
        setBusy(false);
        return;
      }
      if (!(await removeFriendship(sb, prof.data.friendshipId))) setNote("Couldn't remove - try again.");
    }
    setBusy(false);
    prof.reload();
  }

  const d = prof.data;
  return (
    <div className="min-h-screen bg-[#f7f6f1]">
      <header className="relative z-50 border-b border-sand-100 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <BrandHeaderMark />
          <AccountMenu />
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-5 py-6">
        <button type="button" onClick={() => router.back()} className="text-sm font-bold text-fairway-900">
          ← Back
        </button>

        {prof.loading && !d ? (
          <div className="space-y-3" aria-busy="true">
            <div className="h-48 animate-pulse rounded-3xl bg-white" />
            <div className="h-28 animate-pulse rounded-3xl bg-white" />
            <div className="h-40 animate-pulse rounded-3xl bg-white" />
          </div>
        ) : prof.error ? (
          <div className="rounded-3xl border border-sand-200 bg-white p-5">
            <p className="font-black text-ink">{prof.error}</p>
            <button type="button" onClick={prof.reload} className="mt-3 rounded-xl bg-fairway-900 px-4 py-2 text-sm font-black text-white">
              Try again
            </button>
          </div>
        ) : d ? (
          <>
            <div className="overflow-hidden rounded-3xl border border-line shadow-sm">
              <div className="relative bg-gradient-to-br from-fairway-900 to-fairway-700 px-6 py-7">
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ background: "radial-gradient(circle at 85% -10%, rgba(243,181,10,.35), transparent 55%)" }}
                />
                <div className="relative flex flex-col items-center text-center">
                  <AvatarFrame frameId={d.identity.frameId ?? undefined} avatarId={d.identity.avatarId} name={d.identity.name} size={96} />
                  <h1 className="mt-3 font-anton text-3xl tracking-tight text-white">{d.identity.name}</h1>
                  <p className="text-sm font-semibold text-mint">
                    {[d.identity.username ? `@${d.identity.username}` : null, d.identity.location].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                    {d.identity.isBoss ? (
                      <span className="rounded-full bg-[#1d1402] px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-accent">👑 Birdie Boss</span>
                    ) : null}
                    {d.access === "full" && d.identity.handicapIndex != null ? (
                      <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wide text-white">
                        Handicap {fmtHcp(d.identity.handicapIndex)}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="bg-white p-3">
                {d.friend === "friends" ? (
                  <button type="button" disabled={busy} onClick={() => void friendAction("remove")} className="w-full rounded-2xl border-[1.5px] border-sand-200 px-4 py-2.5 text-sm font-black text-slate-600 disabled:opacity-50">
                    ✓ Friends
                  </button>
                ) : d.friend === "received" ? (
                  <button type="button" disabled={busy} onClick={() => void friendAction("accept")} className="w-full rounded-2xl bg-fairway-900 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">
                    Accept friend request
                  </button>
                ) : d.friend === "sent" ? (
                  <p className="py-2 text-center text-sm font-black text-slate-500">Friend request sent</p>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void friendAction("add")} className="w-full rounded-2xl bg-fairway-900 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">
                    + Add friend
                  </button>
                )}
                {note ? <p className="mt-2 text-center text-[12px] font-bold text-red-700">{note}</p> : null}
              </div>
            </div>

            {d.access === "full" ? (
              <ProfileStatsView stats={d.stats} self={false} viewerId={d.viewerId} subjectName={d.identity.name} />
            ) : (
              <div className="rounded-3xl border border-sand-200 bg-white p-5">
                <p className="font-black text-ink">Stats are for friends</p>
                <p className="mt-1 text-[14px] leading-6 text-slate-600">
                  {d.identity.name.split(" ")[0]}&apos;s record, scoring and history show once you&apos;re friends or have played a tournament together.
                </p>
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
