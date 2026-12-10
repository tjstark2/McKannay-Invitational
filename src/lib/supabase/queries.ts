// All Supabase reads and writes for a trip live here. The TripState context
// calls these; nothing else touches the database directly.

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  RoundResultRow,
  Match,
  Player,
  Round,
  ScoreEntry,
  ScoringSettings,
  Team,
  TeamId,
  Trip,
  TripState,
  Winner,
} from "@/types";
import { roundPointsAvailable, type GameShape } from "@/features/trip/scoring/engine";
import { netPlaceValueOf, parseGame, parseSideGames } from "@/lib/supabase/roundSegments";
import { defaultPctFor, roundHandicapFor } from "@/lib/basicHandicaps";
import type { Tee as EngineTee } from "@/features/trip/scoring/engine";
import {
  mapCourse,
  mapMatch,
  mapPlayer,
  mapRound,
  mapScore,
  mapGroupScore,
  mapScoringSettings,
  mapTeam,
  mapTrip,
  type CourseRow,
  type PlayerRow,
  type RoundRow,
  type ScoreRow,
  type GroupScoreRow,
  type ScoringSettingsRow,
  type TeamRow,
  type TripRow,
} from "@/lib/supabase/mappers";

/** Rounds finished before this date keep the handicap maths they were scored with. */
const LEGACY_HANDICAP_CUTOFF = "2026-11-29T00:00:00Z";

function throwIf(error: { message: string } | null, context: string) {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
}

// ---- LOAD ------------------------------------------------------------------

export type LoadedTrip = {
  state: TripState;
  teamDbIds: { id: TeamId; dbId: string }[];
};

// Lightweight check used by the login gate: does an access code resolve to a
// trip? Returns true if exactly one trip has this join_code.
export async function tripExists(
  supabase: SupabaseClient,
  joinCode: string
): Promise<boolean> {
  const { data, error } = await supabase.rpc("trip_card", { p_code: joinCode });
  if (error) return false;
  return Boolean(data && (data as unknown[]).length > 0);
}

export type TripStatus = "not_started" | "in_progress" | "finished";

export type MyTripSummary = {
  id: string;
  name: string;
  joinCode: string;
  location: string | null;
  dates: string | null;
  role: "owner" | "admin" | "member";
  playerCount: number;
  roundCount: number;
  status: TripStatus;
  isPro: boolean;
};

// Trips the user owns OR is a member of, de-duplicated (owner wins).
export async function loadMyTrips(
  supabase: SupabaseClient,
  userId: string
): Promise<MyTripSummary[]> {
  const map = new Map<string, MyTripSummary>();

  const owned = await supabase
    .from("trips")
    .select("id,name,join_code,location,dates,is_pro")
    .eq("owner_id", userId);
  for (const t of (owned.data ?? []) as Record<string, unknown>[]) {
    map.set(t.id as string, {
      id: t.id as string,
      name: t.name as string,
      joinCode: t.join_code as string,
      location: (t.location as string) ?? null,
      dates: (t.dates as string) ?? null,
      role: "owner",
      playerCount: 0,
      roundCount: 0,
      status: "not_started",
      isPro: Boolean(t.is_pro),
    });
  }

  const member = await supabase
    .from("trip_members")
    .select("role, trips(id,name,join_code,location,dates,is_pro)")
    .eq("user_id", userId)
    .eq("status", "active");
  for (const row of (member.data ?? []) as Record<string, unknown>[]) {
    const raw = row.trips;
    const t = (Array.isArray(raw) ? raw[0] : raw) as
      | Record<string, unknown>
      | undefined;
    if (!t || map.has(t.id as string)) continue;
    map.set(t.id as string, {
      id: t.id as string,
      name: t.name as string,
      joinCode: t.join_code as string,
      location: (t.location as string) ?? null,
      dates: (t.dates as string) ?? null,
      role: row.role === "owner" ? "owner" : row.role === "admin" ? "admin" : "member",
      playerCount: 0,
      roundCount: 0,
      status: "not_started",
      isPro: Boolean(t.is_pro),
    });
  }

  await attachTripStats(supabase, map);
  return [...map.values()];
}

// Enriches each trip summary with player/round counts and a derived status.
// Status is heuristic (counts only, no per-round roster math) so it stays cheap
// for the lobby: not_started = nothing scored yet; finished = every player has a
// final (gross) score in every round; in_progress = anything in between.
async function attachTripStats(
  supabase: SupabaseClient,
  map: Map<string, MyTripSummary>
) {
  const ids = [...map.keys()];
  if (ids.length === 0) return;

  const [pl, rd] = await Promise.all([
    supabase.from("players").select("trip_id").in("trip_id", ids),
    supabase.from("rounds").select("id,trip_id,started_at,finished_at").in("trip_id", ids),
  ]);

  const playerCount = new Map<string, number>();
  for (const r of (pl.data ?? []) as { trip_id: string }[]) {
    playerCount.set(r.trip_id, (playerCount.get(r.trip_id) ?? 0) + 1);
  }

  const roundCount = new Map<string, number>();
  const roundToTrip = new Map<string, string>();
  // Round state straight from the rounds themselves - the same source every
  // screen reads. Counting published scores (below) said a hole-by-hole trip
  // was unfinished, because totals are only published at close.
  const startedByTrip = new Set<string>();
  const unfinishedByTrip = new Set<string>();
  for (const r of (rd.data ?? []) as {
    id: string;
    trip_id: string;
    started_at: string | null;
    finished_at: string | null;
  }[]) {
    roundCount.set(r.trip_id, (roundCount.get(r.trip_id) ?? 0) + 1);
    roundToTrip.set(r.id, r.trip_id);
    if (r.started_at) startedByTrip.add(r.trip_id);
    if (!r.finished_at) unfinishedByTrip.add(r.trip_id);
  }

  const finalByTrip = new Map<string, number>(); // # of final (gross) scores
  const anyByTrip = new Set<string>(); // any scoring at all (front 9 / gross / group)
  const roundIds = [...roundToTrip.keys()];
  if (roundIds.length > 0) {
    const [se, gs] = await Promise.all([
      supabase
        .from("score_entries")
        .select("round_id,front_nine_score,gross_score")
        .in("round_id", roundIds),
      supabase.from("group_scores").select("round_id,gross_score").in("round_id", roundIds),
    ]);
    for (const s of (se.data ?? []) as {
      round_id: string;
      front_nine_score: number | null;
      gross_score: number | null;
    }[]) {
      const tid = roundToTrip.get(s.round_id);
      if (!tid) continue;
      if (s.gross_score != null) finalByTrip.set(tid, (finalByTrip.get(tid) ?? 0) + 1);
      if (s.gross_score != null || s.front_nine_score != null) anyByTrip.add(tid);
    }
    for (const g of (gs.data ?? []) as { round_id: string | null }[]) {
      if (!g.round_id) continue;
      const tid = roundToTrip.get(g.round_id);
      if (tid) anyByTrip.add(tid);
    }
  }

  for (const t of map.values()) {
    const pc = playerCount.get(t.id) ?? 0;
    const rc = roundCount.get(t.id) ?? 0;
    const finals = finalByTrip.get(t.id) ?? 0;
    const expected = pc * rc;
    t.playerCount = pc;
    t.roundCount = rc;
    // Every round closed means the trip is over. Any round opened, or any
    // score in (older trips scored before rounds had a start), means it is
    // under way. The score counts stay only as a fallback for those older
    // trips that never stamped their rounds.
    if (rc > 0 && !unfinishedByTrip.has(t.id)) {
      t.status = "finished";
    } else if (startedByTrip.has(t.id) || anyByTrip.has(t.id)) {
      t.status = expected > 0 && finals >= expected ? "finished" : "in_progress";
    } else {
      t.status = "not_started";
    }
  }
}

// Join a trip by its code: records membership, returns false if code unknown.
export async function joinTripByCode(
  supabase: SupabaseClient,
  code: string,
  userId: string
): Promise<boolean> {
  const { data: trip } = await supabase
    .from("trips")
    .select("id")
    .eq("join_code", code)
    .maybeSingle();
  if (!trip) return false;
  await supabase
    .from("trip_members")
    .upsert(
      { trip_id: (trip as { id: string }).id, user_id: userId, role: "member" },
      { onConflict: "trip_id,user_id", ignoreDuplicates: true }
    );
  return true;
}

export type CreateTripInput = {
  name: string;
  joinCode: string;
  location?: string;
  dates?: string;
  teamAName: string;
  teamBName: string;
  rosterSize: number;
  defaultFormat?: string;
  ownerId: string;
};

// Creates a fully usable empty trip: trip row + two teams + default scoring +
// owner membership. The commissioner fills in players/rounds/courses in Admin.
export async function createTrip(
  supabase: SupabaseClient,
  input: CreateTripInput
): Promise<{ ok: boolean; error?: string; tripId?: string }> {
  const { data, error } = await supabase.rpc("create_trip", {
    p_name: input.name,
    p_join_code: input.joinCode,
    p_location: input.location ?? "",
    p_dates: input.dates ?? "",
    p_team_a: input.teamAName,
    p_team_b: input.teamBName,
    p_roster_size: Number.isFinite(input.rosterSize)
      ? Math.round(input.rosterSize)
      : 12,
    p_default_format: input.defaultFormat ?? "",
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, tripId: data as string };
}

export async function loadTripState(
  supabase: SupabaseClient,
  joinCode: string
): Promise<LoadedTrip> {
  const tripResult = await supabase
    .from("trips")
    .select("*")
    .eq("join_code", joinCode)
    .maybeSingle();
  throwIf(tripResult.error, "load trip");
  if (!tripResult.data) {
    throw new Error("We couldn't find a tournament for that code.");
  }
  const tripRow = tripResult.data as TripRow;
  const tripId = tripRow.id;

  const [
    scoringResult,
    teamsResult,
    playersResult,
    coursesResult,
    roundsResult,
    awardConfigResult,
    votesResult,
    seenResult,
  ] = await Promise.all([
    supabase.from("scoring_settings").select("*").eq("trip_id", tripId).maybeSingle(),
    supabase.from("teams").select("*").eq("trip_id", tripId),
    supabase.from("players").select("*").eq("trip_id", tripId).order("sort_order"),
    supabase.from("courses").select("*").eq("trip_id", tripId),
    supabase
      .from("rounds")
      .select(
        "*, tee_times(*, tee_time_players(player_id)), matches(*, match_players(player_id, side))"
      )
      .eq("trip_id", tripId)
      .order("round_number"),
    supabase
      .from("trip_award_config")
      .select("voting_enabled, award_keys")
      .eq("trip_id", tripId)
      .maybeSingle(),
    supabase
      .from("round_votes")
      .select("round_id, award_key, voter_account, nominee_player")
      .eq("trip_id", tripId),
    supabase.from("round_vote_seen").select("round_id"),
  ]);

  throwIf(teamsResult.error, "load teams");
  throwIf(playersResult.error, "load players");
  throwIf(coursesResult.error, "load courses");
  throwIf(roundsResult.error, "load rounds");

  const teamRows = (teamsResult.data ?? []) as TeamRow[];
  const playerRows = (playersResult.data ?? []) as PlayerRow[];
  const courseRows = (coursesResult.data ?? []) as CourseRow[];
  const roundRows = (roundsResult.data ?? []) as RoundRow[];

  // Lookups for mapping.
  const teamCodeById = new Map<string, TeamId>();
  teamRows.forEach((t) => teamCodeById.set(t.id, t.code as TeamId));

  const playerSortOrder = new Map<string, number>();
  playerRows.forEach((p, index) =>
    playerSortOrder.set(p.id, p.sort_order ?? index)
  );

  // Scores for these rounds.
  const roundIds = roundRows.map((r) => r.id);
  let scoreRows: ScoreRow[] = [];
  if (roundIds.length > 0) {
    const scoresResult = await supabase
      .from("score_entries")
      .select("*")
      .in("round_id", roundIds);
    throwIf(scoresResult.error, "load scores");
    scoreRows = (scoresResult.data ?? []) as ScoreRow[];
  }

  const teams: Team[] = teamRows
    .map(mapTeam)
    .sort((a, b) => a.id.localeCompare(b.id));
  const players: Player[] = playerRows.map((row) =>
    mapPlayer(row, teamCodeById)
  );

  // Attach each account-linked player's chosen bird (from their profile) so it
  // can be shown on leaderboards, matches, pairings, etc. Typed players keep
  // their emoji. Best-effort: failures just leave avatarId undefined.
  const accountIds = Array.from(
    new Set(players.map((p) => p.accountId).filter(Boolean) as string[])
  );
  if (accountIds.length > 0) {
    const av = await supabase
      .from("public_profiles")
      .select("id,avatar_id")
      .in("id", accountIds);
    if (!av.error && av.data) {
      const byAccount = new Map<string, string>();
      for (const row of av.data as { id: string; avatar_id: string | null }[]) {
        if (row.avatar_id) byAccount.set(row.id, row.avatar_id);
      }
      for (const p of players) {
        if (p.accountId && byAccount.has(p.accountId)) {
          p.avatarId = byAccount.get(p.accountId);
        }
      }
    }

    // Equipped cosmetics (border + nameplate) for the same accounts.
    const cos = await supabase
      .from("public_cosmetics")
      .select("id,frame_id,nameplate_id")
      .in("id", accountIds);
    if (!cos.error && cos.data) {
      const byCos = new Map<
        string,
        { frame_id: string | null; nameplate_id: string | null }
      >();
      for (const row of cos.data as {
        id: string;
        frame_id: string | null;
        nameplate_id: string | null;
      }[]) {
        byCos.set(row.id, {
          frame_id: row.frame_id,
          nameplate_id: row.nameplate_id,
        });
      }
      for (const p of players) {
        if (p.accountId && byCos.has(p.accountId)) {
          const c = byCos.get(p.accountId)!;
          p.frameId = c.frame_id;
          p.nameplateId = c.nameplate_id;
        }
      }
    }
  }
  const courses = courseRows.map(mapCourse);
  const holeByHole = (tripRow as unknown as { scoring_mode?: string }).scoring_mode === "hole_by_hole";
  const rounds: Round[] = roundRows.map((r) => ({ ...mapRound(r), holeByHole }));

  // Each tee time's game, and the recorded results (Bundle J). Both are
  // optional: before bundleJ.sql or on an empty trip they're just absent.
  let segRows: { round_id: string; tee_time_id: string | null; format: string; allowance_pct?: number | null; style?: string | null }[] = [];
  let roundResults: RoundResultRow[] = [];
  if (roundIds.length > 0) {
    const [segRes, rrRes] = await Promise.all([
      supabase.from("round_segments").select("*").in("round_id", roundIds),
      supabase.from("round_results").select("*").in("round_id", roundIds),
    ]);
    if (!segRes.error) segRows = (segRes.data ?? []) as typeof segRows;
    if (!rrRes.error) {
      roundResults = ((rrRes.data ?? []) as Record<string, unknown>[]).map((x) => ({
        roundId: x.round_id as string,
        playerId: x.player_id as string,
        gross: (x.gross as number) ?? null,
        net: (x.net as number) ?? null,
        netToPar: (x.net_to_par as number) ?? null,
        courseHandicap: (x.course_handicap as number) ?? null,
        playingHandicap: (x.playing_handicap as number) ?? null,
        share: Number(x.share ?? 0),
        place: (x.place as number) ?? null,
        stableford: x.stableford == null ? null : Number(x.stableford),
        skins: Number(x.skins ?? 0),
      }));
    }
  }

  // Points in play per round, from what's actually set up: each match's
  // points, plus the individual net points (top half of those playing). The
  // per-round "points_available" number is only a fallback - rounds made in
  // Manage leave it at 0, which made "points remaining" wrong or negative.
  const netOverride = (scoringResult.data as { net_score_points_override?: number | null } | null)?.net_score_points_override ?? null;
  for (const r of rounds) {
    const row = roundRows.find((x) => x.id === r.id);
    const groups = (row?.tee_times ?? []).map((tt) => {
      const seg = segRows.find((sg) => sg.round_id === r.id && sg.tee_time_id === tt.id);
      return {
        teeTimeId: tt.id,
        playerIds: (tt.tee_time_players ?? []).map((x) => x.player_id),
        format: ((seg?.format ?? r.format) || "best_ball") as GameShape,
        style: "match" as const,
        allowancePct: 100,
        minUses: 0,
        partnerPick: "team" as const,
      };
    });
    const ms = (row?.matches ?? []).map((m) => ({
      id: m.id,
      points: Number(m.points ?? 0),
      aPlayers: (m.match_players ?? []).filter((x) => x.side === "A").map((x) => x.player_id),
      bPlayers: (m.match_players ?? []).filter((x) => x.side === "B").map((x) => x.player_id),
    }));
    const raw = row as unknown as { side_games?: unknown; holes_count?: number | null; game?: unknown } | undefined;
    const worked = roundPointsAvailable({
      matches: ms,
      groups,
      format: r.format,
      netPointOverride: netOverride,
      netPlaceValue: netPlaceValueOf(parseGame(raw?.game)),
      sideGames: parseSideGames(raw?.side_games),
      holesCount: raw?.holes_count === 9 ? 9 : 18,
    });
    // A round that's set up (has groups) uses the worked number even when it's 0 -
    // a casual round is worth nothing, and the stored fallback made a 22-point
    // trip read as 23 ("12+ wins").
    if (worked > 0 || groups.some((g) => g.playerIds.length > 0)) r.pointsAvailable = worked;
    // A finished round was worth what it actually paid out: presses add to
    // the plan, a skin nobody won takes away. Planning on the setup number
    // left LAB02 saying "22.5+ wins" when only 32 points had ever been played.
    if (r.recorded) r.pointsAvailable = Math.round((r.recorded.a + r.recorded.b) * 1e6) / 1e6;
  }

  // Each player's handicap per round, with the engine's maths: their own
  // tees, their tee time's allowance, locked handicaps once a round starts.
  // Optional tables (tees, locks) are simply skipped if missing.
  if (roundIds.length > 0) {
    const courseIds = [...new Set(courses.map((c) => c.id))];
    const [teeRes, ptRes, lockRes] = await Promise.all([
      courseIds.length ? supabase.from("course_tees").select("*").in("course_id", courseIds) : Promise.resolve({ data: [], error: null }),
      supabase.from("round_player_tees").select("round_id,player_id,tee_id").in("round_id", roundIds),
      supabase.from("round_handicaps").select("round_id,player_id,handicap_index").in("round_id", roundIds),
    ]);
    const teeById = new Map(
      (((teeRes.error ? [] : teeRes.data) ?? []) as { id: string; rating: number | null; slope: number | null; stroke_index?: number[] | null }[]).map((t) => [
        t.id,
        { rating: t.rating, slope: t.slope } as EngineTee,
      ])
    );
    // The round's own tees, for the round cards (they showed the course's
    // first tee - Black 74.6/141 on a round played off the Blue).
    const teeInfo = new Map(
      (((teeRes.error ? [] : teeRes.data) ?? []) as { id: string; name: string | null; rating: number | null; slope: number | null; yardage?: number | null }[]).map((t) => [
        t.id,
        { name: t.name ?? "Tees", rating: t.rating, slope: t.slope, yardage: t.yardage ?? null },
      ])
    );
    for (const r of rounds) {
      const row = roundRows.find((x) => x.id === r.id) as unknown as { tee_id?: string | null } | undefined;
      r.tee = row?.tee_id ? teeInfo.get(row.tee_id) ?? null : null;
    }
    const playerTee = new Map<string, string>();
    for (const r of ((ptRes.error ? [] : ptRes.data) ?? []) as { round_id: string; player_id: string; tee_id: string }[]) playerTee.set(`${r.round_id}|${r.player_id}`, r.tee_id);
    const locked = new Map<string, number>();
    for (const r of ((lockRes.error ? [] : lockRes.data) ?? []) as { round_id: string; player_id: string; handicap_index: number }[]) locked.set(`${r.round_id}|${r.player_id}`, Number(r.handicap_index));
    const scoringRow = (scoringResult.data ?? null) as { best_ball_handicap_allowance?: number | null; singles_handicap_allowance?: number | null; net_score_handicap_allowance?: number | null } | null;
    for (const r of rounds) {
      // Rounds closed before this maths existed (the 2026 trip) keep the
      // numbers they were played and scored on.
      if (r.finishedAt && r.finishedAt < LEGACY_HANDICAP_CUTOFF && !r.recorded) continue;
      const row = roundRows.find((x) => x.id === r.id) as unknown as { tee_id?: string | null; holes_count?: number | null; tee_times?: { id: string; tee_time_players?: { player_id: string }[] }[] } | undefined;
      const course = courses.find((c) => c.id === r.courseId);
      if (!course) continue;
      const roundTee: EngineTee = (row?.tee_id ? teeById.get(row.tee_id) : undefined) ?? { rating: course.rating, slope: course.slope };
      const holesCount = row?.holes_count === 9 ? 9 : 18;
      const handicaps: NonNullable<Round["handicaps"]> = {};
      const gameOf: NonNullable<Round["gameOf"]> = {};
      const ttOf = new Map<string, string>();
      for (const tt of row?.tee_times ?? []) for (const tp of tt.tee_time_players ?? []) ttOf.set(tp.player_id, tt.id);
      for (const p of players) {
        const tt = ttOf.get(p.id);
        const seg = segRows.find((sg) => sg.round_id === r.id && sg.tee_time_id === tt);
        const format = seg?.format ?? r.format;
        // Basic tournaments before Bundle J kept their allowances on Scoring; use those when a tee time has none.
        const legacy =
          format === "best_ball" ? scoringRow?.best_ball_handicap_allowance : format === "match_play" ? scoringRow?.singles_handicap_allowance : format === "net_score" ? scoringRow?.net_score_handicap_allowance : null;
        const pct = seg?.allowance_pct != null ? Number(seg.allowance_pct) : legacy != null ? Number(legacy) : defaultPctFor(format, seg?.style as "match" | "stroke" | "nassau" | null);
        const tee = teeById.get(playerTee.get(`${r.id}|${p.id}`) ?? "") ?? roundTee;
        const index = locked.get(`${r.id}|${p.id}`) ?? p.handicapIndex;
        handicaps[p.id] = roundHandicapFor(index, tee, course.par || 72, pct, holesCount);
        gameOf[p.id] = { format, pct };
      }
      r.handicaps = handicaps;
      r.gameOf = gameOf;
      r.holesCount = holesCount;
    }
  }

  const matches: Match[] = roundRows.flatMap((roundRow) =>
    (roundRow.matches ?? [])
      .slice()
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((m) => mapMatch(m, roundRow.id, playerSortOrder))
  );

  const scores = scoreRows.map(mapScore);

  // Combined scores for grouped formats (scramble / best ball 2v2 & 4v4).
  let groupScores: ReturnType<typeof mapGroupScore>[] = [];
  if (roundIds.length > 0) {
    const gsResult = await supabase
      .from("group_scores")
      .select("*")
      .in("round_id", roundIds);
    if (!gsResult.error) {
      groupScores = ((gsResult.data ?? []) as GroupScoreRow[]).map(mapGroupScore);
    }
  }
  const scoringSettings = mapScoringSettings(
    (scoringResult.data as ScoringSettingsRow | null) ?? null
  );

  const currentRoundId =
    tripRow.current_round_id ?? rounds[0]?.id ?? "";

  const teamDbIds = teamRows.map((t) => ({
    id: t.code as TeamId,
    dbId: t.id,
  }));

  // Total points is derived from the rounds (sum of each round's points), so
  // adding/removing rounds or changing a round's points updates it automatically.
  const derivedTotalPoints = rounds.reduce(
    (sum, round) => sum + (round.pointsAvailable || 0),
    0
  );

  const trip = mapTrip(tripRow);
  trip.totalPoints = derivedTotalPoints;
  // Win / retain: an organizer's number wins; otherwise just over half / half.
  // Thirds (Nassau legs and presses) make the total a fraction, so "half +
  // 0.5" read "24.3333335+ wins" - and 24 already won. With a whole or half
  // total, half + 0.5 is still right; otherwise the next sixth above half.
  const half = Math.round((derivedTotalPoints / 2) * 1e6) / 1e6;
  const halves = Math.abs(derivedTotalPoints * 2 - Math.round(derivedTotalPoints * 2)) < 1e-6;
  // An organizer who sets just one number gets the other to match: "77 to
  // win" with the automatic "level on 77" read as a contradiction.
  const setWin = trip.winningNumber > 0;
  const setRetain = trip.retainNumber > 0;
  if (!setWin) {
    trip.winningNumber = setRetain
      ? trip.retainNumber + 0.5
      : halves ? half + 0.5 : Math.round(((Math.floor(half * 6 + 1e-6) + 1) / 6) * 100) / 100;
  }
  if (!setRetain) trip.retainNumber = setWin ? trip.winningNumber - 0.5 : Math.round(half * 100) / 100;

  const ac = (awardConfigResult.data ?? null) as
    | { voting_enabled?: boolean }
    | null;
  const votingEnabled = ac ? Boolean(ac.voting_enabled) : true;
  const votes = ((votesResult.data ?? []) as Record<string, string>[]).map(
    (v) => ({
      roundId: v.round_id,
      awardKey: v.award_key,
      voterAccount: v.voter_account,
      nomineePlayer: v.nominee_player,
    })
  );

  const seenRounds = ((seenResult.data ?? []) as { round_id: string }[]).map(
    (r) => r.round_id
  );

  return {
    state: {
      trip,
      teams,
      players,
      courses,
      rounds,
      matches,
      scores,
      groupScores,
      scoringSettings,
      currentRoundId,
      votingEnabled,
      votes,
      seenRounds,
      roundResults,
    },
    teamDbIds,
  };
}

// ---- WRITES ----------------------------------------------------------------

export async function castVoteRow(
  supabase: SupabaseClient,
  input: {
    tripId: string;
    roundId: string;
    awardKey: string;
    voterAccount: string;
    nomineePlayer: string;
  }
) {
  const { error } = await supabase.from("round_votes").upsert(
    {
      trip_id: input.tripId,
      round_id: input.roundId,
      award_key: input.awardKey,
      voter_account: input.voterAccount,
      nominee_player: input.nomineePlayer,
    },
    { onConflict: "round_id,award_key,voter_account" }
  );
  throwIf(error, "cast vote");
}

export async function persistVotingEnabled(
  supabase: SupabaseClient,
  tripId: string,
  enabled: boolean
) {
  const { error } = await supabase
    .from("trip_award_config")
    .upsert(
      { trip_id: tripId, voting_enabled: enabled, updated_at: new Date().toISOString() },
      { onConflict: "trip_id" }
    );
  throwIf(error, "update voting config");
}

// Stamp the round's first score time once (drives the 7h voting auto-close).
export async function stampFirstScoreAt(
  supabase: SupabaseClient,
  roundId: string,
  whenISO: string
) {
  const { error } = await supabase
    .from("rounds")
    .update({ first_score_at: whenISO })
    .eq("id", roundId)
    .is("first_score_at", null);
  throwIf(error, "stamp first score");
}

export async function markRoundSeenRow(
  supabase: SupabaseClient,
  accountId: string,
  roundId: string
) {
  const { error } = await supabase
    .from("round_vote_seen")
    .upsert(
      { account_id: accountId, round_id: roundId },
      { onConflict: "account_id,round_id" }
    );
  throwIf(error, "mark round seen");
}


export async function persistTripUpdates(
  supabase: SupabaseClient,
  tripId: string,
  updates: Partial<Trip>
) {
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.location !== undefined) row.location = updates.location;
  if (updates.dates !== undefined) row.dates = updates.dates;
  if (updates.joinCode !== undefined) row.join_code = updates.joinCode;
  if (updates.lodgingName !== undefined) row.lodging_name = updates.lodgingName;
  if (updates.lodgingAddress !== undefined)
    row.lodging_address = updates.lodgingAddress;
  if (updates.totalPoints !== undefined) row.total_points = updates.totalPoints;
  if (updates.winningNumber !== undefined)
    row.winning_number = updates.winningNumber;
  if (updates.retainNumber !== undefined)
    row.retain_number = updates.retainNumber;
  if (updates.defendingTeam !== undefined)
    row.defending_team = updates.defendingTeam;
  if (updates.playoffWinner !== undefined)
    row.playoff_winner = updates.playoffWinner;
  if (updates.isPro !== undefined) {
    row.is_pro = updates.isPro;
    if (updates.isPro) row.pro_since = new Date().toISOString();
  }
  if (updates.wrappedAt !== undefined) row.wrapped_at = updates.wrappedAt;

  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("trips").update(row).eq("id", tripId);
  throwIf(error, "update trip");
}

export async function persistTeam(
  supabase: SupabaseClient,
  tripId: string,
  teamId: TeamId,
  updates: Partial<Team>
) {
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.color !== undefined) row.color = updates.color;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase
    .from("teams")
    .update(row)
    .eq("trip_id", tripId)
    .eq("code", teamId);
  throwIf(error, "update team");
}

export async function persistPlayer(
  supabase: SupabaseClient,
  playerId: string,
  updates: Partial<Player>,
  teams: { id: TeamId; dbId: string }[]
) {
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.display_name = updates.name;
  if (updates.handicapIndex !== undefined)
    row.handicap_index = updates.handicapIndex;
  if (updates.avatarEmoji !== undefined) row.avatar_emoji = updates.avatarEmoji;
  if (updates.team !== undefined) {
    const team = teams.find((t) => t.id === updates.team);
    if (team) row.team_id = team.dbId;
  }
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("players").update(row).eq("id", playerId);
  throwIf(error, "update player");
}

export async function persistRoundUpdates(
  supabase: SupabaseClient,
  roundId: string,
  updates: Partial<Round>
) {
  const row: Record<string, unknown> = {};
  if (updates.title !== undefined) row.title = updates.title;
  if (updates.dateLabel !== undefined) row.date_label = updates.dateLabel;
  if (updates.arrivalTime !== undefined) row.arrival_time = updates.arrivalTime;
  if (updates.format !== undefined) row.format = updates.format;
  if (updates.groupSize !== undefined) row.group_size = updates.groupSize;
  if (updates.pointsAvailable !== undefined)
    row.points_available = updates.pointsAvailable;
  if (updates.courseId !== undefined) row.course_id = updates.courseId;
  if (updates.roundDate !== undefined) row.round_date = updates.roundDate;
  if (updates.startedAt !== undefined) row.started_at = updates.startedAt;
  if (updates.finishedAt !== undefined) row.finished_at = updates.finishedAt;
  if (updates.firstScoreAt !== undefined)
    row.first_score_at = updates.firstScoreAt;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("rounds").update(row).eq("id", roundId);
  throwIf(error, "update round");
}

export async function persistCurrentRound(
  supabase: SupabaseClient,
  tripId: string,
  roundId: string
) {
  const { error } = await supabase
    .from("trips")
    .update({ current_round_id: roundId })
    .eq("id", tripId);
  throwIf(error, "update current round");
}

export async function persistTeeTime(
  supabase: SupabaseClient,
  teeTimeId: string,
  time: string
) {
  const { error } = await supabase
    .from("tee_times")
    .update({ tee_time: time })
    .eq("id", teeTimeId);
  throwIf(error, "update tee time");
}

export async function persistMatchUpdates(
  supabase: SupabaseClient,
  matchId: string,
  updates: Partial<Match>
) {
  const row: Record<string, unknown> = {};
  if (updates.label !== undefined) row.label = updates.label;
  if (updates.points !== undefined) row.points = updates.points;
  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("matches").update(row).eq("id", matchId);
  throwIf(error, "update match");
}

export async function persistManualResult(
  supabase: SupabaseClient,
  matchId: string,
  result: Winner
) {
  // An organizer's call: marked 'manual' so closing the round never overrides
  // it. Clearing it hands the match back to the scores.
  let { error } = await supabase
    .from("matches")
    .update({ manual_result: result, result_source: result ? "manual" : null, result_label: null })
    .eq("id", matchId);
  if (error && /result_source|result_label/.test(error.message)) {
    ({ error } = await supabase.from("matches").update({ manual_result: result }).eq("id", matchId));
  }
  throwIf(error, "update manual result");
}

export async function persistMatchPlayers(
  supabase: SupabaseClient,
  matchId: string,
  aPlayers: string[],
  bPlayers: string[]
) {
  const del = await supabase
    .from("match_players")
    .delete()
    .eq("match_id", matchId);
  throwIf(del.error, "clear match players");

  const rows = [
    ...aPlayers.filter(Boolean).map((player_id) => ({
      match_id: matchId,
      player_id,
      side: "A",
    })),
    ...bPlayers.filter(Boolean).map((player_id) => ({
      match_id: matchId,
      player_id,
      side: "B",
    })),
  ];
  if (rows.length === 0) return;
  const ins = await supabase.from("match_players").insert(rows);
  throwIf(ins.error, "insert match players");
}

export async function persistScoringSettings(
  supabase: SupabaseClient,
  tripId: string,
  updates: Partial<ScoringSettings>
) {
  const row: Record<string, unknown> = { trip_id: tripId };
  if (updates.bestBallHandicapAllowance !== undefined)
    row.best_ball_handicap_allowance = updates.bestBallHandicapAllowance;
  if (updates.singlesHandicapAllowance !== undefined)
    row.singles_handicap_allowance = updates.singlesHandicapAllowance;
  if (updates.netScoreHandicapAllowance !== undefined)
    row.net_score_handicap_allowance = updates.netScoreHandicapAllowance;
  if (updates.netScorePointsOverride !== undefined)
    row.net_score_points_override = updates.netScorePointsOverride;

  const { error } = await supabase
    .from("scoring_settings")
    .upsert(row, { onConflict: "trip_id" });
  throwIf(error, "update scoring settings");
}

export async function upsertScoreRow(
  supabase: SupabaseClient,
  score: ScoreEntry
) {
  const row = {
    round_id: score.roundId,
    player_id: score.playerId,
    front_nine_score:
      typeof score.frontNineScore === "number" ? score.frontNineScore : null,
    gross_score:
      typeof score.grossScore === "number" ? score.grossScore : null,
    entered_by: score.enteredBy ?? null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("score_entries")
    .upsert(row, { onConflict: "round_id,player_id" });
  throwIf(error, "save score");
}

// Rebuild all matches for a round after a format change. Deletes the round's
// matches (cascades to match_players) and recreates them from `matches`.
export async function persistRoundMatchesRebuild(
  supabase: SupabaseClient,
  roundId: string,
  matches: Match[]
) {
  const del = await supabase.from("matches").delete().eq("round_id", roundId);
  throwIf(del.error, "clear round matches");

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const insertResult = await supabase
      .from("matches")
      .insert({
        round_id: roundId,
        label: match.label,
        points: match.points,
        manual_result: match.manualResult ?? null,
        sort_order: i + 1,
      })
      .select("id")
      .single();
    throwIf(insertResult.error, "insert rebuilt match");

    const newMatchId = (insertResult.data as { id: string }).id;
    await persistMatchPlayers(
      supabase,
      newMatchId,
      match.aPlayers,
      match.bPlayers
    );
  }
}

// ---- ADD / DELETE ----------------------------------------------------------

export async function insertPlayer(
  supabase: SupabaseClient,
  tripId: string,
  player: {
    name: string;
    handicapIndex: number;
    team: TeamId;
    avatarEmoji?: string;
  },
  teams: { id: TeamId; dbId: string }[],
  sortOrder: number
) {
  const team = teams.find((t) => t.id === player.team);
  const { error } = await supabase.from("players").insert({
    trip_id: tripId,
    team_id: team?.dbId ?? null,
    display_name: player.name,
    handicap_index: player.handicapIndex,
    avatar_emoji: player.avatarEmoji ?? "⛳",
    sort_order: sortOrder,
  });
  throwIf(error, "add player");
}

export async function insertRound(
  supabase: SupabaseClient,
  tripId: string,
  round: {
    roundNumber: number;
    title: string;
    dateLabel: string;
    /** The real date (yyyy-mm-dd) - what the round engine runs on. */
    roundDate?: string | null;
    courseId: string;
    format: Round["format"];
    groupSize?: number | null;
    pointsAvailable: number;
    arrivalTime: string;
  }
): Promise<string> {
  const result = await supabase
    .from("rounds")
    .insert({
      trip_id: tripId,
      course_id: round.courseId || null,
      round_number: round.roundNumber,
      title: round.title,
      date_label: round.dateLabel,
      round_date: round.roundDate ?? null,
      format: round.format,
      group_size: round.groupSize ?? null,
      points_available: round.pointsAvailable,
      arrival_time: round.arrivalTime,
      sort_order: round.roundNumber,
    })
    .select("id")
    .single();
  throwIf(result.error, "add round");
  return (result.data as { id: string }).id;
}

export async function deleteRoundRow(
  supabase: SupabaseClient,
  roundId: string
) {
  // Cascades to tee_times, matches, match_players, and score_entries.
  const { error } = await supabase.from("rounds").delete().eq("id", roundId);
  throwIf(error, "delete round");
}

export async function insertCourse(
  supabase: SupabaseClient,
  tripId: string,
  course: {
    name: string;
    par: number;
    rating: number;
    slope: number;
    teeName?: string;
    yardage?: number | null;
    location?: string;
    address?: string;
    imageUrl?: string;
    notes?: string;
  }
): Promise<string> {
  const result = await supabase
    .from("courses")
    .insert({
      trip_id: tripId,
      name: course.name,
      par: course.par,
      course_rating: course.rating,
      slope: course.slope,
      tee_name: course.teeName ?? "Blue",
      yardage: course.yardage ?? null,
      location: course.location ?? "",
      address: course.address ?? "",
      image_url: course.imageUrl ?? "",
      notes: course.notes ?? "",
    })
    .select("id")
    .single();
  throwIf(result.error, "add course");
  return (result.data as { id: string }).id;
}

export async function deletePlayerRow(
  supabase: SupabaseClient,
  playerId: string
) {
  // Cascades to tee_time_players, match_players, and score_entries.
  const { error } = await supabase.from("players").delete().eq("id", playerId);
  throwIf(error, "delete player");
}

export async function insertTeeTime(
  supabase: SupabaseClient,
  roundId: string,
  time: string,
  sortOrder: number
): Promise<string> {
  const result = await supabase
    .from("tee_times")
    .insert({ round_id: roundId, tee_time: time, sort_order: sortOrder })
    .select("id")
    .single();
  throwIf(result.error, "add tee time");
  return (result.data as { id: string }).id;
}

export async function deleteTeeTimeRow(
  supabase: SupabaseClient,
  teeTimeId: string
) {
  const { error } = await supabase
    .from("tee_times")
    .delete()
    .eq("id", teeTimeId);
  throwIf(error, "delete tee time");
}

export async function setTeeTimePlayersRows(
  supabase: SupabaseClient,
  teeTimeId: string,
  playerIds: string[]
) {
  const del = await supabase
    .from("tee_time_players")
    .delete()
    .eq("tee_time_id", teeTimeId);
  throwIf(del.error, "clear tee time players");

  if (playerIds.length === 0) return;
  const rows = playerIds.map((player_id) => ({
    tee_time_id: teeTimeId,
    player_id,
  }));
  const ins = await supabase.from("tee_time_players").insert(rows);
  throwIf(ins.error, "set tee time players");
}
export async function upsertGroupScoreRow(
  supabase: SupabaseClient,
  input: {
    matchId: string;
    side: "A" | "B";
    roundId: string;
    frontNineScore?: number;
    grossScore?: number;
  }
) {
  const { error } = await supabase.from("group_scores").upsert(
    {
      match_id: input.matchId,
      side: input.side,
      round_id: input.roundId,
      front_nine_score: input.frontNineScore ?? null,
      gross_score: input.grossScore ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "match_id,side" }
  );
  throwIf(error, "save group score");
}
