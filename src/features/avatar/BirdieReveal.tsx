"use client";

// "New birdie" reveal. When an organizer gives someone a custom bird from the
// back end, their profile gets a reveal flag. The next time they open a
// tournament, this shows the bird face down, they tap to flip it, and then it
// clears the flag so it only ever shows once (on whichever device they use).

import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { setOverlayOpen } from "@/features/trip/tour/overlayState";
import { cardUrl } from "./catalog";
import { birdVoice, tabSound } from "./sounds";

const LOCAL_KEY = (uid: string, bird: string) => `tb_bird_revealed_${uid}_${bird}`;

export function BirdieReveal() {
  const { user, loading } = useAuth();
  const [bird, setBird] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (loading || !user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;
    (async () => {
      const { data, error } = await supabase.rpc("my_avatar_reveal");
      if (!active || error) return;
      const id = typeof data === "string" && data ? data : null;
      if (!id) return;
      // Belt and braces: if the "seen it" call failed last time, don't loop.
      try {
        if (window.localStorage.getItem(LOCAL_KEY(user.id, id))) {
          void supabase.rpc("ack_avatar_reveal");
          return;
        }
      } catch {
        /* private mode: just show it */
      }
      // Warm the card image so the flip doesn't land on a blank face.
      const img = new Image();
      img.src = cardUrl(id);
      setBird(id);
    })();
    return () => {
      active = false;
    };
  }, [user, loading]);

  const show = Boolean(bird);
  useEffect(() => {
    setOverlayOpen("birdieReveal", show);
    return () => setOverlayOpen("birdieReveal", false);
  }, [show]);

  if (!bird || !user) return null;

  function flip() {
    if (flipped || !bird) return;
    setFlipped(true);
    tabSound("special");
    setTimeout(() => birdVoice(bird), 450);
  }

  function close() {
    if (!bird || !user) return;
    try {
      window.localStorage.setItem(LOCAL_KEY(user.id, bird), "1");
    } catch {
      /* nothing to do */
    }
    void getSupabaseClient()?.rpc("ack_avatar_reveal");
    setBird(null);
  }

  return (
    <div
      className="fixed inset-0 z-[190] flex items-center justify-center overflow-y-auto p-6"
      style={{ background: "radial-gradient(circle at 50% 38%, #17633a 0%, #0b3d25 45%, #06150d 100%)" }}
      role="dialog"
      aria-modal="true"
      aria-label="Your new birdie"
    >
      <div className="relative flex w-full max-w-sm flex-col items-center text-center text-white">
        <h1 className="font-anton text-4xl leading-tight tracking-tight">New birdie</h1>
        <p className="mt-1 text-sm text-white/80">
          {flipped ? "Made just for you. Only you can use it." : "Someone made you something. Tap the card."}
        </p>

        <button
          type="button"
          onClick={flip}
          aria-label={flipped ? "Your new birdie" : "Tap to reveal your new birdie"}
          className="mt-5 w-[78%] max-w-[300px] [perspective:1200px] focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/60 rounded-2xl"
        >
          <div
            className="relative aspect-[440/577] w-full transition-transform duration-700 ease-out [transform-style:preserve-3d] motion-reduce:transition-none"
            style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
          >
            {/* Back of the card */}
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-accent bg-[#0b2418] shadow-2xl [backface-visibility:hidden] ${
                flipped ? "" : "motion-safe:animate-pulse"
              }`}
            >
              <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-accent/70">
                <span className="font-anton text-6xl text-accent">?</span>
              </div>
              <p className="mt-5 text-sm font-bold text-accent">Tap to reveal</p>
            </div>
            {/* Front: the bird's card */}
            <div className="absolute inset-0 overflow-hidden rounded-2xl shadow-[0_0_60px_rgba(194,162,78,0.55)] [backface-visibility:hidden] [transform:rotateY(180deg)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cardUrl(bird)} alt="Your new birdie" className="h-full w-full object-cover" />
            </div>
          </div>
        </button>

        <div className="mt-6 h-12">
          {flipped ? (
            <button
              type="button"
              onClick={close}
              className="rounded-full bg-accent px-8 py-3 text-base font-black text-ink shadow-lg"
            >
              Let&apos;s go
            </button>
          ) : null}
        </div>
        {flipped ? (
          <p className="mt-3 text-xs text-white/70">It&apos;s already on your profile - everyone on the trip will see it.</p>
        ) : null}
      </div>
    </div>
  );
}
