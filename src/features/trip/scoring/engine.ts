// The scoring engine. ONE place that turns gross scores into strokes, nets,
// match status, field rankings and points - for every screen and the server.
//
// Rules it follows (USGA Rules of Handicapping, Appendix C):
//   1. Course handicap = index x slope / 113 + (rating - par), rounded to
//      nearest, from each player's own tee.
//   2. Playing handicap = course handicap x the game's allowance, rounded to
//      nearest. A plus handicap stays a plus (gives strokes back).
//   3. Match games: the lowest playing handicap IN THAT MATCH plays off 0, the
//      others get the difference. Field games: everyone off their own.
//   Strokes fall on the hardest holes first; a 9-hole round halves the
//   playing handicap.
//
// Players only ever enter gross. Everything else is worked out here.

import { compareLiveRows, netPointShares, type HoleScoreLite, type LiveRow } from "@/features/trip/scoring/liveStandings";

// ---------------------------------------------------------------- types

export type Hole = { hole: number; par: number; si: number };
export type Tee = {
  rating: number | null;
  slope: number | null;
  /** This tee's own stroke index per hole, when the card differs by tee. */
  si?: Record<number, number> | null;
};
export type MaxScore = "none" | "double_par" | "net_double_bogey";
/** Team shape of a game. */
export type GameShape =
  | "match_play"
  | "best_ball"
  | "scramble"
  | "alternate_shot"
  | "shamble"
  | "net_score"
  | "stableford"
  | "casual";
/**
 * How a head-to-head game is won. Nassau is match play counted three times:
 * front 9, back 9 and the full 18, each worth a third of the match's points.
 */
export type ScoringStyle = "match" | "stroke" | "nassau";

/** A game the whole round (or each tee time) plays alongside the main one. */
export type SideGameKind = "net" | "stableford" | "skins";
export type SideGame = {
  kind: SideGameKind;
  allowancePct: number;
  /**
   * Team points: "top_half" (half the players score, like net), "per_skin"
   * (skins only: a point per skin), "none" (bragging rights), or a number
   * (that many players score).
   */
  points: "top_half" | "per_skin" | "none" | number;
  /** Skins: one pot for the round, or a pot per tee time. */
  scope?: "round" | "group";
  /** Skins: a tied hole carries its skin to the next. */
  carryOver?: boolean;
};
/** How the best ball partner rule picks: the team on every hole, or the app. */
export type PartnerPick = "team" | "auto";

export type EnginePlayer = {
  id: string;
  name: string;
  handicapIndex: number;
  team?: "A" | "B" | null;
};

/** One tee time's game. */
export type EngineGroup = {
  teeTimeId: string | null;
  playerIds: string[];
  format: GameShape;
  style: ScoringStyle;
  allowancePct: number;
  /** Partner rule (best ball) / drive rule (scramble). 0 = off. */
  minUses: number;
  partnerPick: PartnerPick;
  /** Scramble team-handicap split, low to high, as fractions. Null = official. */
  teamSplit?: number[] | null;
  /** Nassau: start a new bet automatically whenever a side goes 2 down. */
  presses?: boolean;
};

export type EngineMatch = {
  id: string;
  aPlayers: string[];
  bPlayers: string[];
  points: number;
  /** Which tee time it belongs to, when known. */
  teeTimeId?: string | null;
};

export type HolePick = {
  matchId: string;
  side: "A" | "B";
  hole: number;
  playerId: string;
  kind: "ball" | "drive";
};

export type RoundInput = {
  roundId: string;
  /** The round's own format, used when a group has none. */
  format: string;
  holes: Hole[];
  holesCount: 9 | 18;
  nine: "front" | "back" | null;
  /** The round's default tee. */
  tee: Tee;
  /** Per-player tee overrides. */
  playerTees?: Record<string, Tee>;
  players: EnginePlayer[];
  groups: EngineGroup[];
  matches: EngineMatch[];
  holeScores: HoleScoreLite[];
  picks?: HolePick[];
  maxScore?: MaxScore;
  /** Individual net: how many score. Null = half the players in the round. */
  netPointOverride?: number | null;
  /** Individual net: what each scoring place is worth. Null / 0 = 1 point each. */
  netPlaceValue?: number | null;
  /** Bonus games played alongside the main one (net, Stableford, skins). */
  sideGames?: SideGame[];
};

// ---------------------------------------------------------------- defaults

/** Official USGA allowances, as whole percents. */
export function officialAllowance(format: string, style: ScoringStyle = "match"): number {
  const match = style !== "stroke"; // Nassau is match play
  if (format === "match_play") return match ? 100 : 95;
  if (format === "best_ball" || format === "shamble") return match ? 90 : 85;
  if (format === "net_score" || format === "stableford") return 95;
  if (format === "scramble") return 100; // the team split carries the reduction
  if (format === "alternate_shot") return 50; // of the pair's combined handicaps
  return 100;
}

/** Official allowance for a side game. */
export function sideGameAllowance(kind: SideGameKind): number {
  return kind === "skins" ? 100 : 95;
}

/** Default scoring style for a game. */
export function defaultStyle(format: string): ScoringStyle {
  return format === "scramble" ? "stroke" : "match";
}

/** Games where each side plays one ball and enters one score. */
export function isTeamBall(f: string): boolean {
  return f === "scramble" || f === "alternate_shot";
}

/** Games where everyone is ranked on their own card. */
export function isFieldFormat(f: string): boolean {
  return f === "net_score" || f === "stableford";
}

/** Official scramble team-handicap split, low to high. */
export function officialTeamSplit(size: number): number[] {
  if (size <= 1) return [1];
  if (size === 2) return [0.35, 0.15];
  if (size === 3) return [0.2, 0.15, 0.1];
  return [0.25, 0.2, 0.15, 0.1];
}

export function isMatchFormat(f: string): boolean {
  return f === "match_play" || f === "best_ball" || f === "scramble" || f === "alternate_shot" || f === "shamble";
}

/** Stableford points for a net score on a hole: net double bogey or worse 0, bogey 1, par 2, birdie 3... */
export function stablefordPoints(net: number, par: number): number {
  return Math.max(0, 2 + par - net);
}

// ---------------------------------------------------------------- handicaps

/** Round half away from zero, so -0.5 gives -1 and 0.5 gives 1. */
export function roundHalf(x: number): number {
  // Snap away floating-point dust first. A 2-person scramble of course
  // handicaps -1 and 9 is 35% x -1 + 15% x 9 = exactly 1.0, half of it 0.5 -
  // but in floating point it comes out 0.49999999999999994 and rounded DOWN,
  // so a 9-hole team got 0 strokes instead of 1.
  const y = Math.round(x * 1e9) / 1e9;
  return y < 0 ? -Math.round(-y) : Math.round(y);
}

/** Course handicap, rounded to nearest. */
export function courseHandicap(index: number, tee: Tee, par: number): number {
  const slope = tee.slope ?? 113;
  const rating = tee.rating ?? par;
  return roundHalf(index * (slope / 113) + (rating - par));
}

/** Playing handicap for a game, for the holes being played. */
export function playingHandicap(courseHcp: number, allowancePct: number, holesCount: 9 | 18): number {
  const base = holesCount === 9 ? roundHalf(courseHcp / 2) : courseHcp;
  return roundHalf((base * allowancePct) / 100);
}

/** Holes in play, in playing order. */
export function holesInPlay(all: Hole[], holesCount: 9 | 18, nine: "front" | "back" | null): Hole[] {
  const sorted = [...all].sort((a, b) => a.hole - b.hole);
  if (holesCount === 18) return sorted;
  return nine === "back" ? sorted.filter((h) => h.hole >= 10) : sorted.filter((h) => h.hole <= 9);
}

/**
 * Put `strokes` on holes. Positive: hardest first (stroke index 1 up), wrapping
 * past the last hole. Negative (a plus handicap): one back on the easiest
 * holes first.
 */
export function allocate(holes: Hole[], strokes: number): Record<number, number> {
  const out: Record<number, number> = {};
  if (strokes === 0 || holes.length === 0) return out;
  const ranked = [...holes].sort((a, b) => (strokes > 0 ? a.si - b.si : b.si - a.si));
  const step = strokes > 0 ? 1 : -1;
  for (let i = 0; i < Math.abs(strokes); i++) {
    const h = ranked[i % ranked.length];
    out[h.hole] = (out[h.hole] ?? 0) + step;
  }
  return out;
}

/** The score that counts on a hole, after the max-score cap. */
export function capScore(gross: number, par: number, strokesOnHole: number, mode: MaxScore = "none"): number {
  if (mode === "double_par") return Math.min(gross, 2 * par);
  if (mode === "net_double_bogey") return Math.min(gross, par + 2 + Math.max(0, strokesOnHole));
  return gross;
}

/** What "Pick up" records. */
export function pickUpScore(par: number, strokesOnHole: number, mode: MaxScore): number | null {
  if (mode === "double_par") return 2 * par;
  if (mode === "net_double_bogey") return par + 2 + Math.max(0, strokesOnHole);
  return null;
}

// ---------------------------------------------------------------- the round

type Ctx = {
  input: RoundInput;
  /** Holes in play, with the round tee's stroke index. */
  playable: Hole[];
  /** Holes in play with a player's own tee's stroke index (when it differs). */
  playableFor: (playerId: string) => Hole[];
  parOf: Map<number, number>;
  gross: Map<string, Map<number, number>>; // player -> hole -> raw strokes
  ch: Map<string, number>; // course handicap per player
  full: Map<string, Record<number, number>>; // full-allowance strokes (100%) for caps
};

function teeFor(input: RoundInput, playerId: string): Tee {
  return input.playerTees?.[playerId] ?? input.tee;
}

function coursePar(input: RoundInput): number {
  return input.holes.reduce((s, h) => s + h.par, 0) || 72;
}

/** Holes with a tee's own stroke index swapped in. */
function withTeeSi(holes: Hole[], tee: Tee | undefined): Hole[] {
  const si = tee?.si;
  if (!si) return holes;
  return holes.map((h) => (si[h.hole] ? { ...h, si: si[h.hole] } : h));
}

function context(input: RoundInput): Ctx {
  const playable = withTeeSi(holesInPlay(input.holes, input.holesCount, input.nine), input.tee);
  const byPlayer = new Map<string, Hole[]>();
  const playableFor = (pid: string) => {
    const t = input.playerTees?.[pid];
    if (!t?.si) return playable;
    let h = byPlayer.get(pid);
    if (!h) {
      h = withTeeSi(playable, t);
      byPlayer.set(pid, h);
    }
    return h;
  };
  const parOf = new Map(playable.map((h) => [h.hole, h.par]));
  const gross = new Map<string, Map<number, number>>();
  for (const s of input.holeScores) {
    if (s.roundId !== input.roundId || !parOf.has(s.hole)) continue;
    const m = gross.get(s.playerId) ?? new Map<number, number>();
    m.set(s.hole, s.strokes);
    gross.set(s.playerId, m);
  }
  const par = coursePar(input);
  const ch = new Map<string, number>();
  const full = new Map<string, Record<number, number>>();
  for (const p of input.players) {
    const c = courseHandicap(p.handicapIndex, teeFor(input, p.id), par);
    ch.set(p.id, c);
    full.set(p.id, allocate(playableFor(p.id), playingHandicap(c, 100, input.holesCount)));
  }
  return { input, playable, playableFor, parOf, gross, ch, full };
}

/** Capped gross for a player on a hole, or null if not entered. */
function scoreOn(ctx: Ctx, playerId: string, hole: number): number | null {
  const g = ctx.gross.get(playerId)?.get(hole);
  if (g == null) return null;
  return capScore(g, ctx.parOf.get(hole) ?? 4, ctx.full.get(playerId)?.[hole] ?? 0, ctx.input.maxScore ?? "none");
}

/** The group (game) a match belongs to. */
function groupForMatch(input: RoundInput, m: EngineMatch): EngineGroup | null {
  if (m.teeTimeId) {
    const g = input.groups.find((x) => x.teeTimeId === m.teeTimeId);
    if (g) return g;
  }
  const ids = [...m.aPlayers, ...m.bPlayers];
  return input.groups.find((g) => ids.every((id) => g.playerIds.includes(id))) ?? input.groups.find((g) => ids.some((id) => g.playerIds.includes(id))) ?? null;
}

function groupForPlayer(input: RoundInput, playerId: string): EngineGroup | null {
  return input.groups.find((g) => g.playerIds.includes(playerId)) ?? null;
}

// ---------------------------------------------------------------- strokes

export type PlayerStrokes = {
  playerId: string;
  courseHandicap: number;
  playingHandicap: number;
  /** Strokes received in this competition (after "off the lowest"). */
  strokes: number;
  byHole: Record<number, number>;
};

/** Strokes for the players in one match (singles / best ball). */
export function matchStrokes(input: RoundInput, m: EngineMatch, ctx = context(input)): PlayerStrokes[] {
  const g = groupForMatch(input, m);
  const pct = g?.allowancePct ?? officialAllowance(g?.format ?? input.format, g?.style);
  const ids = [...m.aPlayers, ...m.bPlayers];
  const ph = ids.map((id) => ({ id, ch: ctx.ch.get(id) ?? 0, ph: playingHandicap(ctx.ch.get(id) ?? 0, pct, input.holesCount) }));
  const low = Math.min(...ph.map((x) => x.ph));
  return ph.map((x) => {
    const strokes = x.ph - low;
    return { playerId: x.id, courseHandicap: x.ch, playingHandicap: x.ph, strokes, byHole: allocate(ctx.playableFor(x.id), strokes) };
  });
}

export type SideStrokes = { side: "A" | "B"; teamHandicap: number; strokes: number; byHole: Record<number, number> };

/** Scramble: a team handicap per side, then the higher gets the difference. */
export function scrambleStrokes(input: RoundInput, m: EngineMatch, ctx = context(input)): SideStrokes[] {
  const g = groupForMatch(input, m);
  const pct = g?.allowancePct ?? 100;
  const team = (ids: string[]) => {
    const chs = ids.map((id) => ctx.ch.get(id) ?? 0).sort((a, b) => a - b);
    const split = g?.teamSplit && g.teamSplit.length >= chs.length ? g.teamSplit : officialTeamSplit(chs.length);
    const raw = chs.reduce((s, c, i) => s + c * (split[i] ?? 0), 0);
    const base = input.holesCount === 9 ? raw / 2 : raw;
    return roundHalf((base * pct) / 100);
  };
  const a = team(m.aPlayers);
  const b = team(m.bPlayers);
  const low = Math.min(a, b);
  return [
    { side: "A", teamHandicap: a, strokes: a - low, byHole: allocate(ctx.playable, a - low) },
    { side: "B", teamHandicap: b, strokes: b - low, byHole: allocate(ctx.playable, b - low) },
  ];
}

/**
 * Alternate shot (foursomes): each pair's handicap is the allowance (50%) of
 * their combined course handicaps; the higher pair gets the difference.
 */
export function alternateShotStrokes(input: RoundInput, m: EngineMatch, ctx = context(input)): SideStrokes[] {
  const g = groupForMatch(input, m);
  const pct = g?.allowancePct ?? 50;
  const team = (ids: string[]) => {
    // A player on his own (uneven teams) hits every shot himself, so he plays
    // off his full handicap: count him twice, so 50% of "the pair" is all of
    // his. Halving it handed a 30-handicap's strokes to the pair he was playing.
    const sum = ids.length === 1 ? 2 * (ctx.ch.get(ids[0]) ?? 0) : ids.reduce((s, id) => s + (ctx.ch.get(id) ?? 0), 0);
    const base = input.holesCount === 9 ? sum / 2 : sum;
    return roundHalf((base * pct) / 100);
  };
  const a = team(m.aPlayers);
  const b = team(m.bPlayers);
  const low = Math.min(a, b);
  return [
    { side: "A", teamHandicap: a, strokes: a - low, byHole: allocate(ctx.playable, a - low) },
    { side: "B", teamHandicap: b, strokes: b - low, byHole: allocate(ctx.playable, b - low) },
  ];
}

/** Side strokes for a one-ball team game. */
export function teamBallStrokes(input: RoundInput, m: EngineMatch, ctx = context(input)): SideStrokes[] {
  const g = groupForMatch(input, m);
  return (g?.format ?? input.format) === "alternate_shot" ? alternateShotStrokes(input, m, ctx) : scrambleStrokes(input, m, ctx);
}

/**
 * Alternate shot: who tees off on a hole. The pair picks who drives the
 * first hole (a "drive" pick on it); they then alternate, so that player has
 * the odd holes of the round and the partner the even ones.
 */
export function alternateTeeOff(input: RoundInput, m: EngineMatch, side: "A" | "B", hole: number): string | null {
  const ids = side === "A" ? m.aPlayers : m.bPlayers;
  if (ids.length < 2) return ids[0] ?? null;
  const playable = holesInPlay(input.holes, input.holesCount, input.nine);
  const first = playable[0]?.hole;
  const pick = (input.picks ?? []).find((p) => p.matchId === m.id && p.side === side && p.kind === "drive" && p.hole === first);
  if (!pick) return null;
  const starter = pick.playerId;
  const other = ids.find((id) => id !== starter) ?? starter;
  const idx = playable.findIndex((h) => h.hole === hole);
  if (idx < 0) return null;
  return idx % 2 === 0 ? starter : other;
}

// ---------------------------------------------------------------- matches

export type CountedHole = {
  hole: number;
  /** Whose score counted for the side, best ball only. */
  playerId: string | null;
  net: number;
  /** The partner rule forced this pick. */
  locked: boolean;
  lockReason?: string;
};

export type PartnerNeed = { playerId: string; used: number; needed: number; remaining: number };

export type MatchStatus = "not_started" | "live" | "dormie" | "won" | "halved" | "final";

export type MatchState = {
  matchId: string;
  format: GameShape;
  style: ScoringStyle;
  /** Holes both sides have finished. */
  thru: number;
  /** Match play: holes up for A (negative = B up). Stroke play: B net minus A net (positive = A ahead). */
  standing: number;
  status: MatchStatus;
  /** Set once the match is over (won early, all holes played, or halved). */
  winner: "A" | "B" | "T" | null;
  /** "2 up", "All square", "Dormie", "Won 4&3", "Won 1 up", "Halved", "Won by 2". */
  label: string;
  holes: { hole: number; winner: "A" | "B" | "T"; aNet: number; bNet: number }[];
  /** Strokes per player (singles/best ball) - empty for scramble. */
  playerStrokes: PlayerStrokes[];
  /** Strokes per side (scramble only). */
  sideStrokes: SideStrokes[];
  /** Best ball: which score counted on each hole, per side. */
  counted: { A: CountedHole[]; B: CountedHole[] };
  /** Partner/drive rule progress per player, when the rule is on. */
  needs: { A: PartnerNeed[]; B: PartnerNeed[] };
  aNet: number;
  bNet: number;
  /** Nassau: the three matches inside the one. */
  nassau?: { front: MatchPart; back: MatchPart; overall: MatchPart; presses: Press[] } | null;
};

/** An automatic Nassau press: a new bet from `startHole` to the end of its nine. */
export type Press = MatchPart & { startHole: number; nine: "front" | "back" };

/**
 * Automatic 2-down presses within one nine. Whenever a side is 2 down in the
 * newest bet on that nine (the original or the last press), a new bet starts
 * on the next hole and runs to the end of the nine.
 */
export function nassauPresses(results: { hole: number; winner: "A" | "B" | "T" }[], nineHoles: number[], nine: "front" | "back"): Press[] {
  const presses: Press[] = [];
  let starts: number[] = [nineHoles[0]];
  // Walk the nine; check the newest bet after each hole.
  for (let i = 0; i < nineHoles.length - 1; i++) {
    const upTo = nineHoles[i];
    const newest = starts[starts.length - 1];
    const run = results.filter((r) => r.hole >= newest && r.hole <= upTo && nineHoles.includes(r.hole));
    if (run.length === 0 || !results.some((r) => r.hole === upTo)) continue;
    const standing = run.reduce((s, r) => s + (r.winner === "A" ? 1 : r.winner === "B" ? -1 : 0), 0);
    if (Math.abs(standing) >= 2) starts = [...starts, nineHoles[i + 1]];
  }
  for (const start of starts.slice(1)) {
    const holes = nineHoles.filter((h) => h >= start);
    const part = walkMatchPlay(results.filter((r) => holes.includes(r.hole)), holes.length);
    presses.push({ ...part, startHole: start, nine });
  }
  return presses;
}

/** One leg of a match (Nassau front, back or overall). */
export type MatchPart = {
  thru: number;
  holesInPart: number;
  standing: number;
  status: MatchStatus;
  winner: "A" | "B" | "T" | null;
  label: string;
};

/** Match play over a run of holes. `results` are the holes both sides have finished, in order. */
export function walkMatchPlay(results: { hole: number; winner: "A" | "B" | "T" }[], holesInPart: number): MatchPart {
  let standing = 0;
  let decided: { up: number; toPlay: number; at: number } | null = null;
  results.forEach((r, idx) => {
    if (decided) return;
    standing += r.winner === "A" ? 1 : r.winner === "B" ? -1 : 0;
    const left = holesInPart - (idx + 1);
    if (Math.abs(standing) > left) decided = { up: Math.abs(standing), toPlay: left, at: idx + 1 };
  });
  const thru = results.length;
  if (decided) {
    const d = decided as { up: number; toPlay: number; at: number };
    return {
      thru,
      holesInPart,
      standing,
      status: "won",
      winner: standing > 0 ? "A" : "B",
      label: d.toPlay === 0 ? `Won ${d.up} up` : `Won ${d.up}&${d.toPlay}`,
    };
  }
  if (thru >= holesInPart) {
    const winner = standing > 0 ? "A" : standing < 0 ? "B" : "T";
    return { thru, holesInPart, standing, status: winner === "T" ? "halved" : "won", winner, label: winner === "T" ? "Halved" : `Won ${Math.abs(standing)} up` };
  }
  if (thru === 0) return { thru, holesInPart, standing: 0, status: "not_started", winner: null, label: "Not started" };
  const left = holesInPart - thru;
  if (standing !== 0 && Math.abs(standing) === left) {
    return { thru, holesInPart, standing, status: "dormie", winner: null, label: `Dormie ${Math.abs(standing)}` };
  }
  return { thru, holesInPart, standing, status: "live", winner: null, label: standing === 0 ? "All square" : `${Math.abs(standing)} up` };
}

/**
 * Best ball side score for every hole, honouring the partner rule.
 *
 * The rule: each partner's score must count on at least `min` holes. The team
 * picks (or the app takes the better net). When a partner's remaining holes
 * equal the holes they still need, their score is locked in - so the rule can
 * never be broken by accident.
 */
function bestBallSide(
  ctx: Ctx,
  ids: string[],
  strokes: Map<string, Record<number, number>>,
  min: number,
  picks: HolePick[],
  mode: PartnerPick
): { counted: Map<number, CountedHole>; needs: PartnerNeed[] } {
  const uses = new Map(ids.map((id) => [id, 0]));
  const counted = new Map<number, CountedHole>();
  const order = ctx.playable;
  const ruleOn = min > 0 && ids.length > 1;
  order.forEach((h, idx) => {
    const nets = ids.map((id) => {
      const s = scoreOn(ctx, id, h.hole);
      return s == null ? null : { id, net: s - (strokes.get(id)?.[h.hole] ?? 0) };
    });
    if (nets.some((n) => n == null)) return; // every partner in before the hole counts
    const list = nets as { id: string; net: number }[];
    const remaining = order.length - idx; // this hole included
    let chosen: { id: string; net: number } | undefined;
    let locked = false;
    let lockReason: string | undefined;
    if (ruleOn) {
      const forced = list
        .map((x) => ({ ...x, need: Math.max(0, min - (uses.get(x.id) ?? 0)) }))
        .filter((x) => x.need >= remaining && x.need > 0)
        .sort((a, b) => b.need - a.need);
      if (forced.length > 0) {
        chosen = forced[0];
        locked = true;
        const name = ctx.input.players.find((p) => p.id === chosen!.id)?.name ?? "This player";
        lockReason = `${name} needs ${forced[0].need} more with ${remaining} hole${remaining === 1 ? "" : "s"} left`;
      }
    }
    if (!chosen && ruleOn && mode === "team") {
      const pick = picks.find((p) => p.hole === h.hole && p.kind === "ball");
      if (pick) chosen = list.find((x) => x.id === pick.playerId);
    }
    if (!chosen) {
      const best = Math.min(...list.map((x) => x.net));
      const tied = list.filter((x) => x.net === best);
      // Level nets: count it for whoever needs it more (only matters with the rule on).
      chosen = tied.sort((a, b) => (uses.get(a.id) ?? 0) - (uses.get(b.id) ?? 0))[0];
    }
    uses.set(chosen.id, (uses.get(chosen.id) ?? 0) + 1);
    counted.set(h.hole, { hole: h.hole, playerId: chosen.id, net: chosen.net, locked, lockReason });
  });
  const remainingAfter = order.length - [...counted.keys()].length;
  const needs = ruleOn
    ? ids.map((id) => ({ playerId: id, used: uses.get(id) ?? 0, needed: Math.max(0, min - (uses.get(id) ?? 0)), remaining: remainingAfter }))
    : [];
  return { counted, needs };
}

/** Scramble drive-rule progress. Informational: it never changes the score. */
function driveNeeds(ctx: Ctx, ids: string[], min: number, picks: HolePick[], holesDone: number): PartnerNeed[] {
  if (min <= 0) return [];
  const remaining = ctx.playable.length - holesDone;
  return ids.map((id) => {
    const used = picks.filter((p) => p.kind === "drive" && p.playerId === id).length;
    return { playerId: id, used, needed: Math.max(0, min - used), remaining };
  });
}

export function matchState(input: RoundInput, m: EngineMatch, ctx = context(input)): MatchState {
  const g = groupForMatch(input, m);
  const format = (g?.format ?? (input.format as GameShape)) as GameShape;
  const style = g?.style ?? defaultStyle(format);
  const min = g?.minUses ?? 0;
  const picks = (input.picks ?? []).filter((p) => p.matchId === m.id);
  const total = ctx.playable.length;

  let playerStrokes: PlayerStrokes[] = [];
  let sideStrokes: SideStrokes[] = [];
  const countedA = new Map<number, CountedHole>();
  const countedB = new Map<number, CountedHole>();
  let needsA: PartnerNeed[] = [];
  let needsB: PartnerNeed[] = [];

  if (isTeamBall(format)) {
    sideStrokes = teamBallStrokes(input, m, ctx);
    const sideNet = (ids: string[], side: "A" | "B", hole: number): number | null => {
      // One score per side: everyone on the side holds the same number; take any.
      const s = ids.map((id) => scoreOn(ctx, id, hole)).find((x) => x != null);
      if (s == null) return null;
      const st = sideStrokes.find((x) => x.side === side)?.byHole[hole] ?? 0;
      return s - st;
    };
    for (const h of ctx.playable) {
      const a = sideNet(m.aPlayers, "A", h.hole);
      const b = sideNet(m.bPlayers, "B", h.hole);
      if (a != null) countedA.set(h.hole, { hole: h.hole, playerId: null, net: a, locked: false });
      if (b != null) countedB.set(h.hole, { hole: h.hole, playerId: null, net: b, locked: false });
    }
  } else {
    playerStrokes = matchStrokes(input, m, ctx);
    const sm = new Map(playerStrokes.map((p) => [p.playerId, p.byHole]));
    const mode = g?.partnerPick ?? "team";
    const a = bestBallSide(ctx, m.aPlayers, sm, format === "best_ball" ? min : 0, picks.filter((p) => p.side === "A"), mode);
    const b = bestBallSide(ctx, m.bPlayers, sm, format === "best_ball" ? min : 0, picks.filter((p) => p.side === "B"), mode);
    a.counted.forEach((v, k) => countedA.set(k, v));
    b.counted.forEach((v, k) => countedB.set(k, v));
    needsA = a.needs;
    needsB = b.needs;
  }

  // Walk the holes in order. A hole counts once both sides have it.
  const holes: MatchState["holes"] = [];
  let aNet = 0;
  let bNet = 0;
  for (const h of ctx.playable) {
    const a = countedA.get(h.hole);
    const b = countedB.get(h.hole);
    if (!a || !b) continue;
    aNet += a.net;
    bNet += b.net;
    const w: "A" | "B" | "T" = a.net < b.net ? "A" : b.net < a.net ? "B" : "T";
    holes.push({ hole: h.hole, winner: w, aNet: a.net, bNet: b.net });
  }
  const thru = holes.length;

  if (format === "scramble" || format === "shamble") {
    const done = Math.max(countedA.size, countedB.size);
    needsA = driveNeeds(ctx, m.aPlayers, min, picks.filter((p) => p.side === "A"), done);
    needsB = driveNeeds(ctx, m.bPlayers, min, picks.filter((p) => p.side === "B"), done);
  }

  let standing = 0;
  let status: MatchStatus = thru === 0 ? "not_started" : "live";
  let winner: MatchState["winner"] = null;
  let label = "Not started";
  let nassau: MatchState["nassau"] = null;
  const complete = thru === total;

  if (style === "match" || style === "nassau") {
    // Holes in playing order: a match is decided on the holes as they come.
    const ordered = ctx.playable
      .map((h) => holes.find((x) => x.hole === h.hole))
      .filter((x): x is MatchState["holes"][number] => !!x);
    const overall = walkMatchPlay(ordered, total);
    if (style === "nassau" && total === 18) {
      const frontList = ctx.playable.slice(0, 9).map((h) => h.hole);
      const backList = ctx.playable.slice(9).map((h) => h.hole);
      const frontHoles = new Set(frontList);
      const front = walkMatchPlay(ordered.filter((r) => frontHoles.has(r.hole)), 9);
      const back = walkMatchPlay(ordered.filter((r) => !frontHoles.has(r.hole)), 9);
      const presses = g?.presses ? [...nassauPresses(ordered, frontList, "front"), ...nassauPresses(ordered, backList, "back")] : [];
      nassau = { front, back, overall, presses };
    }
    standing = overall.standing;
    status = overall.status;
    winner = overall.winner;
    label = overall.label;
  } else {
    // Stroke play: lowest net total over the holes both sides have played.
    standing = bNet - aNet;
    if (complete) {
      winner = standing > 0 ? "A" : standing < 0 ? "B" : "T";
      status = winner === "T" ? "halved" : "final";
      label = winner === "T" ? "Tied" : `Won by ${Math.abs(standing)}`;
    } else if (thru > 0) {
      label = standing === 0 ? "Level" : `${Math.abs(standing)} ahead`;
    }
  }

  return {
    matchId: m.id,
    format,
    style,
    thru,
    standing,
    status,
    winner,
    label,
    holes,
    playerStrokes,
    sideStrokes,
    counted: { A: [...countedA.values()], B: [...countedB.values()] },
    needs: { A: needsA, B: needsB },
    aNet,
    bNet,
    nassau,
  };
}

/**
 * The result a match settles on when a round closes. A match that's over has
 * its winner. One left unfinished takes where it stands (the round can only
 * close once every card is in, so this is the rare organizer-forced case).
 */
export function closingResult(st: MatchState): "A" | "B" | "T" | null {
  if (st.winner) return st.winner;
  if (st.thru === 0) return null;
  return st.standing > 0 ? "A" : st.standing < 0 ? "B" : "T";
}

/** Who leads, for a label like "Jake 2 up" (null = level or not started). */
export function leader(st: MatchState): "A" | "B" | null {
  if (st.winner === "A" || st.winner === "B") return st.winner;
  return st.standing > 0 ? "A" : st.standing < 0 ? "B" : null;
}

// ---------------------------------------------------------------- field rows

export type FieldRow = LiveRow & {
  courseHandicap: number;
  playingHandicap: number;
  /** Raw gross before the cap, for stats. */
  rawGross: number;
  /** Stableford points at this row's allowance (always worked out; shown for Stableford games). */
  stableford: number;
  stablefordByHole: number[];
};

/** One player's card at a given allowance, or null with no scores. */
function individualRow(ctx: Ctx, p: EnginePlayer, pct: number): FieldRow | null {
  const mine = ctx.gross.get(p.id);
  if (!mine || mine.size === 0) return null;
  const input = ctx.input;
  const c = ctx.ch.get(p.id) ?? 0;
  const ph = playingHandicap(c, pct, input.holesCount);
  const byHole = allocate(ctx.playableFor(p.id), ph);
  let gross = 0;
  let rawGross = 0;
  let parPlayed = 0;
  let strokesGiven = 0;
  let stableford = 0;
  const netByHole: number[] = [];
  const stablefordByHole: number[] = [];
  for (const h of ctx.playable) {
    const raw = mine.get(h.hole);
    if (raw == null) continue;
    const s = scoreOn(ctx, p.id, h.hole) ?? raw;
    const st = byHole[h.hole] ?? 0;
    gross += s;
    rawGross += raw;
    parPlayed += h.par;
    strokesGiven += st;
    netByHole.push(s - st);
    const pts = stablefordPoints(s - st, h.par);
    stableford += pts;
    stablefordByHole.push(pts);
  }
  const net = gross - strokesGiven;
  return {
    playerId: p.id,
    thru: netByHole.length,
    gross,
    rawGross,
    parPlayed,
    toPar: gross - parPlayed,
    strokesGiven,
    net,
    netToPar: net - parPlayed,
    complete: netByHole.length === ctx.playable.length,
    netByHole,
    courseHandicap: c,
    playingHandicap: ph,
    stableford,
    stablefordByHole,
  };
}

/**
 * Every player's true net for the round - off their own handicap, whatever
 * game they played. Individual net / Stableford groups use their allowance;
 * everyone else 100% (true net), so the board is comparable across groups.
 */
export function fieldRows(input: RoundInput, ctx = context(input)): FieldRow[] {
  const out: FieldRow[] = [];
  for (const p of input.players) {
    const g = groupForPlayer(input, p.id);
    const pct = g && isFieldFormat(g.format) ? g.allowancePct : isFieldFormat(input.format) && !g ? 95 : 100;
    const row = individualRow(ctx, p, pct);
    if (row) out.push(row);
  }
  return out.sort(compareLiveRows);
}

/** Stableford ranks most points first; reuse the net tie-breaks by ranking on minus points. */
function asStablefordRank(r: FieldRow): FieldRow {
  return { ...r, netToPar: -r.stableford, netByHole: r.stablefordByHole.map((x) => -x) };
}

/** Players taking part in an individual net game this round. */
function fieldPlayers(input: RoundInput, kind: "net_score" | "stableford"): string[] {
  const groups = input.groups.filter((g) => g.format === kind);
  if (groups.length > 0) return groups.flatMap((g) => g.playerIds);
  if (input.format === kind && input.groups.every((g) => !isMatchFormat(g.format))) return input.groups.flatMap((g) => g.playerIds);
  return [];
}

function netPlayers(input: RoundInput): string[] {
  return fieldPlayers(input, "net_score");
}

/** What each individual-net scoring place is worth (1 unless the round says otherwise). */
export function netPlaceValue(input: Pick<RoundInput, "netPlaceValue">): number {
  const v = Number(input.netPlaceValue ?? 0);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

export function netPointCount(input: RoundInput): number {
  const o = input.netPointOverride;
  if (o && o > 0) return o;
  return Math.floor(netPlayers(input).length / 2);
}

/** Everyone playing the round. */
function roundPlayerIds(input: Pick<RoundInput, "groups">): string[] {
  return [...new Set(input.groups.flatMap((g) => g.playerIds))];
}

function sideScoringCount(sg: SideGame, players: number): number {
  if (sg.points === "none" || sg.points === "per_skin") return 0;
  if (typeof sg.points === "number") return Math.max(0, Math.min(players, sg.points));
  return Math.floor(players / 2);
}

/** Skins: each hole, the lowest net in the pot wins - only if nobody ties it. */
export type SkinHole = { hole: number; winner: string | null; value: number; carried: boolean };
export type SkinsResult = {
  pots: { teeTimeId: string | null; playerIds: string[]; holes: SkinHole[]; carry: number }[];
  /** Skins won per player. */
  won: Map<string, number>;
  /** Skins still to be decided (holes not played yet + any carry). */
  open: number;
};

export function skinsFor(input: RoundInput, sg: SideGame, ctx = context(input)): SkinsResult {
  const pools: { teeTimeId: string | null; ids: string[] }[] =
    sg.scope === "group"
      ? input.groups.filter((g) => g.playerIds.length > 1).map((g) => ({ teeTimeId: g.teeTimeId, ids: g.playerIds }))
      : [{ teeTimeId: null, ids: roundPlayerIds(input) }];
  const won = new Map<string, number>();
  let open = 0;
  const pots: SkinsResult["pots"] = [];
  for (const pool of pools) {
    const ph = pool.ids.map((id) => ({ id, ph: playingHandicap(ctx.ch.get(id) ?? 0, sg.allowancePct, input.holesCount) }));
    const low = ph.length ? Math.min(...ph.map((x) => x.ph)) : 0;
    const strokes = new Map(ph.map((x) => [x.id, allocate(ctx.playableFor(x.id), x.ph - low)]));
    let carry = 0;
    let stopped = false;
    const holes: SkinHole[] = [];
    for (const h of ctx.playable) {
      if (stopped) {
        open += 1;
        continue;
      }
      const nets = pool.ids.map((id) => {
        const sc = scoreOn(ctx, id, h.hole);
        return sc == null ? null : { id, net: sc - (strokes.get(id)?.[h.hole] ?? 0) };
      });
      if (nets.some((n) => n == null)) {
        // Skins go in order: a hole waits for everyone, and so does every hole after it.
        stopped = true;
        open += 1;
        continue;
      }
      const list = nets as { id: string; net: number }[];
      const best = Math.min(...list.map((x) => x.net));
      const at = list.filter((x) => x.net === best);
      const value = 1 + carry;
      if (at.length === 1) {
        won.set(at[0].id, (won.get(at[0].id) ?? 0) + value);
        holes.push({ hole: h.hole, winner: at[0].id, value, carried: false });
        carry = 0;
      } else {
        holes.push({ hole: h.hole, winner: null, value, carried: sg.carryOver !== false });
        carry = sg.carryOver !== false ? value : 0;
      }
    }
    open += stopped ? carry : 0;
    pots.push({ teeTimeId: pool.teeTimeId, playerIds: pool.ids, holes, carry });
  }
  return { pots, won, open };
}

/** A ranked individual game: the main net / Stableford game, or a side game. */
export type FieldGameResult = {
  key: string;
  kind: "net" | "stableford" | "skins";
  /** True for a bonus game played alongside the main one. */
  side: boolean;
  allowancePct: number;
  /** Ranked rows (best first) for net / Stableford. */
  rows: FieldRow[];
  /** Points earned per player (0..1 each for net / Stableford, skins count for per-skin). */
  shares: Map<string, number>;
  /** How many players score (net / Stableford), or 0. */
  count: number;
  /** Points the game puts in play. */
  available: number;
  skins?: SkinsResult;
  /** Every player in the game has finished. */
  done: boolean;
};

function rankedGame(ctx: Ctx, key: string, kind: "net" | "stableford", side: boolean, ids: string[], pctOf: (id: string) => number, count: number): FieldGameResult {
  const players = ctx.input.players.filter((p) => ids.includes(p.id));
  let rows = players.map((p) => individualRow(ctx, p, pctOf(p.id))).filter((r): r is FieldRow => !!r);
  if (kind === "stableford") {
    const rank = new Map(rows.map((r) => [r.playerId, asStablefordRank(r)]));
    rows = rows.sort((x, y) => compareLiveRows(rank.get(x.playerId)!, rank.get(y.playerId)!));
    const shares = count > 0 ? netPointShares(rows.filter((r) => r.complete).map((r) => rank.get(r.playerId)!), count) : new Map<string, number>();
    const done = rows.length === ids.length && rows.every((r) => r.complete);
    return { key, kind, side, allowancePct: pctOf(ids[0] ?? ""), rows, shares, count, available: count, done };
  }
  rows = rows.sort(compareLiveRows);
  const shares = count > 0 ? netPointShares(rows.filter((r) => r.complete), count) : new Map<string, number>();
  const done = rows.length === ids.length && rows.every((r) => r.complete);
  return { key, kind, side, allowancePct: pctOf(ids[0] ?? ""), rows, shares, count, available: count, done };
}

/** Every individual game in the round: main net / Stableford groups, then side games. */
export function fieldGames(input: RoundInput, ctx = context(input)): FieldGameResult[] {
  const out: FieldGameResult[] = [];
  const pctFor = (id: string) => {
    const g = groupForPlayer(input, id);
    return g && isFieldFormat(g.format) ? g.allowancePct : 95;
  };
  const net = netPlayers(input);
  if (net.length > 0) {
    // Each scoring place is worth netPlaceValue (default 1): four places at 1.5 = 6 points.
    const g = rankedGame(ctx, "net", "net", false, net, pctFor, netPointCount(input));
    const v = netPlaceValue(input);
    if (v !== 1) {
      for (const [id, sh] of g.shares) g.shares.set(id, sh * v);
      g.available = g.count * v;
    }
    out.push(g);
  }
  const stb = fieldPlayers(input, "stableford");
  if (stb.length > 0) {
    const o = input.netPointOverride;
    out.push(rankedGame(ctx, "stableford", "stableford", false, stb, pctFor, o && o > 0 ? o : Math.floor(stb.length / 2)));
  }
  (input.sideGames ?? []).forEach((sg, i) => {
    const ids = roundPlayerIds(input);
    if (ids.length === 0) return;
    if (sg.kind === "skins") {
      const sk = skinsFor(input, sg, ctx);
      const shares = new Map<string, number>();
      if (sg.points === "per_skin") for (const [id, n] of sk.won) shares.set(id, n);
      // Skins on offer: every hole of every pot, less any that can no longer
      // be won - a tie when ties don't carry, or a carry left after the last hole.
      const totalSkins = sk.pots.reduce((n, pot) => {
        const lost =
          pot.holes.filter((h) => !h.winner && !h.carried).reduce((x, h) => x + h.value, 0) +
          (pot.holes.length === ctx.playable.length ? pot.carry : 0);
        return n + ctx.playable.length - lost;
      }, 0);
      out.push({
        key: `side-${i}`,
        kind: "skins",
        side: true,
        allowancePct: sg.allowancePct,
        rows: [],
        shares,
        count: 0,
        available: sg.points === "per_skin" ? totalSkins : 0,
        skins: sk,
        done: sk.open === 0,
      });
      return;
    }
    out.push(rankedGame(ctx, `side-${i}`, sg.kind, true, ids, () => sg.allowancePct, sideScoringCount(sg, ids.length)));
  });
  return out;
}

// ---------------------------------------------------------------- the whole round

export type RoundResult = {
  matches: MatchState[];
  rows: FieldRow[];
  /** Individual net shares (0..1) per player, only for net players. */
  shares: Map<string, number>;
  netCount: number;
  /** Points each individual-net scoring place is worth. */
  netValue: number;
  /** Every individual game (main net / Stableford, side games). */
  games: FieldGameResult[];
  /** Team points if the round ended now (matches: closing result; net: shares). */
  points: { a: number; b: number };
  /** Points for matches/net that are mathematically over. */
  settled: { a: number; b: number };
  /** Points the round puts in play. */
  available: number;
};

/** Team points from one match, as it stands (closing) or once decided (settled). */
export function matchPoints(st: MatchState, points: number): { closing: { a: number; b: number }; settled: { a: number; b: number } } {
  const closing = { a: 0, b: 0 };
  const settled = { a: 0, b: 0 };
  const add = (t: { a: number; b: number }, res: "A" | "B" | "T" | null, pts: number) => {
    if (res === "A") t.a += pts;
    else if (res === "B") t.b += pts;
    else if (res === "T") {
      t.a += pts / 2;
      t.b += pts / 2;
    }
  };
  if (st.nassau) {
    const third = points / 3;
    for (const part of [st.nassau.front, st.nassau.back, st.nassau.overall, ...(st.nassau.presses ?? [])]) {
      const close = part.winner ?? (part.thru === 0 ? null : part.standing > 0 ? "A" : part.standing < 0 ? "B" : "T");
      add(closing, close, third);
      add(settled, part.winner, third);
    }
    return { closing, settled };
  }
  add(closing, closingResult(st), points);
  add(settled, st.winner, points);
  return { closing, settled };
}

export function computeRound(input: RoundInput): RoundResult {
  const ctx = context(input);
  const matches = input.matches
    .filter((m) => {
      const g = groupForMatch(input, m);
      return isMatchFormat(g?.format ?? input.format);
    })
    .map((m) => matchState(input, m, ctx));
  const rows = fieldRows(input, ctx);
  const games = fieldGames(input, ctx);
  const net = games.find((g) => g.key === "net");
  const teamOf = new Map(input.players.map((p) => [p.id, p.team ?? null]));

  const points = { a: 0, b: 0 };
  const settled = { a: 0, b: 0 };
  let available = 0;
  for (const st of matches) {
    const m = input.matches.find((x) => x.id === st.matchId)!;
    available += m.points + (st.nassau?.presses.length ?? 0) * (m.points / 3);
    const mp = matchPoints(st, m.points);
    points.a += mp.closing.a;
    points.b += mp.closing.b;
    settled.a += mp.settled.a;
    settled.b += mp.settled.b;
  }
  for (const g of games) {
    available += g.available;
    for (const [pid, share] of g.shares) {
      const t = teamOf.get(pid);
      if (t === "A") points.a += share;
      else if (t === "B") points.b += share;
      // Skins are banked as they're won; ranked games settle when everyone's done.
      if (g.kind === "skins" || g.done) {
        if (t === "A") settled.a += share;
        else if (t === "B") settled.b += share;
      }
    }
  }
  return { matches, rows, shares: net?.shares ?? new Map(), netCount: net?.count ?? 0, netValue: net && net.count > 0 ? net.available / net.count : 1, games, points, settled, available };
}

/** Points a round puts in play, without any scores (for setup screens). */
export function roundPointsAvailable(input: Pick<RoundInput, "matches" | "groups" | "format" | "netPointOverride" | "sideGames"> & { netPlaceValue?: number | null; holesCount?: 9 | 18 }): number {
  const full = { ...input, roundId: "", holes: [], holesCount: 18 as const, nine: null, tee: { rating: null, slope: null }, players: [], holeScores: [] };
  const matchPts = input.matches.reduce((s, m) => {
    const g = groupForMatch(full, m);
    return s + (isMatchFormat(g?.format ?? input.format) ? m.points : 0);
  }, 0);
  const stb = fieldPlayers(full, "stableford").length;
  const o = input.netPointOverride;
  const stbPts = stb > 0 ? (o && o > 0 ? o : Math.floor(stb / 2)) : 0;
  const everyone = roundPlayerIds(input).length;
  const holes = input.holesCount ?? 18;
  const sidePts = (input.sideGames ?? []).reduce((s, sg) => {
    if (sg.kind === "skins") {
      if (sg.points !== "per_skin") return s;
      const pots = sg.scope === "group" ? input.groups.filter((g) => g.playerIds.length > 1).length : 1;
      return s + pots * holes;
    }
    return s + sideScoringCount(sg, everyone);
  }, 0);
  return matchPts + netPointCount(full) * netPlaceValue(input) + stbPts + sidePts;
}

/** Strokes each player receives on each hole for the scorecard dots. */
export function cardStrokes(input: RoundInput, playerIds: string[]): Record<string, Record<number, number>> {
  const ctx = context(input);
  const out: Record<string, Record<number, number>> = {};
  const res = input.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].some((id) => playerIds.includes(id)));
  for (const m of res) {
    const g = groupForMatch(input, m);
    const f = g?.format ?? input.format;
    if (isTeamBall(f)) {
      for (const s of teamBallStrokes(input, m, ctx)) {
        for (const id of s.side === "A" ? m.aPlayers : m.bPlayers) out[id] = s.byHole;
      }
    } else if (isMatchFormat(f)) {
      for (const s of matchStrokes(input, m, ctx)) out[s.playerId] = s.byHole;
    }
  }
  // Anyone not in a match (field game, casual): their own playing handicap.
  for (const id of playerIds) {
    if (out[id]) continue;
    const g = groupForPlayer(input, id);
    const pct = g && isFieldFormat(g.format) ? g.allowancePct : 100;
    out[id] = allocate(ctx.playableFor(id), playingHandicap(ctx.ch.get(id) ?? 0, pct, input.holesCount));
  }
  return out;
}

/** Plain-English summary of strokes: "Jake gets 4: holes 3, 7, 11, 15". */
export function strokesSentence(name: string, byHole: Record<number, number>, holesInPlay = 18): string {
  const entries = Object.entries(byHole).filter(([, v]) => v !== 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  // "Mike & Sam play", not "plays" - a pair's team strokes read as plural.
  const many = / & /.test(name);
  const [plays, gives, gets] = many ? ["play", "give", "get"] : ["plays", "gives", "gets"];
  if (total === 0) return `${name} ${plays} off scratch here - no strokes.`;
  if (total < 0) {
    const holes = entries.map(([h]) => Number(h)).sort((a, b) => a - b);
    return `${name} ${gives} back ${-total}: hole${holes.length === 1 ? "" : "s"} ${holes.join(", ")}.`;
  }
  const holes = entries.flatMap(([h, v]) => Array.from({ length: v }, () => Number(h))).sort((a, b) => a - b);
  const uniq = [...new Set(holes)];
  const list = uniq.join(", ");
  // A stroke on every hole of the round: don't list every number. A 9-hole
  // round counts too (holes 1-9 or 10-18) - it used to list all nine and say
  // "2 on" each, even where a player got a 3rd.
  const nineSpan = (from: number) => uniq.length === 9 && uniq.every((h, i) => h === from + i);
  const every = uniq.length === 18 || (holesInPlay === 9 && (nineSpan(1) || nineSpan(10)));
  if (every) {
    // 37+ strokes means two on every hole and a 3rd on some.
    const base = Math.min(...uniq.map((h) => byHole[h] ?? 0));
    const more = uniq.filter((h) => (byHole[h] ?? 0) > base);
    const word = base === 1 ? "one" : base === 2 ? "two" : String(base);
    const nth = base + 1 === 2 ? "2nd" : base + 1 === 3 ? "3rd" : `${base + 1}th`;
    const extra = more.length ? `, plus a ${nth} on ${more.join(", ")}` : "";
    return `${name} ${gets} ${total}: ${word} on every hole${extra}.`;
  }
  // Extra strokes by count: "(2 on 4, 11)", or "(2 on 4; 3 on 11)".
  const byCount = new Map<number, number[]>();
  for (const h of uniq) {
    const n = byHole[h] ?? 0;
    if (n > 1) byCount.set(n, [...(byCount.get(n) ?? []), h]);
  }
  const extra = [...byCount.entries()].sort((a, b) => a[0] - b[0]).map(([n, hs]) => `${n} on ${hs.join(", ")}`).join("; ");
  return `${name} ${gets} ${total}: hole${uniq.length === 1 ? "" : "s"} ${list}${extra ? ` (${extra})` : ""}.`;
}

/**
 * One line for where a match stands, with names: "Jake 2 up", "All square",
 * "Jake dormie 1", "Jake won 3&2", "Halved", "Sam 2 ahead", "Jake won by 2".
 */
export function matchHeadline(st: Pick<MatchState, "status" | "style" | "standing" | "label" | "winner" | "thru">, aName: string, bName: string): string {
  const lead = st.standing > 0 ? aName : st.standing < 0 ? bName : null;
  const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  if (st.status === "not_started") return "Not started";
  if (st.status === "halved") return st.style === "stroke" ? "Tied" : "Halved";
  if (st.status === "won" || st.status === "final") {
    const w = st.winner === "A" ? aName : bName;
    return `${w} ${lower(st.label)}`;
  }
  if (st.status === "dormie") return `${lead} dormie ${Math.abs(st.standing)}`;
  if (st.style === "stroke") return lead ? `${lead} ${Math.abs(st.standing)} ahead` : "Level";
  return lead ? `${lead} ${Math.abs(st.standing)} up` : "All square";
}

/** A Nassau result as stored: "Nassau|F:A:Won 2&1|B:B:Won 3&2|O:B:Won 1 up". */
export function nassauLabel(n: NonNullable<MatchState["nassau"]>): string {
  const part = (k: string, p: MatchPart) => `${k}:${p.winner ?? (p.thru === 0 ? "-" : p.standing > 0 ? "A" : p.standing < 0 ? "B" : "T")}:${p.label}`;
  return [`Nassau`, part("F", n.front), part("B", n.back), part("O", n.overall), ...(n.presses ?? []).map((p) => part(`P${p.startHole}`, p))].join("|");
}

/** "Front: Jake won 2&1 · Back: Sam won 3&2 · Overall: Sam won 1 up". */
export function nassauHeadline(parts: { key: string; who: string; label: string }[], aName: string, bName: string): string {
  const names: Record<string, string> = { F: "Front", B: "Back", O: "Overall" };
  const legName = (k: string) => names[k] ?? (k.startsWith("P") ? `Press from ${k.slice(1)}` : k);
  const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
  return parts
    .map((p) => {
      const leg = legName(p.key);
      if (p.who === "-") return `${leg}: not started`;
      if (p.who === "T") return /Halved/.test(p.label) ? `${leg}: halved` : `${leg}: all square`;
      const n = p.who === "A" ? aName : bName;
      return `${leg}: ${n} ${lower(p.label)}`;
    })
    .join(" · ");
}

/** The three Nassau legs of a live match, in one line - or null for any other match. */
export function nassauLine(st: Pick<MatchState, "nassau">, aName: string, bName: string): string | null {
  if (!st.nassau) return null;
  const who = (p: MatchPart) => p.winner ?? (p.thru === 0 ? "-" : p.standing > 0 ? "A" : p.standing < 0 ? "B" : "T");
  return nassauHeadline(
    [
      { key: "F", who: who(st.nassau.front), label: st.nassau.front.label },
      { key: "B", who: who(st.nassau.back), label: st.nassau.back.label },
      { key: "O", who: who(st.nassau.overall), label: st.nassau.overall.label },
      ...(st.nassau.presses ?? []).map((p) => ({ key: `P${p.startHole}`, who: who(p), label: p.label })),
    ],
    aName,
    bName
  );
}

/** Parse a stored Nassau label. */
export function parseNassauLabel(label: string | null | undefined): { key: string; who: string; label: string }[] | null {
  if (!label || !label.startsWith("Nassau|")) return null;
  return label
    .split("|")
    .slice(1)
    .map((x) => {
      const [key, who, ...rest] = x.split(":");
      return { key, who, label: rest.join(":") };
    });
}

/** The same line for a recorded result. */
export function recordedHeadline(winner: "A" | "B" | "T" | null | undefined, label: string | null | undefined, aName: string, bName: string): string {
  const nas = parseNassauLabel(label);
  if (nas) return nassauHeadline(nas, aName, bName);
  if (!winner) return "No result yet";
  if (winner === "T") return label && /tied/i.test(label) ? "Tied" : "Halved";
  const w = winner === "A" ? aName : bName;
  if (!label) return `${w} won`;
  return `${w} ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}

/** Each player's strokes at 100% of their own course handicap (for the net double bogey cap). */
export function fullStrokes(input: RoundInput): Record<string, Record<number, number>> {
  const ctx = context(input);
  const out: Record<string, Record<number, number>> = {};
  for (const [id, by] of ctx.full) out[id] = by;
  return out;
}

/** The group (tee time) a player is in, with its game. */
export function gameFor(input: RoundInput, playerId: string): EngineGroup | null {
  return input.groups.find((g) => g.playerIds.includes(playerId)) ?? null;
}
