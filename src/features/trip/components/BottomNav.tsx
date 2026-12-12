"use client";

import { useEffect } from "react";
import type { Screen } from "@/types";

/**
 * Four tabs, down from five. The first one changes what it IS with the state
 * of the tournament: Home between rounds, Round while one is live - where you
 * score. The nav never changes shape, so nobody gets lost; what changes is
 * what home means.
 */
export function BottomNav({
  activeScreen,
  setActiveScreen,
  clubhouseUnread = 0,
  roundLive = false,
}: {
  activeScreen: Screen;
  setActiveScreen: (screen: Screen) => void;
  clubhouseUnread?: number;
  /** A round is being played right now. */
  roundLive?: boolean;
}) {
  const items: { id: Screen; label: string; img: string }[] = [
    roundLive
      ? { id: "overview", label: "Round", img: "/brand/tee-it-up.png" }
      : { id: "overview", label: "Home", img: "/brand/the-nest.png" },
    { id: "tournament", label: "Standings", img: "/brand/pecking-order.png" },
    { id: "trip", label: "Trip", img: "/brand/locker.png" },
    { id: "clubhouse", label: "Clubhouse", img: "/brand/clubhouse.png" },
  ];

  // Which tab lights up for screens reached from inside it.
  const tabFor = (screen: Screen): Screen => {
    if (["tournament", "scoreboard", "matchCenter", "matchDetail", "leaderboard"].includes(screen)) return "tournament";
    if (["trip", "schedule", "teams", "teamDetail", "players", "rules", "courseDetail", "more"].includes(screen)) return "trip";
    if (["overview", "addScore", "playerProfile"].includes(screen)) return "overview";
    return screen;
  };

  // iPhones (the home-screen app especially) sometimes leave a pinned bar
  // stranded mid-screen after the keyboard closes or the page is flung -
  // the bar "floating in the middle" from Round 2. A no-op scroll makes iOS
  // put it back where it belongs.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let raf = 0;
    const settle = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => window.scrollTo(window.scrollX, window.scrollY));
    };
    const onFocusOut = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) setTimeout(settle, 60);
    };
    const vv = window.visualViewport;
    document.addEventListener("focusout", onFocusOut);
    vv?.addEventListener("resize", settle);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("focusout", onFocusOut);
      vv?.removeEventListener("resize", settle);
    };
  }, []);

  return (
    // Centered with margins, not a sideways transform, and a solid background
    // rather than a blur: both of those made iOS repaint the bar late while
    // scrolling, which is when it showed up in the middle of the screen.
    <div
      className="fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md rounded-t-[26px] border-t border-line bg-white px-3 pt-2 shadow-[0_-10px_28px_-18px_rgba(11,36,24,0.45)]"
      style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))", transform: "translateZ(0)", WebkitTransform: "translateZ(0)" }}
    >
      <div className="grid grid-cols-4 items-end gap-1">
        {items.map((item) => {
          const active = tabFor(activeScreen) === item.id;

          return (
            <button
              key={item.id}
              data-tour={`nav-${item.id}`}
              onClick={() => setActiveScreen(item.id)}
              className={`flex flex-col items-center gap-1 text-[10px] font-extrabold leading-tight ${
                active ? "text-fairway-900" : "text-slate-400"
              }`}
            >
              <span className="relative -mt-7 inline-flex">
                <span
                  className={`flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-white ring-4 ring-[#f7f6f1] transition ${
                    active
                      ? "scale-[1.18] -translate-y-1.5 border-[3px] border-fairway-900 shadow-[0_18px_28px_-8px_rgba(19,100,63,0.65)]"
                      : "border border-line shadow-[0_10px_20px_-8px_rgba(11,36,24,0.4)]"
                  }`}
                >
                  <img
                    src={item.img}
                    alt={item.label}
                    className="h-full w-full object-contain"
                  />
                </span>
                {item.id === "clubhouse" && clubhouseUnread > 0 ? (
                  <span className="absolute -right-1 -top-1 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-team-north px-1 text-[10px] font-black text-white ring-2 ring-white">
                    {clubhouseUnread > 99 ? "99+" : clubhouseUnread}
                  </span>
                ) : null}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
