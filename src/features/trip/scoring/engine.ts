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
export type Tee = { rating: number | null; slope: number | null };
export type MaxScore = "none" | "double_par" | "net_double_bogey";
/** Team shape of a game. */
export type GameShape = "match_play" | "best_ball" | "scramble" | "net_score" | "casual";
/** How a head-to-head game is won. */
export type ScoringStyle = "match" | "stroke";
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
};

// ---------------------------------------------------------------- defaults

/** Official USGA allowances, as whole percents. */
export function officialAllowance(format: string, style: ScoringStyle = "match"): number {
  if (format === "match_play") return style === "match" ? 100 : 95;
  if (format === "best_ball") return style === "match" ? 90 : 85;
  if (format === "net_score") return 95;
  if (format === "scramble") return 100; // the team split carries the reduction
  return 100;
}

/** Default scoring style for a game. */
export function defaultStyle(format: string): ScoringStyle {
  return format === "scramble" ? "stroke" : "match";
}

/** Official scramble team-handicap split, low to high. */
export function officialTeamSplit(size: number): number[] {
  if (size <= 1) return [1];
  if (size === 2) return [0.35, 0.15];
  if (size === 3) return [0.2, 0.15, 0.1];
  return [0.25, 0.2, 0.15, 0.1];
}

export function isMatchFormat(f: string): boolean {
  return f === "match_play" || f === "best_ball" || f === "scramble";
}

// ---------------------------------------------------------------- handicaps

/** Round half away from zero, so -0.5 gives -1 and 0.5 gives 1. */
export function roundHalf(x: number): number {
  return x < 0 ? -Math.round(-x) : Math.round(x);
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
  playable: Hole[];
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

function context(input: RoundInput): Ctx {
  const playable = holesInPlay(input.holes, input.holesCount, input.nine);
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
    full.set(p.id, allocate(playable, playingHandicap(c, 100, input.holesCount)));
  }
  return { input, playable, parOf, gross, ch, full };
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
    return { playerId: x.id, courseHandicap: x.ch, playingHandicap: x.ph, strokes, byHole: allocate(ctx.playable, strokes) };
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
    const raw = chs.reduce((s, c, i) => s + c * (split.at(i) ?? 0), 0);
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
};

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

  if (format === "scramble") {
    sideStrokes = scrambleStrokes(input, m, ctx);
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
  let standing = 0;
  let aNet = 0;
  let bNet = 0;
  let decided: { up: number; toPlay: number } | null = null;
  ctx.playable.forEach((h, idx) => {
    const a = countedA.get(h.hole);
    const b = countedB.get(h.hole);
    if (!a || !b) return;
    aNet += a.net;
    bNet += b.net;
    const w: "A" | "B" | "T" = a.net < b.net ? "A" : b.net < a.net ? "B" : "T";
    holes.push({ hole: h.hole, winner: w, aNet: a.net, bNet: b.net });
    if (style === "match" && !decided) {
      standing += w === "A" ? 1 : w === "B" ? -1 : 0;
      const left = total - (idx + 1);
      if (Math.abs(standing) > left) decided = { up: Math.abs(standing), toPlay: left };
    }
  });
  const thru = holes.length;

  if (format === "scramble") {
    const done = Math.max(countedA.size, countedB.size);
    needsA = driveNeeds(ctx, m.aPlayers, min, picks.filter((p) => p.side === "A"), done);
    needsB = driveNeeds(ctx, m.bPlayers, min, picks.filter((p) => p.side === "B"), done);
  }

  let status: MatchStatus = thru === 0 ? "not_started" : "live";
  let winner: MatchState["winner"] = null;
  let label = "Not started";
  const complete = thru === total;

  if (style === "match") {
    if (decided) {
      const d = decided as { up: number; toPlay: number };
      winner = standing > 0 ? "A" : "B";
      status = "won";
      label = d.toPlay === 0 ? `Won ${d.up} up` : `Won ${d.up}&${d.toPlay}`;
    } else if (complete) {
      winner = standing > 0 ? "A" : standing < 0 ? "B" : "T";
      status = winner === "T" ? "halved" : "won";
      label = winner === "T" ? "Halved" : `Won ${Math.abs(standing)} up`;
    } else if (thru > 0) {
      const left = total - thru;
      if (standing !== 0 && Math.abs(standing) === left) {
        status = "dormie";
        label = `Dormie ${Math.abs(standing)}`;
      } else {
        label = standing === 0 ? "All square" : `${Math.abs(standing)} up`;
      }
    }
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
};

/**
 * Every player's true net for the round - off their own handicap, whatever
 * game they played. Individual net groups use their allowance; everyone else
 * 100% (true net), so the board is comparable across groups.
 */
export function fieldRows(input: RoundInput, ctx = context(input)): FieldRow[] {
  const out: FieldRow[] = [];
  for (const p of input.players) {
    const mine = ctx.gross.get(p.id);
    if (!mine || mine.size === 0) continue;
    const g = groupForPlayer(input, p.id);
    const pct = g && g.format === "net_score" ? g.allowancePct : input.format === "net_score" && !g ? 95 : 100;
    const c = ctx.ch.get(p.id) ?? 0;
    const ph = playingHandicap(c, pct, input.holesCount);
    const byHole = allocate(ctx.playable, ph);
    let gross = 0;
    let rawGross = 0;
    let parPlayed = 0;
    let strokesGiven = 0;
    const netByHole: number[] = [];
    for (const h of ctx.playable) {
      const raw = mine.get(h.hole);
      if (raw == null) continue;
      const s = scoreOn(ctx, p.id, h.hole) ?? raw;
      gross += s;
      rawGross += raw;
      parPlayed += h.par;
      strokesGiven += byHole[h.hole] ?? 0;
      netByHole.push(s - (byHole[h.hole] ?? 0));
    }
    const net = gross - strokesGiven;
    out.push({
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
    });
  }
  return out.sort(compareLiveRows);
}

/** Players taking part in an individual net game this round. */
function netPlayers(input: RoundInput): string[] {
  const groups = input.groups.filter((g) => g.format === "net_score");
  if (groups.length > 0) return groups.flatMap((g) => g.playerIds);
  if (input.format === "net_score") return input.groups.flatMap((g) => g.playerIds);
  return [];
}

export function netPointCount(input: RoundInput): number {
  const o = input.netPointOverride;
  if (o && o > 0) return o;
  return Math.floor(netPlayers(input).length / 2);
}

// ---------------------------------------------------------------- the whole round

export type RoundResult = {
  matches: MatchState[];
  rows: FieldRow[];
  /** Individual net shares (0..1) per player, only for net players. */
  shares: Map<string, number>;
  netCount: number;
  /** Team points if the round ended now (matches: closing result; net: shares). */
  points: { a: number; b: number };
  /** Points for matches/net that are mathematically over. */
  settled: { a: number; b: number };
  /** Points the round puts in play. */
  available: number;
};

export function computeRound(input: RoundInput): RoundResult {
  const ctx = context(input);
  const matches = input.matches
    .filter((m) => {
      const g = groupForMatch(input, m);
      return isMatchFormat(g?.format ?? input.format);
    })
    .map((m) => matchState(input, m, ctx));
  const rows = fieldRows(input, ctx);
  const netIds = new Set(netPlayers(input));
  const netRows = rows.filter((r) => netIds.has(r.playerId));
  const netCount = netIds.size > 0 ? netPointCount(input) : 0;
  const shares = netCount > 0 ? netPointShares(netRows.filter((r) => r.complete), netCount) : new Map<string, number>();
  const teamOf = new Map(input.players.map((p) => [p.id, p.team ?? null]));

  const points = { a: 0, b: 0 };
  const settled = { a: 0, b: 0 };
  let available = 0;
  for (const st of matches) {
    const m = input.matches.find((x) => x.id === st.matchId)!;
    available += m.points;
    const r = closingResult(st);
    const add = (target: { a: number; b: number }, res: "A" | "B" | "T") => {
      if (res === "A") target.a += m.points;
      else if (res === "B") target.b += m.points;
      else {
        target.a += m.points / 2;
        target.b += m.points / 2;
      }
    };
    if (r) add(points, r);
    if (st.winner) add(settled, st.winner);
  }
  available += netCount;
  const allNetDone = netRows.length > 0 && netRows.length === netIds.size && netRows.every((r) => r.complete);
  for (const [pid, share] of shares) {
    const t = teamOf.get(pid);
    if (t === "A") points.a += share;
    else if (t === "B") points.b += share;
    if (allNetDone) {
      if (t === "A") settled.a += share;
      else if (t === "B") settled.b += share;
    }
  }
  return { matches, rows, shares, netCount, points, settled, available };
}

/** Points a round puts in play, without any scores (for setup screens). */
export function roundPointsAvailable(input: Pick<RoundInput, "matches" | "groups" | "format" | "netPointOverride">): number {
  const full = { ...input, roundId: "", holes: [], holesCount: 18 as const, nine: null, tee: { rating: null, slope: null }, players: [], holeScores: [] };
  const matchPts = input.matches.reduce((s, m) => {
    const g = groupForMatch(full, m);
    return s + (isMatchFormat(g?.format ?? input.format) ? m.points : 0);
  }, 0);
  return matchPts + netPointCount(full);
}

/** Strokes each player receives on each hole for the scorecard dots. */
export function cardStrokes(input: RoundInput, playerIds: string[]): Record<string, Record<number, number>> {
  const ctx = context(input);
  const out: Record<string, Record<number, number>> = {};
  const res = input.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].some((id) => playerIds.includes(id)));
  for (const m of res) {
    const g = groupForMatch(input, m);
    const f = g?.format ?? input.format;
    if (f === "scramble") {
      for (const s of scrambleStrokes(input, m, ctx)) {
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
    const pct = g?.format === "net_score" ? g.allowancePct : 100;
    out[id] = allocate(ctx.playable, playingHandicap(ctx.ch.get(id) ?? 0, pct, input.holesCount));
  }
  return out;
}

/** Plain-English summary of strokes: "Jake gets 4: holes 3, 7, 11, 15". */
export function strokesSentence(name: string, byHole: Record<number, number>): string {
  const entries = Object.entries(byHole).filter(([, v]) => v !== 0);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return `${name} plays off scratch here - no strokes.`;
  if (total < 0) {
    const holes = entries.map(([h]) => Number(h)).sort((a, b) => a - b);
    return `${name} gives back ${-total}: hole${holes.length === 1 ? "" : "s"} ${holes.join(", ")}.`;
  }
  const holes = entries.flatMap(([h, v]) => Array.from({ length: v }, () => Number(h))).sort((a, b) => a - b);
  const uniq = [...new Set(holes)];
  const doubles = uniq.filter((h) => (byHole[h] ?? 0) > 1);
  const list = uniq.join(", ");
  return `${name} gets ${total}: hole${uniq.length === 1 ? "" : "s"} ${list}${doubles.length ? ` (2 on ${doubles.join(", ")})` : ""}.`;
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

/** The same line for a recorded result. */
export function recordedHeadline(winner: "A" | "B" | "T" | null | undefined, label: string | null | undefined, aName: string, bName: string): string {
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
