"use client";

// "Download a backup": every score, match, setting and chat line for one
// tournament, saved as a single file on the organizer's phone or computer.
// The free database plan keeps no backups, so this is the undo button if a
// round gets deleted or a bulk edit goes wrong mid-trip. Read-only - it never
// changes anything.

import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;

/** Tables keyed straight to the trip. */
const BY_TRIP = [
  "teams",
  "players",
  "courses",
  "rounds",
  "scoring_settings",
  "trip_rules",
  "trip_award_config",
  "trip_members",
  "trip_backgrounds",
  "round_handicaps",
  "round_player_tees",
  "round_results",
  "round_awards",
  "round_award_facts",
  "round_moments",
  "round_votes",
  "draws",
  "hole_picks",
  "trip_messages",
  "trip_photos",
  "trip_photo_comments",
] as const;

/** Tables keyed to a round of the trip. */
const BY_ROUND = [
  "tee_times",
  "matches",
  "hole_scores",
  "score_entries",
  "group_scores",
  "round_confirmations",
  "round_segments",
] as const;

const PAGE = 1000;
const ID_BATCH = 100;

/** Every row, not just the first 1,000 (five rounds of hole scores is more). */
async function fetchAll(
  supabase: SupabaseClient,
  table: string,
  column: string,
  values: string[]
): Promise<{ rows: Row[]; error?: string }> {
  if (values.length === 0) return { rows: [] };
  const rows: Row[] = [];
  // Ids go in the web address, so ask in batches - a trip with hundreds of
  // chat messages would otherwise make one address too long to send.
  for (let i = 0; i < values.length; i += ID_BATCH) {
    const batch = values.slice(i, i + ID_BATCH);
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .in(column, batch)
        .range(from, from + PAGE - 1);
      if (error) return { rows, error: error.message };
      rows.push(...((data ?? []) as Row[]));
      if (!data || data.length < PAGE) break;
    }
  }
  return { rows };
}

const ids = (rows: Row[]) => rows.map((r) => String(r.id)).filter(Boolean);

export type TripBackup = {
  app: "TourneyBirdie";
  kind: "trip-backup";
  version: 1;
  savedAt: string;
  joinCode: string;
  tables: Record<string, Row[]>;
  /** Tables this account isn't allowed to read, with why. Empty is normal. */
  skipped: Record<string, string>;
  counts: Record<string, number>;
};

export async function buildTripBackup(
  supabase: SupabaseClient,
  tripId: string,
  joinCode: string
): Promise<TripBackup> {
  const tables: Record<string, Row[]> = {};
  const skipped: Record<string, string> = {};
  const keep = (name: string, r: { rows: Row[]; error?: string }) => {
    tables[name] = r.rows;
    if (r.error) skipped[name] = r.error;
  };

  keep("trips", await fetchAll(supabase, "trips", "id", [tripId]));
  if (!tables.trips.length) throw new Error("Couldn't read the tournament - are you still signed in?");

  for (const t of BY_TRIP) keep(t, await fetchAll(supabase, t, "trip_id", [tripId]));

  const roundIds = ids(tables.rounds ?? []);
  for (const t of BY_ROUND) keep(t, await fetchAll(supabase, t, "round_id", roundIds));

  const courseIds = ids(tables.courses ?? []);
  keep("course_holes", await fetchAll(supabase, "course_holes", "course_id", courseIds));
  keep("course_tees", await fetchAll(supabase, "course_tees", "course_id", courseIds));

  keep("tee_time_players", await fetchAll(supabase, "tee_time_players", "tee_time_id", ids(tables.tee_times ?? [])));
  keep("match_players", await fetchAll(supabase, "match_players", "match_id", ids(tables.matches ?? [])));
  keep(
    "trip_message_reactions",
    await fetchAll(supabase, "trip_message_reactions", "message_id", ids(tables.trip_messages ?? []))
  );
  keep(
    "trip_photo_reactions",
    await fetchAll(supabase, "trip_photo_reactions", "photo_id", ids(tables.trip_photos ?? []))
  );

  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(tables)) counts[k] = v.length;

  return {
    app: "TourneyBirdie",
    kind: "trip-backup",
    version: 1,
    savedAt: new Date().toISOString(),
    joinCode,
    tables,
    skipped,
    counts,
  };
}

/**
 * Hand the file to the person. On a phone that's the share sheet ("Save to
 * Files", AirDrop, email it to yourself); elsewhere a normal download.
 */
export async function saveBackupFile(backup: TripBackup): Promise<"shared" | "downloaded" | "cancelled"> {
  const stamp = backup.savedAt.slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
  const name = `tourneybirdie-${backup.joinCode}-${stamp}.json`;
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const file = new File([blob], name, { type: "application/json" });

  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  if (touch && nav.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: name });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // Fall through to a plain download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
