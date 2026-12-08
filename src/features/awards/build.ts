// A round's awards, from the raw round data.
//
// Pure: no database, no AI. The server loads the round and hands it here, so
// the whole path from hole scores to filled award lines is testable.
//
// Two different stroke allocations, on purpose:
//   - Player facts use each player's FULL course handicap. Awards compare
//     players across the whole field (medalist, sandbagger), so a player's
//     net must not depend on who they teed off with.
//   - Match facts use the match's own relative strokes - the same maths the
//     live match screen shows - because "gave 8 shots and won by 1" has to
//     mean the shots that were actually given in that match.

import { computeMatchFacts, computePlayerFacts, median, type MatchFacts, type PlayerFacts } from "@/features/awards/detectors";
import type { Stage, Standing } from "@/features/awards/moments";
import { selectAwards, type Award } from "@/features/awards/select";
import type { HoleScoreLite } from "@/features/trip/scoring/liveStandings";
import {
  allocate,
  capScore,
  courseHandicap,
  defaultStyle,
  holesInPlay,
  isMatchFormat,
  matchState,
  playingHandicap,
  type GameShape,
  type RoundInput,
} from "@/features/trip/scoring/engine";

export type BuildInput = {
  roundId: string;
  holes: { hole: number; par: number; si: number }[];
  holesCount: 9 | 18;
  nine: "front" | "back" | null;
  tee: { rating: number | null; slope: number | null; par: number };
  format: string | null;
  /** Tee-time groups and their allowance - the match maths needs them. */
  groups: { playerIds: string[]; allowancePct: number }[];
  /** Everyone who played. `team` is the team code, "A" or "B". */
  players: { id: string; name: string; handicapIndex: number; team: string | null }[];
  holeScores: HoleScoreLite[];
  matches: { id: string; aPlayers: string[]; bPlayers: string[] }[];
  previousNetToPar: Record<string, number>;
  history: { momentId: string; playerId: string }[];
  /** Team points after this round. */
  points: { a: number; b: number };
  stage: Stage;
  /**
   * The full engine input (groups with their games, picks, tees, locked
   * handicaps, max score). When given, awards use exactly the maths the
   * scorecard and results use.
   */
  engineInput?: RoundInput;
};

export type BuiltAwards = {
  facts: PlayerFacts[];
  matchFacts: MatchFacts[];
  awards: Award[];
};

/** Where a team stands. "decided" only once the last round is in and somebody won. */
export function standingFor(
  team: string | null,
  points: { a: number; b: number },
  stage: Stage
): Standing {
  if (team !== "A" && team !== "B") return "tied";
  if (points.a === points.b) return "tied";
  if (stage === "finale") return "decided";
  const mine = team === "A" ? points.a : points.b;
  const theirs = team === "A" ? points.b : points.a;
  return mine > theirs ? "leading" : "trailing";
}

export function buildRoundAwards(input: BuildInput): BuiltAwards {
  const playable = holesInPlay(input.holes, input.holesCount, input.nine);
  const inPlay = new Set(playable.map((h) => h.hole));
  const scores = input.holeScores.filter((s) => s.roundId === input.roundId && inPlay.has(s.hole));

  const fmt = (input.format ?? "best_ball") as GameShape;
  const eng: RoundInput = input.engineInput ?? {
    roundId: input.roundId,
    format: fmt,
    holes: input.holes,
    holesCount: input.holesCount,
    nine: input.nine,
    tee: { rating: input.tee.rating, slope: input.tee.slope },
    players: input.players.map((p) => ({
      id: p.id,
      name: p.name,
      handicapIndex: p.handicapIndex,
      team: p.team === "A" || p.team === "B" ? p.team : null,
    })),
    groups: input.groups.map((g) => ({
      teeTimeId: null,
      playerIds: g.playerIds,
      format: fmt,
      style: defaultStyle(fmt),
      allowancePct: g.allowancePct,
      minUses: 0,
      partnerPick: "team" as const,
    })),
    matches: input.matches.map((m) => ({ ...m, points: 1 })),
    holeScores: scores,
  };
  const par = input.holes.reduce((sum, h) => sum + h.par, 0) || input.tee.par || 72;

  // ---- players, off their full course handicap ----------------------------
  const full = new Map<string, Record<number, number>>();
  const capStrokes = new Map<string, Record<number, number>>();
  for (const p of eng.players) {
    const tee = eng.playerTees?.[p.id] ?? eng.tee;
    // A gross game ("handicaps off") gave nobody a shot - so no "handed a
    // shot and still made double" (Free Square), and net is gross.
    const grossGame = eng.groups.find((g) => g.playerIds.includes(p.id))?.allowancePct === 0;
    const ph = playingHandicap(courseHandicap(p.handicapIndex, tee, par), 100, input.holesCount);
    full.set(p.id, allocate(playable, grossGame ? 0 : ph));
    // The max-score cap always uses the real strokes - the engine does.
    capStrokes.set(p.id, allocate(playable, ph));
  }

  const cardOf = (id: string) => {
    const card: Record<number, number> = {};
    for (const s of scores) if (s.playerId === id) card[s.hole] = s.strokes;
    return card;
  };
  // The same card after the max-score cap - what the leaderboard and results
  // count. Net to par and countback come from this; the colour (snowmen,
  // worst hole, wasted shots) stays on what was actually shot. Before, a 9
  // capped at 8 made "9 shots better than the field" for a player the results
  // had 10 better.
  const parOf = new Map(playable.map((h) => [h.hole, h.par]));
  const cappedCardOf = (id: string) => {
    const card = cardOf(id);
    const st = capStrokes.get(id) ?? {};
    for (const h of Object.keys(card).map(Number)) {
      card[h] = capScore(card[h], parOf.get(h) ?? 4, st[h] ?? 0, eng.maxScore ?? "none");
    }
    return card;
  };

  // First pass without the field, to find the field's day.
  const raw = input.players
    .map((p) => {
      const base = { playerId: p.id, name: p.name, handicapIndex: p.handicapIndex, team: p.team, holes: playable, strokes: full.get(p.id) ?? {}, fieldMedianNetToPar: 0 };
      const shot = computePlayerFacts({ ...base, scores: cardOf(p.id) });
      const counted = computePlayerFacts({ ...base, scores: cappedCardOf(p.id) });
      return shot && counted
        ? { ...shot, netToPar: counted.netToPar, backNineNet: counted.backNineNet, countback: counted.countback }
        : shot;
    })
    .filter((f): f is PlayerFacts => f != null);
  // Only cards with at least nine holes set the bar - a two-hole card would
  // drag the median anywhere.
  const field = median(raw.filter((f) => f.holesPlayed >= 9).map((f) => f.netToPar));
  const facts = raw.map((f) => ({ ...f, vsField: field - f.netToPar }));

  // ---- matches, off the match's own strokes -------------------------------
  const engScores = { ...eng, holeScores: scores };
  const matchFacts = eng.matches
    .map((m) => {
      const st = matchState(engScores, m);
      if (!isMatchFormat(st.format)) return null;
      // A side's shots, averaged so a pair isn't counted as twice the underdog.
      const shots = (side: "A" | "B", ids: string[]) => {
        if (st.format === "scramble" || st.format === "alternate_shot") return st.sideStrokes.find((x) => x.side === side)?.strokes ?? 0;
        const own = st.playerStrokes.filter((x) => ids.includes(x.playerId));
        return own.length ? Math.round(own.reduce((sum, x) => sum + x.strokes, 0) / own.length) : 0;
      };
      return computeMatchFacts({
        matchId: m.id,
        aPlayers: m.aPlayers,
        bPlayers: m.bPlayers,
        holes: st.holes.map((h) => ({ hole: h.hole, winner: h.winner })),
        strokesA: shots("A", m.aPlayers),
        strokesB: shots("B", m.bPlayers),
        // The engine's result: "Won 7&5" is a margin of 7, "Won by 3" (stroke
        // play) is 3 strokes. Only once the match is over.
        result:
          st.winner && st.winner !== "T"
            ? { winner: st.winner, margin: Number(/Won (?:by )?(\d+)/.exec(st.label)?.[1] ?? Math.abs(st.standing)), stroke: st.style === "stroke" }
            : st.winner === "T"
            ? { winner: "T", margin: 0, stroke: st.style === "stroke" }
            : undefined,
      });
    })
    .filter((m): m is MatchFacts => m != null);

  const { awards } = selectAwards({
    roundId: input.roundId,
    players: facts,
    matches: matchFacts,
    previousNetToPar: input.previousNetToPar,
    history: input.history,
    standingOf: (team) => standingFor(team, input.points, input.stage),
    stage: input.stage,
  });

  return { facts, matchFacts, awards };
}
