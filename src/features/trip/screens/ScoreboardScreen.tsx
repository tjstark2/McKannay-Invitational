"use client";

import { SectionHeader } from "@/components/ui/SectionHeader";
import { StandingsCard } from "@/features/trip/components/StandingsCard";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";
import { useTripState } from "@/features/trip/state/TripStateContext";
import type { Screen, TeamId } from "@/types";
import { fmtPts } from "@/lib/format";

export function ScoreboardScreen({ setActiveScreen }: { setActiveScreen: (screen: Screen) => void }) {
  const live = useLiveRound();
  const { players, matches, teams, rounds } = useTripState();
  // Two rounds live at once (a 36-hole day): say which one this is.
  const liveCount = rounds.filter((r) => r.startedAt && !r.finishedAt).length;

  // Points a side is CURRENTLY leading on. Explicitly tentative: a match is
  // not settled until the cards are signed, and a one-hole swing on 18 can
  // move a point from one team to the other. Shown separately from the real
  // standings below so nobody mistakes one for the other.
  const tentative = (() => {
    const res = live.result;
    if (!res || !live.round || live.round.finishedAt) return null;
    // Started and not yet decided ("4 matches out" read oddly once all four were won).
    const out = res.matches.filter((st) => st.thru > 0 && st.winner == null).length;
    // Any individual game with points on the line (net, Stableford, bonus games).
    const netIn = res.games.some((g) => g.shares.size > 0);
    const started = res.matches.some((st) => st.thru > 0);
    if (!started && !netIn) return null;
    return { a: res.points.a, b: res.points.b, live: out, netIn, allDecided: started && out === 0 && res.matches.length > 0 };
  })();
  void matches;

  const teamName = (code: TeamId) =>
    teams.find((t) => t.id === code)?.name ?? `Team ${code}`;
  void players;

  return (
    <div className="space-y-4">
      {/* min-h keeps the mascot (h-28, nudged up 1rem) from spilling onto the card below. */}
      <div className="relative min-h-[6rem] pr-28">
        <SectionHeader title="Scoreboard" subtitle="Team points and match status." />
        <img
          src="/brand/scoreboard-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -top-4 right-0 h-28 w-auto drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      {tentative && live.round ? (
        <div className="rounded-2xl border-2 border-dashed border-fairway-900 bg-white p-3">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-xs font-black uppercase tracking-wide text-fairway-900">
              {liveCount > 1 ? `If ${live.round.title} ended now` : "If the round ended now"}
            </span>
            <span className="text-[11px] font-black uppercase tracking-wide text-slate-400">
              {/* An individual net round has no matches - "0 matches out" read as broken. */}
              {tentative.live > 0
                ? `${tentative.live} match${tentative.live === 1 ? "" : "es"} still going`
                : tentative.allDecided
                ? "Every match decided"
                : tentative.netIn
                ? "Individual points"
                : null}
            </span>
          </div>
          <div className="grid grid-cols-3 items-center text-center">
            <div>
              <p className="truncate text-[13px] font-black text-team-north">{teamName("A")}</p>
              <p className="font-anton text-3xl text-ink">{fmtPts(tentative.a)}</p>
            </div>
            <p className="font-anton text-sm text-slate-400">vs</p>
            <div>
              <p className="truncate text-[13px] font-black text-team-south">{teamName("B")}</p>
              <p className="font-anton text-3xl text-ink">{fmtPts(tentative.b)}</p>
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-slate-500">
            Tentative. Nothing counts until the round is finished - one hole
            can still move a point across.
          </p>
        </div>
      ) : null}

      <StandingsCard />

      <button
        onClick={() => setActiveScreen("matchCenter")}
        className="w-full rounded-xl bg-fairway-900 py-3 font-black text-white shadow-sm"
      >
        Open Match Center
      </button>
    </div>
  );
}
