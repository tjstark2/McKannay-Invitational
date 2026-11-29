"use client";

// The engine's answer for ANY round of the tournament: the live round comes
// from the shared provider; a closed or upcoming round is loaded once.

import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { loadRoundInput } from "@/lib/supabase/roundInput";
import { computeRound, type RoundInput, type RoundResult } from "@/features/trip/scoring/engine";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";
import { useTripState } from "@/features/trip/state/TripStateContext";

export type RoundEngine = {
  setup: RoundSetup | null;
  input: RoundInput | null;
  result: RoundResult | null;
  loading: boolean;
};

export function useRoundEngine(roundId: string | null): RoundEngine {
  const live = useLiveRound();
  const { trip, players, matches } = useTripState();
  const [state, setState] = useState<RoundEngine>({ setup: null, input: null, result: null, loading: true });
  const isLive = Boolean(roundId && live.round?.id === roundId);

  useEffect(() => {
    if (!roundId || isLive) return;
    let off = false;
    const sb = getSupabaseClient();
    if (!sb) return;
    void (async () => {
      const setups = await loadRoundSetups(sb, trip.id);
      const setup = setups.find((s) => s.id === roundId) ?? null;
      if (!setup) {
        if (!off) setState({ setup: null, input: null, result: null, loading: false });
        return;
      }
      const loaded = await loadRoundInput(
        sb,
        trip.id,
        setup,
        players.map((p) => ({ id: p.id, name: p.name, handicapIndex: p.handicapIndex, team: p.team ?? null })),
        {
          matches: matches
            .filter((m) => m.roundId === roundId)
            .map((m) => ({ id: m.id, aPlayers: m.aPlayers, bPlayers: m.bPlayers, points: m.points })),
        }
      );
      if (off) return;
      setState({ setup, input: loaded?.input ?? null, result: loaded ? computeRound(loaded.input) : null, loading: false });
    })();
    return () => {
      off = true;
    };
  }, [roundId, isLive, trip.id, players, matches]);

  if (isLive) return { setup: live.round, input: live.input, result: live.result, loading: live.loading };
  return state;
}
