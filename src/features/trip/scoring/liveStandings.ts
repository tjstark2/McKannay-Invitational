// Live standings during a round.
//
// The two scoring modes keep their scores in different places, and that is why
// three of the five screens looked dead mid-round:
//
//   basic_918     one row per player per round in `score_entries`, written when
//                 someone types a front nine or a final gross. There is no
//                 "during" - a score either exists or it does not.
//   hole_by_hole  one row per player PER HOLE in `hole_scores`, written as the
//                 round is played. `score_entries` stays empty until a card is
//                 signed.
//
// Pecking Order, The Nest and Matches all read `score_entries`, so on a
// hole-by-hole round they showed nothing until signing - while the live table
// inside Tee It Up, which reads hole scores directly, updated all along.
//
// This builds one shape from either source so those screens can show the same
// thing: total strokes, how that sits against par, and the net after handicap.

import type { Course, Player, Round, ScoreEntry } from "@/types";
import { allocateForMatch, holesInPlay } from "@/features/trip/scoring/strokeIndex";

export type HoleScoreLite = {
  roundId: string;
  playerId: string;
  hole: number;
  strokes: number;
};

export type LiveRow = {
  playerId: string;
  /** Holes completed. Equals the round length once the card is done. */
  thru: number;
  /** Raw strokes taken across the holes played. */
  gross: number;
  /** Par for the holes actually played, not the whole course. */
  parPlayed: number;
  /** gross - parPlayed. What a scratch player would call their score. */
  toPar: number;
  /** Handicap strokes received across the holes played. */
  strokesGiven: number;
  /** gross - strokesGiven. */
  net: number;
  /** net - parPlayed. This is what decides the match. */
  netToPar: number;
  /** True once every playable hole has a score. */
  complete: boolean;
  /**
   * Net strokes per hole in playing order (hole-by-hole rounds only). Feeds
   * the countback that splits tied net scores.
   */
  netByHole?: number[];
};

/**
 * Build live rows for one hole-by-hole round.
 *
 * `holes` is the course card for the round: hole number, par and stroke index.
 * Strokes are allocated relative to the lowest handicap in each tee-time group,
 * exactly as the scoring card does, so the numbers agree wherever they appear.
 */
export type LiveRoundInput = {
  roundId: string;
  /** Tee-time groups: who is in each, and that group's allowance. */
  groups: { playerIds: string[]; allowancePct: number }[];
  /** The course card for this round. */
  holes: { hole: number; par: number; si: number }[];
  holesCount: 9 | 18;
  nine: "front" | "back" | null;
  tee: { rating: number | null; slope: number | null; par: number };
  players: { id: string; name: string; handicapIndex: number }[];
  holeScores: HoleScoreLite[];
  /**
   * The round's format. A net_score round is a FIELD-WIDE competition, so
   * everyone plays off their own full course handicap. Match play formats are
   * contests within a group, so strokes are relative to the group's low man.
   * Getting this wrong makes a player's net depend on who they teed off with.
   */
  format?: string | null;
};

/** Which stroke basis a format demands. */
export function basisForFormat(format?: string | null): "relative" | "full" {
  return format === "net_score" || format === "stroke_play" ? "full" : "relative";
}

/**
 * Build live rows for one hole-by-hole round.
 *
 * Strokes are allocated per tee-time group, relative to the lowest handicap in
 * that group - the same rule the scoring card uses, so the numbers agree
 * wherever they appear.
 */
export function liveRowsForRound(input: LiveRoundInput): LiveRow[] {
  const playable = holesInPlay(input.holes, input.holesCount, input.nine);
  if (playable.length === 0) return [];
  const parOf = new Map(playable.map((h) => [h.hole, h.par]));

  const mine = input.holeScores.filter(
    (s) => s.roundId === input.roundId && parOf.has(s.hole)
  );
  if (mine.length === 0) return [];

  const strokesFor = new Map<string, Record<number, number>>();
  for (const g of input.groups) {
    const group = g.playerIds
      .map((id) => input.players.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (group.length === 0) continue;
    allocateForMatch({
      players: group.map((p) => ({
        playerId: p.id,
        name: p.name,
        index: p.handicapIndex,
      })),
      tee: input.tee,
      holes: input.holes,
      holesCount: input.holesCount,
      nine: input.nine,
      allowancePct: g.allowancePct,
      basis: basisForFormat(input.format),
    }).forEach((a) => strokesFor.set(a.playerId, a.byHole));
  }

  const out: LiveRow[] = [];
  for (const p of input.players) {
    const played = mine.filter((s) => s.playerId === p.id);
    if (played.length === 0) continue;
    const byHole = strokesFor.get(p.id) ?? {};
    let gross = 0;
    let parPlayed = 0;
    let strokesGiven = 0;
    for (const s of played) {
      gross += s.strokes;
      parPlayed += parOf.get(s.hole) ?? 4;
      strokesGiven += byHole[s.hole] ?? 0;
    }
    const net = gross - strokesGiven;
    const netByHole = playable
      .map((h) => {
        const sc = played.find((s) => s.hole === h.hole);
        return sc ? sc.strokes - (byHole[h.hole] ?? 0) : null;
      })
      .filter((n): n is number => n != null);
    out.push({
      playerId: p.id,
      thru: played.length,
      gross,
      parPlayed,
      toPar: gross - parPlayed,
      strokesGiven,
      net,
      netToPar: net - parPlayed,
      complete: played.length === playable.length,
      netByHole,
    });
  }
  return out.sort(compareLiveRows);
}

/**
 * Countback windows for a finished card: back nine, last six, last three,
 * last hole - the usual golf club rule. A nine-hole card skips the back nine.
 */
function countbackKey(row: LiveRow): number[] {
  const h = row.netByHole ?? [];
  if (!row.complete || h.length === 0) return [];
  const sum = (n: number) => h.slice(-n).reduce((a, b) => a + b, 0);
  const windows = h.length >= 18 ? [9, 6, 3, 1] : [6, 3, 1];
  return windows.filter((w) => w <= h.length).map(sum);
}

/**
 * Who ranks higher on net. Lower net to par first; for two finished cards
 * level on net, the countback decides (back nine, last 6, last 3, last hole).
 * Unfinished cards fall back to "more holes played ranks higher".
 * Returns 0 only for a genuine dead heat.
 */
export function compareLiveRows(a: LiveRow, b: LiveRow): number {
  if (a.netToPar !== b.netToPar) return a.netToPar - b.netToPar;
  if (a.complete && b.complete) {
    const ka = countbackKey(a);
    const kb = countbackKey(b);
    for (let i = 0; i < Math.min(ka.length, kb.length); i += 1) {
      if (ka[i] !== kb[i]) return ka[i] - kb[i];
    }
    return 0;
  }
  return b.thru - a.thru;
}

/** True when two rows cannot be split by net or countback. */
export function deadHeat(a: LiveRow, b: LiveRow): boolean {
  return a.complete && b.complete && compareLiveRows(a, b) === 0;
}

/**
 * How much of a point each player earns in a net-score round where the
 * lowest `count` cards score. Rows must already be sorted with
 * compareLiveRows. Countback splits most ties; a true dead heat that
 * straddles the cut shares the remaining points equally (two players tied
 * for the last point get half each).
 */
export function netPointShares(rows: LiveRow[], count: number): Map<string, number> {
  const out = new Map<string, number>();
  let i = 0;
  while (i < rows.length) {
    let j = i + 1;
    while (j < rows.length && deadHeat(rows[i], rows[j])) j += 1;
    const size = j - i;
    const slots = Math.max(0, Math.min(count, j) - i);
    const share = slots / size;
    for (let k = i; k < j; k += 1) out.set(rows[k].playerId, share);
    i = j;
  }
  return out;
}

/** Why a tied pair was split, for a small "on countback" note. */
export function wonOnCountback(a: LiveRow, b: LiveRow): boolean {
  return a.complete && b.complete && a.netToPar === b.netToPar && compareLiveRows(a, b) !== 0;
}

/**
 * The same shape from a basic 9/18 tournament, where a round is a single
 * submitted number. There is no partial state, so `thru` is all or nothing.
 */
export function liveRowsFromEntries(
  round: Round,
  holesCount: 9 | 18,
  players: Player[],
  scores: ScoreEntry[],
  courses: Course[],
  courseHandicapOf: (player: Player, round: Round, courses: Course[]) => number
): LiveRow[] {
  const course = courses.find((c) => c.id === round.courseId);
  const par = course?.par ?? 72;
  const holesPlayed = holesCount === 9 ? 9 : 18;
  const parPlayed = holesCount === 9 ? Math.round(par / 2) : par;

  const out: LiveRow[] = [];
  for (const p of players) {
    const s = scores.find((x) => x.roundId === round.id && x.playerId === p.id);
    if (!s || s.grossScore == null) continue;
    const strokesGiven = courseHandicapOf(p, round, courses);
    const net = s.grossScore - strokesGiven;
    out.push({
      playerId: p.id,
      thru: holesPlayed,
      gross: s.grossScore,
      parPlayed,
      toPar: s.grossScore - parPlayed,
      strokesGiven,
      net,
      netToPar: net - parPlayed,
      complete: true,
    });
  }
  return out.sort((a, b) => a.netToPar - b.netToPar);
}

/** "E", "+3", "-2" - how a golfer writes a score against par. */
export function toParLabel(n: number): string {
  if (n === 0) return "E";
  return n > 0 ? `+${n}` : `${n}`;
}


/** Where a match stands right now, from holes both sides have finished. */
export type LiveMatchState = {
  matchId: string;
  /** Holes where BOTH sides have a score. */
  thru: number;
  /** Net holes up for side A. Negative means B is up, 0 is all square. */
  standing: number;
  /** "2 UP", "ALL SQUARE", "3 DOWN" from side A's point of view. */
  label: string;
  /**
   * Hole by hole, in playing order: who won each completed hole. This is the
   * per-hole payoff of entering scores hole by hole - it shows HOW a match got
   * to 2 up, not just that it is.
   */
  holes: { hole: number; winner: "A" | "B" | "T" }[];
};

/**
 * Live status for each match, best ball per side.
 *
 * Deliberately does NOT decide a winner or award points: a match is not
 * settled until the cards are signed, and showing a result from a half-played
 * round would put points on the board that can still move.
 */
export function liveMatchStates(
  input: LiveRoundInput,
  matches: { id: string; aPlayers: string[]; bPlayers: string[] }[]
): LiveMatchState[] {
  const playable = holesInPlay(input.holes, input.holesCount, input.nine);
  if (playable.length === 0) return [];
  const parOf = new Map(playable.map((h) => [h.hole, h.par]));
  const mine = input.holeScores.filter(
    (s) => s.roundId === input.roundId && parOf.has(s.hole)
  );
  if (mine.length === 0) return [];

  // Same allocation the card uses, so the numbers agree.
  const strokesFor = new Map<string, Record<number, number>>();
  for (const g of input.groups) {
    const group = g.playerIds
      .map((id) => input.players.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (group.length === 0) continue;
    allocateForMatch({
      players: group.map((p) => ({ playerId: p.id, name: p.name, index: p.handicapIndex })),
      tee: input.tee,
      holes: input.holes,
      holesCount: input.holesCount,
      nine: input.nine,
      allowancePct: g.allowancePct,
      basis: basisForFormat(input.format),
    }).forEach((a) => strokesFor.set(a.playerId, a.byHole));
  }

  const bestNetOn = (ids: string[], hole: number): number | null => {
    const nets = ids
      .map((id) => {
        const sc = mine.find((s) => s.playerId === id && s.hole === hole);
        if (!sc) return null;
        return sc.strokes - ((strokesFor.get(id) ?? {})[hole] ?? 0);
      })
      .filter((n): n is number => n != null);
    // Every player on the side has to be in before the hole counts.
    return nets.length === ids.length && nets.length > 0 ? Math.min(...nets) : null;
  };

  return matches.map((m) => {
    let standing = 0;
    let thru = 0;
    const holes: { hole: number; winner: "A" | "B" | "T" }[] = [];
    for (const h of playable) {
      const a = bestNetOn(m.aPlayers, h.hole);
      const b = bestNetOn(m.bPlayers, h.hole);
      if (a == null || b == null) continue;
      thru += 1;
      if (a < b) {
        standing += 1;
        holes.push({ hole: h.hole, winner: "A" });
      } else if (b < a) {
        standing -= 1;
        holes.push({ hole: h.hole, winner: "B" });
      } else {
        holes.push({ hole: h.hole, winner: "T" });
      }
    }
    const up = Math.abs(standing);
    const label =
      thru === 0 ? "Not started" : standing === 0 ? "All square" : `${up} up`;
    return { matchId: m.id, thru, standing, label, holes };
  });
}
