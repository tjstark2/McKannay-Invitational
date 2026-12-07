"use client";

// A hole-by-hole match, as the engine sees it: who leads, every player's
// strokes and the holes they fall on, and who won each hole.

import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { Card } from "@/components/ui/Card";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useRoundEngine } from "@/features/trip/scoring/useRoundEngine";
import { gameSummary } from "@/features/trip/scoring/howItWorks";
import { matchHeadline, nassauLine, recordedHeadline, strokesSentence } from "@/features/trip/scoring/engine";
import type { Match, Screen } from "@/types";

export function HoleMatchDetail({ match, setActiveScreen }: { match: Match; setActiveScreen: (s: Screen) => void }) {
  const { players, rounds, teams } = useTripState();
  const round = rounds.find((r) => r.id === match.roundId) ?? null;
  const eng = useRoundEngine(match.roundId);
  const st = eng.result?.matches.find((m) => m.matchId === match.id) ?? null;
  const name = (id: string) => players.find((p) => p.id === id)?.name ?? "Player";
  const aName = match.aPlayers.map(name).join(" & ");
  const bName = match.bPlayers.map(name).join(" & ");
  const teamName = (code: "A" | "B") => teams.find((t) => t.id === code)?.name ?? `Team ${code}`;
  const group = eng.input?.groups.find((g) => [...match.aPlayers, ...match.bPlayers].every((id) => g.playerIds.includes(id)));

  const headline = match.manualResult
    ? recordedHeadline(match.manualResult, match.resultLabel, aName, bName)
    : st
      ? matchHeadline(st, aName, bName)
      : "Not started";

  const strokeRows = st?.format === "scramble" || st?.format === "alternate_shot"
    ? st.sideStrokes.map((s) => ({
        key: s.side,
        label: s.side === "A" ? aName : bName,
        line: strokesSentence(s.side === "A" ? aName : bName, s.byHole),
        extra: `Team handicap ${s.teamHandicap}`,
      }))
    : (st?.playerStrokes ?? []).map((s) => ({
        key: s.playerId,
        label: name(s.playerId),
        line: strokesSentence(name(s.playerId), s.byHole),
        extra: `Course handicap ${s.courseHandicap} · playing ${s.playingHandicap}`,
      }));

  return (
    <div className="space-y-4">
      <button onClick={() => setActiveScreen("matchCenter")} className="text-sm font-bold text-fairway-900">
        ← Back to Match Center
      </button>

      <Card className="p-5">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">
          {round?.title ?? "Round"} ·{" "}
          {(() => {
            // Presses pay a leg each on top of the three Nassau legs.
            const presses = st?.nassau?.presses?.length ?? 0;
            const total = presses > 0 ? (Number(match.points) / 3) * (3 + presses) : Number(match.points);
            const shown = Math.round(total * 100) / 100;
            return `${shown} pt${shown === 1 ? "" : "s"}${presses > 0 ? ` with ${presses} press${presses === 1 ? "" : "es"}` : ""}`;
          })()}
        </p>
        <h1 className="mt-1 font-anton text-3xl tracking-tight text-ink">{headline}</h1>
        {!match.manualResult && st?.nassau ? <p className="mt-1 text-[13px] font-bold text-slate-600">{nassauLine(st, aName, bName)}</p> : null}
        {match.resultSource === "manual" ? (
          <p className="mt-1 text-xs font-bold text-amber-700">Result set by an organizer</p>
        ) : null}
        {group ? <p className="mt-2 text-[13px] leading-5 text-slate-600">{gameSummary(group)}</p> : null}
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wide text-team-north">{teamName("A")}</p>
            <div className="mt-1 flex justify-center gap-1">
              {match.aPlayers.map((id) => {
                const p = players.find((x) => x.id === id);
                return p ? <PlayerAvatar key={id} avatarId={p.avatarId} emoji={p.avatarEmoji} name={p.name} size={32} playerId={p.id} /> : null;
              })}
            </div>
            <p className="mt-1 text-sm font-black text-ink">{aName}</p>
          </div>
          <p className="text-xs font-bold text-slate-400">VS</p>
          <div>
            <p className="text-[11px] font-black uppercase tracking-wide text-team-south">{teamName("B")}</p>
            <div className="mt-1 flex justify-center gap-1">
              {match.bPlayers.map((id) => {
                const p = players.find((x) => x.id === id);
                return p ? <PlayerAvatar key={id} avatarId={p.avatarId} emoji={p.avatarEmoji} name={p.name} size={32} playerId={p.id} /> : null;
              })}
            </div>
            <p className="mt-1 text-sm font-black text-ink">{bName}</p>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">Strokes in this match</h2>
        <div className="mt-2 space-y-2">
          {strokeRows.length === 0 ? <p className="text-[13px] text-slate-400">Shown once the course holes are set up.</p> : null}
          {strokeRows.map((r) => (
            <div key={r.key} className="rounded-xl bg-[#f3efe6] px-3 py-2">
              <p className="text-[13px] font-black text-ink">{r.line}</p>
              <p className="text-[11px] font-semibold text-slate-500">{r.extra}</p>
            </div>
          ))}
        </div>
      </Card>

      {st && st.holes.length > 0 ? (
        <Card className="p-4">
          <h2 className="text-xs font-black uppercase tracking-wide text-slate-500">Hole by hole (net)</h2>
          <div className="mt-2 grid grid-cols-9 gap-1 text-center">
            {st.holes.map((h) => {
              const countedA = st.counted.A.find((c) => c.hole === h.hole)?.playerId;
              const countedB = st.counted.B.find((c) => c.hole === h.hole)?.playerId;
              const initial = (id?: string | null) => (id && st.format === "best_ball" ? name(id).charAt(0) : "");
              return (
                <div
                  key={h.hole}
                  className={`rounded-lg px-0.5 py-1 ${
                    h.winner === "A" ? "bg-red-50 ring-1 ring-red-200" : h.winner === "B" ? "bg-blue-50 ring-1 ring-blue-200" : "bg-slate-50"
                  }`}
                >
                  <p className="text-[10px] font-black text-slate-400">{h.hole}</p>
                  <p className="text-[12px] font-black text-red-700">
                    {h.aNet}
                    <span className="text-[9px] text-slate-400">{initial(countedA)}</span>
                  </p>
                  <p className="text-[12px] font-black text-blue-700">
                    {h.bNet}
                    <span className="text-[9px] text-slate-400">{initial(countedB)}</span>
                  </p>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] font-semibold text-slate-500">
            Each box is a hole: {teamName("A")} on top, {teamName("B")} below. Shaded = who won it.
            {st.format === "best_ball" ? " The letter is whose score counted." : ""}
          </p>
        </Card>
      ) : null}
    </div>
  );
}
