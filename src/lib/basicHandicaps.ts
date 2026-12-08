// Handicaps for rounds scored as one total per player (basic scoring), worked
// out with the same maths as the hole-by-hole engine: each player's course
// handicap from the tees they actually play, the allowance of their tee
// time's game, rounded the official way, halved for nine holes.
//
// Every screen that shows a net total reads these, so basic and hole-by-hole
// tournaments can never disagree about anyone's strokes.

import { courseHandicap, officialAllowance, officialTeamSplit, playingHandicap, roundHalf, type Tee } from "@/features/trip/scoring/engine";

/** One player's handicap for one round. */
export type RoundHcp = {
  /** Course handicap at 100%, from their tees. */
  ch: number;
  /** Allowance of the game they're in, as a whole percent. */
  pct: number;
  /** Playing handicap: ch x pct, halved on nine holes. */
  ph: number;
};

export function roundHandicapFor(index: number, tee: Tee, par: number, pct: number, holesCount: 9 | 18): RoundHcp {
  const ch = courseHandicap(index, tee, par);
  return { ch, pct, ph: playingHandicap(ch, pct, holesCount) };
}

/**
 * Strokes each side receives over a whole round, for a match scored on
 * totals. Off the lower side, like a match.
 *
 * - Singles and best ball entered per player: each player's playing
 *   handicap, off the lowest in the match (the side's score is its better
 *   net total).
 * - Scramble (one total per side): the official team split of course
 *   handicaps, times the allowance.
 * - Best ball and alternate shot entered as one total per side: the pair's
 *   handicap is the average of their playing handicaps (best ball) or the
 *   allowance of their combined course handicaps (alternate shot).
 */
export function sideStrokesForTotals(
  format: string,
  a: RoundHcp[],
  b: RoundHcp[],
  holesCount: 9 | 18,
  pct: number
): { a: number; b: number } {
  const team = (side: RoundHcp[]): number => {
    if (side.length === 0) return 0;
    if (format === "scramble") {
      const chs = side.map((x) => x.ch).sort((p, q) => p - q);
      const split = officialTeamSplit(chs.length);
      const raw = chs.reduce((s, c, i) => s + c * (split.at(i) ?? 0), 0);
      return roundHalf(((holesCount === 9 ? raw / 2 : raw) * pct) / 100);
    }
    if (format === "alternate_shot") {
      // A player on his own hits every shot, so he counts twice - the same
      // rule as hole-by-hole. Halving him alone gave him half his strokes.
      const sum = side.length === 1 ? 2 * side[0].ch : side.reduce((s, x) => s + x.ch, 0);
      return roundHalf(((holesCount === 9 ? sum / 2 : sum) * pct) / 100);
    }
    return roundHalf(side.reduce((s, x) => s + x.ph, 0) / side.length);
  };
  const ta = team(a);
  const tb = team(b);
  const low = Math.min(ta, tb);
  return { a: ta - low, b: tb - low };
}

/** Which allowance a game uses when nothing else is set. */
export function defaultPctFor(format: string, style: "match" | "stroke" | "nassau" | null | undefined): number {
  return officialAllowance(format, style ?? (format === "scramble" ? "stroke" : "match"));
}

/**
 * Strokes each side of a totals matchup gets, from the round's per-player
 * handicaps and the game of the A side's tee time. Null for rounds closed
 * before per-round handicaps existed (those stay gross).
 */
export function matchSideStrokes(
  round: { format: string; holesCount?: number | null; handicaps?: Record<string, RoundHcp> | null; gameOf?: Record<string, { format: string; pct: number }> | null },
  match: { aPlayers: string[]; bPlayers: string[] }
): { a: number; b: number } | null {
  if (!round.handicaps) return null;
  const hc = (ids: string[]) => ids.map((id) => round.handicaps?.[id]).filter((x): x is RoundHcp => !!x);
  const g = round.gameOf?.[match.aPlayers[0] ?? ""] ?? { format: round.format, pct: 100 };
  return sideStrokesForTotals(g.format, hc(match.aPlayers), hc(match.bPlayers), (round.holesCount === 9 ? 9 : 18), g.pct);
}

