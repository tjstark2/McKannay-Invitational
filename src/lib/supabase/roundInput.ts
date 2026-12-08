// Everything the scoring engine needs for one round, in one load. Used by the
// server (closing rounds, the watch page) and the app (scorecard, live board)
// so they can never feed the maths different data.
//
// Bundle J tables (locked handicaps, per-player tees, picks, max score) are
// read defensively: before bundleJ.sql runs they simply aren't there, and the
// engine falls back to current handicaps, the round's tee, no picks, no cap.

import type { SupabaseClient } from "@supabase/supabase-js";
import { netPlaceValueOf, type RoundSetup } from "@/lib/supabase/roundSegments";
import { loadCourseHoles, loadCourseTees, teeSiMap } from "@/lib/supabase/courseHoles";
import type { HoleScoreLite } from "@/features/trip/scoring/liveStandings";
import {
  defaultStyle,
  officialAllowance,
  type EngineGroup,
  type EngineMatch,
  type EnginePlayer,
  type GameShape,
  type HolePick,
  type MaxScore,
  type RoundInput,
  type Tee,
} from "@/features/trip/scoring/engine";

export type RoundInputExtras = {
  /** Locked handicap index per player (from round_handicaps). */
  locked: Record<string, number>;
  /** When a locked handicap was corrected mid-round. */
  changed: Record<string, string>;
};

/** Build the tee-time games from a round's setup. */
export function groupsFor(setup: RoundSetup): EngineGroup[] {
  return setup.teeTimes.map((tt) => {
    const seg = setup.segments.find((s) => s.teeTimeId === tt.id);
    const format = ((seg?.format ?? setup.format) || "best_ball") as GameShape;
    const style = seg?.style ?? defaultStyle(format);
    return {
      teeTimeId: tt.id,
      playerIds: tt.playerIds,
      format,
      style,
      allowancePct: seg?.allowancePct ?? officialAllowance(format, style),
      minUses: seg?.minUses ?? 0,
      partnerPick: seg?.partnerPick ?? "team",
      teamSplit: seg?.teamSplit ?? null,
      presses: seg?.presses ?? false,
    };
  });
}

export async function loadMaxScore(
  sb: SupabaseClient,
  tripId: string
): Promise<{ maxScore: MaxScore; netOverride: number | null }> {
  let res = await sb
    .from("scoring_settings")
    .select("max_score,net_score_points_override")
    .eq("trip_id", tripId)
    .maybeSingle();
  if (res.error) {
    res = (await sb
      .from("scoring_settings")
      .select("net_score_points_override")
      .eq("trip_id", tripId)
      .maybeSingle()) as typeof res;
  }
  const row = (res.data ?? null) as { max_score?: string | null; net_score_points_override?: number | null } | null;
  const m = row?.max_score;
  return {
    // Before bundleJ.sql: no cap, exactly as scores worked before.
    maxScore: m === "double_par" || m === "net_double_bogey" || m === "none" ? m : res.error ? "none" : "double_par",
    netOverride: row?.net_score_points_override && row.net_score_points_override > 0 ? Number(row.net_score_points_override) : null,
  };
}

/**
 * Load one round for the engine.
 *
 * `players` carries current handicaps and teams; locked handicaps override.
 * `matches` / `holeScores` can be passed in when the caller already has them.
 */
export async function loadRoundInput(
  sb: SupabaseClient,
  tripId: string,
  setup: RoundSetup,
  players: EnginePlayer[],
  opts: { matches?: EngineMatch[]; holeScores?: HoleScoreLite[] } = {}
): Promise<{ input: RoundInput; extras: RoundInputExtras } | null> {
  if (!setup.courseId) return null;

  const [holes, tees, hs, ms, picksRes, lockedRes, teesRes, settings] = await Promise.all([
    loadCourseHoles(sb, setup.courseId),
    loadCourseTees(sb, setup.courseId),
    opts.holeScores
      ? Promise.resolve(null)
      : sb.from("hole_scores").select("round_id,player_id,hole_number,strokes").eq("round_id", setup.id),
    opts.matches
      ? Promise.resolve(null)
      : sb.from("matches").select("id,points,match_players(player_id,side)").eq("round_id", setup.id),
    sb.from("hole_picks").select("match_id,side,hole,player_id,kind").eq("round_id", setup.id),
    sb.from("round_handicaps").select("player_id,handicap_index,changed_at").eq("round_id", setup.id),
    sb.from("round_player_tees").select("player_id,tee_id").eq("round_id", setup.id),
    loadMaxScore(sb, tripId),
  ]);
  if (holes.length === 0) return null;

  const holeScores: HoleScoreLite[] =
    opts.holeScores ??
    (((hs?.data ?? []) as Record<string, unknown>[]).map((r) => ({
      roundId: r.round_id as string,
      playerId: r.player_id as string,
      hole: r.hole_number as number,
      strokes: r.strokes as number,
    })));

  const matches: EngineMatch[] =
    opts.matches ??
    (((ms?.data ?? []) as { id: string; points: number | null; match_players: { player_id: string; side: string }[] }[]).map((m) => ({
      id: m.id,
      points: Number(m.points ?? 1),
      aPlayers: (m.match_players ?? []).filter((x) => x.side === "A").map((x) => x.player_id),
      bPlayers: (m.match_players ?? []).filter((x) => x.side === "B").map((x) => x.player_id),
    })));

  const locked: Record<string, number> = {};
  const changed: Record<string, string> = {};
  if (!lockedRes.error) {
    for (const r of (lockedRes.data ?? []) as { player_id: string; handicap_index: number; changed_at: string | null }[]) {
      locked[r.player_id] = Number(r.handicap_index);
      if (r.changed_at) changed[r.player_id] = r.changed_at;
    }
  }

  const teeById = new Map(tees.map((t) => [t.id, { rating: t.rating, slope: t.slope, si: teeSiMap(t) } as Tee]));
  const roundTee =
    (setup.teeId ? teeById.get(setup.teeId) : undefined) ??
    (tees[0] ? { rating: tees[0].rating, slope: tees[0].slope, si: teeSiMap(tees[0]) } : { rating: null, slope: null });
  const playerTees: Record<string, Tee> = {};
  if (!teesRes.error) {
    for (const r of (teesRes.data ?? []) as { player_id: string; tee_id: string }[]) {
      const t = teeById.get(r.tee_id);
      if (t) playerTees[r.player_id] = t;
    }
  }

  const picks: HolePick[] = picksRes.error
    ? []
    : ((picksRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
        matchId: p.match_id as string,
        side: p.side as "A" | "B",
        hole: p.hole as number,
        playerId: p.player_id as string,
        kind: p.kind as "ball" | "drive",
      }));

  const input: RoundInput = {
    roundId: setup.id,
    format: setup.format,
    holes,
    holesCount: (setup.holesCount === 9 ? 9 : 18) as 9 | 18,
    nine: setup.nine,
    tee: roundTee,
    playerTees,
    players: players.map((p) => ({ ...p, handicapIndex: locked[p.id] ?? p.handicapIndex })),
    groups: groupsFor(setup),
    matches,
    holeScores,
    picks,
    // The cap the round was played under; the trip's for a round not started.
    maxScore: setup.maxScore ?? settings.maxScore,
    netPointOverride: settings.netOverride,
    netPlaceValue: netPlaceValueOf(setup.game),
    sideGames: setup.sideGames ?? [],
  };
  return { input, extras: { locked, changed } };
}
