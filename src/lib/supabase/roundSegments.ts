// Round setup for the Manage hub: 9 vs 18 holes, and a format/points/handicap
// allowance per TEE TIME (a "segment"). This is what lets one round hold two
// formats - e.g. two tee times playing 2v2 best ball and one playing 1v1.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SideGame } from "@/features/trip/scoring/engine";

export type SegmentFormat = "best_ball" | "match_play" | "net_score" | "scramble" | "casual" | "alternate_shot" | "stableford" | "shamble";

export const FORMAT_LABELS: Record<SegmentFormat, string> = {
  best_ball: "2v2 Best Ball",
  match_play: "1v1 Match Play",
  net_score: "Individual Net",
  scramble: "Scramble",
  casual: "Casual",
  alternate_shot: "Alternate Shot",
  stableford: "Stableford",
  shamble: "Shamble",
};

const SEGMENT_FORMATS: SegmentFormat[] = ["best_ball", "match_play", "net_score", "scramble", "casual", "alternate_shot", "stableford", "shamble"];

/** Read a stored round game template. */
export function parseGame(raw: unknown): Segment | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  if (!SEGMENT_FORMATS.includes(g.format as SegmentFormat)) return null;
  return {
    teeTimeId: null,
    format: g.format as SegmentFormat,
    points: Number(g.points ?? 1),
    allowancePct: Number(g.allowancePct ?? 100),
    style: g.style === "match" || g.style === "stroke" || g.style === "nassau" ? (g.style as Segment["style"]) : null,
    minUses: Number(g.minUses ?? 0),
    partnerPick: g.partnerPick === "auto" ? "auto" : "team",
    teamSplit: Array.isArray(g.teamSplit) ? (g.teamSplit as number[]) : null,
    presses: g.presses === true,
    placeValue: Number(g.placeValue ?? 0) > 0 ? Number(g.placeValue) : undefined,
  };
}

/** Individual net: what each scoring place is worth, from the round's game. Null = 1 each. */
export function netPlaceValueOf(game: Segment | null | undefined): number | null {
  if (!game || game.format !== "net_score") return null;
  const v = Number(game.placeValue ?? 0);
  return v > 0 ? v : null;
}

/** Read a stored side-games list, dropping anything malformed. */
export function parseSideGames(raw: unknown): SideGame[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .filter((x) => x.kind === "net" || x.kind === "stableford" || x.kind === "skins")
    .map((x) => ({
      kind: x.kind as SideGame["kind"],
      allowancePct: Number(x.allowancePct ?? (x.kind === "skins" ? 100 : 95)),
      points:
        x.points === "top_half" || x.points === "per_skin" || x.points === "none"
          ? (x.points as SideGame["points"])
          : typeof x.points === "number"
          ? x.points
          : x.kind === "skins"
          ? "none"
          : "top_half",
      scope: x.scope === "group" ? "group" : "round",
      carryOver: x.carryOver !== false,
    }));
}

export type TeeTimeLite = {
  id: string;
  time: string;
  playerCount: number;
  playerIds: string[];
};

export type Segment = {
  id?: string;
  teeTimeId: string | null;
  format: SegmentFormat;
  points: number;
  allowancePct: number;
  /** "match", "stroke" or "nassau". Null = the game's default (scramble: stroke). */
  style?: "match" | "stroke" | "nassau" | null;
  /** Best ball partner rule / scramble drive rule. 0 = off. */
  minUses?: number;
  /** Partner rule: the team picks each hole, or the app takes the better net. */
  partnerPick?: "team" | "auto";
  /** Custom scramble team-handicap split (fractions, low to high). */
  teamSplit?: number[] | null;
  /** Nassau: automatic 2-down presses. */
  presses?: boolean;
  /** Individual net: points each scoring place is worth (default 1). */
  placeValue?: number;
};

export type RoundSetup = {
  id: string;
  roundNumber: number;
  title: string;
  courseId: string | null;
  teeId: string | null;
  dateLabel: string;
  /** The real calendar date (yyyy-mm-dd) the engine runs the round on. */
  roundDate: string | null;
  arrivalTime: string;
  format: string;
  groupSize: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  holesCount: number;         // 9 or 18
  nine: "front" | "back" | null;
  teeTimes: TeeTimeLite[];
  segments: Segment[];
  /** Bonus games alongside the main one (net, Stableford, skins). */
  sideGames: SideGame[];
  /** The round's game, used for every tee time unless one is set differently. */
  game: Segment | null;
  /** The max-score cap this round was played under (locked when it starts). Null = the trip's setting. */
  maxScore?: "double_par" | "net_double_bogey" | "none" | null;
  /** Players with no match this round - they play the net board only. */
  netOnly: string[];
};

/** Minutes since midnight, for sorting tee times. Unparseable goes last. */
function clockValue(text: string): number {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*$/i.exec(text ?? "");
  if (!m) return 99999;
  let h = Number(m[1]);
  const mins = Number(m[2] ?? 0);
  const ampm = (m[3] ?? "").toLowerCase();
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  return h * 60 + mins;
}

export async function loadRoundSetups(
  supabase: SupabaseClient,
  tripId: string
): Promise<RoundSetup[]> {
  const cols =
    "id,round_number,title,holes_count,nine,course_id,tee_id,started_at,finished_at,format,group_size,date_label,round_date,arrival_time,tee_times(id,tee_time,tee_time_players(player_id))";
  // side_games arrives with bundleK.sql; until it runs, read without it.
  let roundsRes = await supabase.from("rounds").select(`${cols},side_games,game,net_only`).eq("trip_id", tripId).order("round_number");
  if (roundsRes.error) roundsRes = (await supabase.from("rounds").select(cols).eq("trip_id", tripId).order("round_number")) as typeof roundsRes;
  const rounds = roundsRes.data;
  const list = (rounds ?? []) as Record<string, unknown>[];
  if (list.length === 0) return [];

  const ids = list.map((r) => r.id as string);
  // Each round's own cap arrives with bundleU.sql; until then, none (the trip's).
  const capRes = await supabase.from("rounds").select("id,max_score").in("id", ids);
  const capOf = new Map<string, string | null>(
    capRes.error ? [] : ((capRes.data ?? []) as { id: string; max_score: string | null }[]).map((x) => [x.id, x.max_score])
  );
  // The Bundle J columns arrive with bundleJ.sql; until it runs, read the old set.
  let segRes = await supabase
    .from("round_segments")
    .select("id,round_id,tee_time_id,format,points,allowance_pct,style,min_uses,partner_pick,team_split,presses")
    .in("round_id", ids)
    .order("sort_order");
  if (segRes.error) {
    // presses arrives with bundleL.sql.
    segRes = (await supabase
      .from("round_segments")
      .select("id,round_id,tee_time_id,format,points,allowance_pct,style,min_uses,partner_pick,team_split")
      .in("round_id", ids)
      .order("sort_order")) as typeof segRes;
  }
  if (segRes.error) {
    segRes = (await supabase
      .from("round_segments")
      .select("id,round_id,tee_time_id,format,points,allowance_pct")
      .in("round_id", ids)
      .order("sort_order")) as typeof segRes;
  }
  const segs = segRes.data;
  const byRound = new Map<string, Segment[]>();
  ((segs ?? []) as Record<string, unknown>[]).forEach((s) => {
    const arr = byRound.get(s.round_id as string) ?? [];
    arr.push({
      id: s.id as string,
      teeTimeId: (s.tee_time_id as string) ?? null,
      format: (s.format as SegmentFormat) ?? "best_ball",
      points: Number(s.points ?? 0),
      allowancePct: Number(s.allowance_pct ?? 100),
      style: s.style === "match" || s.style === "stroke" || s.style === "nassau" ? (s.style as "match" | "stroke" | "nassau") : null,
      minUses: Number(s.min_uses ?? 0),
      partnerPick: s.partner_pick === "auto" ? "auto" : "team",
      teamSplit: Array.isArray(s.team_split) ? (s.team_split as number[]) : null,
      presses: s.presses === true,
    });
    byRound.set(s.round_id as string, arr);
  });

  return list.map((r) => {
    const tts = ((r.tee_times ?? []) as Record<string, unknown>[])
      .map((t) => ({
        id: t.id as string,
        time: (t.tee_time as string) ?? "",
        playerCount: ((t.tee_time_players ?? []) as unknown[]).length,
        playerIds: ((t.tee_time_players ?? []) as { player_id: string }[]).map((x) => x.player_id),
      }))
      // Sort by actual clock time. localeCompare put "10:00 AM" before
      // "8:00 AM", so a late-morning tee time jumped to the top of the list.
      .sort((a, b) => clockValue(a.time) - clockValue(b.time));
    return {
      id: r.id as string,
      roundNumber: r.round_number as number,
      title: (r.title as string) ?? `Round ${r.round_number}`,
      courseId: (r.course_id as string) ?? null,
      teeId: (r.tee_id as string) ?? null,
      dateLabel: (r.date_label as string) ?? "",
      roundDate: r.round_date ? String(r.round_date).slice(0, 10) : null,
      arrivalTime: (r.arrival_time as string) ?? "",
      format: (r.format as string) ?? "best_ball",
      groupSize: (r.group_size as number) ?? null,
      startedAt: (r.started_at as string) ?? null,
      finishedAt: (r.finished_at as string) ?? null,
      holesCount: (r.holes_count as number) ?? 18,
      nine: ((r.nine as string) ?? null) as "front" | "back" | null,
      teeTimes: tts,
      segments: byRound.get(r.id as string) ?? [],
      sideGames: parseSideGames(r.side_games),
      game: parseGame(r.game),
      netOnly: Array.isArray(r.net_only) ? (r.net_only as string[]) : [],
      maxScore: (() => {
        const m = capOf.get(r.id as string);
        return m === "double_par" || m === "net_double_bogey" || m === "none" ? m : null;
      })(),
    };
  });
}

export async function saveRoundHoles(
  supabase: SupabaseClient,
  roundId: string,
  holesCount: number,
  nine: "front" | "back" | null
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase
    .from("rounds")
    .update({ holes_count: holesCount, nine: holesCount === 9 ? nine ?? "front" : null })
    .eq("id", roundId)
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0)
    return { ok: false, error: "That didn't save - you may not have permission on this tournament." };
  return { ok: true };
}

/** Replaces this round's segments (one per tee time). */
export async function saveSegments(
  supabase: SupabaseClient,
  roundId: string,
  segments: Segment[]
): Promise<{ ok: boolean; error?: string }> {
  const del = await supabase.from("round_segments").delete().eq("round_id", roundId);
  if (del.error) return { ok: false, error: del.error.message };
  if (segments.length === 0) return { ok: true };
  const rows = segments.map((s, i) => ({
    round_id: roundId,
    tee_time_id: s.teeTimeId,
    format: s.format,
    points: s.points,
    allowance_pct: s.allowancePct,
    sort_order: i + 1,
    style: s.style ?? null,
    min_uses: s.minUses ?? 0,
    partner_pick: s.partnerPick ?? "team",
    team_split: s.teamSplit ?? null,
    presses: s.presses ?? false,
  }));
  let { error } = await supabase.from("round_segments").insert(rows);
  if (error && /presses/.test(error.message)) {
    // bundleL.sql not run yet.
    ({ error } = await supabase.from("round_segments").insert(rows.map(({ presses: _p, ...rest }) => rest)));
  }
  if (error && /style|min_uses|partner_pick|team_split/.test(error.message)) {
    // bundleJ.sql not run yet: save what the old columns hold.
    ({ error } = await supabase.from("round_segments").insert(
      rows.map(({ style: _s, min_uses: _m, partner_pick: _p, team_split: _t, ...rest }) => rest)
    ));
  }
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function saveRoundTee(
  supabase: SupabaseClient,
  roundId: string,
  teeId: string | null
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from("rounds").update({ tee_id: teeId }).eq("id", roundId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Save a round's bonus games. */
export async function saveSideGames(
  supabase: SupabaseClient,
  roundId: string,
  games: SideGame[]
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await supabase.from("rounds").update({ side_games: games }).eq("id", roundId).select("id");
  if (error) {
    if (/side_games/.test(error.message)) return { ok: false, error: "Bonus games need bundleK.sql run in Supabase first." };
    return { ok: false, error: error.message };
  }
  if (!data || data.length === 0) return { ok: false, error: "That didn't save - you may not have permission on this tournament." };
  return { ok: true };
}

/** Save the round's game template (and its format, which older screens read). */
export async function saveRoundGame(
  supabase: SupabaseClient,
  roundId: string,
  game: Segment
): Promise<{ ok: boolean; error?: string }> {
  const { teeTimeId: _t, id: _i, ...rest } = game;
  // Field games have no sides (no group size); match games enter per side.
  const field = game.format === "net_score" || game.format === "stableford" || game.format === "casual";
  const sized = field ? { group_size: null } : {};
  let res = await supabase.from("rounds").update({ game: rest, format: game.format, ...sized }).eq("id", roundId).select("id");
  if (res.error && /game/.test(res.error.message)) {
    res = await supabase.from("rounds").update({ format: game.format, ...sized }).eq("id", roundId).select("id");
  }
  // Back from a field game to a match game: sides again.
  if (!field && !res.error) {
    await supabase.from("rounds").update({ group_size: 2 }).eq("id", roundId).is("group_size", null);
  }
  if (res.error) return { ok: false, error: res.error.message };
  if (!res.data || res.data.length === 0) return { ok: false, error: "That didn't save - you may not have permission on this tournament." };
  return { ok: true };
}

/** Save who plays without a match this round. */
export async function saveNetOnly(supabase: SupabaseClient, roundId: string, ids: string[]): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from("rounds").update({ net_only: ids }).eq("id", roundId);
  if (error && /net_only/.test(error.message)) return { ok: false, error: "Run bundleK.sql in Supabase first." };
  return error ? { ok: false, error: error.message } : { ok: true };
}
