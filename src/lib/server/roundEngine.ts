// The round engine: moves a tournament through its day on its own.
//
// During the 2026 trip every one of these steps was done by hand, in SQL, and
// each one that was missed looked like the app being broken:
//   - a round nobody started
//   - matches that never resolved, so points never posted
//   - 180 holes of scores that counted for nothing because nobody signed
//   - "next round" still pointing at a round that had finished
//
// Now the cron calls runLifecycle every ten minutes and the app does them
// itself. The organizer is TOLD, never asked, unless something is genuinely
// missing - teams, matchups, a course - and then they are told exactly what.

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { roundProblems } from "@/features/trip/readiness";
import { loadCourseHoles, loadCourseTees } from "@/lib/supabase/courseHoles";
import { liveRowsForRound, netPointShares, type HoleScoreLite } from "@/features/trip/scoring/liveStandings";
import { closingResult, computeRound, matchPoints, nassauLabel, type EnginePlayer } from "@/features/trip/scoring/engine";
import { loadRoundInput } from "@/lib/supabase/roundInput";
import { logServerError } from "@/lib/server/errorLog";
import {
  CLOSE_AFTER_LAST_SCORE_MINUTES,
  CLOSE_REMINDER_MINUTES,
  OPEN_LEAD_MINUTES,
  TEE_WARNING_MINUTES,
  localDate,
  localHour,
  minutesUntil,
  roundClosesAt,
  teeOffAt,
} from "@/features/trip/scoring/roundClock";
import { activeMemberIds, onceForRound, organizerIds, sendPushToUsers } from "@/lib/server/push";
import {
  cardState,
  everyoneConfirmed,
  groupFinished,
  holesInPlayFor,
} from "@/features/trip/scoring/cardState";
import { writeRoundAwards } from "@/lib/server/roundAwards";
import { roundHandicapFor, sideStrokesForTotals, defaultPctFor } from "@/lib/basicHandicaps";
import { deadHeatShares } from "@/lib/scoring";

export type Trip = {
  id: string;
  name: string;
  join_code: string;
  time_zone: string;
  scoring_mode: string | null;
};

type RoundRow = {
  id: string;
  trip_id: string;
  round_date: string | null;
  last_score_at: string | null;
};

export type PlayerRow = {
  id: string;
  display_name: string;
  handicap_index: number | null;
  account_id: string | null;
  team_id: string | null;
};

type MatchRow = {
  id: string;
  manual_result: string | null;
  match_players: { player_id: string; side: string }[];
};

/** Formats scored as a head-to-head match, so they need matchups drawn. */

const tripUrl = (t: Trip) => `/t/${t.join_code}`;

function accountsFor(players: PlayerRow[], ids: string[]): string[] {
  return players
    .filter((p) => ids.includes(p.id))
    .map((p) => p.account_id)
    .filter((x): x is string => Boolean(x));
}

// ---------------------------------------------------------------- readiness

/**
 * What stops a round opening. Readiness is PER ROUND: Saturday's matchups do
 * not need to exist while Thursday is being played.
 */
export async function readinessProblems(
  admin: SupabaseClient,
  setup: RoundSetup,
  players: PlayerRow[],
  holeByHole = true
): Promise<string[]> {
  const [holes, teams, matchRes] = await Promise.all([
    setup.courseId ? loadCourseHoles(admin, setup.courseId) : Promise.resolve([]),
    admin.from("teams").select("id,code").in("id", [...new Set(players.map((p) => p.team_id).filter(Boolean))] as string[]),
    admin.from("matches").select("id,match_players(player_id)").eq("round_id", setup.id),
  ]);
  const codeOf = new Map(((teams.data ?? []) as { id: string; code: string }[]).map((t) => [t.id, t.code]));
  const byId = new Map(players.map((p) => [p.id, p]));
  return roundProblems({
    holeByHole,
    roundDate: setup.roundDate,
    courseId: setup.courseId,
    courseHoles: setup.courseId ? holes : null,
    teeTimes: setup.teeTimes,
    formatOf: (tt) => setup.segments.find((sg) => sg.teeTimeId === tt)?.format ?? setup.format,
    netOnly: setup.netOnly ?? [],
    handicapOf: (id) => byId.get(id)?.handicap_index,
    teamOf: (id) => {
      const t = byId.get(id)?.team_id;
      const c = t ? codeOf.get(t) : null;
      return c === "A" || c === "B" ? c : null;
    },
    matches: ((matchRes.data ?? []) as { match_players: { player_id: string }[] }[]).map((m) => ({ playerIds: (m.match_players ?? []).map((x) => x.player_id) })),
  }).map((p) => p.text);
}

// ---------------------------------------------------------------- closing

/** Players with their team code, for the engine. */
export async function enginePlayers(admin: SupabaseClient, tripId: string, players: PlayerRow[]): Promise<EnginePlayer[]> {
  const { data: teamRows } = await admin.from("teams").select("id,code").eq("trip_id", tripId);
  const codeOf = new Map(((teamRows ?? []) as { id: string; code: string }[]).map((t) => [t.id, t.code]));
  return players.map((p) => {
    const code = p.team_id ? codeOf.get(p.team_id) : null;
    return {
      id: p.id,
      name: p.display_name,
      handicapIndex: p.handicap_index ?? 0,
      team: code === "A" || code === "B" ? code : null,
    };
  });
}

/**
 * Work the round out with the scoring engine and record it: each match's
 * result and label, each player's net and points share, and the round's team
 * points. Every screen reads this record, so the result shown is the result
 * recorded.
 *
 * A result an organizer set by hand (result_source 'manual') is never
 * overwritten. Results the engine set before are worked out again, so a
 * reopened and re-closed round reflects the corrected scores.
 */
async function recordRoundResults(
  admin: SupabaseClient,
  trip: Trip,
  setup: RoundSetup,
  players: PlayerRow[],
  holeScores: HoleScoreLite[]
): Promise<Map<string, number>> {
  const capped = new Map<string, number>();
  const ePlayers = await enginePlayers(admin, trip.id, players);
  const loaded = await loadRoundInput(admin, trip.id, setup, ePlayers, { holeScores });
  if (!loaded) return capped;
  const result = computeRound(loaded.input);

  // Which results are an organizer's call? (result_source arrives with bundleJ.sql.)
  let mres = await admin.from("matches").select("id,points,manual_result,result_source").eq("round_id", setup.id);
  const hasSource = !mres.error;
  if (mres.error) {
    mres = (await admin.from("matches").select("id,points,manual_result").eq("round_id", setup.id)) as typeof mres;
  }
  const rows = (mres.data ?? []) as { id: string; points: number | null; manual_result: string | null; result_source?: string | null }[];
  const finalOf = new Map<string, string | null>();
  // Nassau matches split their points three ways, so their team points come straight from the engine.
  const enginePts = new Map<string, { a: number; b: number }>();
  for (const m of rows) {
    const st = result.matches.find((x) => x.matchId === m.id);
    // Before bundleJ.sql a hand-set result can't be told apart, so only
    // fill results that are still empty - exactly as before.
    const manual = hasSource ? m.result_source === "manual" : m.manual_result != null;
    if (manual || !st) {
      finalOf.set(m.id, m.manual_result);
      continue;
    }
    const res = closingResult(st);
    finalOf.set(m.id, res);
    if (res == null) continue;
    if (st.nassau) enginePts.set(m.id, matchPoints(st, Number(m.points ?? 0)).closing);
    const label = st.nassau ? nassauLabel(st.nassau) : st.label;
    const upd = await admin
      .from("matches")
      .update(hasSource ? { manual_result: res, result_label: label, result_source: "engine" } : { manual_result: res })
      .eq("id", m.id);
    if (upd.error) await logServerError(admin, "record-results", upd.error, { matchId: m.id });
  }

  // Team points: matches as recorded (hand-set ones included) + net shares.
  let a = 0;
  let b = 0;
  for (const m of rows) {
    const pts = Number(m.points ?? 0);
    const split = enginePts.get(m.id);
    if (split) {
      a += split.a;
      b += split.b;
      continue;
    }
    const r = finalOf.get(m.id);
    if (r === "A") a += pts;
    else if (r === "B") b += pts;
    else if (r === "T") {
      a += pts / 2;
      b += pts / 2;
    }
  }
  const teamOf = new Map(ePlayers.map((p) => [p.id, p.team]));
  // Every individual game's points: main net / Stableford, and bonus games.
  const shareOf = new Map<string, number>();
  const skinsOf = new Map<string, number>();
  let stablefordOf = new Map<string, number>();
  for (const g of result.games) {
    for (const [pid, share] of g.shares) {
      shareOf.set(pid, (shareOf.get(pid) ?? 0) + share);
      if (teamOf.get(pid) === "A") a += share;
      else if (teamOf.get(pid) === "B") b += share;
    }
    if (g.kind === "stableford") stablefordOf = new Map(g.rows.map((r) => [r.playerId, r.stableford]));
    if (g.skins) for (const [pid, n] of g.skins.won) skinsOf.set(pid, (skinsOf.get(pid) ?? 0) + n);
  }

  // The record. Missing tables (bundleJ.sql not run) are logged, not fatal.
  const place = new Map(result.rows.map((r, i) => [r.playerId, i + 1]));
  const resultRows = result.rows.map((r) => ({
    round_id: setup.id,
    player_id: r.playerId,
    trip_id: trip.id,
    gross: r.gross,
    raw_gross: r.rawGross,
    net: r.net,
    net_to_par: r.netToPar,
    course_handicap: r.courseHandicap,
    playing_handicap: r.playingHandicap,
    share: shareOf.get(r.playerId) ?? 0,
    place: place.get(r.playerId) ?? null,
    stableford: stablefordOf.get(r.playerId) ?? null,
    skins: skinsOf.get(r.playerId) ?? 0,
  }));
  if (resultRows.length > 0) {
    await admin.from("round_results").delete().eq("round_id", setup.id);
    let ins = await admin.from("round_results").insert(resultRows);
    if (ins.error && /stableford|skins/.test(ins.error.message)) {
      // bundleK.sql not run yet: the columns from J only.
      ins = await admin.from("round_results").insert(resultRows.map(({ stableford: _s, skins: _k, ...rest }) => rest));
    }
    if (ins.error && !/round_results/.test(ins.error.message)) await logServerError(admin, "record-results", ins.error);
  }
  const up = await admin
    .from("rounds")
    .update({ points_a: a, points_b: b, results_at: new Date().toISOString() })
    .eq("id", setup.id);
  if (up.error && !/points_a|results_at/.test(up.error.message)) await logServerError(admin, "record-results", up.error);
  for (const r of result.rows) if (r.complete) capped.set(r.playerId, r.gross);
  return capped;
}

/**
 * Publish each finished card's total.
 *
 * Standings and net-score points read published totals, and a total used to
 * be written ONLY when a player signed in the app. So 180 holes sat in the
 * database counting for nothing. Every complete card now gets its total
 * written here, whether or not anyone signed.
 */
async function publishTotals(
  admin: SupabaseClient,
  setup: RoundSetup,
  holeScores: HoleScoreLite[],
  /** The total that counts, after the max-score cap, from the engine. */
  capped: Map<string, number> = new Map()
): Promise<string[]> {
  const holesNeeded = setup.holesCount === 9 ? 9 : 18;
  const { data: existing } = await admin
    .from("score_entries")
    .select("player_id,gross_score")
    .eq("round_id", setup.id);
  // Only a SIGNED card keeps the total it published - the score lock refuses
  // a rewrite of it. An unsigned card's total was written by the phone and is
  // rewritten here, so a late fix or the max-score cap is always reflected.
  const { data: signedRows } = await admin
    .from("round_confirmations")
    .select("player_id")
    .eq("round_id", setup.id);
  const signed = new Set(((signedRows ?? []) as { player_id: string }[]).map((r) => r.player_id));
  const published = new Set(
    ((existing ?? []) as { player_id: string; gross_score: number | null }[])
      .filter((e) => e.gross_score != null && signed.has(e.player_id))
      .map((e) => e.player_id)
  );

  const incomplete: string[] = [];
  const byPlayer = new Map<string, HoleScoreLite[]>();
  for (const s of holeScores) {
    const list = byPlayer.get(s.playerId) ?? [];
    list.push(s);
    byPlayer.set(s.playerId, list);
  }

  const inPlay = holesInPlayFor(setup.holesCount, setup.nine);
  for (const playerId of setup.teeTimes.flatMap((t) => t.playerIds)) {
    // One score per hole in play - a duplicate row or a stray hole outside
    // the round can no longer inflate a total or complete a card early.
    const perHole = new Map<number, number>();
    for (const sc of byPlayer.get(playerId) ?? []) {
      if (inPlay.includes(sc.hole)) perHole.set(sc.hole, sc.strokes);
    }
    const state = cardState({ holesEntered: [...perHole.keys()], holesInPlay: inPlay, confirmed: false });
    if (state !== "complete") {
      if (state === "in_progress") incomplete.push(playerId);
      continue;
    }
    // A signed card already published its own total, and the score lock
    // refuses a rewrite of a signed card. Screens read round_results anyway.
    if (published.has(playerId)) continue;
    const gross = capped.get(playerId) ?? [...perHole.values()].reduce((sum, v) => sum + v, 0);
    const front = holesNeeded === 9
      ? gross
      : [...perHole.entries()].filter(([h]) => h <= 9).reduce((sum, [, v]) => sum + v, 0);
    await admin.from("score_entries").upsert(
      {
        round_id: setup.id,
        player_id: playerId,
        gross_score: gross,
        front_nine_score: front,
        entered_by: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "round_id,player_id" }
    );
  }
  return incomplete;
}


/**
 * The trip's final score, worked out once when the last round closes and then
 * stored. Two sources, because the 2026 trip had both:
 *   - match points, from every resolved match
 *   - net score rounds, where the best N net scores in the FIELD each take a
 *     point for their team rather than winning a match
 * Recomputing later from matches alone would have said 4-6 when the real
 * answer was 6-9, which is why this is recorded rather than re-derived.
 */
export async function computeTripResult(
  admin: SupabaseClient,
  trip: Trip,
  setups: RoundSetup[],
  players: PlayerRow[]
): Promise<{ a: number; b: number }> {
  const { data: teamRows } = await admin.from("teams").select("id,code").eq("trip_id", trip.id);
  const codeOfTeam = new Map(
    ((teamRows ?? []) as { id: string; code: string }[]).map((t) => [t.id, t.code])
  );
  const teamOf = (playerId: string) => {
    const p = players.find((x) => x.id === playerId);
    return p?.team_id ? codeOfTeam.get(p.team_id) ?? null : null;
  };

  let a = 0;
  let b = 0;

  // ---- rounds the engine recorded (Bundle J on) ---------------------------
  // Their points are final as recorded. Older rounds (MCK2026) have none, and
  // fall through to the original calculation below, untouched.
  const recorded = new Set<string>();
  {
    const res = await admin.from("rounds").select("id,points_a,points_b,results_at").in("id", setups.map((r) => r.id));
    if (!res.error) {
      for (const r of (res.data ?? []) as { id: string; points_a: number | null; points_b: number | null; results_at: string | null }[]) {
        if (!r.results_at) continue;
        recorded.add(r.id);
        a += Number(r.points_a ?? 0);
        b += Number(r.points_b ?? 0);
      }
    }
  }
  const legacy = setups.filter((r) => !recorded.has(r.id));

  // ---- match points -------------------------------------------------------
  const roundIds = legacy.map((r) => r.id);
  if (roundIds.length > 0) {
    const { data: mRows } = await admin
      .from("matches")
      .select("points,manual_result")
      .in("round_id", roundIds);
    for (const m of (mRows ?? []) as { points: number | null; manual_result: string | null }[]) {
      const pts = Number(m.points ?? 0);
      if (m.manual_result === "A") a += pts;
      else if (m.manual_result === "B") b += pts;
      else if (m.manual_result === "T") {
        a += pts / 2;
        b += pts / 2;
      }
    }
  }

  // ---- net score rounds ---------------------------------------------------
  const { data: settings } = await admin
    .from("scoring_settings")
    .select("net_score_points_override")
    .eq("trip_id", trip.id)
    .maybeSingle();
  const override = (settings as { net_score_points_override?: number | null } | null)
    ?.net_score_points_override;

  for (const setup of legacy.filter((r) => r.format === "net_score" && r.courseId)) {
    const [holes, tees, hsRes] = await Promise.all([
      loadCourseHoles(admin, setup.courseId!),
      loadCourseTees(admin, setup.courseId!),
      admin.from("hole_scores").select("round_id,player_id,hole_number,strokes").eq("round_id", setup.id),
    ]);
    const holeScores: HoleScoreLite[] = ((hsRes.data ?? []) as Record<string, unknown>[]).map((r) => ({
      roundId: r.round_id as string,
      playerId: r.player_id as string,
      hole: r.hole_number as number,
      strokes: r.strokes as number,
    }));
    if (holeScores.length === 0) {
      // Free tournaments enter one gross total per player. Same net the app
      // shows; a dead heat on the cut line shares the point.
      if (trip.scoring_mode === "hole_by_hole" || (setup.finishedAt && setup.finishedAt < LEGACY_HANDICAP_CUTOFF)) continue;
      const { data: se } = await admin.from("score_entries").select("player_id,gross_score").eq("round_id", setup.id);
      const hcps = await totalsHandicaps(admin, trip, setup, players);
      const nets = ((se ?? []) as { player_id: string; gross_score: number | null }[])
        .filter((e) => e.gross_score != null && players.some((p) => p.id === e.player_id))
        .map((e) => ({ id: e.player_id, net: Number(e.gross_score) - (hcps.get(e.player_id)?.h.ph ?? 0) }))
        .sort((x, y) => x.net - y.net);
      const count = override && override > 0 ? override : Math.floor(players.length / 2);
      for (const [playerId, share] of deadHeatShares(nets, count)) {
        const code = teamOf(playerId);
        if (code === "A") a += share;
        else if (code === "B") b += share;
      }
      continue;
    }
    const tee = tees.find((t) => t.id === setup.teeId) ?? tees[0] ?? null;
    const coursePar = holes.reduce((sum, h) => sum + h.par, 0) || 72;

    // basis "full" comes from the net_score format: a field-wide competition
    // measures everyone off their own whole course handicap.
    const rows = liveRowsForRound({
      roundId: setup.id,
      groups: setup.teeTimes.map((tt) => ({
        playerIds: tt.playerIds,
        allowancePct: setup.segments.find((sg) => sg.teeTimeId === tt.id)?.allowancePct ?? 100,
      })),
      holes,
      holesCount: (setup.holesCount === 9 ? 9 : 18) as 9 | 18,
      nine: setup.nine,
      tee: { rating: tee?.rating ?? null, slope: tee?.slope ?? null, par: coursePar },
      players: players.map((p) => ({ id: p.id, name: p.display_name, handicapIndex: p.handicap_index ?? 0 })),
      holeScores,
      format: setup.format,
    }).filter((r) => r.complete);

    // Same rule the app shows: countback splits ties, and a true dead heat on
    // the cut line shares the point.
    const count = override && override > 0 ? override : Math.floor(players.length / 2);
    for (const [playerId, share] of netPointShares(rows, count)) {
      if (share <= 0) continue;
      const code = teamOf(playerId);
      if (code === "A") a += share;
      else if (code === "B") b += share;
    }
  }

  // Rounded so a tie made of thirds (Nassau legs) is still a tie.
  return { a: Math.round(a * 1e6) / 1e6, b: Math.round(b * 1e6) / 1e6 };
}

/**
 * Claim the right to close a round, exactly once per close.
 *
 * The guard used to be a single "finalized" mark. After an organizer reopened
 * a round, that mark was still there, so finishing it again silently did
 * nothing: the round stayed open forever while the screen said "Round
 * finished". Every close now gets its own mark - the first is "finalized",
 * the close after one reopen is "finalized:1", and so on. Two closes racing
 * for the same one still only let one through.
 */
async function claimClose(admin: SupabaseClient, roundId: string): Promise<boolean> {
  const { count } = await admin
    .from("reminder_log")
    .select("round_id", { count: "exact", head: true })
    .eq("round_id", roundId)
    .like("kind", "finalized%");
  const n = count ?? 0;
  return onceForRound(admin, roundId, n === 0 ? "finalized" : `finalized:${n}`);
}

/** True once a round has been closed at least once - so an open one was reopened. */
async function closedBefore(admin: SupabaseClient, roundId: string): Promise<boolean> {
  const { count } = await admin
    .from("reminder_log")
    .select("round_id", { count: "exact", head: true })
    .eq("round_id", roundId)
    .like("kind", "finalized%");
  return (count ?? 0) > 0;
}

/** Rounds closed before per-round handicap maths existed keep their old numbers (matches queries.ts). */
const LEGACY_HANDICAP_CUTOFF = "2026-11-29T00:00:00Z";

type TotalsHcp = { format: string; pct: number; h: ReturnType<typeof roundHandicapFor> };

/**
 * Each player's handicap for a round scored on totals - exactly what the app
 * shows (queries.ts): their own tees, their tee time's allowance (or the old
 * Scoring-tab allowance), locked index once started, halved on nine holes.
 */
async function totalsHandicaps(admin: SupabaseClient, trip: Trip, setup: RoundSetup, players: PlayerRow[]): Promise<Map<string, TotalsHcp>> {
  const out = new Map<string, TotalsHcp>();
  if (!setup.courseId) return out;
  const [cRes, sRes] = await Promise.all([
    admin.from("courses").select("par,course_rating,slope").eq("id", setup.courseId).maybeSingle(),
    admin.from("scoring_settings").select("best_ball_handicap_allowance,singles_handicap_allowance,net_score_handicap_allowance").eq("trip_id", trip.id).maybeSingle(),
  ]);
  const ePlayers = await enginePlayers(admin, trip.id, players);
  // loadRoundInput needs the course's holes. A free (totals) tournament never
  // asks for them, so on a course with no hole data this returned nothing,
  // every player got 0 strokes, and closing the round recorded GROSS winners -
  // the opposite of what every screen had shown. Without holes, work from the
  // players and the course's own rating / slope instead.
  const loaded = await loadRoundInput(admin, trip.id, setup, ePlayers, { holeScores: [], matches: [] });
  if (cRes.error) await logServerError(admin, "totals-handicaps", cRes.error, { roundId: setup.id });
  const course = cRes.data as { par: number | null; course_rating: number | null; slope: number | null } | null;
  const legacy = sRes.data as { best_ball_handicap_allowance?: number | null; singles_handicap_allowance?: number | null; net_score_handicap_allowance?: number | null } | null;
  const holesCount = (setup.holesCount === 9 ? 9 : 18) as 9 | 18;
  const roundPlayers = loaded ? loaded.input.players : ePlayers.filter((p) => setup.teeTimes.some((t) => t.playerIds.includes(p.id)));
  let courseTee = { rating: Number(course?.course_rating ?? 72), slope: Number(course?.slope ?? 113) };
  if (!loaded && setup.teeId) {
    // The round's chosen tee, when it has its own rating and slope.
    const { data: t } = await admin.from("course_tees").select("rating,slope").eq("id", setup.teeId).maybeSingle();
    const tr = t as { rating: number | null; slope: number | null } | null;
    if (tr?.rating && tr?.slope) courseTee = { rating: Number(tr.rating), slope: Number(tr.slope) };
  }
  for (const p of roundPlayers) {
    const tt = setup.teeTimes.find((t) => t.playerIds.includes(p.id));
    const seg = setup.segments.find((sg) => sg.teeTimeId === tt?.id);
    const format = seg?.format ?? setup.format;
    const old = format === "best_ball" ? legacy?.best_ball_handicap_allowance : format === "match_play" ? legacy?.singles_handicap_allowance : format === "net_score" ? legacy?.net_score_handicap_allowance : null;
    const pct = seg?.allowancePct != null ? Number(seg.allowancePct) : old != null ? Number(old) : defaultPctFor(format, seg?.style ?? null);
    // Same fallback as the app (mappers.ts): the course's own rating / slope.
    const tee = loaded ? loaded.input.playerTees?.[p.id] ?? (setup.teeId ? loaded.input.tee : courseTee) : courseTee;
    out.set(p.id, { format, pct, h: roundHandicapFor(Number(p.handicapIndex ?? 0), tee, Number(course?.par ?? 72) || 72, pct, holesCount) });
  }
  return out;
}

/**
 * Free (totals) rounds: write each matchup's result from its two side totals,
 * net of handicap strokes - the same maths every screen uses. Without this the
 * stored trip result (series page, profiles) only ever saw net-score rounds.
 * Results an organizer set by hand are left alone.
 */
/**
 * A free (totals) round as the watch-from-home board shows it: each matchup's
 * side totals net of strokes, and each player's net to par from their total.
 */
export async function totalsBoard(
  admin: SupabaseClient,
  trip: Trip,
  setup: RoundSetup,
  players: PlayerRow[]
): Promise<{
  matches: { aIds: string[]; bIds: string[]; aNet: number | null; bNet: number | null; winner: "A" | "B" | "T" | null }[];
  rows: { playerId: string; gross: number; netToPar: number }[];
}> {
  const [gsRes, mRes, seRes, hRes] = await Promise.all([
    admin.from("group_scores").select("match_id,side,gross_score").eq("round_id", setup.id),
    admin.from("matches").select("id,manual_result,match_players(player_id,side)").eq("round_id", setup.id),
    admin.from("score_entries").select("player_id,gross_score").eq("round_id", setup.id),
    setup.courseId ? admin.from("course_holes").select("hole_number,par").eq("course_id", setup.courseId) : Promise.resolve({ data: [] }),
  ]);
  const hcps = await totalsHandicaps(admin, trip, setup, players);
  const holesCount = (setup.holesCount === 9 ? 9 : 18) as 9 | 18;
  const holes = ((hRes.data ?? []) as { hole_number: number; par: number }[]).filter((h) =>
    holesCount === 18 ? true : setup.nine === "back" ? h.hole_number >= 10 : h.hole_number <= 9
  );
  const par = holes.reduce((sum, h) => sum + Number(h.par), 0) || (holesCount === 9 ? 36 : 72);
  const gs = (gsRes.data ?? []) as { match_id: string; side: string; gross_score: number | null }[];
  const matches = ((mRes.data ?? []) as { id: string; manual_result: string | null; match_players: { player_id: string; side: string }[] }[]).map((m) => {
    const aIds = m.match_players.filter((x) => x.side === "A").map((x) => x.player_id);
    const bIds = m.match_players.filter((x) => x.side === "B").map((x) => x.player_id);
    const a = gs.find((g) => g.match_id === m.id && g.side === "A")?.gross_score ?? null;
    const b = gs.find((g) => g.match_id === m.id && g.side === "B")?.gross_score ?? null;
    const first = hcps.get(aIds[0] ?? "");
    const hs = (ids: string[]) => ids.map((id) => hcps.get(id)?.h).filter((x): x is NonNullable<typeof x> => !!x);
    const st = first ? sideStrokesForTotals(first.format, hs(aIds), hs(bIds), holesCount, first.pct) : { a: 0, b: 0 };
    const aNet = a == null ? null : a - st.a;
    const bNet = b == null ? null : b - st.b;
    const winner =
      m.manual_result === "A" || m.manual_result === "B" || m.manual_result === "T"
        ? (m.manual_result as "A" | "B" | "T")
        : aNet != null && bNet != null
          ? aNet < bNet ? "A" : bNet < aNet ? "B" : "T"
          : null;
    return { aIds, bIds, aNet, bNet, winner };
  });
  const rows = ((seRes.data ?? []) as { player_id: string; gross_score: number | null }[])
    .filter((e) => e.gross_score != null)
    .map((e) => ({
      playerId: e.player_id,
      gross: Number(e.gross_score),
      netToPar: Number(e.gross_score) - (hcps.get(e.player_id)?.h.ph ?? 0) - par,
    }))
    .sort((x, y) => x.netToPar - y.netToPar);
  return { matches, rows };
}

async function recordTotalsResults(admin: SupabaseClient, trip: Trip, setup: RoundSetup, players: PlayerRow[]): Promise<void> {
  try {
    const [gsRes, mRes] = await Promise.all([
      admin.from("group_scores").select("match_id,side,gross_score").eq("round_id", setup.id),
      admin.from("matches").select("id,manual_result,result_source,match_players(player_id,side)").eq("round_id", setup.id),
    ]);
    const hasSource = !mRes.error;
    const mRows = (hasSource
      ? mRes.data
      : (await admin.from("matches").select("id,manual_result,match_players(player_id,side)").eq("round_id", setup.id)).data) as
      | { id: string; manual_result: string | null; result_source?: string | null; match_players: { player_id: string; side: string }[] }[]
      | null;
    const gs = (gsRes.data ?? []) as { match_id: string; side: string; gross_score: number | null }[];
    if (!mRows || gs.length === 0) return;

    const hcps = await totalsHandicaps(admin, trip, setup, players);
    const holesCount = (setup.holesCount === 9 ? 9 : 18) as 9 | 18;
    const hcpOf = (pid: string) => hcps.get(pid) ?? null;

    for (const m of mRows) {
      const manual = hasSource ? m.result_source === "manual" : m.manual_result != null;
      if (manual) continue;
      const a = gs.find((g) => g.match_id === m.id && g.side === "A")?.gross_score;
      const b = gs.find((g) => g.match_id === m.id && g.side === "B")?.gross_score;
      if (a == null || b == null) continue;
      const aIds = m.match_players.filter((x) => x.side === "A").map((x) => x.player_id);
      const bIds = m.match_players.filter((x) => x.side === "B").map((x) => x.player_id);
      const first = hcpOf(aIds[0] ?? "");
      const hs = (ids: string[]) => ids.map(hcpOf).filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.h);
      const st = first ? sideStrokesForTotals(first.format, hs(aIds), hs(bIds), holesCount, first.pct) : { a: 0, b: 0 };
      const na = a - st.a;
      const nb = b - st.b;
      const res = na < nb ? "A" : nb < na ? "B" : "T";
      const upd = await admin
        .from("matches")
        .update(hasSource ? { manual_result: res, result_source: "engine" } : { manual_result: res })
        .eq("id", m.id);
      if (upd.error) await logServerError(admin, "record-totals", upd.error, { matchId: m.id });
    }
  } catch (e) {
    await logServerError(admin, "record-totals", e, { roundId: setup.id });
  }
}

/**
 * Close a round. Idempotent: the reminder log makes sure it only ever runs
 * once per round, however many cron ticks see it as due.
 */
export async function finalizeRound(
  admin: SupabaseClient,
  trip: Trip,
  setup: RoundSetup,
  players: PlayerRow[],
  allRounds: RoundSetup[]
): Promise<number> {
  if (!(await claimClose(admin, setup.id))) return 0;

  const { data: hs } = await admin
    .from("hole_scores")
    .select("round_id,player_id,hole_number,strokes")
    .eq("round_id", setup.id);
  const holeScores: HoleScoreLite[] = ((hs ?? []) as Record<string, unknown>[]).map((r) => ({
    roundId: r.round_id as string,
    playerId: r.player_id as string,
    hole: r.hole_number as number,
    strokes: r.strokes as number,
  }));

  // Order matters: totals and results go in BEFORE the round is marked
  // finished and cards are confirmed, so nothing trips over its own lock.
  let incomplete: string[] = [];
  if (trip.scoring_mode === "hole_by_hole") {
    const capped = await recordRoundResults(admin, trip, setup, players, holeScores);
    incomplete = await publishTotals(admin, setup, holeScores, capped);
  } else {
    await recordTotalsResults(admin, trip, setup, players);
  }

  // Anyone who never confirmed is confirmed now. Their votes are not counted,
  // but their card no longer holds up the tournament.
  const seated = setup.teeTimes.flatMap((t) => t.playerIds);
  if (seated.length > 0) {
    await admin.from("round_confirmations").upsert(
      seated.map((player_id) => ({ round_id: setup.id, player_id, confirmed_by: null })),
      { onConflict: "round_id,player_id", ignoreDuplicates: true }
    );
  }

  await admin.from("rounds").update({ finished_at: new Date().toISOString() }).eq("id", setup.id);

  // Point the tournament at whatever is next, so home never shows a round
  // that has already been played.
  const next = allRounds
    .filter((r) => r.id !== setup.id && !r.finishedAt)
    .sort((a, b) => a.roundNumber - b.roundNumber)[0];
  await admin.from("trips").update({ current_round_id: next?.id ?? null }).eq("id", trip.id);

  // Last round of the trip: record how it finished, once, so the series has a
  // champion that never has to be worked out again.
  if (!next) {
    try {
      const { a, b } = await computeTripResult(admin, trip, allRounds, players);
      await admin
        .from("trips")
        .update({
          final_points_a: a,
          final_points_b: b,
          winner_team: a > b ? "A" : b > a ? "B" : null,
          completed_at: new Date().toISOString(),
        })
        .eq("id", trip.id);
    } catch {
      // Never let the trip summary stop the round closing.
    }
  }

  // The round's awards, with the hand-written lines. Database only and never
  // throws, so it can't hold the close up. The AI polishes them afterwards.
  if (trip.scoring_mode === "hole_by_hole") await writeRoundAwards(admin, setup.id);

  let sent = 0;
  const members = await activeMemberIds(admin, trip.id);
  sent += await sendPushToUsers(admin, {
    userIds: members,
    title: trip.name,
    message: next
      ? `${setup.title} is final. Standings are updated - next up, ${next.title}.`
      : `${setup.title} is final, and that's the trip. See who won.`,
    category: "round_day",
    kind: "round_final",
    tripId: trip.id,
    url: tripUrl(trip),
  });

  const orgs = await organizerIds(admin, trip.id);
  const missing = players.filter((p) => incomplete.includes(p.id)).map((p) => p.display_name);
  sent += await sendPushToUsers(admin, {
    userIds: orgs,
    title: `${setup.title} closed`,
    message: missing.length
      ? `All cards in, but ${missing.slice(0, 3).join(", ")} ${missing.length === 1 ? "has" : "have"} an incomplete card - fix it from Tee It Up.`
      : "All cards are in and points have posted.",
    category: "organizer",
    kind: "round_closed",
    tripId: trip.id,
    url: tripUrl(trip),
  });
  return sent;
}

// ---------------------------------------------------------------- lifecycle

/**
 * One pass over every tournament with a round in play. Safe to run as often
 * as you like: every notification and state change is guarded so it happens
 * exactly once.
 */
export async function runLifecycle(admin: SupabaseClient, now = new Date()): Promise<number> {
  let sent = 0;

  const { data: roundRows } = await admin
    .from("rounds")
    .select("id,trip_id,round_date,last_score_at")
    .is("finished_at", null)
    .not("round_date", "is", null);
  const rounds = (roundRows ?? []) as RoundRow[];
  const tripIds = [...new Set(rounds.map((r) => r.trip_id))];
  if (tripIds.length === 0) return 0;

  const { data: tripRows } = await admin
    .from("trips")
    .select("id,name,join_code,time_zone,scoring_mode")
    .in("id", tripIds);

  for (const trip of (tripRows ?? []) as Trip[]) {
    const tz = trip.time_zone || "America/New_York";
    const setups = await loadRoundSetups(admin, trip.id);
    const { data: pRows } = await admin
      .from("players")
      .select("id,display_name,handicap_index,account_id,team_id")
      .eq("trip_id", trip.id);
    const players = (pRows ?? []) as PlayerRow[];
    const members = await activeMemberIds(admin, trip.id);
    const orgs = await organizerIds(admin, trip.id);

    for (const row of rounds.filter((r) => r.trip_id === trip.id)) {
      const setup = setups.find((s) => s.id === row.id);
      if (!setup || setup.finishedAt) continue;

      const teeInstants = setup.teeTimes
        .map((tt) => ({ tt, at: teeOffAt(row.round_date, tt.time, tz) }))
        .filter((x): x is { tt: typeof x.tt; at: Date } => x.at !== null)
        .sort((a, b) => a.at.getTime() - b.at.getTime());
      const first = teeInstants[0]?.at ?? null;
      const toFirst = first ? minutesUntil(first, now) : null;

      // ---- Before the round -------------------------------------------------
      if (!setup.startedAt && toFirst !== null) {
        // Readiness, 12 hours out and again at 3. Tells the organizer exactly
        // what is missing - this is what would have caught Thursday's missing
        // matchups the night before instead of at 10am.
        for (const [kind, window] of [["ready_12h", 720], ["ready_3h", 180]] as const) {
          if (toFirst <= window && toFirst > window - 60) {
            const problems = await readinessProblems(admin, setup, players, trip.scoring_mode === "hole_by_hole");
            if (problems.length && (await onceForRound(admin, setup.id, kind))) {
              sent += await sendPushToUsers(admin, {
                userIds: orgs,
                title: `${setup.title} isn't ready`,
                message: `Still needed: ${problems.join(", ")}.`,
                category: "organizer",
                kind: "round_not_ready",
                tripId: trip.id,
                url: `/manage/${trip.join_code}`,
              });
            }
          }
        }

        // The evening before: everyone gets their tee time - but only once the
        // groups are actually made (teams are often picked that same night),
        // and only for the day's first round, so two rounds tomorrow is still
        // one message. Waiting doesn't use up the once-only slot: if the
        // groups go in at 8:30pm, the message follows at the next check.
        const dayBefore = new Date(first!.getTime() - 24 * 3600000);
        const firstOfItsDay = !setups.some((o) => {
          if (o.id === setup.id || o.finishedAt) return false;
          const oDate = rounds.find((r) => r.id === o.id)?.round_date;
          if (!oDate) return false;
          const oFirst = o.teeTimes
            .map((tt) => teeOffAt(oDate, tt.time, tz))
            .filter((d): d is Date => d !== null)
            .sort((x, y) => x.getTime() - y.getTime())[0];
          return Boolean(oFirst && localDate(oFirst, tz) === localDate(first!, tz) && oFirst.getTime() < first!.getTime());
        });
        if (
          firstOfItsDay &&
          localDate(now, tz) === localDate(dayBefore, tz) &&
          localHour(now, tz) >= 18 && localHour(now, tz) < 21 &&
          (await readinessProblems(admin, setup, players, trip.scoring_mode === "hole_by_hole")).length === 0 &&
          (await onceForRound(admin, setup.id, "night_before"))
        ) {
          sent += await sendPushToUsers(admin, {
            userIds: members,
            title: trip.name,
            message: `${setup.title} tomorrow - first group off at ${teeInstants[0].tt.time}. Your group and strokes are in the app.`,
            category: "round_day",
            kind: "night_before",
            tripId: trip.id,
            url: tripUrl(trip),
          });
        }

        // Scoring opens on its own, 30 minutes before the first tee.
        if (toFirst <= OPEN_LEAD_MINUTES && toFirst > -240) {
          const problems = await readinessProblems(admin, setup, players, trip.scoring_mode === "hole_by_hole");
          if (problems.length === 0) {
            if (await onceForRound(admin, setup.id, "auto_open")) {
              await admin.from("rounds").update({ started_at: now.toISOString() }).eq("id", setup.id);
              await admin.from("trips").update({ current_round_id: setup.id }).eq("id", trip.id);
              setup.startedAt = now.toISOString();
              sent += await sendPushToUsers(admin, {
                userIds: orgs,
                title: `${setup.title} is live`,
                message: "Scoring opened automatically for every group.",
                category: "organizer",
                kind: "round_open",
                tripId: trip.id,
                url: tripUrl(trip),
              });
            }
          } else if (await onceForRound(admin, setup.id, "auto_open_held")) {
            // Don't silently do nothing - say why, and what fixes it.
            sent += await sendPushToUsers(admin, {
              userIds: orgs,
              title: `${setup.title} couldn't open`,
              message: `Scoring is on hold until this is fixed: ${problems.join(", ")}.`,
              category: "organizer",
              kind: "round_open",
              tripId: trip.id,
              url: `/manage/${trip.join_code}`,
            });
          }
        }
      }

      if (!setup.startedAt) continue;

      // ---- During the round -------------------------------------------------
      // Each group gets its own warning, 30 minutes before its own tee time.
      for (const { tt, at } of teeInstants) {
        const toTee = minutesUntil(at, now);
        if (toTee <= TEE_WARNING_MINUTES && toTee > -15 && (await onceForRound(admin, setup.id, `tee_warning:${tt.id}`))) {
          sent += await sendPushToUsers(admin, {
            userIds: accountsFor(players, tt.playerIds),
            title: `${setup.title} - you're up at ${tt.time}`,
            message: "30 minutes to your tee time. Scoring is open.",
            category: "essential",
            kind: "tee_warning",
            tripId: trip.id,
            url: tripUrl(trip),
          });
        }
      }

      if (trip.scoring_mode !== "hole_by_hole") continue;

      const { data: hs } = await admin
        .from("hole_scores")
        .select("player_id,hole_number")
        .eq("round_id", setup.id);
      const holesByPlayer = new Map<string, number[]>();
      for (const r of (hs ?? []) as { player_id: string; hole_number: number }[]) {
        const list = holesByPlayer.get(r.player_id) ?? [];
        list.push(r.hole_number);
        holesByPlayer.set(r.player_id, list);
      }

      const { data: cRows } = await admin
        .from("round_confirmations")
        .select("player_id")
        .eq("round_id", setup.id);
      const confirmed = new Set(((cRows ?? []) as { player_id: string }[]).map((c) => c.player_id));

      // Each player's card, from the one shared definition.
      const inPlay = holesInPlayFor(setup.holesCount, setup.nine);
      const stateOf = (id: string) =>
        cardState({ holesEntered: holesByPlayer.get(id) ?? [], holesInPlay: inPlay, confirmed: confirmed.has(id) });

      // A group's last score is in: tell them to confirm and vote. This is
      // the hook into the awards, not a certification chore.
      for (const tt of setup.teeTimes) {
        const done = groupFinished(tt.playerIds.map(stateOf));
        if (done && (await onceForRound(admin, setup.id, `group_done:${tt.id}`))) {
          sent += await sendPushToUsers(admin, {
            userIds: accountsFor(players, tt.playerIds.filter((id) => stateOf(id) !== "confirmed")),
            title: "Your round is in",
            message: "Come see how bad it was. Confirm your card and vote for the awards.",
            category: "my_card",
            kind: "group_done",
            tripId: trip.id,
            url: tripUrl(trip),
          });
        }
      }

      // Everyone confirmed - no reason to wait for the timer.
      const seated = setup.teeTimes.flatMap((t) => t.playerIds);
      const allConfirmed = everyoneConfirmed(seated.map(stateOf));

      // A later group that hasn't teed off yet (or only just has) holds the
      // timer: an 8am group finishing at noon must not close the round on a
      // 3:30 group before it hits a shot.
      const groupStillToPlay = teeInstants.some(
        ({ tt, at }) =>
          tt.playerIds.length > 0 &&
          tt.playerIds.every((id) => (holesByPlayer.get(id)?.length ?? 0) === 0) &&
          minutesUntil(at, now) > -CLOSE_AFTER_LAST_SCORE_MINUTES
      );

      // A round an organizer reopened stays open until they finish it again.
      // It has been closed before, so every card is usually still signed and
      // the last score is hours old - the timer used to close it again on the
      // next tick, often before the fix went in, and post the old result.
      const reopened = await closedBefore(admin, setup.id);
      if (reopened) continue;

      const closesAt = roundClosesAt(row.last_score_at, row.round_date, tz);
      if (!allConfirmed && !groupStillToPlay && closesAt) {
        const toClose = minutesUntil(closesAt, now);
        if (toClose <= CLOSE_REMINDER_MINUTES && toClose > 0 && (await onceForRound(admin, setup.id, "close_reminder"))) {
          sent += await sendPushToUsers(admin, {
            userIds: accountsFor(players, seated.filter((id) => !confirmed.has(id))),
            title: `${setup.title} closes in 30 minutes`,
            message: "Vote for the awards and confirm your round before it closes.",
            category: "my_card",
            kind: "close_reminder",
            tripId: trip.id,
            url: tripUrl(trip),
          });
        }
      }

      // Two rounds in a day: once the next round has opened and every card
      // here is in, close this one - its points post at lunch instead of
      // hanging open (and on everyone's Home screen) into the afternoon round.
      const laterRoundOpen = setups.some(
        (o) => o.id !== setup.id && o.roundNumber > setup.roundNumber && o.startedAt && !o.finishedAt
      );
      const everyCardIn =
        seated.length > 0 && seated.every((id) => {
          const s = stateOf(id);
          return s === "complete" || s === "confirmed";
        });

      if (
        allConfirmed ||
        (laterRoundOpen && everyCardIn) ||
        (!groupStillToPlay && closesAt && minutesUntil(closesAt, now) <= 0)
      ) {
        sent += await finalizeRound(admin, trip, setup, players, setups);
      }
    }
  }

  return sent;
}

/**
 * Close one round on demand - the organizer's "Finish round" button. Runs the
 * exact same path as the automatic close, so a manual finish can never skip
 * the match results or totals the way it used to.
 */
export async function finalizeRoundById(
  admin: SupabaseClient,
  roundId: string
): Promise<{ ok: boolean; error?: string }> {
  const { data: r } = await admin.from("rounds").select("trip_id,finished_at").eq("id", roundId).maybeSingle();
  const row = r as { trip_id: string; finished_at: string | null } | null;
  if (!row) return { ok: false, error: "Round not found." };
  if (row.finished_at) return { ok: true };

  const { data: t } = await admin
    .from("trips")
    .select("id,name,join_code,time_zone,scoring_mode")
    .eq("id", row.trip_id)
    .maybeSingle();
  if (!t) return { ok: false, error: "Tournament not found." };

  const setups = await loadRoundSetups(admin, row.trip_id);
  const setup = setups.find((s) => s.id === roundId);
  if (!setup) return { ok: false, error: "Round not found." };

  const { data: pRows } = await admin
    .from("players")
    .select("id,display_name,handicap_index,account_id,team_id")
    .eq("trip_id", row.trip_id);

  await finalizeRound(admin, t as Trip, setup, (pRows ?? []) as PlayerRow[], setups);
  return { ok: true };
}
