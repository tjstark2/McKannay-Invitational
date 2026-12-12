"use client";

// Catch up after the phone was asleep, backgrounded or offline.
//
// On the course a phone spends most of its time locked. iOS drops the live
// connection while it is, and nothing told the app to catch up when it came
// back - so a screen could sit on old scores until someone pulled to refresh.
// That was the "not updating consistently" from Round 2.
//
// This re-runs `fn` when the app comes back to the front, regains focus or
// comes back online, and (optionally) on a slow timer while it is open, as a
// backstop for a live connection that died without saying so.

import { useEffect, useRef } from "react";

export function useResync(
  fn: () => void,
  opts: { enabled?: boolean; pollMs?: number | null } = {}
): void {
  const { enabled = true, pollMs = null } = opts;
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let last = 0;
    const run = () => {
      const now = Date.now();
      // Focus and visibility often fire together - one catch-up is enough.
      if (now - last < 1500) return;
      last = now;
      fnRef.current();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", run);
    window.addEventListener("online", run);
    window.addEventListener("pageshow", onShow);

    let timer: ReturnType<typeof setInterval> | null = null;
    if (pollMs && pollMs > 0) {
      timer = setInterval(() => {
        if (document.visibilityState === "visible" && navigator.onLine !== false) run();
      }, pollMs);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", run);
      window.removeEventListener("online", run);
      window.removeEventListener("pageshow", onShow);
      if (timer) clearInterval(timer);
    };
  }, [enabled, pollMs]);
}
