"use client";

import { useEffect } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { flushQueue, pendingCount } from "@/lib/offlineScores";

/**
 * Sends scores saved on this phone while it had no signal - from any screen,
 * not just the scorecard they were typed on. A player who loses signal on 18
 * and then taps over to Standings still gets their last hole in before the
 * round closes itself.
 *
 * Only runs when someone is signed in: a signed-out write would be refused
 * and the queued scores dropped.
 */
export function ScoreSync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    const sync = () => {
      const supabase = getSupabaseClient();
      if (!supabase || pendingCount() === 0) return;
      void flushQueue(supabase);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(sync, 30000);
    sync();
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [userId]);

  return null;
}
