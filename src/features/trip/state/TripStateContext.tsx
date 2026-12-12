"use client";

import { useResync } from "@/lib/useResync";
import { sideStrokesForTotals } from "@/lib/basicHandicaps";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { initialTripState } from "@/data/initialTripState";
import { getSupabaseClient } from "@/lib/supabase/client";
import { ACTIVE_JOIN_CODE_KEY } from "@/features/trip/config";
import {
  deletePlayerRow,
  deleteRoundRow,
  deleteTeeTimeRow,
  insertCourse,
  insertPlayer,
  insertRound,
  insertTeeTime,
  loadTripState,
  tripExists,
  persistCurrentRound,
  persistManualResult,
  persistMatchPlayers,
  persistMatchUpdates,
  persistPlayer,
  persistRoundMatchesRebuild,
  persistRoundUpdates,
  persistScoringSettings,
  persistTeam,
  persistTeeTime,
  persistTripUpdates,
  setTeeTimePlayersRows,
  upsertScoreRow,
  upsertGroupScoreRow,
  castVoteRow,
  persistVotingEnabled,
  stampFirstScoreAt,
  markRoundSeenRow,
} from "@/lib/supabase/queries";
import type {
  Match,
  Player,
  Round,
  ScoreEntry,
  ScoringSettings,
  Team,
  TeamId,
  Trip,
  TripState,
  Winner, GroupScore} from "@/types";

type TripStateContextValue = TripState & {
  loading: boolean;
  error: string | null;
  saving: boolean;
  saveError: string | null;
  saveTick: number;
  activeJoinCode: string | null;
  enterCode: (code: string) => Promise<boolean>;
  exitTrip: () => void;
  updateTrip: (updates: Partial<Trip>) => void;
  updateTeam: (teamId: TeamId, updates: Partial<Team>) => void;
  updatePlayer: (playerId: string, updates: Partial<Player>) => void;
  updateRound: (roundId: string, updates: Partial<Round>) => void;
  updateRoundFormat: (
    roundId: string,
    format: Round["format"],
    groupSize?: number | null
  ) => void;
  updateCurrentRound: (roundId: string) => void;
  updateTeeTime: (roundId: string, teeTimeId: string, time: string) => void;
  updateMatch: (matchId: string, updates: Partial<Match>) => void;
  updateMatchPlayer: (
    matchId: string,
    side: "A" | "B",
    index: number,
    playerId: string
  ) => void;
  /** Both sides of a match in one write - see setMatchPlayers below. */
  setMatchPlayers: (matchId: string, aPlayers: string[], bPlayers: string[]) => Promise<boolean>;
  updateManualMatchResult: (matchId: string, result: Winner) => void;
  updateScoringSettings: (updates: Partial<ScoringSettings>) => void;
  /** Resolves true once the score is saved, false if the save failed. */
  upsertScore: (score: ScoreEntry) => Promise<boolean>;
  castVote: (input: {
    roundId: string;
    awardKey: string;
    nomineePlayer: string;
    voterAccount: string;
  }) => void;
  setVotingEnabled: (enabled: boolean) => void;
  markRoundSeen: (roundId: string, accountId: string) => void;
  endTournament: () => void;
  reopenTournament: () => void;
  upsertGroupScore: (input: {
    matchId: string;
    side: "A" | "B";
    roundId: string;
    frontNineScore?: number;
    grossScore?: number;
  }) => void;
  addPlayer: (player: {
    name: string;
    handicapIndex: number;
    team: TeamId;
    avatarEmoji?: string;
  }) => void;
  removePlayer: (playerId: string) => void;
  addCourse: (course: {
    name: string;
    par: number;
    rating: number;
    slope: number;
    teeName?: string;
    yardage?: number | null;
    location?: string;
    notes?: string;
  }) => void;
  addRound: (
    round: {
      title: string;
      dateLabel: string;
      courseId: string;
      format: Round["format"];
      groupSize?: number | null;
      pointsAvailable: number;
      arrivalTime: string;
    },
    teeTimes?: { time: string; players: string[] }[]
  ) => void;
  deleteRound: (roundId: string) => void;
  addTeeTime: (roundId: string, time: string) => void;
  deleteTeeTime: (roundId: string, teeTimeId: string) => void;
  setTeeTimePlayers: (
    roundId: string,
    teeTimeId: string,
    playerIds: string[]
  ) => void;
  resetState: () => void;
};

const TripStateContext = createContext<TripStateContextValue | null>(null);

function sumRoundPoints(rounds: Round[]): number {
  return rounds.reduce((sum, round) => sum + (round.pointsAvailable || 0), 0);
}

export function TripStateProvider({
  children,
  initialJoinCode,
}: {
  children: React.ReactNode;
  initialJoinCode?: string;
}) {
  const [state, setState] = useState<TripState>(initialTripState);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveTick, setSaveTick] = useState(0);
  const [activeJoinCode, setActiveJoinCode] = useState<string | null>(null);

  const supabaseRef = useRef<SupabaseClient | null>(null);
  const activeCodeRef = useRef<string | null>(null);
  const teamDbIdsRef = useRef<{ id: TeamId; dbId: string }[]>([]);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastLocalWrite = useRef<number>(0);
  const pendingWrites = useRef<number>(0);

  // Pull the latest data from Supabase and replace local state with it.
  const reload = useCallback(async () => {
    const supabase = supabaseRef.current;
    if (!supabase) return;
    const code = activeCodeRef.current;
    if (!code) return; // no trip chosen yet - nothing to load
    try {
      const loaded = await loadTripState(supabase, code);
      teamDbIdsRef.current = loaded.teamDbIds;
      setState(loaded.state);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load trip data");
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced reload. If we just wrote locally, hold the reload off for a beat
  // so an in-progress edit (e.g. typing in Admin) isn't overwritten mid-stroke.
  // Remote-only changes still reconcile within ~250ms.
  const scheduleReload = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    const sinceWrite = Date.now() - lastLocalWrite.current;
    const delay = sinceWrite < 1500 ? 1500 - sinceWrite : 250;
    reloadTimer.current = setTimeout(() => {
      void reload();
    }, delay);
  }, [reload]);

  // Initial load + realtime subscription.
  useEffect(() => {
    const supabase = getSupabaseClient();
    supabaseRef.current = supabase;

    // Restore the trip chosen earlier this session (if any). A code passed
    // from the URL (e.g. /t/MCK2026) takes priority and is persisted.
    let storedCode: string | null = null;
    try {
      if (initialJoinCode) {
        storedCode = initialJoinCode;
        sessionStorage.setItem(ACTIVE_JOIN_CODE_KEY, initialJoinCode);
      } else {
        storedCode = sessionStorage.getItem(ACTIVE_JOIN_CODE_KEY);
      }
    } catch {
      storedCode = initialJoinCode ?? null;
    }
    if (storedCode) {
      activeCodeRef.current = storedCode;
      setActiveJoinCode(storedCode);
    }

    if (!supabase) {
      // No backend configured: run on the bundled seed data. Writes stay local.
      setLoading(false);
      return;
    }

    if (storedCode) {
      void reload();
    } else {
      // Wait for an access code at the login gate before loading anything.
      setLoading(false);
    }

    return () => {
      if (reloadTimer.current) clearTimeout(reloadTimer.current);
    };
  }, [reload, scheduleReload]);

  // Live sync for THIS tournament only. It used to listen to every row of
  // eleven tables in the whole database, so a score typed in someone else's
  // tournament reloaded yours. Tables with a trip_id are filtered by it; the
  // per-round tables by this tournament's round ids. Deletes can't be
  // filtered by Postgres, so those stay broad (they're rare).
  const syncTripId = loading ? null : state.trip.id;
  const syncRoundKey = state.rounds.map((r) => r.id).sort().join(",");
  useEffect(() => {
    const supabase = supabaseRef.current;
    if (!supabase || !activeJoinCode || !syncTripId) return;
    if (!/^[0-9a-f-]{36}$/i.test(syncTripId)) return; // seed data, not a real trip
    const roundIds = syncRoundKey ? syncRoundKey.split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)) : [];
    const channel = supabase.channel(`trip-sync-${syncTripId}-${Math.random().toString(36).slice(2, 8)}`);
    const on = (table: string, filter?: string) =>
      channel.on(
        "postgres_changes",
        filter ? { event: "*", schema: "public", table, filter } : { event: "*", schema: "public", table },
        () => scheduleReload()
      );
    const onDelete = (table: string) =>
      channel.on("postgres_changes", { event: "DELETE", schema: "public", table }, () => scheduleReload());

    on("trips", `id=eq.${syncTripId}`);
    for (const t of ["teams", "players", "courses", "rounds", "scoring_settings"]) {
      on(t, `trip_id=eq.${syncTripId}`);
      onDelete(t);
    }
    for (const t of ["tee_times", "matches", "score_entries"]) {
      if (roundIds.length) on(t, `round_id=in.(${roundIds.join(",")})`);
      onDelete(t);
    }
    // Join tables have no trip or round column to filter on.
    on("tee_time_players");
    on("match_players");
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [syncTripId, syncRoundKey, activeJoinCode, scheduleReload]);

  // Coming back to the app (unlocking the phone, switching back from Messages,
  // getting signal back) catches up on anything missed while the live
  // connection was down - tee times, matches, handicaps, results.
  useResync(scheduleReload, { enabled: Boolean(syncTripId && activeJoinCode) });

  // Runs a write against Supabase. On failure, surfaces the error and resyncs.
  // In local-fallback mode (no client) it's a no-op: optimistic state stands.
  // Resolves true once the write lands, false if it failed - so a caller that
  // tells someone "your score is in" can wait until it really is.
  const persist = useCallback(
    (fn: (supabase: SupabaseClient) => Promise<void>): Promise<boolean> => {
      const supabase = supabaseRef.current;
      if (!supabase) return Promise.resolve(false);
      lastLocalWrite.current = Date.now();
      pendingWrites.current += 1;
      setSaving(true);
      setSaveError(null);
      return fn(supabase)
        .then(() => {
          pendingWrites.current = Math.max(0, pendingWrites.current - 1);
          if (pendingWrites.current === 0) {
            setSaving(false);
            setSaveTick((tick) => tick + 1);
          }
          return true;
        })
        .catch((e) => {
          pendingWrites.current = Math.max(0, pendingWrites.current - 1);
          setSaving(false);
          const message = e instanceof Error ? e.message : "Save failed";
          setError(message);
          setSaveError(message);
          void reload();
          return false;
        });
    },
    [reload]
  );

  // Validate an access code and, if it resolves to a trip, load that trip.
  // Returns false for an unknown code so the gate can show an error.
  const enterCode = useCallback(
    async (code: string): Promise<boolean> => {
      const trimmed = code.trim();
      if (!trimmed) return false;
      const supabase = supabaseRef.current;

      // Seed/demo mode (no backend): accept the bundled trip's own code.
      if (!supabase) {
        if (trimmed.toLowerCase() === state.trip.joinCode.toLowerCase()) {
          try {
            sessionStorage.setItem(ACTIVE_JOIN_CODE_KEY, state.trip.joinCode);
          } catch {
            // ignore storage errors
          }
          activeCodeRef.current = state.trip.joinCode;
          setActiveJoinCode(state.trip.joinCode);
          return true;
        }
        return false;
      }

      const exists = await tripExists(supabase, trimmed);
      if (!exists) return false;
      try {
        sessionStorage.setItem(ACTIVE_JOIN_CODE_KEY, trimmed);
      } catch {
        // ignore storage errors
      }
      activeCodeRef.current = trimmed;
      setActiveJoinCode(trimmed);
      setLoading(true);
      await reload();
      return true;
    },
    [reload, state.trip.joinCode]
  );

  // Leave the current trip (clears the access code; the login gate returns).
  const exitTrip = useCallback(() => {
    try {
      sessionStorage.removeItem(ACTIVE_JOIN_CODE_KEY);
    } catch {
      // ignore storage errors
    }
    activeCodeRef.current = null;
    setActiveJoinCode(null);
    setState(initialTripState);
    setError(null);
  }, []);

  const value = useMemo<TripStateContextValue>(() => {
    const tripId = state.trip.id;

    // Derive the winner of each grouped (Scramble / Best Ball 2v2-4v4) matchup
    // from its two combined gross scores (lower wins). Surfaced via
    // manualResult so the existing points/standings pipeline resolves it with
    // no special-casing. A real admin override (manualResult already set) wins.
    const enrichedMatches = state.matches.map((m) => {
      const round = state.rounds.find((r) => r.id === m.roundId);
      if (!round || round.groupSize == null) return m;
      // An organizer's call always stands, and so does the result recorded
      // when the round closed. A reopened round goes back to its live scores.
      if (m.manualResult && (m.resultSource !== "engine" || round.finishedAt)) return m;
      const live = m.resultSource === "engine" ? { ...m, manualResult: null, resultSource: null } : m;
      const a = state.groupScores.find(
        (g) => g.matchId === m.id && g.side === "A"
      )?.grossScore;
      const b = state.groupScores.find(
        (g) => g.matchId === m.id && g.side === "B"
      )?.grossScore;
      if (a == null || b == null) return live;
      // Net of each side's team handicap (the engine's maths, off the lower
      // side). Rounds without handicaps (closed before Bundle L) stay gross.
      let sa = 0;
      let sb = 0;
      if (round.handicaps) {
        const hc = (ids: string[]) => ids.map((id) => round.handicaps?.[id]).filter((x): x is NonNullable<typeof x> => !!x);
        const g = round.gameOf?.[m.aPlayers[0] ?? ""] ?? { format: round.format, pct: 100 };
        const st = sideStrokesForTotals(g.format, hc(m.aPlayers), hc(m.bPlayers), round.holesCount ?? 18, g.pct);
        sa = st.a;
        sb = st.b;
      }
      const na = a - sa;
      const nb = b - sb;
      const winner: Winner = na < nb ? "A" : nb < na ? "B" : "T";
      return { ...live, manualResult: winner };
    });

    return {
      ...state,
      matches: enrichedMatches,
      loading,
      error,
      saving,
      saveError,
      saveTick,
      activeJoinCode,
      enterCode,
      exitTrip,

      updateTrip: (updates) => {
        setState((current) => ({
          ...current,
          trip: { ...current.trip, ...updates },
        }));
        persist((s) => persistTripUpdates(s, tripId, updates));
      },

      updateTeam: (teamId, updates) => {
        setState((current) => ({
          ...current,
          teams: current.teams.map((team) =>
            team.id === teamId ? { ...team, ...updates } : team
          ),
        }));
        persist((s) => persistTeam(s, tripId, teamId, updates));
      },

      updatePlayer: (playerId, updates) => {
        setState((current) => ({
          ...current,
          players: current.players.map((player) =>
            player.id === playerId ? { ...player, ...updates } : player
          ),
        }));
        persist((s) =>
          persistPlayer(s, playerId, updates, teamDbIdsRef.current)
        );
      },

      updateRound: (roundId, updates) => {
        setState((current) => {
          const rounds = current.rounds.map((round) =>
            round.id === roundId ? { ...round, ...updates } : round
          );
          return {
            ...current,
            trip:
              updates.pointsAvailable !== undefined
                ? { ...current.trip, totalPoints: sumRoundPoints(rounds) }
                : current.trip,
            rounds,
          };
        });
        persist((s) => persistRoundUpdates(s, roundId, updates));
      },

      updateCurrentRound: (roundId) => {
        setState((current) => ({
          ...current,
          currentRoundId: roundId,
        }));
        persist((s) => persistCurrentRound(s, tripId, roundId));
      },

      updateRoundFormat: (roundId, format, groupSize) => {
        const gs = groupSize ?? null;
        const round = state.rounds.find((item) => item.id === roundId);
        if (!round) return;

        const teamAPlayers = state.players
          .filter((player) => player.team === "A")
          .map((player) => player.id);
        const teamBPlayers = state.players
          .filter((player) => player.team === "B")
          .map((player) => player.id);

        let newRoundMatches: Match[] = [];

        const groupCount = gs
          ? Math.floor(Math.min(teamAPlayers.length, teamBPlayers.length) / gs)
          : 0;
        if (gs && (format === "scramble" || format === "best_ball")) {
          newRoundMatches = Array.from({ length: groupCount }, (_, index) => {
            const start = index * gs;
            return {
              id: `${roundId}-match-${index + 1}`,
              roundId,
              label: `${round.title} Group ${index + 1}`,
              points: 1,
              aPlayers: teamAPlayers.slice(start, start + gs),
              bPlayers: teamBPlayers.slice(start, start + gs),
              manualResult: null,
            };
          });
        }

        if (!gs && format === "best_ball") {
          const pairCount = Math.floor(
            Math.min(teamAPlayers.length, teamBPlayers.length) / 2
          );
          newRoundMatches = Array.from({ length: pairCount }, (_, index) => {
            const start = index * 2;
            return {
              id: `${roundId}-match-${index + 1}`,
              roundId,
              label: `${round.title} Best Ball ${index + 1}`,
              points: 2,
              aPlayers: teamAPlayers.slice(start, start + 2),
              bPlayers: teamBPlayers.slice(start, start + 2),
              manualResult: null,
            };
          });
        }

        if (format === "match_play") {
          const count = Math.min(teamAPlayers.length, teamBPlayers.length);
          newRoundMatches = Array.from({ length: count }, (_, index) => ({
            id: `${roundId}-match-${index + 1}`,
            roundId,
            label: `${round.title} Singles ${index + 1}`,
            points: 1,
            aPlayers: [teamAPlayers[index]],
            bPlayers: [teamBPlayers[index]],
            manualResult: null,
          }));
        }

        const minTeam = Math.min(teamAPlayers.length, teamBPlayers.length);
        const pairCount = Math.floor(minTeam / 2);

        const netCount =
          typeof state.scoringSettings.netScorePointsOverride === "number" &&
          state.scoringSettings.netScorePointsOverride > 0
            ? state.scoringSettings.netScorePointsOverride
            : Math.floor(state.players.length / 2);

        const newPointsAvailable = gs
          ? groupCount
          : format === "best_ball"
            ? pairCount * 2
            : format === "match_play"
            ? minTeam
            : format === "net_score"
            ? netCount
            : round.pointsAvailable;

        setState((current) => {
          const rounds = current.rounds.map((item) =>
            item.id === roundId
              ? { ...item, format, groupSize: gs, pointsAvailable: newPointsAvailable }
              : item
          );
          return {
            ...current,
            trip: { ...current.trip, totalPoints: sumRoundPoints(rounds) },
            rounds,
            matches: [
              ...current.matches.filter((match) => match.roundId !== roundId),
              ...newRoundMatches,
            ],
          };
        });

        // Structural change: persist round + rebuild matches, then resync so
        // local state picks up the real database-generated match IDs.
        persist(async (s) => {
          await persistRoundUpdates(s, roundId, {
            format,
            groupSize: gs,
            pointsAvailable: newPointsAvailable,
          });
          await persistRoundMatchesRebuild(s, roundId, newRoundMatches);
          await reload();
        });
      },

      updateTeeTime: (roundId, teeTimeId, time) => {
        setState((current) => ({
          ...current,
          rounds: current.rounds.map((round) =>
            round.id === roundId
              ? {
                  ...round,
                  teeTimes: round.teeTimes.map((tee) =>
                    tee.id === teeTimeId ? { ...tee, time } : tee
                  ),
                }
              : round
          ),
        }));
        persist((s) => persistTeeTime(s, teeTimeId, time));
      },

      updateMatch: (matchId, updates) => {
        setState((current) => ({
          ...current,
          matches: current.matches.map((match) =>
            match.id === matchId ? { ...match, ...updates } : match
          ),
        }));
        persist((s) => persistMatchUpdates(s, matchId, updates));
      },

      updateMatchPlayer: (matchId, side, index, playerId) => {
        const match = state.matches.find((item) => item.id === matchId);
        if (!match) return;

        const key = side === "A" ? "aPlayers" : "bPlayers";
        const updatedSide = [...match[key]];
        updatedSide[index] = playerId;

        const aPlayers = side === "A" ? updatedSide : match.aPlayers;
        const bPlayers = side === "B" ? updatedSide : match.bPlayers;

        setState((current) => ({
          ...current,
          matches: current.matches.map((item) =>
            item.id === matchId ? { ...item, aPlayers, bPlayers } : item
          ),
        }));
        persist((s) => persistMatchPlayers(s, matchId, aPlayers, bPlayers));
      },

      // A draw sets both sides at once. Doing it with updateMatchPlayer (one
      // call per side per seat) fired overlapping delete-then-insert writes:
      // the stale one won, so a locked draw often never reached the database.
      setMatchPlayers: (matchId, aPlayers, bPlayers) => {
        setState((current) => ({
          ...current,
          matches: current.matches.map((item) => (item.id === matchId ? { ...item, aPlayers, bPlayers } : item)),
        }));
        return persist((s) => persistMatchPlayers(s, matchId, aPlayers, bPlayers));
      },

      updateManualMatchResult: (matchId, result) => {
        setState((current) => ({
          ...current,
          matches: current.matches.map((match) =>
            match.id === matchId ? { ...match, manualResult: result } : match
          ),
        }));
        persist((s) => persistManualResult(s, matchId, result));
      },

      updateScoringSettings: (updates) => {
        setState((current) => ({
          ...current,
          scoringSettings: { ...current.scoringSettings, ...updates },
        }));
        persist((s) => persistScoringSettings(s, tripId, updates));
      },

      upsertScore: (score) => {
        setState((current) => {
          const exists = current.scores.some(
            (item) =>
              item.roundId === score.roundId && item.playerId === score.playerId
          );
          const round = current.rounds.find((r) => r.id === score.roundId);
          const needsStamp = round != null && !round.firstScoreAt;
          const nowISO = new Date().toISOString();
          return {
            ...current,
            rounds: needsStamp
              ? current.rounds.map((r) =>
                  r.id === score.roundId ? { ...r, firstScoreAt: nowISO } : r
                )
              : current.rounds,
            scores: exists
              ? current.scores.map((item) =>
                  item.roundId === score.roundId &&
                  item.playerId === score.playerId
                    ? score
                    : item
                )
              : [...current.scores, score],
          };
        });
        const saved = persist((s) => upsertScoreRow(s, score));
        void persist((s) => stampFirstScoreAt(s, score.roundId, new Date().toISOString()));
        return saved;
      },

      castVote: ({ roundId, awardKey, nomineePlayer, voterAccount }) => {
        setState((current) => {
          const others = current.votes.filter(
            (v) =>
              !(
                v.roundId === roundId &&
                v.awardKey === awardKey &&
                v.voterAccount === voterAccount
              )
          );
          return {
            ...current,
            votes: [
              ...others,
              { roundId, awardKey, voterAccount, nomineePlayer },
            ],
          };
        });
        persist((s) =>
          castVoteRow(s, {
            tripId,
            roundId,
            awardKey,
            voterAccount,
            nomineePlayer,
          })
        );
      },

      setVotingEnabled: (enabled) => {
        setState((current) => ({ ...current, votingEnabled: enabled }));
        persist((s) => persistVotingEnabled(s, tripId, enabled));
      },

      markRoundSeen: (roundId, accountId) => {
        setState((current) =>
          current.seenRounds.includes(roundId)
            ? current
            : { ...current, seenRounds: [...current.seenRounds, roundId] }
        );
        persist((s) => markRoundSeenRow(s, accountId, roundId));
      },

      endTournament: () => {
        const nowISO = new Date().toISOString();
        setState((current) => ({
          ...current,
          trip: { ...current.trip, wrappedAt: nowISO },
        }));
        persist((s) => persistTripUpdates(s, tripId, { wrappedAt: nowISO }));
      },

      reopenTournament: () => {
        setState((current) => ({
          ...current,
          trip: { ...current.trip, wrappedAt: null },
        }));
        persist((s) => persistTripUpdates(s, tripId, { wrappedAt: null }));
      },

      upsertGroupScore: (input) => {
        const next: GroupScore = {
          matchId: input.matchId,
          side: input.side,
          frontNineScore: input.frontNineScore,
          grossScore: input.grossScore,
        };
        setState((current) => {
          const exists = current.groupScores.some(
            (item) => item.matchId === input.matchId && item.side === input.side
          );
          return {
            ...current,
            groupScores: exists
              ? current.groupScores.map((item) =>
                  item.matchId === input.matchId && item.side === input.side
                    ? next
                    : item
                )
              : [...current.groupScores, next],
          };
        });
        persist((s) => upsertGroupScoreRow(s, input));
      },

      addPlayer: (player) => {
        // Structural insert: persist then reload to pick up the real player ID.
        persist(async (s) => {
          await insertPlayer(
            s,
            tripId,
            player,
            teamDbIdsRef.current,
            state.players.length + 1
          );
          await reload();
        });
      },

      removePlayer: (playerId) => {
        setState((current) => ({
          ...current,
          players: current.players.filter((p) => p.id !== playerId),
          scores: current.scores.filter((sc) => sc.playerId !== playerId),
          matches: current.matches.map((m) => ({
            ...m,
            aPlayers: m.aPlayers.filter((id) => id !== playerId),
            bPlayers: m.bPlayers.filter((id) => id !== playerId),
          })),
          rounds: current.rounds.map((r) => ({
            ...r,
            teeTimes: r.teeTimes.map((tt) => ({
              ...tt,
              players: tt.players.filter((id) => id !== playerId),
            })),
          })),
        }));
        persist(async (s) => {
          await deletePlayerRow(s, playerId);
          await reload();
        });
      },

      addCourse: (course) => {
        persist(async (s) => {
          await insertCourse(s, tripId, course);
          await reload();
        });
      },

      addRound: (round, teeTimes) => {
        const nextNumber =
          state.rounds.reduce(
            (max, item) => Math.max(max, item.roundNumber),
            0
          ) + 1;
        persist(async (s) => {
          const newRoundId = await insertRound(s, tripId, {
            ...round,
            roundNumber: nextNumber,
          });
          if (teeTimes && teeTimes.length > 0) {
            for (let i = 0; i < teeTimes.length; i += 1) {
              const tee = teeTimes[i];
              const teeId = await insertTeeTime(s, newRoundId, tee.time, i + 1);
              if (tee.players.length > 0) {
                await setTeeTimePlayersRows(s, teeId, tee.players);
              }
            }
          }
          await reload();
        });
      },

      deleteRound: (roundId) => {
        // Optimistic removal; reload reconciles.
        setState((current) => {
          const rounds = current.rounds.filter((r) => r.id !== roundId);
          return {
            ...current,
            trip: { ...current.trip, totalPoints: sumRoundPoints(rounds) },
            rounds,
            matches: current.matches.filter((m) => m.roundId !== roundId),
            scores: current.scores.filter((sc) => sc.roundId !== roundId),
            currentRoundId:
              current.currentRoundId === roundId
                ? rounds[0]?.id ?? ""
                : current.currentRoundId,
          };
        });
        persist(async (s) => {
          await deleteRoundRow(s, roundId);
          await reload();
        });
      },

      addTeeTime: (roundId, time) => {
        persist(async (s) => {
          const round = state.rounds.find((r) => r.id === roundId);
          const sortOrder = (round?.teeTimes.length ?? 0) + 1;
          await insertTeeTime(s, roundId, time, sortOrder);
          await reload();
        });
      },

      deleteTeeTime: (roundId, teeTimeId) => {
        setState((current) => ({
          ...current,
          rounds: current.rounds.map((r) =>
            r.id === roundId
              ? {
                  ...r,
                  teeTimes: r.teeTimes.filter((tt) => tt.id !== teeTimeId),
                }
              : r
          ),
        }));
        persist(async (s) => {
          await deleteTeeTimeRow(s, teeTimeId);
          await reload();
        });
      },

      setTeeTimePlayers: (roundId, teeTimeId, playerIds) => {
        setState((current) => ({
          ...current,
          rounds: current.rounds.map((r) =>
            r.id === roundId
              ? {
                  ...r,
                  teeTimes: r.teeTimes.map((tt) =>
                    tt.id === teeTimeId ? { ...tt, players: playerIds } : tt
                  ),
                }
              : r
          ),
        }));
        persist((s) => setTeeTimePlayersRows(s, teeTimeId, playerIds));
      },

      resetState: () => {
        if (supabaseRef.current) {
          void reload();
        } else {
          setState(initialTripState);
        }
      },
    };
  }, [
    state,
    loading,
    error,
    saving,
    saveError,
    saveTick,
    activeJoinCode,
    enterCode,
    exitTrip,
    persist,
    reload,
  ]);

  return (
    <TripStateContext.Provider value={value}>
      {children}
    </TripStateContext.Provider>
  );
}

export function useTripState() {
  const context = useContext(TripStateContext);

  if (!context) {
    throw new Error("useTripState must be used inside TripStateProvider");
  }

  return context;
}
