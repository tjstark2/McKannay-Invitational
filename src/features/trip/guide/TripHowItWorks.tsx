"use client";

// "How this tournament works" - the whole trip on one sheet, written from the
// tournament's real setup: teams and the number to win, every round's game
// and bonus games, how handicaps work, and how scoring runs on the day.
//
// It opens by itself the first time someone comes into a tournament (after
// the quick tour of the tabs), and any time from Rules or the Trip tab.

import { isMatchFormat } from "@/features/trip/scoring/engine";
import { fmtPts } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { groupsFor } from "@/lib/supabase/roundInput";
import { gameSummary, GAME_NAMES, maxScoreLine, sideGameSummary, styleName } from "@/features/trip/scoring/howItWorks";
import { isAnyOverlayOpen, setOverlayOpen } from "@/features/trip/tour/overlayState";

const OPEN_EVENT = "tb-open-trip-how";
const seenKey = (tripId: string) => `tb_trip_how_v1_${tripId}`;

/** Open the sheet from anywhere in the tournament. */
export function openTripHowItWorks() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_EVENT));
}

/** Count the rundown as seen - used when someone arrives mid-round, where the
 * round's own How it works is the one that matters. */
export function markTripHowSeen(tripId: string) {
  try {
    localStorage.setItem(seenKey(tripId), "1");
  } catch {
    /* fine */
  }
}

function tourRunning(): boolean {
  try {
    return Boolean(sessionStorage.getItem("tb_spot"));
  } catch {
    return false;
  }
}

export function TripHowItWorksHost({ autoOpen = true }: { autoOpen?: boolean }) {
  const { trip, teams, rounds, scoringSettings, loading } = useTripState();
  const [open, setOpen] = useState(false);
  const [setups, setSetups] = useState<RoundSetup[] | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb || !trip?.id) return;
    setSetups(await loadRoundSetups(sb, trip.id));
  }, [trip?.id]);

  // Manual open from anywhere.
  useEffect(() => {
    const h = () => {
      void load();
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, h);
    return () => window.removeEventListener(OPEN_EVENT, h);
  }, [load]);

  // First visit: once the tab tour (and anything else covering the screen) is done.
  useEffect(() => {
    if (!autoOpen || loading || !trip?.id) return;
    let seen = true;
    try {
      seen = Boolean(localStorage.getItem(seenKey(trip.id)));
    } catch {
      /* storage off: don't nag */
    }
    if (seen) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tryOpen = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (tourRunning() || isAnyOverlayOpen()) return;
        try {
          localStorage.setItem(seenKey(trip.id), "1");
        } catch {
          /* fine */
        }
        void load();
        setOpen(true);
        window.removeEventListener("tb-tour-change", tryOpen);
        window.removeEventListener("tb-overlay-change", tryOpen);
      }, 1200);
    };
    window.addEventListener("tb-tour-change", tryOpen);
    window.addEventListener("tb-overlay-change", tryOpen);
    tryOpen();
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("tb-tour-change", tryOpen);
      window.removeEventListener("tb-overlay-change", tryOpen);
    };
  }, [autoOpen, loading, trip?.id, load]);

  useEffect(() => {
    if (!open) return;
    setOverlayOpen("tripHow", true);
    return () => setOverlayOpen("tripHow", false);
  }, [open]);

  if (!open) return null;
  const teamName = (code: "A" | "B") => teams.find((t) => t.id === code)?.name ?? `Team ${code}`;
  const total = rounds.reduce((n, r) => n + (r.pointsAvailable || 0), 0);
  const max = maxScoreLine(scoringSettings?.maxScore);
  const holeByHole = rounds.some((r) => r.holeByHole);

  return (
    <div className="fixed inset-0 z-[175] flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setOpen(false)}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="How this tournament works"
      >
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">How this tournament works</p>
        <h2 className="mt-1 font-anton text-2xl tracking-tight text-ink">{trip.name}</h2>

        <section className="mt-3 rounded-2xl bg-[#f7f6f1] p-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">The battle</p>
          <p className="mt-1 text-[14px] leading-6 text-slate-700">
            <b className="text-team-north">{teamName("A")}</b> v <b className="text-team-south">{teamName("B")}</b>.
            {total > 0 ? ` ${total} points are up for grabs across the trip.` : ""}
            {trip.winningNumber ? ` First to ${fmtPts(trip.winningNumber)} wins.` : ""}
            {trip.retainNumber && trip.defendingTeam ? ` ${teamName(trip.defendingTeam)} keep the trophy with ${fmtPts(trip.retainNumber)}.` : ""}
          </p>
          <p className="mt-1 text-[13px] leading-5 text-slate-600">Every match you win, halve or lose moves your team&apos;s total. Standings shows it live.</p>
        </section>

        <section className="mt-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">The rounds</p>
          {setups === null ? (
            <p className="mt-1 text-[13px] text-slate-400">Loading the rounds…</p>
          ) : setups.length === 0 ? (
            <p className="mt-1 text-[13px] text-slate-500">The organizer hasn&apos;t set the rounds up yet.</p>
          ) : (
            <div className="mt-1.5 space-y-2">
              {setups.map((r) => {
                // Basic (totals) scoring is always stroke play on net totals - whatever
                // the saved game says - so the rules never read "win more holes".
                const games = groupsFor(r).map((g) =>
                  trip.scoringMode !== "hole_by_hole" && isMatchFormat(g.format) ? { ...g, style: "stroke" as const } : g
                );
                const seen = new Set<string>();
                const unique = games.filter((g) => {
                  const k = `${g.format}|${g.style}|${g.allowancePct}|${g.minUses}`;
                  if (seen.has(k)) return false;
                  seen.add(k);
                  return true;
                });
                const head = unique[0];
                const state = rounds.find((x) => x.id === r.id);
                return (
                  <div key={r.id} className="rounded-2xl border-[1.5px] border-sand-200 p-3">
                    <p className="text-[14px] font-black text-ink">
                      {r.title}
                      {head ? (
                        <span className="font-bold text-slate-500">
                          {" "}
                          · {GAME_NAMES[head.format] ?? head.format}
                          {head.format === "net_score" || head.format === "stableford" || head.format === "casual" ? "" : `, ${styleName(head.style)}`}
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11.5px] font-bold text-slate-400">
                      {[r.dateLabel, r.holesCount === 9 ? "9 holes" : "18 holes", state?.pointsAvailable ? `${state.pointsAvailable} ${state.pointsAvailable === 1 ? "pt" : "pts"}` : null].filter(Boolean).join(" · ")}
                    </p>
                    {unique.length === 0 ? <p className="mt-1 text-[12.5px] text-slate-500">Game not set yet.</p> : null}
                    {unique.map((g, i) => (
                      <p key={i} className="mt-1 text-[12.5px] leading-5 text-slate-700">
                        {gameSummary(g, undefined, trip.scoringMode !== "hole_by_hole")}
                      </p>
                    ))}
                    {r.sideGames.map((sg) => (
                      <p key={sg.kind} className="mt-1 rounded-lg bg-emerald-50 px-2 py-1 text-[12px] leading-5 text-emerald-900">
                        {sideGameSummary(sg, games.reduce((n, g) => n + g.playerIds.length, 0))}
                      </p>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-3 rounded-2xl bg-[#f7f6f1] p-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">Handicaps</p>
          <ul className="mt-1 space-y-1 text-[13px] leading-5 text-slate-700">
            <li>• Your strokes come from your handicap index and the tees you play - worked out by the app, the official way.</li>
            {holeByHole ? (
              <>
                <li>• In a match, the best player plays off zero and everyone else gets the difference, on the hardest holes first.</li>
                <li>• Each game uses its official share of your handicap (shown on each round). A dot on the scorecard marks every hole you get a stroke.</li>
              </>
            ) : (
              <>
                <li>• In a match, the side with the higher handicap takes the difference off its total. A pair plays off the average of its two.</li>
                <li>• Each game uses its share of your handicap, shown on each round.</li>
              </>
            )}
            <li>• Handicaps lock when a round starts, so nobody&apos;s strokes change mid-round.</li>
          </ul>
        </section>

        <section className="mt-3 rounded-2xl bg-[#f7f6f1] p-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">On the day</p>
          {holeByHole ? (
            <ul className="mt-1 space-y-1 text-[13px] leading-5 text-slate-700">
              <li>• Scoring opens by itself 30 minutes before your tee time. Home turns into your scorecard.</li>
              <li>• One person per group enters everyone&apos;s gross score, hole by hole. The app works out the net, the matches and the points.</li>
              {max ? <li>• {max}</li> : null}
              <li>• Keep scoring every hole, even after your match is decided - the boards and awards use every hole.</li>
              <li>• Each round has its own &quot;How it works&quot; card with your match and your strokes.</li>
            </ul>
          ) : (
            <ul className="mt-1 space-y-1 text-[13px] leading-5 text-slate-700">
              <li>• After the round, enter your gross total (and your front nine if you like) from Home.</li>
              <li>• The app takes off your strokes, settles the matches and updates the points.</li>
              <li>• Matches are decided on net totals - the lower net score wins.</li>
            </ul>
          )}
        </section>

        <button type="button" onClick={() => setOpen(false)} className="mt-4 w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white">
          Got it
        </button>
        <p className="mt-2 text-center text-[11.5px] font-semibold text-slate-400">Open this again any time from Trip &gt; Rules.</p>
      </div>
    </div>
  );
}
