"use client";

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useAuth } from "@/features/auth/AuthContext";
import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { loadUnseenMoments, markMomentSeen, type Moment } from "@/lib/supabase/moments";
import { isOtherOverlayOpen, onOverlayChange, setOverlayOpen } from "@/features/trip/tour/overlayState";

const ART: Record<string, string> = { ace: "🕳️", albatross: "🦅", eagle: "🦅" };

/**
 * If someone made an eagle while you were in your pocket, you hear about it the
 * moment you open the app. Shown once per person per moment.
 */
export function MomentTakeover() {
  const { trip, players } = useTripState();
  const { user } = useAuth();
  const [queue, setQueue] = useState<Moment[]>([]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !user?.id || !trip?.id) return;
    let alive = true;
    loadUnseenMoments(supabase, trip.id, user.id).then((m) => {
      if (alive) setQueue(m);
    });
    return () => {
      alive = false;
    };
  }, [trip?.id, user?.id]);

  // Wait for anything else covering the screen (the tour, a vote sheet, the
  // champions) - never stack on top of it.
  const [blocked, setBlocked] = useState(() => isOtherOverlayOpen("momentTakeover"));
  useEffect(() => {
    const check = () => setBlocked(isOtherOverlayOpen("momentTakeover"));
    check();
    return onOverlayChange(check);
  }, []);
  const current = blocked ? null : queue[0] ?? null;

  useEffect(() => {
    setOverlayOpen("momentTakeover", Boolean(current));
    return () => setOverlayOpen("momentTakeover", false);
  }, [current]);

  if (!current) return null;

  // Everything missed, on one card - it used to be one full screen per
  // eagle, tapped through one at a time.
  async function dismiss() {
    const supabase = getSupabaseClient();
    if (supabase && user?.id) await Promise.all(queue.map((m) => markMomentSeen(supabase, m.id, user.id)));
    setQueue([]);
  }

  if (queue.length > 1) {
    return (
      <div className="fixed inset-0 z-[185] flex items-center justify-center bg-black/85 p-6" onClick={dismiss}>
        <div className="w-full max-w-sm text-center">
          <p className="text-[56px] leading-none">🦅</p>
          <p className="mt-3 font-anton text-3xl leading-tight tracking-tight text-white">While you were out</p>
          <div className="mt-4 space-y-2 text-left">
            {queue.map((m) => {
              const who = players.find((p) => p.id === m.playerId);
              return (
                <div key={m.id} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                  <span className="text-xl">{ART[m.kind] ?? "🐦"}</span>
                  {who ? <PlayerAvatar avatarId={who.avatarId} emoji={who.avatarEmoji} name={who.name} size={28} playerId={who.id} /> : null}
                  <span className="text-[13px] font-bold leading-5 text-white">{m.body}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-5 text-sm font-bold text-white/60">Tap to carry on</p>
        </div>
      </div>
    );
  }

  const who = players.find((p) => p.id === current.playerId);

  return (
    <div
      className="fixed inset-0 z-[185] flex items-center justify-center bg-black/85 p-6"
      onClick={dismiss}
    >
      <div className="text-center">
        <p className="text-[76px] leading-none">{ART[current.kind] ?? "🐦"}</p>
        {who ? (
          <div className="mt-4 flex justify-center">
            <PlayerAvatar avatarId={who.avatarId} emoji={who.avatarEmoji} name={who.name} size={72} playerId={who.id} />
          </div>
        ) : null}
        <p className="mt-4 font-anton text-3xl leading-tight tracking-tight text-white">{current.body}</p>
        <p className="mt-5 text-sm font-bold text-white/60">Tap to carry on</p>
      </div>
    </div>
  );
}
