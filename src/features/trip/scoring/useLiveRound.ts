"use client";

// Live standings for the round currently being played, for any screen that
// wants them.
//
// Before this, Pecking Order, The Nest and Matches all read `score_entries`,
// which on a hole-by-hole trip stays empty until a card is signed - so during
// a round those screens showed nothing at all while the table inside Tee It Up
// updated hole by hole. This loads the hole scores directly and hands back the
// same rows, refreshing on the trip's realtime channel.
//
// On a basic 9/18 trip there is nothing live to show: a round is a single
// submitted number, so `live` comes back empty and screens fall back to their
// existing behaviour.

import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { loadRoundInput, type RoundInputExtras } from "@/lib/supabase/roundInput";
import type { HoleScoreLite, LiveRow } from "@/features/trip/scoring/liveStandings";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useResync } from "@/lib/useResync";
import {
  cardStrokes,
  computeRound,
  holesInPlay,
  type MatchState,
  type RoundInput,
  type RoundResult,
} from "@/features/trip/scoring/engine";

export type LiveRound = {
  round: RoundSetup | null;
  /** Every player's true net (own handicap), best first. */
  rows: LiveRow[];
  /** Where each match stands right now. */
  matchStates: MatchState[];
  /** How many holes the round has, for "thru N of 18". */
  holeCount: number;
  /** The holes in play, for the scorecard: number, par, stroke index. */
  holes: { hole: number; par: number; si: number }[];
  /** Every score entered so far this round. */
  holeScores: HoleScoreLite[];
  /** Shots each player receives on each hole in their own game. */
  strokes: Record<string, Record<number, number>>;
  /** The full engine input and result, for screens that need more. */
  input: RoundInput | null;
  result: RoundResult | null;
  extras: RoundInputExtras | null;
  /** Reload now (after saving a pick, say). */
  refresh: () => void;
  loading: boolean;
};

const NOOP = () => {};
const EMPTY = { holes: [], holeScores: [], strokes: {}, input: null, result: null, extras: null, refresh: NOOP };

function useLiveRoundSource(): LiveRound {
  const instance = useRef(Math.random().toString(36).slice(2, 10));
  const loadRef = useRef<() => void>(NOOP);
  const { trip, players, matches } = useTripState();
  const [state, setState] = useState<LiveRound>({
    round: null,
    rows: [],
    matchStates: [],
    holeCount: 18,
    ...EMPTY,
    loading: true,
  });

  const load = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    // Only hole-by-hole trips have a "during".
    if (trip.scoringMode !== "hole_by_hole") {
      setState({ round: null, rows: [], matchStates: [], holeCount: 18, ...EMPTY, loading: false });
      return;
    }

    try {
      const setups = await loadRoundSetups(supabase, trip.id);
      // The round being played: started and not finished. Falls back to the
      // most recently started one so a finished round still shows its result.
      const live =
        setups.find((r) => r.startedAt && !r.finishedAt) ??
        [...setups].reverse().find((r) => r.startedAt) ??
        null;
      if (!live || !live.courseId) {
        setState({ round: null, rows: [], matchStates: [], holeCount: 18, ...EMPTY, loading: false });
        return;
      }

      const loaded = await loadRoundInput(
        supabase,
        trip.id,
        live,
        players.map((p) => ({ id: p.id, name: p.name, handicapIndex: p.handicapIndex, team: p.team ?? null })),
        {
          matches: matches
            .filter((m) => m.roundId === live.id)
            .map((m) => ({ id: m.id, aPlayers: m.aPlayers, bPlayers: m.bPlayers, points: m.points })),
        }
      );
      if (!loaded) {
        setState({ round: live, rows: [], matchStates: [], holeCount: 18, ...EMPTY, refresh: loadRef.current, loading: false });
        return;
      }
      const result = computeRound(loaded.input);
      const holesCount = loaded.input.holesCount;
      setState({
        round: live,
        rows: result.rows,
        matchStates: result.matches,
        holeCount: holesCount,
        holes: holesInPlay(loaded.input.holes, holesCount, live.nine),
        holeScores: loaded.input.holeScores,
        strokes: cardStrokes(loaded.input, loaded.input.players.map((p) => p.id)),
        input: loaded.input,
        result,
        extras: loaded.extras,
        refresh: loadRef.current,
        loading: false,
      });
    } catch {
      // Offline or a flaky connection - leave whatever was already on screen.
      setState((s) => ({ ...s, loading: false }));
    }
  }, [trip.id, players, matches, trip.scoringMode]);

  useEffect(() => {
    loadRef.current = () => void load();
    load();
  }, [load]);

  // Keep it moving as scores land, without every screen writing its own
  // subscription.
  const liveRoundId = state.round?.id ?? null;
  const roundInPlay = Boolean(liveRoundId && state.round?.startedAt && !state.round?.finishedAt);
  // A live connection that drops (or errors) is rebuilt by bumping this.
  const [channelKey, setChannelKey] = useState(0);

  // Catch up whenever the phone comes back, and every 20 seconds while a
  // round is being played in case the live connection died quietly.
  useResync(() => loadRef.current(), {
    enabled: trip.scoringMode === "hole_by_hole",
    pollMs: roundInPlay ? 20000 : null,
  });

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || trip.scoringMode !== "hole_by_hole") return;
    // This round only - unfiltered, every score in every tournament woke
    // every phone up to reload.
    const filter = liveRoundId && /^[0-9a-f-]{36}$/i.test(liveRoundId) ? `round_id=eq.${liveRoundId}` : null;
    if (!filter) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    // A name unique to this subscription. Asking Supabase for a channel name
    // that already exists hands back the one ALREADY running, and adding a
    // listener to that throws - which is what crashed Standings, where three
    // screens asked for the same name at once.
    const channel = supabase.channel(`live-standings-${trip.id}-${instance.current}`);
    try {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "hole_scores", filter },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(load, 400);
        }
      );
      // Whose ball counted / whose drive: the partner and drive rules.
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "hole_picks", filter },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(load, 400);
        }
      );
      channel.subscribe((status) => {
        // The phone slept or the network blinked: catch up, then reconnect.
        if (disposed) return;
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          if (retry) clearTimeout(retry);
          retry = setTimeout(() => {
            if (disposed) return;
            void load();
            setChannelKey((k) => k + 1);
          }, 3000);
        }
      });
    } catch {
      // Live updates are a nicety. Never let them take the page down.
    }
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      if (retry) clearTimeout(retry);
      supabase.removeChannel(channel);
    };
  }, [trip.id, load, trip.scoringMode, liveRoundId, channelKey]);

  return state;
}


// ---------------------------------------------------------------- sharing

/**
 * One live round for the whole tournament, shared by every screen.
 *
 * Each screen used to run its own copy: its own fetch of the round, holes,
 * tees and scores, and its own live subscription. Standings shows three live
 * screens at once, so that was three times the work - and three subscriptions
 * with the same name, which is what crashed the page. Now the provider loads
 * it once and every screen reads the same answer.
 */
const LiveRoundContext = createContext<LiveRound | null>(null);

const IDLE: LiveRound = {
  round: null,
  rows: [],
  matchStates: [],
  holeCount: 18,
  ...EMPTY,
  loading: false,
};

export function LiveRoundProvider({ children }: { children: ReactNode }) {
  const value = useLiveRoundSource();
  return createElement(LiveRoundContext.Provider, { value }, children);
}

/** The live round. Outside the provider it is simply empty, never an error. */
export function useLiveRound(): LiveRound {
  return useContext(LiveRoundContext) ?? IDLE;
}
