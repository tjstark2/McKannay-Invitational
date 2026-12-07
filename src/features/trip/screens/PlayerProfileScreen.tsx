import Link from "next/link";
import { useEffect, useState } from "react";
import { Nameplate } from "@/features/cosmetics/Nameplate";
import { taglineForClass } from "@/features/cosmetics/taglines";
import { fetchAvatars } from "@/features/avatar/data";
import { formatPlusMinus, fmtHcp } from "@/lib/format";
import {
  frontNineNetScore,
  hasFinalScore,
  hasFrontNineScore,
  netScore,
  playerNetToPar,
  resolveMatch,
  buildLeaderboard,
} from "@/lib/scoring";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { useTripState } from "@/features/trip/state/TripStateContext";
import type { Screen } from "@/types";

export function PlayerProfileScreen({
  playerId,
  setActiveScreen,
}: {
  playerId: string;
  setActiveScreen: (screen: Screen) => void;
}) {
  const {
    courses,
    matches,
    players,
    rounds,
    scores,
    teams,
    scoringSettings,
    roundResults,
  } = useTripState();

  const player = players.find((item) => item.id === playerId) ?? players[0];
  const team = teams.find((item) => item.id === player.team);

  const [klass, setKlass] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetchAvatars().then((list) => {
      if (active)
        setKlass(list.find((a) => a.id === player.avatarId)?.klass ?? null);
    });
    return () => {
      active = false;
    };
  }, [player.avatarId]);
  const playerScores = scores.filter((score) => score.playerId === player.id);
  const finalPlayerScores = playerScores.filter(hasFinalScore);

  // Same numbers as the Leaderboard: recorded results first, then the old maths.
  const row = buildLeaderboard(players, rounds, matches, scores, courses, scoringSettings, roundResults ?? []).find(
    (r) => r.player.id === player.id
  );
  const pointsWon = row?.pointsWon ?? 0;
  const totalNetToPar = row?.totalNetToPar ?? 0;
  const recordedFor = (roundId: string) =>
    (roundResults ?? []).find((r) => r.roundId === roundId && r.playerId === player.id) ?? null;
  void finalPlayerScores;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <button
          onClick={() => setActiveScreen("players")}
          className="text-sm font-bold text-fairway-900"
        >
          ← Back to Players
        </button>
        <img
          src="/brand/player-profile-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none -mt-3 h-24 w-auto shrink-0 drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      <Card className="p-5">
        <Nameplate
          plateId={player.nameplateId}
          avatarId={player.avatarId}
          emoji={player.avatarEmoji}
          name={player.name}
          title={taglineForClass(klass)}
          hcp={player.handicapIndex}
        />
        <div className="mt-3 flex items-center justify-between">
          <p className="text-sm font-bold text-slate-500">
            {team?.name ?? `Team ${player.team}`}
          </p>
          <Pill tone={player.team === "A" ? "red" : "blue"}>
            Index {fmtHcp(player.handicapIndex)}
          </Pill>
        </div>
        {player.accountId ? (
          <Link
            href={`/u/${player.accountId}`}
            className="mt-3 flex items-center justify-between rounded-xl border-[1.5px] border-fairway-900/20 px-3 py-2 text-[13px] font-black text-fairway-900"
          >
            <span>Career, head to head and every tournament</span>
            <span>Full profile ›</span>
          </Link>
        ) : null}

        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#f3efe6] p-3">
            <p className="text-xs font-bold text-slate-500">Points</p>
            <p className="mt-1 font-anton text-2xl">{pointsWon}</p>
          </div>

          <div className="rounded-xl bg-[#f3efe6] p-3">
            <p className="text-xs font-bold text-slate-500">Net +/-</p>
            <p className="mt-1 font-anton text-2xl">
              {formatPlusMinus(totalNetToPar)}
            </p>
          </div>

          <div className="rounded-xl bg-[#f3efe6] p-3">
            <p className="text-xs font-bold text-slate-500">Rounds</p>
            <p className="mt-1 font-anton text-2xl">
              {finalPlayerScores.length}
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="font-black">Round Scores</h2>

        <div className="mt-3 space-y-2">
          {playerScores.length === 0 ? (
            <p className="text-sm text-slate-500">No scores entered yet.</p>
          ) : (
            playerScores.map((score) => {
              const round = rounds.find((item) => item.id === score.roundId);
              if (!round) return null;

              // A scramble or alternate shot score is the side's ball, not
              // this player's: a net off their own handicap (75 - 40 = "-37 to
              // par") was nonsense. Same rule as the leaderboard.
              const gameFormat = round.gameOf?.[player.id]?.format ?? round.format;
              const teamBall =
                (gameFormat === "scramble" || gameFormat === "alternate_shot") &&
                matches.some(
                  (m) =>
                    m.roundId === round.id &&
                    ((m.aPlayers.includes(player.id) && m.aPlayers.length > 1) ||
                      (m.bPlayers.includes(player.id) && m.bPlayers.length > 1))
                );
              // Front nine numbers are for totals rounds over 18 - a 9-hole
              // round has no front, and hole-by-hole rounds have the real net.
              const showFront = !round.holeByHole && round.holesCount !== 9;

              const frontNet = hasFrontNineScore(score)
                ? frontNineNetScore(
                    player,
                    round,
                    score.frontNineScore,
                    courses,
                    scoringSettings
                  )
                : null;

              const rec = recordedFor(round.id);
              const net = rec?.net != null ? rec.net : hasFinalScore(score)
                ? netScore(
                    player,
                    round,
                    score.grossScore,
                    courses,
                    scoringSettings
                  )
                : null;

              const netToPar = rec?.netToPar != null ? rec.netToPar : hasFinalScore(score)
                ? playerNetToPar(
                    player,
                    round,
                    score.grossScore,
                    courses,
                    scoringSettings
                  )
                : null;

              return (
                <div
                  key={`${score.roundId}-${score.playerId}`}
                  className="rounded-xl bg-[#f3efe6] p-3 text-sm"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-bold">{round.title}</p>
                      <p className="text-xs text-slate-500">
                        {round.dateLabel}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-black">
                        {score.grossScore ?? "In Progress"}
                      </p>
                      {showFront ? (
                        <p className="text-xs text-slate-500">
                          Front: {score.frontNineScore ?? "-"}
                        </p>
                      ) : round.holesCount === 9 ? (
                        <p className="text-xs text-slate-500">9 holes</p>
                      ) : null}
                    </div>
                  </div>

                  <p className="mt-2 text-xs text-slate-500">
                    {teamBall ? (
                      <>{gameFormat === "scramble" ? "Scramble" : "Alternate shot"}{" "}- the side&apos;s ball, so no individual net.</>
                    ) : (
                      <>
                        {showFront ? <>Front Net {frontNet === null ? "-" : frontNet.toFixed(1)} · </> : null}
                        Net {net ?? "-"} · {formatPlusMinus(netToPar)} to par
                      </>
                    )}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}