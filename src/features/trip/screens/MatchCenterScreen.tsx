import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  allowedCourseHandicap,
  deadHeatShares,
  frontNineNetScore,
  getScore,
  netScore,
  netScoreConfirmed,
  netScorePointCount,
  resolveMatch,
} from "@/lib/scoring";
import { formatMatchFormat, fmtPts } from "@/lib/format";
import { matchSideStrokes } from "@/lib/basicHandicaps";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";
import type { Screen, TeamId } from "@/types";
import { focusRound } from "@/features/trip/scoring/roundPhase";
import { matchHeadline, nassauLine, parseNassauLabel, recordedHeadline } from "@/features/trip/scoring/engine";
import { NetBoard } from "@/features/trip/screens/LiveLeaderboard";
import { RoundGameBoards } from "@/features/trip/screens/GameBoards";

function MatchStatusPill({
  status,
}: {
  status: "final" | "live" | "upcoming";
}) {
  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-black text-red-700">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-600" />
        </span>
        LIVE
      </span>
    );
  }
  if (status === "final") {
    return (
      <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-black text-slate-600">
        FINAL
      </span>
    );
  }
  return (
    <span className="rounded-full bg-fairway-100 px-2.5 py-1 text-xs font-black text-fairway-900">
      UP NEXT
    </span>
  );
}

export function MatchCenterScreen({
  setActiveScreen,
  setSelectedMatchId,
}: {
  setActiveScreen: (screen: Screen) => void;
  setSelectedMatchId: (matchId: string) => void;
}) {
  const live = useLiveRound();
  // A totals (basic) round's handicap strokes per side - the same maths that
  // decides the result.
  const sideStrokesFor = (m: (typeof matches)[number]): { a: number; b: number } | null => {
    const rd = rounds.find((r) => r.id === m.roundId);
    return rd ? matchSideStrokes(rd, m) : null;
  };
  const {
    courses,
    matches,
    players,
    rounds,
    scores,
    groupScores,
    scoringSettings,
    currentRoundId,
    roundResults,
  } = useTripState();

  const [selectedRoundId, setSelectedRoundId] = useState<string>(
    focusRound(rounds, currentRoundId)?.id ?? ""
  );

  const selectedRound =
    rounds.find((round) => round.id === selectedRoundId) ?? null;

  const selectedCourse = selectedRound
    ? courses.find((course) => course.id === selectedRound.courseId) ??
      courses[0]
    : null;

  const getPlayerName = (playerId: string) =>
    players.find((player) => player.id === playerId)?.name ?? playerId;

  const visibleMatches = matches.filter(
    (match) => match.roundId === selectedRoundId
  );

  const netScoreRows =
    selectedRound && selectedRound.format === "net_score"
      ? players
          .map((player) => {
            const score = getScore(scores, selectedRound.id, player.id);

            const handicapAdjustment = allowedCourseHandicap(
              player,
              selectedRound,
              courses,
              scoringSettings
            );

            const finalNet =
              typeof score?.grossScore === "number"
                ? netScore(
                    player,
                    selectedRound,
                    score.grossScore,
                    courses,
                    scoringSettings
                  )
                : null;

            const frontNet =
              typeof score?.frontNineScore === "number"
                ? frontNineNetScore(
                    player,
                    selectedRound,
                    score.frontNineScore,
                    courses,
                    scoringSettings
                  )
                : null;

            return {
              player,
              grossScore: score?.grossScore ?? null,
              frontNineScore: score?.frontNineScore ?? null,
              handicapAdjustment,
              frontNineAdjustment: handicapAdjustment / 2,
              frontNet,
              finalNet,
              displayNet: finalNet ?? (frontNet !== null ? frontNet * 2 : null),
              isFinal: finalNet !== null,
            };
          })
          .sort((a, b) => {
            if (a.displayNet === null && b.displayNet === null) return 0;
            if (a.displayNet === null) return 1;
            if (b.displayNet === null) return -1;
            return a.displayNet - b.displayNet;
          })
      : [];

  const netConfirmed =
    selectedRound && selectedRound.format === "net_score"
      ? netScoreConfirmed(
          players,
          selectedRound,
          scores,
          courses,
          scoringSettings
        )
      : { points: { A: 0, B: 0 } as Record<TeamId, number>, lockedIds: new Set<string>() };

  const confirmedNetScorePoints = netConfirmed.points;
  const lockedNetIds = netConfirmed.lockedIds;

  // Who scores if it ended now. A dead heat on the cut shares the point.
  const netShares = deadHeatShares(
    netScoreRows.filter((row) => row.displayNet !== null).map((row) => ({ id: row.player.id, net: row.displayNet as number })),
    netScorePointCount(players, scoringSettings)
  );
  const allNetIn = netScoreRows.length > 0 && netScoreRows.every((row) => row.isFinal);
  const projectedNetScorePoints = netScoreRows.reduce<Record<TeamId, number>>(
    (acc, row) => {
      acc[row.player.team] += netShares.get(row.player.id) ?? 0;
      return acc;
    },
    { A: 0, B: 0 }
  );
  // The round's own allowance (each tee time can set its own), not the old
  // tournament-wide setting.
  const netPct = (() => {
    const first = netScoreRows[0]?.player.id;
    return (first && selectedRound?.gameOf?.[first]?.pct) ?? scoringSettings.netScoreHandicapAllowance;
  })();
  const strokesLabel = (n: number): string => (n > 0 ? `-${n}` : n < 0 ? `+${-n}` : "0");

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <SectionHeader
          title="Match Center"
          subtitle="View matches by round, format, and status."
        />
        <img
          src="/brand/match-center-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none -mt-1 h-24 w-auto shrink-0 drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {rounds.map((round) => (
          <button
            key={round.id}
            onClick={() => setSelectedRoundId(round.id)}
            className={`rounded-xl px-3 py-2 text-sm font-extrabold transition ${
              selectedRoundId === round.id
                ? "bg-fairway-900 text-white shadow-[0_8px_16px_-10px_rgba(19,100,63,0.8)]"
                : "border border-line bg-white text-slate-600"
            }`}
          >
            Round {round.roundNumber}
          </button>
        ))}
      </div>

      {selectedRound?.holeByHole && selectedRound.format === "net_score" ? (
        <Card className="p-4">
          <h2 className="mb-2 font-black">{selectedRound.title} Net Leaderboard</h2>
          {(() => {
            if (live.round?.id === selectedRound.id && live.result) {
              return (
                <NetBoard
                  rows={live.rows}
                  shares={live.result.shares}
                  pointCount={live.result.netCount}
                  placeValue={live.result.netValue}
                  live={!selectedRound.finishedAt}
                />
              );
            }
            const rec = (roundResults ?? [])
              .filter((r) => r.roundId === selectedRound.id && r.netToPar != null)
              .sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
            if (rec.length === 0) {
              return <p className="text-[13px] text-slate-400">Results show here once the round is played.</p>;
            }
            const shares = new Map(rec.map((r) => [r.playerId, r.share]));
            // A place can be worth more than 1 (four places at 1.5); a tie on the cut splits one.
            const value = Math.max(1e-9, ...rec.map((r) => r.share));
            const placeValue = value >= 1 ? value : 1;
            const count = Math.round(rec.reduce((sum, r) => sum + r.share, 0) / placeValue);
            return (
              <NetBoard
                rows={rec.map((r) => ({ playerId: r.playerId, thru: 18, netToPar: r.netToPar ?? 0, complete: true }))}
                shares={shares}
                pointCount={count}
                placeValue={placeValue}
                live={false}
              />
            );
          })()}
        </Card>
      ) : null}

      {selectedRound?.holeByHole ? <RoundGameBoards roundId={selectedRound.id} /> : null}

      {selectedRound?.format === "net_score" && !selectedRound.holeByHole ? (
        <Card className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-black">
                {selectedRound.title} Net Leaderboard
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                {selectedCourse?.name ?? "Course"} · Net Score ·{" "}
                {netPct}% allowance
              </p>

              <p className="mt-1 text-xs text-slate-500">
                Projected uses front 9 or final scores. Confirmed points require
                final gross score.
              </p>
            </div>

            <Pill tone="green">
              {fmtPts(confirmedNetScorePoints.A)}-{fmtPts(confirmedNetScorePoints.B)}
            </Pill>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-[#f3efe6] p-3">
              <p className="text-xs font-bold text-slate-500">Projected</p>
              <p className="mt-1 text-xl font-black">
                {fmtPts(projectedNetScorePoints.A)}-{fmtPts(projectedNetScorePoints.B)}
              </p>
            </div>

            <div className="rounded-xl bg-[#f3efe6] p-3">
              <p className="text-xs font-bold text-slate-500">Confirmed</p>
              <p className="mt-1 text-xl font-black">
                {fmtPts(confirmedNetScorePoints.A)}-{fmtPts(confirmedNetScorePoints.B)}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-6 border-b border-slate-200 pb-2 text-xs font-black uppercase text-slate-500">
            <div className="col-span-2">Player</div>
            <div className="text-center">Front</div>
            <div className="text-center">Gross</div>
            <div className="text-center">HCP</div>
            <div className="text-center">Net</div>
          </div>

          <div className="divide-y divide-slate-100">
            {netScoreRows.map((row, index) => {
              const share = netShares.get(row.player.id) ?? 0;
              const projectedPoint = row.displayNet !== null && share > 0;
              const confirmedPoint = allNetIn ? share > 0 : lockedNetIds.has(row.player.id);
              const shareText = `+${fmtPts(allNetIn || !confirmedPoint ? share : 1)}`;

              return (
                <div
                  key={row.player.id}
                  className="grid grid-cols-6 items-center py-3 text-sm"
                >
                  <div className="col-span-2 flex items-center gap-2.5">
                    <span className="w-4 shrink-0 text-right text-xs font-black text-slate-400">
                      {index + 1}
                    </span>
                    <PlayerAvatar
                      avatarId={row.player.avatarId}
                      emoji={row.player.avatarEmoji}
                      name={row.player.name}
                      size={30}
                      playerId={row.player.id}
                    />
                    <div className="min-w-0">
                    <p className="truncate font-black">{row.player.name}</p>

                    <p className="text-xs text-slate-500">
                      Team {row.player.team}
                      {row.isFinal
                        ? " · Final"
                        : row.frontNet !== null
                        ? " · Through 9 · proj net"
                        : ""}
                      {confirmedPoint
                        ? ` · ${shareText} confirmed`
                        : projectedPoint
                        ? ` · ${shareText} projected`
                        : ""}
                    </p>
                    </div>
                  </div>

                  <div className="text-center font-bold">
                    {row.frontNineScore ?? "-"}
                  </div>

                  <div className="text-center font-bold">
                    {row.grossScore ?? "-"}
                  </div>

                  <div className="text-center font-bold">
                    {row.isFinal || row.frontNet === null
                      ? strokesLabel(row.handicapAdjustment)
                      : strokesLabel(Number(row.frontNineAdjustment.toFixed(1)))}
                  </div>

                  <div className="text-center font-black">
                    {row.displayNet === null
                      ? "-"
                      : row.isFinal
                      ? row.displayNet
                      : row.displayNet.toFixed(1)}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {selectedRound?.format !== "net_score" &&
        selectedRound?.format !== "stableford" &&
        visibleMatches.map((match) => {
          const result = resolveMatch(
            match,
            players,
            rounds,
            scores,
            courses,
            scoringSettings
          );

          const round = rounds.find((item) => item.id === match.roundId);
          const course = courses.find((item) => item.id === round?.courseId);

          const grouped = round?.groupSize != null;
          const started = grouped
            ? groupScores.some(
                (g) =>
                  g.matchId === match.id &&
                  (g.frontNineScore != null || g.grossScore != null)
              )
            : (() => {
                const ids = new Set([...match.aPlayers, ...match.bPlayers]);
                return scores.some(
                  (sc) =>
                    sc.roundId === match.roundId &&
                    ids.has(sc.playerId) &&
                    (typeof sc.frontNineScore === "number" ||
                      typeof sc.grossScore === "number")
                );
              })();
          const liveThru = live.matchStates.find((x) => x.matchId === match.id)?.thru ?? 0;
          const matchStatus: "final" | "live" | "upcoming" =
            result.status === "final"
              ? "final"
              : started || liveThru > 0
              ? "live"
              : "upcoming";

          return (
            <button
              key={match.id}
              onClick={() => {
                setSelectedMatchId(match.id);
                setActiveScreen("matchDetail");
              }}
              className="block w-full text-left"
            >
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {round?.title ?? "Round"} · {course?.name ?? "Course"}
                    </p>

                    <h2 className="mt-1 font-black">{match.label}</h2>

                    <p className="mt-1 text-xs text-slate-500">
                      {round
                        ? formatMatchFormat(
                            round.gameOf?.[match.aPlayers[0]]?.format ?? round.format,
                            match.aPlayers.length,
                            match.bPlayers.length
                          )
                        : ""}
                      {" · "}
                      {(() => {
                        // A Nassau with presses pays a leg's worth per press: the
                        // card said "3 pts" for a match that paid 7.
                        const ls = live.matchStates.find((x) => x.matchId === match.id);
                        const legs =
                          parseNassauLabel(match.resultLabel) ??
                          (ls?.nassau
                            ? [ls.nassau.front, ls.nassau.back, ls.nassau.overall, ...(ls.nassau.presses ?? [])].map((p) => ({
                                key: "",
                                who: p.winner ?? (p.thru === 0 ? "-" : p.standing > 0 ? "A" : p.standing < 0 ? "B" : "T"),
                                label: p.label,
                              }))
                            : null);
                        if (!legs || legs.length <= 3) return `${fmtPts(match.points)} ${Number(match.points) === 1 ? "pt" : "pts"}`;
                        const leg = Number(match.points) / 3;
                        const total = leg * legs.length;
                        const pts = (side: "A" | "B") =>
                          legs.reduce((sum, l) => sum + (l.who === side ? leg : l.who === "T" ? leg / 2 : 0), 0);
                        const done = result.status === "final" || Boolean(match.resultLabel);
                        return `${fmtPts(total)} pts with ${legs.length - 3} press${legs.length - 3 === 1 ? "" : "es"}${
                          done ? ` · ${fmtPts(pts("A"))}-${fmtPts(pts("B"))}` : ""
                        }`;
                      })()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <MatchStatusPill status={matchStatus} />

                    <ChevronRight className="h-5 w-5 text-slate-400" />
                  </div>
                </div>

                {/* Where the match stands right now. Deliberately NOT a result
                    and NOT points - a match is not settled until the cards are
                    signed, and putting points on the board from a half-played
                    round would show numbers that can still move. */}
                {(() => {
                  const ls = live.matchStates.find((x) => x.matchId === match.id);
                  if (!ls || ls.thru === 0 || result.status === "final") return null;
                  return (
                    <div className="mt-2 flex items-center gap-2 rounded-xl bg-[#f3efe6] px-3 py-2">
                      <span className="rounded-full bg-fairway-900 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                        {/* The card's pill already says Live. */}
                        Now
                      </span>
                      <span className="flex-1 text-[13px] font-black text-ink">
                        {/* A Nassau shows every leg and press, not just the overall. */}
                        {nassauLine(
                          ls,
                          match.aPlayers.map(getPlayerName).join(" & "),
                          match.bPlayers.map(getPlayerName).join(" & ")
                        ) ??
                          matchHeadline(
                            ls,
                            match.aPlayers.map(getPlayerName).join(" & "),
                            match.bPlayers.map(getPlayerName).join(" & ")
                          )}
                      </span>
                      <span className="text-[12px] font-bold text-slate-500">
                        thru {ls.thru}
                      </span>
                    </div>
                  );
                })()}

                <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
                  <p className="text-sm font-bold text-red-800">
                    {match.aPlayers.map(getPlayerName).join(" + ")}
                    {round?.groupSize != null
                      ? (() => {
                          const g = groupScores.find(
                            (x) => x.matchId === match.id && x.side === "A"
                          );
                          const v = g?.grossScore ?? g?.frontNineScore;
                          if (v == null) return "";
                          // Show the net too: "90" beating "72" read like a mistake.
                          const st = sideStrokesFor(match)?.a ?? 0;
                          return g?.grossScore != null && st > 0 ? ` · ${v} (net ${v - st})` : ` · ${v}`;
                        })()
                      : ""}
                  </p>

                  <p className="text-xs font-bold text-slate-400">VS</p>

                  <p className="text-sm font-bold text-blue-800">
                    {match.bPlayers.map(getPlayerName).join(" + ")}
                    {round?.groupSize != null
                      ? (() => {
                          const g = groupScores.find(
                            (x) => x.matchId === match.id && x.side === "B"
                          );
                          const v = g?.grossScore ?? g?.frontNineScore;
                          if (v == null) return "";
                          // Show the net too: "90" beating "72" read like a mistake.
                          const st = sideStrokesFor(match)?.b ?? 0;
                          return g?.grossScore != null && st > 0 ? ` · ${v} (net ${v - st})` : ` · ${v}`;
                        })()
                      : ""}
                  </p>
                </div>

                <p className="mt-4 rounded-xl bg-[#f3efe6] p-3 text-sm font-semibold text-slate-600">
                  {round?.holeByHole && result.status === "final"
                    ? recordedHeadline(
                        result.winner,
                        match.resultLabel,
                        match.aPlayers.map(getPlayerName).join(" & "),
                        match.bPlayers.map(getPlayerName).join(" & ")
                      ) + (match.resultSource === "manual" ? " (set by an organizer)" : "")
                    : result.status === "final" && (result.winner === "A" || result.winner === "B")
                      ? `${(result.winner === "A" ? match.aPlayers : match.bPlayers).map(getPlayerName).join(" & ")} won`
                      : result.status === "final" && result.winner === "T"
                        ? "Tied"
                        : result.label}
                </p>
              </Card>
            </button>
          );
        })}

      {selectedRound && !["net_score", "stableford", "casual"].includes(selectedRound.format) && visibleMatches.length === 0 ? (
        <EmptyState
          img="/brand/no-matches.png"
          title="No Matchups Yet"
          message="An organizer builds them in Manage > Rounds > step 3."
        />
      ) : null}
    </div>
  );
}