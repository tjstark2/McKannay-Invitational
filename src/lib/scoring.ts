import type {
  RoundResultRow,
  Course,
  LeaderboardRow,
  Match,
  MatchResult,
  Player,
  Round,
  ScoreEntry,
  ScoringSettings,
  Team,
  TeamId,
  TeamSummary,
} from "@/types";
import { isFieldFormat, playingHandicap } from "@/features/trip/scoring/engine";

export type CurrentRoundStandingRow = {
  player: Player;
  frontNineScore: number | null;
  grossScore: number | null;
  handicapAdjustment: number;
  frontNineAdjustment: number;
  frontNet: number | null;
  finalNet: number | null;
  displayNet: number | null;
  isFinal: boolean;
  status: "not_started" | "through_9" | "final";
};

export type CurrentRoundRace = {
  confirmedPriorPoints: Record<TeamId, number>;
  currentConfirmedPoints: Record<TeamId, number>;
  currentProjectedPoints: Record<TeamId, number>;
  confirmedTotalPoints: Record<TeamId, number>;
  projectedTotalPoints: Record<TeamId, number>;
  currentConfirmedRemaining: number;
  currentProjectedRemaining: number;
  totalProjectedRemaining: number;
};

function halfAway(x: number): number {
  const y = Math.round(x * 1e9) / 1e9;
  return y < 0 ? -Math.round(-y) : Math.round(y);
}

export function getPlayer(
  players: Player[],
  playerId: string
): Player | undefined {
  return players.find((player) => player.id === playerId);
}

export function getRound(rounds: Round[], roundId: string): Round | undefined {
  return rounds.find((round) => round.id === roundId);
}

export function getScore(
  scores: ScoreEntry[],
  roundId: string,
  playerId: string
): ScoreEntry | undefined {
  return scores.find(
    (score) => score.roundId === roundId && score.playerId === playerId
  );
}

export function hasFinalScore(
  score: ScoreEntry | undefined
): score is ScoreEntry & { grossScore: number } {
  return typeof score?.grossScore === "number";
}

export function hasFrontNineScore(
  score: ScoreEntry | undefined
): score is ScoreEntry & { frontNineScore: number } {
  return typeof score?.frontNineScore === "number";
}

function getCourseForRound(round: Round, courses: Course[]): Course {
  return courses.find((course) => course.id === round.courseId) ?? courses[0];
}

function getAllowanceForRound(
  round: Round,
  scoringSettings: ScoringSettings
): number {
  if (round.format === "best_ball") return scoringSettings.bestBallHandicapAllowance;
  if (round.format === "match_play") return scoringSettings.singlesHandicapAllowance;
  if (round.format === "net_score") return scoringSettings.netScoreHandicapAllowance;
  return 0;
}

export function courseHandicap(
  player: Player,
  round: Round,
  courses: Course[]
): number {
  // The engine's number when the round has one: the player's own tees, locked at tee-off.
  const h = round.handicaps?.[player.id];
  if (h) return h.ch;
  const course = getCourseForRound(round, courses);

  // Same rounding as the engine (half away from zero): Math.round sends -2.5
  // to -2, so a plus handicap on this fallback path could be a stroke off.
  return halfAway(player.handicapIndex * (course.slope / 113) + (course.rating - course.par));
}

export function allowedCourseHandicap(
  player: Player,
  round: Round,
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  // The engine's number when the round has one: their tee time's allowance, nine holes halved.
  const h = round.handicaps?.[player.id];
  if (h) return h.ph;
  const allowance = getAllowanceForRound(round, scoringSettings);
  return halfAway(courseHandicap(player, round, courses) * (allowance / 100));
}

export function netScore(
  player: Player,
  round: Round,
  grossScore: number,
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  return grossScore - allowedCourseHandicap(player, round, courses, scoringSettings);
}

export function frontNineNetScore(
  player: Player,
  round: Round,
  frontNineScore: number,
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  const fullRoundHandicap = allowedCourseHandicap(
    player,
    round,
    courses,
    scoringSettings
  );

  return frontNineScore - fullRoundHandicap / 2;
}

/**
 * The strokes behind a player's NET score - one number for every screen.
 * It's the engine's rule, the one stored when a round closes: the game's
 * allowance in a net or Stableford round, otherwise the full handicap. The
 * leaderboard used to show the match allowance (90% in best ball) until the
 * round closed and then switch, and the confirm sheet used match strokes, so
 * one player could show three different nets.
 *
 * Match results don't use this - they keep the game's allowance (netScore).
 */
export function netHandicap(
  player: Player,
  round: Round,
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  const h = round.handicaps?.[player.id];
  if (h) {
    const format = round.gameOf?.[player.id]?.format ?? round.format;
    return isFieldFormat(format) ? h.ph : playingHandicap(h.ch, 100, round.holesCount ?? 18);
  }
  return allowedCourseHandicap(player, round, courses, scoringSettings);
}

export function playerNetToPar(
  player: Player,
  round: Round,
  grossScore: number,
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  const course = getCourseForRound(round, courses);
  // A 9-hole round is against a nine's par, not the 18 (it showed players 36
  // under until the round closed). Half the course par is within a stroke;
  // once the round closes the stored, exact number takes over.
  const par = round.holesCount === 9 ? Math.round(course.par / 2) : course.par;
  return grossScore - netHandicap(player, round, courses, scoringSettings) - par;
}

export function buildCurrentRoundStandings(
  round: Round,
  players: Player[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): CurrentRoundStandingRow[] {
  return players
    .map((player) => {
      const score = getScore(scores, round.id, player.id);

      const handicapAdjustment = allowedCourseHandicap(
        player,
        round,
        courses,
        scoringSettings
      );

      const frontNineAdjustment = handicapAdjustment / 2;

      const frontNet = hasFrontNineScore(score)
        ? frontNineNetScore(
            player,
            round,
            score.frontNineScore,
            courses,
            scoringSettings
          )
        : null;

      const finalNet = hasFinalScore(score)
        ? netScore(player, round, score.grossScore, courses, scoringSettings)
        : null;

      const status: CurrentRoundStandingRow["status"] =
        finalNet !== null ? "final" : frontNet !== null ? "through_9" : "not_started";

      return {
        player,
        frontNineScore: score?.frontNineScore ?? null,
        grossScore: score?.grossScore ?? null,
        handicapAdjustment,
        frontNineAdjustment,
        frontNet,
        finalNet,
        // Rank/project on a full-round scale: a through-9 net doubles to a
        // projected 18-hole net so it compares fairly against finished rounds.
        displayNet: finalNet ?? (frontNet !== null ? frontNet * 2 : null),
        isFinal: finalNet !== null,
        status,
      };
    })
    .sort((a, b) => {
      if (a.displayNet === null && b.displayNet === null) return 0;
      if (a.displayNet === null) return 1;
      if (b.displayNet === null) return -1;
      return a.displayNet - b.displayNet;
    });
}

function bestNetForSide(
  playerIds: string[],
  players: Player[],
  round: Round,
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  const nets = playerIds.map((playerId) => {
    const player = getPlayer(players, playerId);
    const score = getScore(scores, round.id, playerId);

    if (!player || !hasFinalScore(score)) return Number.POSITIVE_INFINITY;

    return netScore(player, round, score.grossScore, courses, scoringSettings);
  });

  return Math.min(...nets);
}

function bestDisplayNetForSide(
  playerIds: string[],
  players: Player[],
  round: Round,
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): number {
  const nets = playerIds.map((playerId) => {
    const player = getPlayer(players, playerId);
    const score = getScore(scores, round.id, playerId);

    if (!player) return Number.POSITIVE_INFINITY;

    if (hasFinalScore(score)) {
      return netScore(player, round, score.grossScore, courses, scoringSettings);
    }

    if (hasFrontNineScore(score)) {
      // Project the front 9 to a full round so it compares fairly with finals.
      return (
        2 *
        frontNineNetScore(
          player,
          round,
          score.frontNineScore,
          courses,
          scoringSettings
        )
      );
    }

    return Number.POSITIVE_INFINITY;
  });

  return Math.min(...nets);
}

export function resolveMatch(
  match: Match,
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): MatchResult {
  const round = getRound(rounds, match.roundId);

  if (!round) {
    return {
      status: "open",
      winner: null,
      label: "Missing round",
      waitingOn: [],
    };
  }

  // A recorded result always wins: the engine's (from the scores, when the
  // round closed) or an organizer's call. It used to be ignored for singles,
  // which were then judged on total net strokes - the wrong winner whenever
  // someone won more holes but posted a higher total.
  if (match.manualResult) {
    const isManual = match.resultSource === "manual" || (!match.resultSource && !round.holeByHole);
    return {
      status: "final",
      winner: match.manualResult,
      label: match.resultLabel?.startsWith("Nassau|")
        ? match.resultLabel
            .split("|")
            .slice(1)
            .map((x) => {
              const [k, who] = x.split(":");
              const leg = k === "F" ? "Front" : k === "B" ? "Back" : k === "O" ? "Overall" : `Press ${k.slice(1)}`;
              return `${leg} ${who === "T" ? "halved" : who === "-" ? "-" : who}`;
            })
            .join(" · ")
        : match.resultLabel ?? (match.manualResult === "T" ? "Halved" : `Team ${match.manualResult} wins`),
      waitingOn: [],
      isManual,
    };
  }

  // Hole-by-hole tournaments: the scoring engine owns the result. Until the
  // round closes, where the match stands lives on the live screens.
  if (round.holeByHole) {
    return {
      status: "open",
      winner: null,
      label: round.finishedAt ? "No result recorded" : round.startedAt ? "In play" : "Not started",
      waitingOn: [],
    };
  }

  // Grouped formats (Scramble / Best Ball 2v2 & 4v4): the matchup winner is
  // derived from the two combined gross scores (lower wins) and carried on
  // match.manualResult by the state layer. No handicaps. An admin override
  // (also on manualResult) takes precedence automatically.
  if (round.groupSize != null) {
    if (!match.manualResult) {
      return {
        status: "open",
        winner: null,
        label: "Waiting on group scores",
        waitingOn: [],
      };
    }
    return {
      status: "final",
      winner: match.manualResult,
      label:
        match.manualResult === "T"
          ? "Tied"
          : `Team ${match.manualResult} Wins`,
      waitingOn: [],
    };
  }

  // Best ball on totals: before Bundle L it needed an organizer's call. With
  // round handicaps it's the pair's better net total, worked out below.
  if (round.format === "best_ball" && !round.handicaps) {
    if (match.manualResult) {
      return {
        status: "final",
        winner: match.manualResult,
        label:
          match.manualResult === "T"
            ? "Manual result: Tie"
            : `Manual result: Team ${match.manualResult} Wins`,
        waitingOn: [],
        isManual: true,
      };
    }

    return {
      status: "open",
      winner: null,
      label: "Waiting on manual best ball result",
      waitingOn: [],
      isManual: true,
    };
  }

  const requiredPlayers = [...match.aPlayers, ...match.bPlayers];

  const waitingOn = requiredPlayers.filter((playerId) => {
    const score = getScore(scores, match.roundId, playerId);
    return !hasFinalScore(score);
  });

  if (waitingOn.length > 0) {
    const waitingNames = waitingOn.map(
      (playerId) => getPlayer(players, playerId)?.name ?? "player"
    );
    return {
      status: "open",
      winner: null,
      label: `Waiting on ${waitingNames.join(", ")}`,
      waitingOn,
    };
  }

  const aNet = bestNetForSide(
    match.aPlayers,
    players,
    round,
    scores,
    courses,
    scoringSettings
  );

  const bNet = bestNetForSide(
    match.bPlayers,
    players,
    round,
    scores,
    courses,
    scoringSettings
  );

  const winner: TeamId | "T" = aNet < bNet ? "A" : bNet < aNet ? "B" : "T";

  return {
    status: "final",
    winner,
    aNet,
    bNet,
    label:
      winner === "T" ? `Tie: ${aNet}` : `Team ${winner} Wins ${aNet}-${bNet}`,
    waitingOn: [],
  };
}

export function calculateMatchPoints(
  matches: Match[],
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  return matches.reduce<Record<TeamId, number>>(
    (acc, match) => {
      const result = resolveMatch(
        match,
        players,
        rounds,
        scores,
        courses,
        scoringSettings
      );

      if (result.winner === "A") acc.A += match.points;
      if (result.winner === "B") acc.B += match.points;

      if (result.winner === "T") {
        acc.A += match.points / 2;
        acc.B += match.points / 2;
      }

      return acc;
    },
    { A: 0, B: 0 }
  );
}

type NetScoreRanking = {
  player: Player;
  netScore: number;
};

// How many of the lowest net scores earn a point. Defaults to the top half of
// the field (rounded down); an admin override on scoring settings wins.
export function netScorePointCount(
  players: Player[],
  scoringSettings: ScoringSettings
): number {
  if (
    typeof scoringSettings.netScorePointsOverride === "number" &&
    scoringSettings.netScorePointsOverride > 0
  ) {
    return scoringSettings.netScorePointsOverride;
  }
  return Math.floor(players.length / 2);
}

/**
 * Points for a field sorted best (lowest net) first: the top `count` places
 * score one each, and a dead heat straddling the cut splits the remaining
 * places evenly. Players outside the points get 0 (omitted).
 */
export function deadHeatShares(sorted: { id: string; net: number }[], count: number): Map<string, number> {
  const out = new Map<string, number>();
  let i = 0;
  while (i < sorted.length && i < count) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].net === sorted[i].net) j += 1;
    const share = (Math.min(count, j) - i) / (j - i);
    for (let k = i; k < j; k += 1) out.set(sorted[k].id, share);
    i = j;
  }
  return out;
}

// Confirmed (mathematically locked) net-score points. A finished player's point
// is locked only if, even in the worst case - every still-unfinished player on
// the OTHER team finishes at the top and pushes them down - they still land in
// the top N. Returns both team totals and the set of locked player IDs.
export function netScoreConfirmed(
  players: Player[],
  round: Round,
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): { points: Record<TeamId, number>; lockedIds: Set<string> } {
  const N = netScorePointCount(players, scoringSettings);

  const finished = players
    .map((player) => {
      const score = getScore(scores, round.id, player.id);
      if (!hasFinalScore(score)) return null;
      return {
        player,
        net: netScore(player, round, score.grossScore, courses, scoringSettings),
      };
    })
    .filter((row): row is { player: Player; net: number } => row !== null);

  const unfinishedByTeam: Record<TeamId, number> = { A: 0, B: 0 };
  players.forEach((player) => {
    const score = getScore(scores, round.id, player.id);
    if (!hasFinalScore(score)) unfinishedByTeam[player.team] += 1;
  });

  const points: Record<TeamId, number> = { A: 0, B: 0 };
  const lockedIds = new Set<string>();

  const totalUnfinished = unfinishedByTeam.A + unfinishedByTeam.B;

  // Team floor: the fewest points a team can end with, over every way the
  // unfinished players could finish. Build the worst case directly: the OTHER
  // team's unfinished players finish at the very top, this team's unfinished
  // finish at the very bottom, and any net ties are broken against this team.
  // Counting this team in the top N of that ordering handles tied scores
  // correctly (a positional guarantee a per-player check would miss).
  const teamFloor = (team: TeamId): number => {
    const other: TeamId = team === "A" ? "B" : "A";
    const list: { team: TeamId; net: number }[] = [];
    for (let i = 0; i < unfinishedByTeam[other]; i += 1) {
      list.push({ team: other, net: -1e9 });
    }
    finished.forEach((row) => list.push({ team: row.player.team, net: row.net }));
    for (let i = 0; i < unfinishedByTeam[team]; i += 1) {
      list.push({ team, net: 1e9 });
    }
    list.sort(
      (a, b) =>
        a.net - b.net ||
        (a.team === team ? 1 : 0) - (b.team === team ? 1 : 0)
    );
    return list.slice(0, N).filter((row) => row.team === team).length;
  };

  if (totalUnfinished === 0) {
    // Everyone is in: no more worst cases. A dead heat on the cut line
    // shares its points (two players tied for the last point get half each),
    // the same rule hole-by-hole rounds use. The worst-case floor would hand
    // that point to nobody.
    const sorted = finished.map((r) => ({ id: r.player.id, team: r.player.team, net: r.net })).sort((x, y) => x.net - y.net);
    for (const [id, share] of deadHeatShares(sorted, N)) {
      const team = sorted.find((r) => r.id === id)?.team;
      if (team) points[team] += share;
    }
  } else {
    points.A = teamFloor("A");
    points.B = teamFloor("B");
  }

  // Individual lock (for row badges): a finished player is only personally
  // guaranteed a paying slot if no outstanding player on EITHER team - and no
  // tie - could push them out of the top N.
  finished.forEach((row) => {
    const strictlyBetter = finished.filter((q) => q.net < row.net).length;
    const tiedOthers = finished.filter(
      (q) => q.net === row.net && q.player.id !== row.player.id
    ).length;
    if (strictlyBetter + tiedOthers + 1 + totalUnfinished <= N) {
      lockedIds.add(row.player.id);
    }
  });

  return { points, lockedIds };
}

export function calculateNetScorePoints(
  players: Player[],
  round: Round,
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  return netScoreConfirmed(players, round, scores, courses, scoringSettings)
    .points;
}

export function calculateProjectedNetScorePoints(
  players: Player[],
  round: Round,
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  const projectedRows = buildCurrentRoundStandings(
    round,
    players,
    scores,
    courses,
    scoringSettings
  )
    .filter((row) => row.displayNet !== null);

  // A dead heat on the cut line shares the point, as it will when final.
  const shares = deadHeatShares(
    projectedRows.map((row) => ({ id: row.player.id, net: row.displayNet as number })),
    netScorePointCount(players, scoringSettings)
  );
  return projectedRows.reduce<Record<TeamId, number>>(
    (acc, row) => {
      acc[row.player.team] += shares.get(row.player.id) ?? 0;
      return acc;
    },
    { A: 0, B: 0 }
  );
}

function calculateProjectedMatchPoints(
  roundMatches: Match[],
  round: Round,
  players: Player[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  return roundMatches.reduce<Record<TeamId, number>>(
    (acc, match) => {
      if (match.manualResult === "A") {
        acc.A += match.points;
        return acc;
      }

      if (match.manualResult === "B") {
        acc.B += match.points;
        return acc;
      }

      if (match.manualResult === "T") {
        acc.A += match.points / 2;
        acc.B += match.points / 2;
        return acc;
      }

      const aNet = bestDisplayNetForSide(
        match.aPlayers,
        players,
        round,
        scores,
        courses,
        scoringSettings
      );

      const bNet = bestDisplayNetForSide(
        match.bPlayers,
        players,
        round,
        scores,
        courses,
        scoringSettings
      );

      if (!Number.isFinite(aNet) || !Number.isFinite(bNet)) {
        return acc;
      }

      if (aNet < bNet) acc.A += match.points;
      if (bNet < aNet) acc.B += match.points;

      if (aNet === bNet) {
        acc.A += match.points / 2;
        acc.B += match.points / 2;
      }

      return acc;
    },
    { A: 0, B: 0 }
  );
}

export function calculateCurrentRoundConfirmedPoints(
  round: Round,
  matches: Match[],
  players: Player[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  if (round.recorded) return { A: round.recorded.a, B: round.recorded.b };
  if (round.holeByHole && !round.finishedAt) return { A: 0, B: 0 };
  if (round.format === "net_score") {
    return calculateNetScorePoints(players, round, scores, courses, scoringSettings);
  }

  const roundMatches = matches.filter((match) => match.roundId === round.id);

  return calculateMatchPoints(
    roundMatches,
    players,
    [round],
    scores,
    courses,
    scoringSettings
  );
}

export function calculateCurrentRoundProjectedPoints(
  round: Round,
  matches: Match[],
  players: Player[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  if (round.recorded) return { A: round.recorded.a, B: round.recorded.b };
  if (round.holeByHole && !round.finishedAt) return { A: 0, B: 0 };
  if (round.format === "net_score") {
    return calculateProjectedNetScorePoints(
      players,
      round,
      scores,
      courses,
      scoringSettings
    );
  }

  const roundMatches = matches.filter((match) => match.roundId === round.id);

  return calculateProjectedMatchPoints(
    roundMatches,
    round,
    players,
    scores,
    courses,
    scoringSettings
  );
}

export function calculateTeamPointsExcludingRound(
  excludedRoundId: string,
  matches: Match[],
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  const otherMatches = matches.filter((match) => match.roundId !== excludedRoundId);
  const otherRounds = rounds.filter((round) => round.id !== excludedRoundId);

  return calculateTeamPoints(
    otherMatches,
    players,
    otherRounds,
    scores,
    courses,
    scoringSettings
  );
}

export function getCurrentRoundRace(
  totalPoints: number,
  round: Round,
  matches: Match[],
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): CurrentRoundRace {
  const confirmedPriorPoints = calculateTeamPointsExcludingRound(
    round.id,
    matches,
    players,
    rounds,
    scores,
    courses,
    scoringSettings
  );

  const currentConfirmedPoints = calculateCurrentRoundConfirmedPoints(
    round,
    matches,
    players,
    scores,
    courses,
    scoringSettings
  );

  const currentProjectedPoints = calculateCurrentRoundProjectedPoints(
    round,
    matches,
    players,
    scores,
    courses,
    scoringSettings
  );

  const confirmedTotalPoints = {
    A: confirmedPriorPoints.A + currentConfirmedPoints.A,
    B: confirmedPriorPoints.B + currentConfirmedPoints.B,
  };

  const projectedTotalPoints = {
    A: confirmedPriorPoints.A + currentProjectedPoints.A,
    B: confirmedPriorPoints.B + currentProjectedPoints.B,
  };

  const currentConfirmedAwarded =
    currentConfirmedPoints.A + currentConfirmedPoints.B;

  const currentProjectedAwarded =
    currentProjectedPoints.A + currentProjectedPoints.B;

  return {
    confirmedPriorPoints,
    currentConfirmedPoints,
    currentProjectedPoints,
    confirmedTotalPoints,
    projectedTotalPoints,
    currentConfirmedRemaining: Math.max(round.pointsAvailable - currentConfirmedAwarded, 0),
    currentProjectedRemaining: Math.max(round.pointsAvailable - currentProjectedAwarded, 0),
    totalProjectedRemaining: Math.max(
      totalPoints - projectedTotalPoints.A - projectedTotalPoints.B,
      0
    ),
  };
}

export function calculateTeamPoints(
  matches: Match[],
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): Record<TeamId, number> {
  // Rounds the engine recorded count exactly as recorded. A hole-by-hole round
  // still being played counts nothing here - the "If it ended now" card shows
  // it. Older rounds (MCK2026) and basic 9/18 rounds keep the original maths.
  const recorded = rounds.filter((r) => r.recorded);
  const live = rounds.filter((r) => !r.recorded && r.holeByHole && !r.finishedAt);
  const legacy = rounds.filter((r) => !recorded.includes(r) && !live.includes(r));
  const legacyIds = new Set(legacy.map((r) => r.id));
  const base = recorded.reduce(
    (acc, r) => ({ A: acc.A + (r.recorded?.a ?? 0), B: acc.B + (r.recorded?.b ?? 0) }),
    { A: 0, B: 0 } as Record<TeamId, number>
  );

  const matchPoints = calculateMatchPoints(
    matches.filter((m) => legacyIds.has(m.roundId)),
    players,
    legacy,
    scores,
    courses,
    scoringSettings
  );
  matchPoints.A += base.A;
  matchPoints.B += base.B;

  const netRounds = legacy.filter((round) => round.format === "net_score");

  const netPoints = netRounds.reduce<Record<TeamId, number>>(
    (acc, round) => {
      const roundPoints = calculateNetScorePoints(
        players,
        round,
        scores,
        courses,
        scoringSettings
      );

      acc.A += roundPoints.A;
      acc.B += roundPoints.B;

      return acc;
    },
    { A: 0, B: 0 }
  );

  // Rounded to a millionth: thirds (Nassau legs) summed in a different order
  // must still compare equal, so a tied trip reads as a tie.
  const clean = (x: number) => Math.round(x * 1e6) / 1e6;
  return {
    A: clean(matchPoints.A + netPoints.A),
    B: clean(matchPoints.B + netPoints.B),
  };
}

export function buildLeaderboard(
  players: Player[],
  rounds: Round[],
  matches: Match[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings,
  /** Recorded results (hole by hole). When a round has one, it's used as is. */
  roundResults: RoundResultRow[] = []
): LeaderboardRow[] {
  const recordedRounds = new Set(roundResults.map((r) => r.roundId));
  // Individual net rounds on totals: once every card is in, each player's
  // share of the round's points (a dead heat on the cut splits it). Hole-by-
  // hole rounds carry this in round_results. Rounds without per-round
  // handicaps (closed before 29 Nov 2026) keep their old numbers.
  const netShares = new Map<string, number>();
  for (const round of rounds) {
    if (round.format !== "net_score" || recordedRounds.has(round.id) || !round.handicaps) continue;
    const rows = players.map((player) => {
      const score = getScore(scores, round.id, player.id);
      return hasFinalScore(score) ? { id: player.id, net: netScore(player, round, score.grossScore, courses, scoringSettings) } : null;
    });
    if (rows.some((r) => r === null)) continue;
    const sorted = (rows as { id: string; net: number }[]).sort((a, b) => a.net - b.net);
    for (const [id, share] of deadHeatShares(sorted, netScorePointCount(players, scoringSettings))) {
      netShares.set(id, (netShares.get(id) ?? 0) + share);
    }
  }
  return players
    .map((player) => {
      const recorded = roundResults.filter((r) => r.playerId === player.id && r.netToPar != null);
      const playerScores = scores.filter(
        (score): score is ScoreEntry & { grossScore: number } =>
          score.playerId === player.id && hasFinalScore(score) && !recordedRounds.has(score.roundId)
      );

      // A scramble or alternate-shot score is the pair's, not the player's -
      // leave those rounds out of individual net (points still count).
      const isTeamBallRound = (roundId: string) => {
        const rd = rounds.find((x) => x.id === roundId);
        const f = rd?.gameOf?.[player.id]?.format ?? rd?.format;
        if (f !== "scramble" && f !== "alternate_shot") return false;
        // A player on their own in a scramble tee time still played their
        // own ball - their score is theirs.
        return matches.some(
          (m) =>
            m.roundId === roundId &&
            ((m.aPlayers.includes(player.id) && m.aPlayers.length > 1) ||
              (m.bPlayers.includes(player.id) && m.bPlayers.length > 1))
        );
      };
      const netRecorded = recorded.filter((r) => !isTeamBallRound(r.roundId));
      const netScores = playerScores.filter((sc) => !isTeamBallRound(sc.roundId));
      const totalNetToPar =
        netRecorded.reduce((sum, r) => sum + (r.netToPar ?? 0), 0) +
        netScores.reduce((sum, score) => {
          const round = getRound(rounds, score.roundId);
          if (!round) return sum;
          return sum + playerNetToPar(player, round, score.grossScore, courses, scoringSettings);
        }, 0);

      const matchPts = matches.reduce((sum, match) => {
        const result = resolveMatch(
          match,
          players,
          rounds,
          scores,
          courses,
          scoringSettings
        );

        const side = match.aPlayers.includes(player.id)
          ? "A"
          : match.bPlayers.includes(player.id)
          ? "B"
          : null;

        if (!side) return sum;
        // A Nassau is three bets (front, back, overall) plus any presses, each a
        // third of the match. Team points already split it that way; crediting
        // the whole match to the overall winner gave the front-nine and press
        // winners nothing on the individual board.
        if (match.resultLabel?.startsWith("Nassau|")) {
          const third = match.points / 3;
          return match.resultLabel
            .split("|")
            .slice(1)
            .reduce((s, leg) => {
              const who = leg.split(":")[1];
              return s + (who === side ? third : who === "T" ? third / 2 : 0);
            }, sum);
        }
        if (result.winner === side) return sum + match.points;
        if (result.winner === "T") return sum + match.points / 2;

        return sum;
      }, 0);
      // Individual net points earned in recorded rounds.
      // Rounded so thirds from Nassau legs (1/3 + 1/3 + 1/3) still tie
      // exactly with a whole point when sorting and picking co-MVPs.
      const pointsWon =
        Math.round((matchPts + recorded.reduce((sum, r) => sum + (r.share ?? 0), 0) + (netShares.get(player.id) ?? 0)) * 1e6) / 1e6;
      const roundsPlayed = recorded.length + playerScores.length;
      const netRounds = netRecorded.length + netScores.length;

      // Their best single round, for the "Best round" card.
      const perRound = [
        ...netRecorded.map((r) => ({ roundId: r.roundId, netToPar: r.netToPar as number })),
        ...netScores.flatMap((sc) => {
          const round = getRound(rounds, sc.roundId);
          return round ? [{ roundId: sc.roundId, netToPar: playerNetToPar(player, round, sc.grossScore, courses, scoringSettings) }] : [];
        }),
      ];
      const bestRound = perRound.length ? perRound.reduce((a, b) => (b.netToPar < a.netToPar ? b : a)) : null;

      return {
        player,
        roundsPlayed,
        pointsWon,
        totalNetToPar,
        averageNetToPar: netRounds ? totalNetToPar / netRounds : null,
        bestRound,
      };
    })
    .sort((a, b) => {
      if (b.pointsWon !== a.pointsWon) return b.pointsWon - a.pointsWon;

      const aAvg = a.averageNetToPar ?? 999;
      const bAvg = b.averageNetToPar ?? 999;

      return aAvg - bAvg;
    });
}

export function buildTeamSummaries(
  teams: Team[],
  players: Player[],
  rounds: Round[],
  matches: Match[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): TeamSummary[] {
  const points = calculateTeamPoints(
    matches,
    players,
    rounds,
    scores,
    courses,
    scoringSettings
  );

  return teams.map((team) => {
    const teamPlayers = players.filter((player) => player.team === team.id);

    const totalHandicap = teamPlayers.reduce(
      (sum, player) => sum + player.handicapIndex,
      0
    );

    const completedMatches = matches.filter((match) => {
      const result = resolveMatch(
        match,
        players,
        rounds,
        scores,
        courses,
        scoringSettings
      );

      return result.status === "final" && result.winner === team.id;
    }).length;

    return {
      teamId: team.id,
      teamName: team.name,
      playerCount: teamPlayers.length,
      averageHandicap: teamPlayers.length ? totalHandicap / teamPlayers.length : 0,
      totalHandicap,
      points: points[team.id],
      completedMatches,
    };
  });
}

export function getTournamentProgress(
  totalPoints: number,
  matches: Match[],
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
) {
  const teamPoints = calculateTeamPoints(
    matches,
    players,
    rounds,
    scores,
    courses,
    scoringSettings
  );

  const awardedPoints = teamPoints.A + teamPoints.B;
  const remainingPoints = Math.max(totalPoints - awardedPoints, 0);

  const progressPercent =
    totalPoints > 0 ? Math.min((awardedPoints / totalPoints) * 100, 100) : 0;

  const leader =
    teamPoints.A > teamPoints.B ? "A" : teamPoints.B > teamPoints.A ? "B" : "T";

  return {
    teamPoints,
    awardedPoints,
    remainingPoints,
    progressPercent,
    leader,
  };
}

export function getTournamentAwards(
  players: Player[],
  rounds: Round[],
  matches: Match[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings,
  /** Recorded results - without them individual-net points were left out (Wrapped MVP read 4.5 for a 5.5). */
  roundResults: RoundResultRow[] = []
) {
  const leaderboard = buildLeaderboard(
    players,
    rounds,
    matches,
    scores,
    courses,
    scoringSettings,
    roundResults
  );

  const mvp = leaderboard[0] ?? null;
  // Others level with the MVP on points. The board breaks the tie on net
  // average, but the card should say so rather than hide a co-leader.
  const mvpTiedWith = mvp
    ? leaderboard.slice(1).filter((row) => Math.abs(row.pointsWon - mvp.pointsWon) < 1e-6).map((row) => row.player.name)
    : [];

  const coldest =
    [...leaderboard]
      .filter((row) => row.roundsPlayed > 0)
      .sort((a, b) => {
        const aAvg = a.averageNetToPar ?? -999;
        const bAvg = b.averageNetToPar ?? -999;
        return bAvg - aAvg;
      })[0] ?? null;

  // Best single round of the trip - lowest net to par in any one round. This
  // replaced "Point impact", which ranked on the same points as MVP and so
  // never said anything new.
  const best = leaderboard
    .filter((row) => row.bestRound)
    .sort((a, b) => a.bestRound!.netToPar - b.bestRound!.netToPar)[0];
  const bestRound = best
    ? {
        player: best.player,
        netToPar: best.bestRound!.netToPar,
        roundNumber: rounds.find((r) => r.id === best.bestRound!.roundId)?.roundNumber ?? null,
      }
    : null;
  // Kept for screens that still read it (the Overview has its own clutch).
  const clutch = mvp;

  return { mvp, mvpTiedWith, coldest, clutch, bestRound };
}
// ===================== Overview insights (Batch A) =====================

// getRoundStatus() lived here. It decided a round's state by counting
// published scores, which disagreed with the round's own start and finish -
// see features/trip/scoring/roundPhase.ts, which replaces it everywhere.

export type AwardResult = { players: Player[]; detail: string } | null;

function fmtPoints(value: number): string {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

function fmtToPar(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  if (rounded === 0) return "E";
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

// Richer awards for the Overview: returns co-leaders on ties and a stat detail.
export function getOverviewAwards(
  players: Player[],
  rounds: Round[],
  matches: Match[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings,
  roundResults: RoundResultRow[] = []
): { mvp: AwardResult; clutch: AwardResult; coldest: AwardResult } {
  const leaderboard = buildLeaderboard(
    players,
    rounds,
    matches,
    scores,
    courses,
    scoringSettings,
    roundResults
  );

  // MVP - most points won; tiebreak best (lowest) average net.
  let mvp: AwardResult = null;
  if (leaderboard.length > 0) {
    const top = leaderboard[0];
    if (top.pointsWon > 0) {
      const co = leaderboard.filter(
        (r) =>
          r.pointsWon === top.pointsWon &&
          (r.averageNetToPar ?? 9999) === (top.averageNetToPar ?? 9999)
      );
      mvp = {
        players: co.map((r) => r.player),
        detail: `${fmtPoints(top.pointsWon)} pts won`,
      };
    }
  }

  // Coldest - worst (highest) average net to par among players who've played.
  const coldRows = leaderboard.filter(
    (r) => r.roundsPlayed > 0 && r.averageNetToPar !== null
  );
  let coldest: AwardResult = null;
  if (coldRows.length > 0) {
    const worst = [...coldRows].sort(
      (a, b) => (b.averageNetToPar as number) - (a.averageNetToPar as number)
    )[0];
    const co = coldRows.filter(
      (r) => r.averageNetToPar === worst.averageNetToPar
    );
    coldest = {
      players: co.map((r) => r.player),
      detail: `${fmtToPar(worst.averageNetToPar as number)} avg net`,
    };
  }

  // Clutch - most points won in close decided matches (singles within 1-2 net).
  const clutchPoints = new Map<string, number>();
  matches.forEach((match) => {
    const round = getRound(rounds, match.roundId);
    if (!round) return;
    const result = resolveMatch(
      match,
      players,
      rounds,
      scores,
      courses,
      scoringSettings
    );
    if (result.status !== "final") return;
    if (result.winner !== "A" && result.winner !== "B") return;
    if (result.aNet === undefined || result.bNet === undefined) return;
    const margin = Math.abs(result.aNet - result.bNet);
    if (margin < 1 || margin > 2) return;
    const winners = result.winner === "A" ? match.aPlayers : match.bPlayers;
    winners.forEach((pid) =>
      clutchPoints.set(pid, (clutchPoints.get(pid) ?? 0) + match.points)
    );
  });
  let clutch: AwardResult = null;
  if (clutchPoints.size > 0) {
    const max = Math.max(...clutchPoints.values());
    if (max > 0) {
      const ids = [...clutchPoints.entries()]
        .filter(([, v]) => v === max)
        .map(([id]) => id);
      const pls = ids
        .map((id) => getPlayer(players, id))
        .filter((p): p is Player => Boolean(p));
      clutch = {
        players: pls,
        detail: `${fmtPoints(max)} pts in close matches`,
      };
    }
  }

  return { mvp, clutch, coldest };
}

// Best single net round logged so far (lowest net-to-par).
export function getBestNetRound(
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): { player: Player; round: Round; netToPar: number; label: string } | null {
  let best:
    | { player: Player; round: Round; netToPar: number; label: string }
    | null = null;
  scores.forEach((score) => {
    if (!hasFinalScore(score)) return;
    const player = getPlayer(players, score.playerId);
    const round = getRound(rounds, score.roundId);
    if (!player || !round) return;
    // A team ball (scramble, alternate shot) isn't anyone's own round.
    const f = round.gameOf?.[player.id]?.format ?? round.format;
    if (f === "scramble" || f === "alternate_shot") return;
    const netToPar = playerNetToPar(
      player,
      round,
      score.grossScore,
      courses,
      scoringSettings
    );
    if (!best || netToPar < best.netToPar) {
      best = { player, round, netToPar, label: fmtToPar(netToPar) };
    }
  });
  return best;
}

// Biggest mover - largest improvement in net-to-par from a player's first
// logged round to their latest (needs at least two finished rounds).
export function getBiggestMover(
  players: Player[],
  rounds: Round[],
  scores: ScoreEntry[],
  courses: Course[],
  scoringSettings: ScoringSettings
): { player: Player; delta: number; label: string } | null {
  const candidates = players
    .map((player) => {
      const finals = scores
        .filter(
          (s): s is ScoreEntry & { grossScore: number } =>
            s.playerId === player.id && hasFinalScore(s)
        )
        .map((s) => ({ s, round: getRound(rounds, s.roundId) }))
        .filter(
          (x): x is { s: ScoreEntry & { grossScore: number }; round: Round } =>
            Boolean(x.round) &&
            !["scramble", "alternate_shot"].includes(x.round!.gameOf?.[player.id]?.format ?? x.round!.format)
        )
        .sort((a, b) => a.round.roundNumber - b.round.roundNumber);

      if (finals.length < 2) return null;

      const first = playerNetToPar(
        player,
        finals[0].round,
        finals[0].s.grossScore,
        courses,
        scoringSettings
      );
      const last = playerNetToPar(
        player,
        finals[finals.length - 1].round,
        finals[finals.length - 1].s.grossScore,
        courses,
        scoringSettings
      );
      const delta = last - first; // negative = improving

      return {
        player,
        delta,
        label: `${Math.abs(Math.round(delta * 10) / 10)} strokes better`,
      };
    })
    .filter(
      (c): c is { player: Player; delta: number; label: string } =>
        c !== null && c.delta < 0
    );

  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => a.delta - b.delta)[0];
}