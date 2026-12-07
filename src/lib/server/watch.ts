// The public "watch from home" board. Read with the server key, so nothing
// about the tournament is opened up in the database - only what this file
// chooses to put on the page: names, team points, net to par, match status.
// Nobody's email, handicap index, chat or photos.

import type { SupabaseClient } from "@supabase/supabase-js";
import { computeTripResult, enginePlayers, totalsBoard, type PlayerRow, type Trip } from "@/lib/server/roundEngine";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { loadRoundInput } from "@/lib/supabase/roundInput";
import { computeRound, leader, matchHeadline } from "@/features/trip/scoring/engine";

export type WatchBoard = {
  tripName: string;
  teams: { A: string; B: string };
  banked: { a: number; b: number };
  round: {
    title: string;
    live: boolean;
    netScore: boolean;
    rows: { name: string; team: "A" | "B" | null; thru: number; netToPar: number; complete: boolean; share: number }[];
    matches: { a: string; b: string; label: string; headline: string; leader: "A" | "B" | null; thru: number }[];
  } | null;
  updatedAt: string;
};


export async function loadWatchBoard(admin: SupabaseClient, token: string): Promise<WatchBoard | null> {
  if (!/^[a-z0-9]{12,64}$/i.test(token)) return null;
  const { data: t } = await admin
    .from("trips")
    .select("id,name,join_code,time_zone,scoring_mode")
    .eq("watch_token", token)
    .maybeSingle();
  if (!t) return null;
  const trip = t as Trip;

  const [{ data: teamRows }, { data: playerRows }, setups] = await Promise.all([
    admin.from("teams").select("id,code,name").eq("trip_id", trip.id),
    admin.from("players").select("id,display_name,handicap_index,account_id,team_id").eq("trip_id", trip.id),
    loadRoundSetups(admin, trip.id),
  ]);
  const teamsList = (teamRows ?? []) as { id: string; code: string; name: string | null }[];
  const players = (playerRows ?? []) as PlayerRow[];
  const codeOf = new Map(teamsList.map((x) => [x.id, x.code as "A" | "B"]));
  const teamOf = (playerId: string) => {
    const p = players.find((x) => x.id === playerId);
    return p?.team_id ? codeOf.get(p.team_id) ?? null : null;
  };
  const nameOf = (playerId: string) => players.find((x) => x.id === playerId)?.display_name ?? "Player";

  const finished = setups.filter((r) => r.finishedAt);
  const banked = finished.length ? await computeTripResult(admin, trip, finished, players) : { a: 0, b: 0 };

  const live = setups.find((r) => r.startedAt && !r.finishedAt);
  const latest = [...finished].sort((a, b) => b.roundNumber - a.roundNumber)[0];
  const focus: RoundSetup | undefined = live ?? latest;

  let round: WatchBoard["round"] = null;
  if (focus && focus.courseId && trip.scoring_mode === "hole_by_hole") {
    const loaded = await loadRoundInput(admin, trip.id, focus, await enginePlayers(admin, trip.id, players));
    if (loaded) {
      const res = computeRound(loaded.input);
      const netScore = res.netCount > 0;
      round = {
        title: focus.title || `Round ${focus.roundNumber}`,
        live: Boolean(live),
        netScore,
        rows: res.rows.map((r) => ({
          name: nameOf(r.playerId),
          team: teamOf(r.playerId),
          thru: r.thru,
          netToPar: r.netToPar,
          complete: r.complete,
          share: res.shares.get(r.playerId) ?? 0,
        })),
        matches: res.matches.map((st) => {
          const m = loaded.input.matches.find((x) => x.id === st.matchId)!;
          const a = m.aPlayers.map(nameOf).join(" & ");
          const b = m.bPlayers.map(nameOf).join(" & ");
          return {
            a,
            b,
            label: st.label,
            headline: matchHeadline(st, a, b),
            leader: leader(st),
            thru: st.thru,
          };
        }),
      };
    }
  }

  // Free tournaments enter totals, not holes: show each matchup's net totals
  // and, for individual net, everyone's net to par. (The board was blank -
  // "No round under way yet" - through a whole free round.)
  if (!round && focus && trip.scoring_mode !== "hole_by_hole") {
    const board = await totalsBoard(admin, trip, focus, players);
    const netScore = focus.format === "net_score";
    const holes = focus.holesCount === 9 ? 9 : 18;
    round = {
      title: focus.title || `Round ${focus.roundNumber}`,
      live: Boolean(live),
      netScore,
      rows: board.rows.map((r) => ({
        name: nameOf(r.playerId),
        team: teamOf(r.playerId),
        thru: holes,
        netToPar: r.netToPar,
        complete: true,
        share: 0,
      })),
      matches: board.matches.map((m) => {
        const a = m.aIds.map(nameOf).join(" & ");
        const b = m.bIds.map(nameOf).join(" & ");
        const net = m.aNet != null && m.bNet != null ? ` (net ${m.aNet} - ${m.bNet})` : "";
        return {
          a,
          b,
          label: "",
          headline: m.winner === "A" ? `${a} won${net}` : m.winner === "B" ? `${b} won${net}` : m.winner === "T" ? `Tied${net}` : "Waiting on totals",
          leader: m.winner === "A" || m.winner === "B" ? m.winner : null,
          thru: 0,
        };
      }),
    };
  }

  const teamName = (code: "A" | "B") => teamsList.find((x) => x.code === code)?.name || `Team ${code}`;
  return {
    tripName: trip.name,
    teams: { A: teamName("A"), B: teamName("B") },
    banked,
    round,
    updatedAt: new Date().toISOString(),
  };
}
