"use client";

// Before a round: everything one player needs, on Home. Your tee time and
// group, the game in plain words, your match, your strokes - and when scoring
// opens. So nobody arrives at the first tee asking how it works.

import { useMemo } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useRoundEngine } from "@/features/trip/scoring/useRoundEngine";
import { cardStrokes, gameFor, isTeamBall, strokesSentence } from "@/features/trip/scoring/engine";
import { gameSummary, sideGameSummary } from "@/features/trip/scoring/howItWorks";
import { RoundHowItWorks } from "@/features/trip/screens/RoundHowItWorks";
import type { Round } from "@/types";

/** "8:10 AM" -> "7:40 AM" (30 minutes earlier). */
function earlier(clock: string, mins: number): string | null {
  const m = clock.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  const total = (h * 60 + Number(m[2]) - mins + 24 * 60) % (24 * 60);
  const hh = Math.floor(total / 60);
  return `${hh % 12 === 0 ? 12 : hh % 12}:${String(total % 60).padStart(2, "0")} ${hh >= 12 ? "PM" : "AM"}`;
}

export function MyNextRound({ round }: { round: Round }) {
  const { user } = useAuth();
  const { players, matches } = useTripState();
  const eng = useRoundEngine(round.id);
  const me = players.find((p) => p.accountId === user?.id) ?? null;

  const view = useMemo(() => {
    if (!me || !eng.input || !eng.setup) return null;
    const tt = eng.setup.teeTimes.find((t) => t.playerIds.includes(me.id));
    if (!tt) return null;
    const game = gameFor(eng.input, me.id);
    const myMatch = matches.find((m) => m.roundId === round.id && (m.aPlayers.includes(me.id) || m.bPlayers.includes(me.id))) ?? null;
    const strokes = cardStrokes(eng.input, tt.playerIds);
    const firstTee = [...eng.setup.teeTimes].map((t) => t.time).find(Boolean) ?? null;
    return { tt, game, myMatch, strokes, firstTee, netOnly: eng.setup.netOnly.includes(me.id) };
  }, [me, eng.input, eng.setup, matches, round.id]);

  if (!me || !view) return null;
  const nameOf = (id: string) => (id === me.id ? "You" : players.find((p) => p.id === id)?.name ?? "Player");
  const others = view.tt.playerIds.filter((id) => id !== me.id).map(nameOf);
  const opens = round.holeByHole && view.firstTee ? earlier(view.firstTee, 30) : null;
  const vs = view.myMatch
    ? (() => {
        const mine = view.myMatch.aPlayers.includes(me.id) ? view.myMatch.aPlayers : view.myMatch.bPlayers;
        const theirs = view.myMatch.aPlayers.includes(me.id) ? view.myMatch.bPlayers : view.myMatch.aPlayers;
        return `${mine.map(nameOf).join(" & ")} v ${theirs.map((id) => players.find((p) => p.id === id)?.name ?? "Player").join(" & ")}`;
      })()
    : null;
  const myStrokes = view.strokes[me.id] ?? {};
  const strokeLine = view.game && isTeamBall(view.game.format)
    ? strokesSentence("Your side", myStrokes)
    : strokesSentence("You", myStrokes).replace(/^You gets/, "You get").replace(/^You plays/, "You play");

  return (
    <section className="rounded-[22px] border border-sand-100 bg-white p-4 shadow-sm">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Your round</p>
      <p className="mt-1 font-anton text-2xl tracking-tight text-ink">
        {view.tt.time || "Tee time to come"}
        <span className="ml-2 font-sans text-[13px] font-bold text-slate-500">{round.dateLabel}</span>
      </p>
      {others.length ? <p className="text-[13px] font-semibold text-slate-600">With {others.join(", ")}</p> : null}

      {vs ? (
        <div className="mt-3 rounded-xl bg-[#f3efe6] px-3 py-2">
          <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Your match</p>
          <p className="text-[14px] font-black text-ink">{vs}</p>
        </div>
      ) : view.netOnly ? (
        <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-[13px] font-bold text-sky-900">No match for you this round - you&apos;re playing for the net board.</p>
      ) : null}

      {view.game ? <p className="mt-3 text-[13px] leading-5 text-slate-700">{gameSummary({ ...view.game, placeValue: eng.input?.netPlaceValue ?? undefined }, view.myMatch?.points, !round.holeByHole)}</p> : null}
      {(eng.setup?.sideGames ?? []).map((sg) => (
        <p key={sg.kind} className="mt-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12px] leading-5 text-emerald-900">
          {sideGameSummary(sg)}
        </p>
      ))}
      {view.game && view.game.format !== "casual" ? (
        <p className="mt-2 rounded-lg bg-[#f7f6f1] px-2.5 py-1.5 text-[13px] font-bold text-ink">{strokeLine}</p>
      ) : null}

      <p className="mt-3 text-[12px] leading-5 text-slate-500">
        {round.holeByHole
          ? opens
            ? `Scoring opens by itself around ${opens}, 30 minutes before the first group. Home turns into your scorecard - one phone per group enters everyone's score.`
            : "Scoring opens by itself 30 minutes before the first group. Home turns into your scorecard."
          : "After the round, enter your gross total from Home - the app takes off your strokes and settles the match."}
      </p>

      {view.game && eng.input ? (
        <div className="mt-3">
          <RoundHowItWorks
            roundId={round.id}
            roundTitle={round.title}
            game={view.game}
            points={view.myMatch?.points}
            groupPlayers={view.tt.playerIds.map((id) => ({ id, name: players.find((p) => p.id === id)?.name ?? "Player" }))}
            strokes={view.strokes}
            maxScore={eng.input.maxScore ?? "none"}
            myPlayerId={me.id}
            bonusNet={0}
            matches={eng.input.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].includes(me.id))}
            sideGames={eng.input.sideGames ?? []}
            netPlaceValue={eng.input.netPlaceValue ?? null}
            fieldSize={new Set(eng.input.groups.flatMap((g) => g.playerIds)).size}
            autoOpen={false}
          />
        </div>
      ) : null}
    </section>
  );
}
