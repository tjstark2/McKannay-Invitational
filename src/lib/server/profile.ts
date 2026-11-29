// Loads a golfer's profile for someone allowed to see it.
//
// Who can see a profile: the person themselves, their accepted friends, and
// anyone they've shared a tournament with. Everyone else gets a "private"
// answer with just the name and avatar - never the stats.
//
// Reads run with the service role (a career spans tournaments the viewer
// isn't in), so this check is the ONLY thing standing between a stranger and
// someone's history. Keep it first.

import type { SupabaseClient } from "@supabase/supabase-js";
import { computeProfile, type ProfileInput, type ProfileStats } from "@/features/profile/stats";

export type ProfileIdentity = {
  id: string;
  name: string;
  username: string | null;
  location: string | null;
  avatarId: string | null;
  frameId: string | null;
  isBoss: boolean;
  handicapIndex: number | null;
};

export type FriendState = "self" | "friends" | "sent" | "received" | "none";

export type ProfileResponse =
  | { ok: true; access: "full"; identity: ProfileIdentity; friend: FriendState; friendshipId: string | null; stats: ProfileStats; viewerId: string }
  | { ok: true; access: "private"; identity: ProfileIdentity; friend: FriendState; friendshipId: string | null; viewerId: string }
  | { ok: false; error: string; status: number };

const chunk = <T,>(arr: T[], n = 200): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/** Run an .in() query over a long id list in pieces. */
async function inChunks<T>(ids: string[], run: (part: string[]) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  if (ids.length === 0) return [];
  const out: T[] = [];
  for (const part of chunk(ids)) {
    const { data, error } = await run(part);
    if (!error && Array.isArray(data)) out.push(...(data as T[]));
  }
  return out;
}

export async function loadProfile(admin: SupabaseClient, viewerId: string, subjectId: string): Promise<ProfileResponse> {
  let profRes = await admin
    .from("profiles")
    .select("id,first_name,last_name,username,city,state,avatar_id,frame_id,is_birdie_boss")
    .eq("id", subjectId)
    .maybeSingle();
  // Cosmetic columns missing on an older database: the basics still load.
  if (profRes.error) profRes = (await admin.from("profiles").select("id,first_name,last_name,username,city,state,avatar_id").eq("id", subjectId).maybeSingle()) as typeof profRes;
  const prof = profRes.data;
  if (!prof) return { ok: false, error: "No one by that id.", status: 404 };
  const p = prof as Record<string, unknown>;

  // ---- friendship and shared tournaments
  let friend: FriendState = "none";
  let friendshipId: string | null = null;
  if (viewerId === subjectId) friend = "self";
  else {
    const { data: fr } = await admin
      .from("friendships")
      .select("id,requester_id,addressee_id,status")
      .or(`and(requester_id.eq.${viewerId},addressee_id.eq.${subjectId}),and(requester_id.eq.${subjectId},addressee_id.eq.${viewerId})`);
    const row = ((fr ?? []) as { id: string; requester_id: string; status: string }[])[0];
    if (row) {
      friendshipId = row.id;
      friend = row.status === "accepted" ? "friends" : row.requester_id === viewerId ? "sent" : "received";
    }
  }

  const { data: myRows } = await admin.from("players").select("id,trip_id,team_id,handicap_index").eq("account_id", subjectId);
  const me = (myRows ?? []) as { id: string; trip_id: string; team_id: string | null; handicap_index: number | null }[];
  const tripIds = [...new Set(me.map((m) => m.trip_id))];

  let shared = false;
  if (friend === "none" || friend === "sent" || friend === "received") {
    if (tripIds.length) {
      const { data: v } = await admin.from("players").select("trip_id").eq("account_id", viewerId).in("trip_id", tripIds).limit(1);
      shared = ((v ?? []) as unknown[]).length > 0;
    }
  }
  const canSee = friend === "self" || friend === "friends" || shared;

  const identity: ProfileIdentity = {
    id: subjectId,
    name: [p.first_name, p.last_name].filter(Boolean).join(" ") || (p.username as string) || "Golfer",
    username: (p.username as string) ?? null,
    location: [p.city, p.state].filter(Boolean).join(", ") || null,
    avatarId: (p.avatar_id as string) ?? null,
    frameId: (p.frame_id as string) ?? null,
    isBoss: Boolean(p.is_birdie_boss),
    handicapIndex: null,
  };
  if (!canSee) return { ok: true, access: "private", identity, friend, friendshipId, viewerId };

  // ---- everything the stats need
  const [{ data: trips }, { data: teams }, { data: rounds }] = await Promise.all([
    admin.from("trips").select("id,name,dates,location,winner_team,final_points_a,final_points_b").in("id", tripIds.length ? tripIds : ["00000000-0000-0000-0000-000000000000"]),
    admin.from("teams").select("id,trip_id,code,name").in("trip_id", tripIds.length ? tripIds : ["00000000-0000-0000-0000-000000000000"]),
    admin
      .from("rounds")
      .select("id,trip_id,title,course_id,holes_count,nine,round_date,finished_at,courses(name)")
      .in("trip_id", tripIds.length ? tripIds : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const teamRows = (teams ?? []) as { id: string; trip_id: string; code: string; name: string | null }[];
  const codeOfTeam = new Map(teamRows.map((t) => [t.id, t.code]));
  const roundRows = (rounds ?? []) as {
    id: string;
    trip_id: string;
    title: string | null;
    course_id: string | null;
    holes_count: number | null;
    nine: string | null;
    round_date: string | null;
    finished_at: string | null;
    courses: { name: string | null } | { name: string | null }[] | null;
  }[];
  const roundIds = roundRows.map((r) => r.id);
  const myIds = me.map((m) => m.id);
  const courseIds = [...new Set(roundRows.map((r) => r.course_id).filter(Boolean))] as string[];

  const [matchRows, holeRows, parRows, totalRows, resultRows, awardRows] = await Promise.all([
    inChunks<{ id: string; round_id: string; points: number | null; manual_result: string | null; match_players: { player_id: string; side: string }[] }>(roundIds, (part) =>
      admin.from("matches").select("id,round_id,points,manual_result,match_players(player_id,side)").in("round_id", part)
    ),
    inChunks<{ round_id: string; player_id: string; hole_number: number; strokes: number }>(myIds, (part) =>
      admin.from("hole_scores").select("round_id,player_id,hole_number,strokes").in("player_id", part)
    ),
    inChunks<{ course_id: string; hole_number: number; par: number }>(courseIds, (part) =>
      admin.from("course_holes").select("course_id,hole_number,par").in("course_id", part)
    ),
    inChunks<{ round_id: string; player_id: string; gross_score: number | null }>(myIds, (part) =>
      admin.from("score_entries").select("round_id,player_id,gross_score").in("player_id", part)
    ),
    inChunks<Record<string, unknown>>(myIds, (part) => admin.from("round_results").select("*").in("player_id", part)),
    inChunks<{ round_id: string; trip_id: string; title: string; player_ids: string[] }>(tripIds, (part) =>
      admin.from("round_awards").select("round_id,trip_id,title,player_ids").in("trip_id", part)
    ),
  ]);

  const myMatches = matchRows.filter((m) => (m.match_players ?? []).some((mp) => myIds.includes(mp.player_id)));
  const otherIds = [...new Set(myMatches.flatMap((m) => m.match_players.map((mp) => mp.player_id)))];
  const peopleRows = await inChunks<{ id: string; trip_id: string; account_id: string | null; display_name: string | null }>(otherIds, (part) =>
    admin.from("players").select("id,trip_id,account_id,display_name").in("id", part)
  );
  // Show people by their account name where they have one, so the same person reads the same everywhere.
  const accountIds = [...new Set(peopleRows.map((x) => x.account_id).filter(Boolean))] as string[];
  const names = await inChunks<{ id: string; first_name: string | null; last_name: string | null; username: string | null }>(accountIds, (part) =>
    admin.from("profiles").select("id,first_name,last_name,username").in("id", part)
  );
  const nameOf = new Map(names.map((n) => [n.id, [n.first_name, n.last_name].filter(Boolean).join(" ") || n.username || ""]));
  const tripOfRound = new Map(roundRows.map((r) => [r.id, r.trip_id]));
  const startOf = new Map<string, string>();
  for (const r of roundRows) {
    if (!r.round_date) continue;
    const cur = startOf.get(r.trip_id);
    if (!cur || r.round_date < cur) startOf.set(r.trip_id, r.round_date);
  }

  const input: ProfileInput = {
    trips: ((trips ?? []) as Record<string, unknown>[]).map((t) => ({
      id: t.id as string,
      name: (t.name as string) ?? "Tournament",
      dates: (t.dates as string) ?? "",
      location: (t.location as string) ?? "",
      winner: (t.winner_team as string) ?? null,
      finalA: t.final_points_a == null ? null : Number(t.final_points_a),
      finalB: t.final_points_b == null ? null : Number(t.final_points_b),
      startDate: startOf.get(t.id as string) ?? null,
    })),
    teams: teamRows.map((t) => ({ tripId: t.trip_id, code: t.code, name: t.name ?? `Team ${t.code}` })),
    me: me.map((m) => ({ id: m.id, tripId: m.trip_id, team: m.team_id ? codeOfTeam.get(m.team_id) ?? null : null, handicapIndex: m.handicap_index })),
    people: peopleRows.map((x) => ({
      id: x.id,
      tripId: x.trip_id,
      accountId: x.account_id,
      name: (x.account_id && nameOf.get(x.account_id)) || x.display_name || "Player",
    })),
    matches: myMatches.map((m) => ({
      id: m.id,
      tripId: tripOfRound.get(m.round_id) ?? "",
      roundId: m.round_id,
      points: Number(m.points ?? 1),
      result: m.manual_result,
      aPlayers: m.match_players.filter((x) => x.side === "A").map((x) => x.player_id),
      bPlayers: m.match_players.filter((x) => x.side === "B").map((x) => x.player_id),
    })),
    rounds: roundRows.map((r) => {
      const c = Array.isArray(r.courses) ? r.courses[0] : r.courses;
      return {
        id: r.id,
        tripId: r.trip_id,
        title: r.title ?? "Round",
        courseId: r.course_id,
        courseName: c?.name ?? "",
        holesCount: r.holes_count === 9 ? 9 : 18,
        nine: r.nine === "back" ? "back" : r.nine === "front" ? "front" : null,
        date: r.round_date,
        finished: Boolean(r.finished_at),
      };
    }),
    holes: holeRows.map((h) => ({ roundId: h.round_id, hole: h.hole_number, strokes: h.strokes })),
    pars: parRows.map((x) => ({ courseId: x.course_id, hole: x.hole_number, par: x.par })),
    totals: totalRows.filter((t) => t.gross_score != null).map((t) => ({ roundId: t.round_id, gross: Number(t.gross_score) })),
    results: resultRows.map((x) => ({
      roundId: x.round_id as string,
      netToPar: x.net_to_par == null ? null : Number(x.net_to_par),
      share: Number(x.share ?? 0),
      stableford: x.stableford == null ? null : Number(x.stableford),
      skins: Number(x.skins ?? 0),
    })),
    awards: awardRows
      .filter((a) => (a.player_ids ?? []).some((id) => myIds.includes(id)))
      .map((a) => ({ roundId: a.round_id, tripId: a.trip_id, title: a.title })),
  };

  // The latest handicap they've played off.
  const latestTrip = [...input.trips].sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))[0];
  identity.handicapIndex = latestTrip ? me.find((m) => m.trip_id === latestTrip.id)?.handicap_index ?? null : null;

  return { ok: true, access: "full", identity, friend, friendshipId, stats: computeProfile(input), viewerId };
}
