"use client";

// Names for people who've joined a tournament but aren't on the roster yet.
// Players only join the roster when an organizer puts them on a team, so a
// chat message or photo from someone who just joined used to say "Member".
// This looks their name up from their public profile instead.

import { useCallback, useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { Player } from "@/types";

type Row = { id: string; first_name: string | null; last_name: string | null; username: string | null };

export function useMemberNames(userIds: string[], players: Player[]) {
  const [names, setNames] = useState<Record<string, string>>({});

  // Only the people the roster can't name, and only ones not fetched already.
  const missing = useMemo(() => {
    const onRoster = new Set(players.map((p) => p.accountId).filter(Boolean));
    return [...new Set(userIds)].filter((id) => id && !onRoster.has(id) && !(id in names)).sort();
  }, [userIds, players, names]);
  const key = missing.join(",");

  useEffect(() => {
    if (!key) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let alive = true;
    const ids = key.split(",");
    (async () => {
      const { data } = await supabase
        .from("public_profiles")
        .select("id,first_name,last_name,username")
        .in("id", ids);
      if (!alive) return;
      const next: Record<string, string> = {};
      for (const r of (data ?? []) as Row[]) {
        const full = [r.first_name, r.last_name].filter(Boolean).join(" ").trim();
        next[r.id] = full || (r.username ? `@${r.username}` : "");
      }
      // Remember misses too, so a deleted account isn't asked for again.
      for (const id of ids) if (!(id in next)) next[id] = "";
      setNames((prev) => ({ ...prev, ...next }));
    })();
    return () => {
      alive = false;
    };
  }, [key]);

  return useCallback((userId: string): string | undefined => names[userId] || undefined, [names]);
}
