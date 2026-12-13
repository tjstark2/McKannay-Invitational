"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { useViewer } from "@/features/trip/state/ViewerContext";
import { useAuth } from "@/features/auth/AuthContext";
import { PlayerAvatar } from "@/features/avatar/PlayerAvatar";
import { loadCourseHoles, loadCourseTees, imageToBase64, type CourseHole } from "@/lib/supabase/courseHoles";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { RoundConfirm } from "@/features/trip/screens/RoundConfirm";
import { detectCallouts, clearsSnowman, type Callout } from "@/features/trip/scoring/callouts";
import { scoreOptions, TONE_CLASS } from "@/features/trip/scoring/scoreLabels";
import {
  detectCloseAtTurn,
  detectLeadChange,
  standingFromHoles,
} from "@/features/trip/scoring/matchMoments";
import { recordMoment, clearSnowman } from "@/lib/supabase/moments";
import { sendMessage, deleteMessage } from "@/lib/supabase/clubhouse";
import { authedPost, notify } from "@/lib/notify";
import { dequeueScore, enqueueScore, pendingScores } from "@/lib/offlineScores";
import { useOfflineScores } from "@/features/trip/scoring/useOfflineScores";
import { LiveLeaderboard } from "@/features/trip/screens/LiveLeaderboard";
import { RoundGameBoards } from "@/features/trip/screens/GameBoards";
import { gameMoments } from "@/features/trip/scoring/gameMoments";
import { holesInPlay } from "@/features/trip/scoring/strokeIndex";
import {
  capScore,
  cardStrokes,
  computeRound,
  fullStrokes,
  gameFor,
  isTeamBall,
  alternateTeeOff,
  matchHeadline,
  matchState,
  nassauLine,
  pickUpScore,
  stablefordPoints,
  strokesSentence,
  type HolePick,
  type RoundInput,
} from "@/features/trip/scoring/engine";
import { useRoundEngine } from "@/features/trip/scoring/useRoundEngine";
import { useLiveRound } from "@/features/trip/scoring/useLiveRound";
import { RoundHowItWorks } from "@/features/trip/screens/RoundHowItWorks";
import { isOverlayOpen, setOverlayOpen } from "@/features/trip/tour/overlayState";

type HoleScore = { playerId: string; hole: number; strokes: number };

export function HoleByHoleEntry({ roundId }: { roundId: string }) {
  const { trip, players } = useTripState();
  const { canManage } = useViewer();
  const { user } = useAuth();
  // Organizers can jump to any group to fix a card, including after signing.
  const [adminTeeTimeId, setAdminTeeTimeId] = useState<string | null>(null);
  const { online, pending, syncing, sync, refreshCount } = useOfflineScores(roundId);

  const [round, setRound] = useState<RoundSetup | null>(null);
  const [holes, setHoles] = useState<CourseHole[]>([]);
  const [tee, setTee] = useState<{ rating: number | null; slope: number | null } | null>(null);
  const [coursePar, setCoursePar] = useState<number | null>(null);
  const [scores, setScores] = useState<HoleScore[]>([]);
  // Which hole is on screen. Set to the first hole still missing a score once
  // the card loads - returning to a round used to drop you back on hole 1 even
  // with three holes already confirmed, which looked like being stuck.
  const [current, setCurrent] = useState(1);
  const resumedRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [celebration, setCelebration] = useState<Callout | null>(null);
  // Two players can both earn a takeover on the same hole. They queue up and
  // wait their turn rather than the second one replacing the first before you
  // have read it.
  const [celebrationQueue, setCelebrationQueue] = useState<Callout[]>([]);
  // Tell other takeovers (awards reveal, tour) the screen is taken.
  useEffect(() => {
    setOverlayOpen("scoreCelebration", Boolean(celebration));
    return () => setOverlayOpen("scoreCelebration", false);
  }, [celebration]);
  // Birdies clear themselves after a few seconds so the scorer isn't tapping
  // through a takeover per player per hole. Aces, eagles and snowmen still wait
  // for a tap - those are the moments worth stopping for.
  useEffect(() => {
    if (!celebration) return;
    const k = celebration.key;
    if (k === "ace" || k === "snowman" || k === "eagle" || k === "albatross") return;
    const t = setTimeout(() => {
      setCelebrationQueue((q) => {
        setCelebration(q[0] ?? null);
        return q.slice(1);
      });
    }, 3500);
    return () => clearTimeout(t);
  }, [celebration]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoReview, setPhotoReview] = useState<
    { name: string; playerId: string; holes: { hole: number; strokes: number }[] }[] | null
  >(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const loadedOnceRef = useRef(false);
  // Scores typed for the hole on screen, held locally until confirmed.
  const [draft, setDraft] = useState<Record<string, number>>({});
  // Which row has the "more than the buttons" stepper open.
  const [typing, setTyping] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmedHoles, setConfirmedHoles] = useState<number[]>([]);
  // "Clear this hole" asks once before it deletes anything.
  const [clearAsk, setClearAsk] = useState<number | null>(null);
  // On a completed card the hole entry is hidden behind a button so signing is
  // the obvious next step.
  const [showAllHoles, setShowAllHoles] = useState(false);

  const load = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    // Only block the screen on the FIRST load. After that keep showing the card
    // we already have and refresh underneath - otherwise going offline mid-round
    // replaces a working scorecard with a spinner that never resolves.
    if (!loadedOnceRef.current) setLoading(true);
    try {
    const setups = await loadRoundSetups(supabase, trip.id);
    const r = setups.find((x) => x.id === roundId) ?? null;
    setRound(r);
    if (r?.courseId) {
      const [hs, tees] = await Promise.all([
        loadCourseHoles(supabase, r.courseId),
        loadCourseTees(supabase, r.courseId),
      ]);
      setHoles(hs);
      setCoursePar(hs.reduce((sum, h) => sum + h.par, 0) || null);
      const chosen = tees.find((t) => t.id === r.teeId) ?? tees[0] ?? null;
      setTee(chosen ? { rating: chosen.rating, slope: chosen.slope } : null);
    }
    const { data } = await supabase
      .from("hole_scores")
      .select("player_id,hole_number,strokes")
      .eq("round_id", roundId);
    setScores(
      ((data ?? []) as Record<string, unknown>[]).map((s) => ({
        playerId: s.player_id as string,
        hole: s.hole_number as number,
        strokes: s.strokes as number,
      }))
    );
    } catch {
      // Offline or a flaky connection. Whatever is already on screen stays put,
      // and the offline queue keeps accepting scores.
    } finally {
      loadedOnceRef.current = true;
      setLoading(false);
    }
  }, [roundId, trip.id]);

  useEffect(() => {
    load();
  }, [load]);

  // A fresh hole starts with an empty draft; any score already saved shows
  // through because the buttons fall back to it.
  useEffect(() => {
    setDraft({});
  }, [current]);


  // Which tee time am I in? Anyone in the group can enter for anyone in it.
  const myPlayer = players.find((p) => p.accountId && p.accountId === user?.id);
  const myTeeTime = useMemo(() => {
    if (!round) return null;
    if (canManage && adminTeeTimeId) {
      return round.teeTimes.find((t) => t.id === adminTeeTimeId) ?? null;
    }
    if (!myPlayer) return null;
    return round.teeTimes.find((t) => t.playerIds.includes(myPlayer.id)) ?? null;
  }, [round, myPlayer, canManage, adminTeeTimeId]);

  const groupPlayers = useMemo(() => {
    const ids = myTeeTime?.playerIds ?? [];
    return ids.map((id) => players.find((p) => p.id === id)).filter(Boolean) as typeof players;
  }, [myTeeTime, players]);

  const playable = useMemo(
    () =>
      round
        ? holesInPlay(holes, (round.holesCount === 9 ? 9 : 18) as 9 | 18, round.nine)
        : [],
    [holes, round]
  );

  // The scoring engine's input for this round (locked handicaps, each group's
  // game, picks, tees, the max-score cap), with this phone's own scores on top
  // so the card reacts the moment a number is tapped.
  const eng = useRoundEngine(roundId);
  const liveRound = useLiveRound();
  const [pickOverrides, setPickOverrides] = useState<Record<string, string>>({});
  const groupIds = useMemo(() => groupPlayers.map((p) => p.id), [groupPlayers]);
  const withScores = useCallback(
    (list: HoleScore[]): RoundInput | null => {
      if (!eng.input) return null;
      const picks: HolePick[] = (eng.input.picks ?? []).filter(
        (pk) => !pickOverrides[`${pk.matchId}|${pk.side}|${pk.hole}|${pk.kind}`]
      );
      for (const [k, playerId] of Object.entries(pickOverrides)) {
        const [matchId, side, hole, kind] = k.split("|");
        picks.push({ matchId, side: side as "A" | "B", hole: Number(hole), kind: kind as "ball" | "drive", playerId });
      }
      return {
        ...eng.input,
        picks,
        holeScores: list.map((x) => ({ roundId, playerId: x.playerId, hole: x.hole, strokes: x.strokes })),
      };
    },
    [eng.input, pickOverrides, roundId]
  );
  // Scores entered on another phone (a second scorer in the group, or an
  // organizer fixing a hole) arrive through the live round. Merge them in -
  // the card used to load once and then only knew its own taps, so two phones
  // drifted apart and a stale re-save could undo someone else's fix. Anything
  // still waiting in this phone's offline queue wins.
  useEffect(() => {
    if (liveRound.round?.id !== roundId) return;
    const server = liveRound.holeScores.filter((x) => x.roundId === roundId);
    if (server.length === 0) return;
    const queued = new Set(pendingScores(roundId).map((q) => `${q.playerId}|${q.hole}`));
    setScores((prev) => {
      const map = new Map(prev.map((x) => [`${x.playerId}|${x.hole}`, x]));
      let changed = false;
      for (const x of server) {
        const k = `${x.playerId}|${x.hole}`;
        if (queued.has(k)) continue;
        const cur = map.get(k);
        if (!cur || cur.strokes !== x.strokes) {
          map.set(k, { playerId: x.playerId, hole: x.hole, strokes: x.strokes });
          changed = true;
        }
      }
      return changed ? [...map.values()] : prev;
    });
  }, [liveRound.round?.id, liveRound.holeScores, roundId]);
  // A different round, or the phone was asleep: re-read on the way back in.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const localInput = useMemo(() => withScores(scores), [withScores, scores]);
  const game = localInput && groupIds.length ? gameFor(localInput, groupIds[0]) : null;
  const myMatches = useMemo(
    () =>
      localInput
        ? localInput.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].some((id) => groupIds.includes(id)))
        : [],
    [localInput, groupIds]
  );
  const strokesMap = useMemo(() => (localInput ? cardStrokes(localInput, groupIds) : {}), [localInput, groupIds]);
  const fullMap = useMemo(() => (localInput ? fullStrokes(localInput) : {}), [localInput]);
  const maxScore = localInput?.maxScore ?? "none";
  const roundRes = useMemo(() => (localInput ? computeRound(localInput) : null), [localInput]);
  // The card as it would be with the numbers just tapped - for "whose score counts".
  const draftInput = useMemo(() => {
    if (!localInput) return null;
    const ids = Object.keys(draft);
    if (ids.length === 0) return localInput;
    return {
      ...localInput,
      holeScores: [
        ...localInput.holeScores.filter((x) => !(x.hole === current && ids.includes(x.playerId))),
        ...ids.map((pid) => ({ roundId, playerId: pid, hole: current, strokes: draft[pid] })),
      ],
    };
  }, [localInput, draft, current, roundId]);

  /** Save whose ball counted / whose drive was used. Shown at once, synced after. */
  async function savePick(matchId: string, side: "A" | "B", hole: number, playerId: string, kind: "ball" | "drive") {
    setPickOverrides((o) => ({ ...o, [`${matchId}|${side}|${hole}|${kind}`]: playerId }));
    const sb = getSupabaseClient();
    if (!sb) return;
    const { error: e } = await sb.from("hole_picks").upsert(
      { match_id: matchId, side, hole, kind, player_id: playerId, round_id: roundId, trip_id: trip.id, updated_at: new Date().toISOString() },
      { onConflict: "match_id,side,hole,kind" }
    );
    if (e) setError("That pick didn't save - check your signal and tap it again.");
    else liveRound.refresh();
  }
  const isScramble = game?.format === "scramble";
  /** Formats with "whose drive" picks: scramble and shamble. */
  const hasDrivePick = isScramble || game?.format === "shamble";
  const isAlt = game?.format === "alternate_shot";
  /** One ball per side: one score row per side. */
  const isSideBall = isScramble || isAlt;
  const isStableford = game?.format === "stableford";
  const firstHole = playable[0]?.hole ?? 1;

  const scoreFor = (pid: string, hole: number) =>
    scores.find((s) => s.playerId === pid && s.hole === hole)?.strokes ?? null;

  const holeInfo = playable.find((h) => h.hole === current) ?? null;
  const holeIdx = playable.findIndex((h) => h.hole === current);
  const allInForHole = (hole: number) => groupPlayers.every((p) => scoreFor(p.id, hole) !== null);

  // Every earlier hole must be complete before moving on.
  const firstIncomplete = playable.find((h) => !allInForHole(h.hole));
  // Resume where the card actually is, once, after the first load.
  // A different group (an organizer switching cards) resumes its own card -
  // checked here, in the same effect, so the order of effects can't skip it.
  // The round is part of the key: switching rounds with the same group left
  // the card on the old round's hole (18) instead of hole 1.
  const groupKey = `${roundId}:${groupPlayers.map((p) => p.id).join(",")}`;
  const lastGroupRef = useRef(groupKey);
  useEffect(() => {
    if (lastGroupRef.current !== groupKey) {
      lastGroupRef.current = groupKey;
      resumedRef.current = false;
      setShowAllHoles(false);
      setDraft({});
    }
    if (resumedRef.current || loading || playable.length === 0) return;
    if (groupPlayers.length === 0) return;
    const next = playable.find(
      (h) => !groupPlayers.every((p) => scores.some((s) => s.playerId === p.id && s.hole === h.hole))
    );
    setCurrent(next ? next.hole : playable[playable.length - 1].hole);
    resumedRef.current = true;
  }, [loading, playable, groupPlayers, scores, groupKey]);

  const canAdvance = holeInfo ? allInForHole(holeInfo.hole) : false;
  const completedHoles = playable.filter((h) => allInForHole(h.hole)).length;

  // Auto-advance: once every score on the hole is in, the card saves and moves
  // on after a moment - no "Confirm hole" tap. Holding (or changing a number)
  // stops it. Rounds with a partner/drive rule wait for the pick instead.
  const [hold, setHold] = useState(false);
  const [autoPending, setAutoPending] = useState(false);
  useEffect(() => {
    setHold(false);
  }, [draft]);
  useEffect(() => {
    // Only wait for a pick when someone has to make one: the team picks, or a
    // scramble/shamble drive. With "App picks" the app counts the better net
    // and locks a partner in by itself, so the hole saves and moves on.
    const ruleOn = Boolean(game && game.minUses > 0 && (hasDrivePick || game.partnerPick === "team")) || (isAlt && current === firstHole);
    const all = groupPlayers.length > 0 && groupPlayers.every((p) => (draft[p.id] ?? scoreFor(p.id, current)) != null);
    const changed = groupPlayers.some((p) => draft[p.id] != null && draft[p.id] !== scoreFor(p.id, current));
    // The stepper is open: they're still counting - wait for Done.
    if (ruleOn || hold || confirming || !all || !changed || typing !== null) {
      setAutoPending(false);
      return;
    }
    setAutoPending(true);
    const t = setTimeout(() => {
      setAutoPending(false);
      void confirmHole(current);
    }, 1500);
    return () => clearTimeout(t);
    // confirmHole reads the latest state when it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, hold, confirming, current, groupPlayers, scores, game, typing]);
  useEffect(() => {
    setTyping(null);
  }, [current]);

  /**
   * Write one score. Deliberately silent: no callouts, no pushes, no clubhouse
   * post. Those belong to confirmHole, which runs once the whole hole has been
   * confirmed - otherwise a mistyped 1 fires a hole-in-one notification that
   * cannot be recalled, and deleting the score leaves the leaderboard wrong.
   *
   * Returns whether the database accepted it, so the caller can tell the
   * difference between "saved" and "queued because we are offline".
   */
  const refusedRef = useRef(false);
  async function saveScore(pid: string, hole: number, strokes: number): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (!supabase) return false;
    // Was there already a score here? Distinguishes a fix from a first entry.
    const wasScored = scores.some((s) => s.playerId === pid && s.hole === hole);
    const previous = scores.find((s) => s.playerId === pid && s.hole === hole)?.strokes ?? null;
    setScores((prev) => {
      const rest = prev.filter((s) => !(s.playerId === pid && s.hole === hole));
      return [...rest, { playerId: pid, hole, strokes }];
    });
    setBusy(true);
    // Write it down locally first. If the network is gone - and on a golf
    // course it will be - the score is still safe and syncs on reconnect.
    const ticket = enqueueScore({
      roundId,
      playerId: pid,
      hole,
      strokes,
      enteredBy: user?.id ?? null,
    });
    refreshCount();

    const { error: e } = await supabase.from("hole_scores").upsert(
      {
        round_id: roundId,
        player_id: pid,
        hole_number: hole,
        strokes,
        entered_by: user?.id ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "round_id,player_id,hole_number" }
    );
    setBusy(false);
    if (e) {
      // A refusal is permanent - the card is confirmed or the round is closed.
      // Put the old number back and say why, instead of showing a score the
      // database never took (and retrying it forever from the offline queue).
      // 42501 is the database saying this phone can't score that player -
      // usually they were moved to another group. Retrying won't change that.
      const notAllowed = e.code === "42501" || /row-level security/i.test(e.message ?? "");
      const refused = notAllowed || e.code === "23514" || /signed|finished|locked/i.test(e.message ?? "");
      if (refused) {
        dequeueScore({ roundId, playerId: pid, hole }, ticket);
        setScores((prev) => {
          const rest = prev.filter((s) => !(s.playerId === pid && s.hole === hole));
          return previous == null ? rest : [...rest, { playerId: pid, hole, strokes: previous }];
        });
        setDraft({});
        setError(
          notAllowed
            ? "You can only score players in your own group. If the groups just changed, close and reopen the round, or ask an organizer."
            : /signed/i.test(e.message ?? "")
            ? "That card is confirmed - only an organizer can change it now."
            : e.message
        );
        refusedRef.current = true;
        refreshCount();
        return false;
      }
      // Still queued, so don't alarm anyone - just say what's happening.
      setError(null);
      refreshCount();
      return false;
    }
    dequeueScore({ roundId, playerId: pid, hole }, ticket);
    refreshCount();

    return true;
  }

  /**
   * Everything that should happen ONCE, after a hole has been confirmed and
   * written: callouts, pushes, the clubhouse post, the snowman, match-state
   * moments and the published total.
   *
   * Keeping this out of saveScore is the whole point. Previously each keystroke
   * fired its own notifications, so a mistyped 1 sent a hole-in-one push that
   * could not be taken back, and correcting the score left the leaderboard
   * showing the old one.
   */
  /**
   * Everything that should happen ONCE, after a hole has been confirmed and
   * written: callouts, pushes, the clubhouse post, the snowman, match-state
   * moments and the published totals.
   *
   * Keeping this out of saveScore is the whole point. Previously every
   * keystroke fired its own notifications, so a mistyped 1 sent a hole-in-one
   * push that could not be taken back, and correcting the score left the
   * leaderboard showing the old one.
   */
  /** Lead changes / turn moments a hole produces for one match. */
  function matchMomentsFor(m: (typeof myMatches)[number], list: HoleScore[], hole: number) {
    const before = withScores(list.filter((x) => x.hole !== hole));
    const after = withScores(list);
    if (!before || !after) return [];
    const b = matchState(before, m);
    const a = matchState(after, m);
    // Nassau is match play too: lead changes count.
    if (a.style === "stroke" || a.thru <= b.thru) return [];
    const nameOf = (id: string) => players.find((x) => x.id === id)?.name ?? "";
    const teamAName = m.aPlayers.map(nameOf).join(" & ");
    const teamBName = m.bPlayers.map(nameOf).join(" & ");
    return [
      detectLeadChange(b.standing, a.standing, teamAName, teamBName, hole, (b.status === "live" || b.status === "dormie") && (a.status === "halved" || a.status === "final" || a.status === "won")),
      detectCloseAtTurn(a.thru, a.standing, teamAName, teamBName),
    ].filter((x): x is NonNullable<typeof x> => Boolean(x));
  }

  /** The callouts one player's score on a hole produces (credited to the pair on a shared ball). */
  function calloutsFor(pid: string, hole: number, strokes: number, list: HoleScore[]): Callout[] {
    const par = playable.find((h) => h.hole === hole)?.par;
    const who = players.find((p) => p.id === pid);
    if (!par || !who) return [];
    const sideIds = isSideBall
      ? (() => {
          const m = myMatches.find((x) => x.aPlayers.includes(pid) || x.bPlayers.includes(pid));
          return m ? (m.aPlayers.includes(pid) ? m.aPlayers : m.bPlayers) : [pid];
        })()
      : [pid];
    const name = sideIds.length > 1 ? sideIds.map((id) => players.find((x) => x.id === id)?.name ?? "").filter(Boolean).join(" & ") : who.name;
    const mine = list
      .filter((x) => x.playerId === pid && x.hole !== hole)
      .map((x) => ({ hole: x.hole, par: playable.find((h) => h.hole === x.hole)?.par ?? 4, strokes: x.strokes }));
    return detectCallouts({ playerName: name, hole, par, strokes, roundScores: [...mine, { hole, par, strokes }] });
  }

  /**
   * A hole was fixed after it went in. Take back what the old score said and
   * the new one doesn't: the feed post ("Leo snowmanned hole 13"), the
   * moment behind the takeover and the snowman hat, and a lead change that
   * never happened. Pushes already sent can't be recalled. Returns what the
   * old score posted, so the new one doesn't post the same line twice.
   */
  async function retractFixedHole(
    hole: number,
    fixed: { pid: string; strokes: number | null; old: number }[],
    oldList: HoleScore[],
    newList: HoleScore[]
  ): Promise<Set<string>> {
    const posted = new Set<string>();
    const supabase = getSupabaseClient();
    if (!supabase || fixed.length === 0) return posted;
    const stale: string[] = [];
    for (const f of fixed) {
      const was = calloutsFor(f.pid, hole, f.old, oldList);
      // Cleared (no new score): everything the old one said goes.
      const now = new Set(f.strokes == null ? [] : calloutsFor(f.pid, hole, f.strokes, newList).map((c) => c.text));
      for (const c of was) {
        if (now.has(c.text)) {
          posted.add(c.text);
          continue;
        }
        stale.push(c.text);
        if (c.level === "takeover" || c.snowman) {
          try {
            await supabase
              .from("round_moments")
              .update({ active: false })
              .eq("round_id", roundId)
              .eq("player_id", f.pid)
              .eq("hole", hole)
              .eq("kind", c.key);
          } catch {
            /* non-blocking */
          }
          if (c.snowman && typeof window !== "undefined") window.dispatchEvent(new Event("tb-snowmen-changed"));
        }
      }
    }
    for (const m of myMatches) {
      const was = matchMomentsFor(m, oldList, hole);
      const now = new Set(matchMomentsFor(m, newList, hole).map((mo) => mo.text));
      for (const mo of was) {
        if (now.has(mo.text)) posted.add(mo.text);
        else stale.push(mo.text);
      }
    }
    if (stale.length > 0) {
      try {
        const { data } = await supabase
          .from("trip_messages")
          .select("id,body")
          .eq("trip_id", trip.id)
          .eq("round_id", roundId)
          .eq("hole", hole)
          .eq("kind", "callout")
          .is("deleted_at", null)
          .in("body", stale);
        for (const row of (data ?? []) as { id: string }[]) {
          try {
            await deleteMessage(supabase, row.id);
          } catch {
            /* someone else's post and not an organizer - leave it */
          }
        }
      } catch {
        /* non-blocking */
      }
    }
    return posted;
  }

  async function runHoleEffects(
    hole: number,
    entered: { pid: string; strokes: number; wasScored: boolean }[],
    listAfter: HoleScore[],
    skipTexts?: Set<string>
  ) {
    const bigMoments: Callout[] = [];
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const par = playable.find((h) => h.hole === hole)?.par;

    // The first score of the round starts the voting clock.
    try {
      await supabase
        .from("rounds")
        .update({ first_score_at: new Date().toISOString() })
        .eq("id", roundId)
        .is("first_score_at", null);
    } catch {
      /* non-blocking */
    }

    const others = players
      .map((p) => p.accountId)
      .filter((id): id is string => Boolean(id) && id !== user?.id);

    for (const { pid, strokes, wasScored } of entered) {
      const who = players.find((p) => p.id === pid);
      if (!who || !par) continue;

      // Publish the total once this player's card is complete, so the
      // standings and the awards vote see it.
      const mineAll = listAfter.filter(
        (x) => x.playerId === pid && playable.some((h) => h.hole === x.hole)
      );
      if (mineAll.length === playable.length && playable.length > 0) {
        // The total that counts - after the max-score cap - the same number
        // the confirm screen and the server write, so it doesn't change
        // when the card is signed.
        const counted = (x: HoleScore) =>
          capScore(x.strokes, playable.find((h) => h.hole === x.hole)?.par ?? 4, fullMap[pid]?.[x.hole] ?? 0, maxScore);
        const gross = mineAll.reduce((sum, x) => sum + counted(x), 0);
        // The database wants a front nine with every total. A 9-hole round
        // (front or back) uses its whole total, as the server does.
        const frontHoles = mineAll.filter((x) => x.hole <= 9);
        const front = playable.length <= 9 || frontHoles.length === 0
          ? gross
          : frontHoles.reduce((sum, x) => sum + counted(x), 0);
        try {
          await supabase.from("score_entries").upsert(
            {
              round_id: roundId,
              player_id: pid,
              gross_score: gross,
              front_nine_score: front,
              entered_by: user?.id ?? null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "round_id,player_id" }
          );
        } catch {
          /* the hole scores are safe either way */
        }
      }

      // An organizer changing someone else's existing score should say so.
      if (canManage && user?.id && who.accountId && who.accountId !== user.id && wasScored) {
        void notify({
          userIds: [who.accountId],
          title: trip.name,
          message: `An organizer updated your hole ${hole} score to ${strokes}.`,
          category: "essential",
          url: `/t/${trip.joinCode}`,
        });
      }

      // Callouts for this player on this hole.
      const mine = listAfter
        .filter((x) => x.playerId === pid && x.hole !== hole)
        .map((x) => ({
          hole: x.hole,
          par: playable.find((h) => h.hole === x.hole)?.par ?? 4,
          strokes: x.strokes,
        }));
      // A scramble or alternate shot is the pair's ball - credit the pair.
      const sideIds = isSideBall
        ? (() => {
            const m = myMatches.find((x) => x.aPlayers.includes(pid) || x.bPlayers.includes(pid));
            return m ? (m.aPlayers.includes(pid) ? m.aPlayers : m.bPlayers) : [pid];
          })()
        : [pid];
      const creditName =
        sideIds.length > 1 ? sideIds.map((id) => players.find((x) => x.id === id)?.name ?? "").filter(Boolean).join(" & ") : who.name;
      const events = detectCallouts({
        playerName: creditName,
        hole,
        par,
        strokes,
        roundScores: [...mine, { hole, par, strokes }],
      }).filter((c) => !(skipTexts?.has(c.text) ?? false));
      const big =
        events.find((c) => c.level === "takeover") ??
        events.find((c) => c.level === "celebrate");
      if (big) bigMoments.push(big);

      for (const c of events) {
        try {
          await sendMessage(supabase, {
            tripId: trip.id,
            userId: user?.id ?? "",
            body: c.text,
            kind: "callout",
            roundId,
            hole,
          });
        } catch {
          /* a callout failing must never block scoring */
        }
        // Aces, albatrosses, eagles (and birdies, for anyone who asked for
        // every moment) buzz the trip. A snowman stays in the Clubhouse feed
        // and on the scorer's screen - it was a push to everyone, every time.
        if ((c.level === "takeover" || c.level === "celebrate") && !c.snowman) {
          try {
            if (others.length > 0) {
              await notify({
                userIds: others,
                title: trip.name,
                message: c.text,
                category: "live_action",
                kind: c.key,
                url: `/t/${trip.joinCode}`,
                tripId: trip.id,
              });
            }
          } catch {
            /* never block scoring on a notification */
          }
        }
        if (c.level === "takeover" || c.snowman) {
          try {
            await recordMoment(supabase, {
              tripId: trip.id,
              roundId,
              playerId: pid,
              kind: c.key,
              hole,
              body: c.text,
              seenBy: user?.id ?? null,
            });
          } catch {
            /* non-blocking */
          }
        }
      }

      // Play your way out of the snowman. The threshold is tiered by handicap:
      // under 12 needs a birdie, 12-22 a par, above that a double bogey.
      if (!events.some((c) => c.snowman) && clearsSnowman(who.handicapIndex, strokes, par)) {
        try {
          await clearSnowman(supabase, trip.id, pid);
          // Nudge the avatars in case the realtime update is missed - the
          // provider reloads on any round_moments change, but a dropped socket
          // would otherwise leave the snowman on screen until a reload.
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("tb-snowmen-changed"));
          }
        } catch {
          /* non-blocking */
        }
      }
    }

    // Never stack a takeover on another one (a vote sheet or awards reveal) -
    // the callouts still land in the Clubhouse feed.
    if (bigMoments.length > 0 && !isOverlayOpen("postRoundGate")) {
      setCelebration(bigMoments[0]);
      setCelebrationQueue(bigMoments.slice(1));
    }

    // Match moments (lead changes, close at the turn), from the engine - per
    // match, with the match's own strokes and game.
    const before = withScores(listAfter.filter((x) => x.hole !== hole));
    const after = withScores(listAfter);
    if (before && after) {
      for (const m of myMatches) {
        // A fixed hole whose moment didn't change was already posted.
        const moments = matchMomentsFor(m, listAfter, hole).filter((mo) => !(skipTexts?.has(mo.text) ?? false));
        // Lead changes and the turn matter to the people in this match - the
        // feed tells everyone else. (Every match used to buzz every phone.)
        const inMatch = players
          .filter((p) => m.aPlayers.includes(p.id) || m.bPlayers.includes(p.id))
          .map((p) => p.accountId)
          .filter((id): id is string => Boolean(id) && id !== user?.id);
        for (const mo of moments) {
          try {
            await sendMessage(supabase, {
              tripId: trip.id,
              userId: user?.id ?? "",
              body: mo.text,
              kind: "callout",
              roundId,
              hole,
            });
          } catch {
            /* non-blocking */
          }
          try {
            if (inMatch.length > 0) {
              await notify({
                userIds: inMatch,
                title: trip.name,
                message: mo.text,
                category: "live_action",
                kind: mo.key,
                url: `/t/${trip.joinCode}`,
                tripId: trip.id,
              });
            }
          } catch {
            /* non-blocking */
          }
        }
      }
    }

    // Skins, Nassau legs and presses: one post each, from the engine. Only
    // the first time this hole goes in - fixing an old hole must not repost
    // every skin and leg after it.
    if (before && after && entered.every((e) => !e.wasScored)) {
      const moments = gameMoments(before, after, {
        matchIds: myMatches.map((m) => m.id),
        nameOf: (id) => players.find((x) => x.id === id)?.name ?? "Player",
      });
      for (const mo of moments) {
        try {
          await sendMessage(supabase, { tripId: trip.id, userId: user?.id ?? "", body: mo.text, kind: "callout", roundId, hole });
        } catch {
          /* never block scoring on the feed */
        }
      }
    }
  }

  /**
   * Take a hole back off the card - scores went in on the wrong hole. Deletes
   * the group's scores for it, takes back what they posted, and un-publishes
   * any card total that now has a hole missing.
   */
  async function clearHole(hole: number) {
    const supabase = getSupabaseClient();
    if (!supabase || confirming) return;
    setConfirming(true);
    setError(null);
    const ids = groupPlayers.map((p) => p.id);
    const fixed = ids
      .map((pid) => ({ pid, strokes: null, old: scoreFor(pid, hole) as number }))
      .filter((f) => f.old != null);
    const newList = scores.filter((x) => !(x.hole === hole && ids.includes(x.playerId)));
    const { error: delErr } = await supabase
      .from("hole_scores")
      .delete()
      .eq("round_id", roundId)
      .eq("hole_number", hole)
      .in("player_id", ids);
    if (delErr) {
      setError(/signed|finished|locked/i.test(delErr.message) ? "This card is signed or the round is finished - an organizer can reopen it." : "Couldn't clear the hole. Try again.");
      setConfirming(false);
      return;
    }
    try {
      await retractFixedHole(hole, fixed, scores, newList);
    } catch {
      /* non-blocking */
    }
    try {
      await supabase.from("score_entries").delete().eq("round_id", roundId).in("player_id", ids);
    } catch {
      /* non-blocking */
    }
    setScores(newList);
    setDraft({});
    setConfirmedHoles((prev) => prev.filter((h) => h !== hole));
    setConfirming(false);
    liveRound.refresh();
    void load();
  }

  /**
   * Confirm the hole: write all four scores, then run the effects once.
   * Nothing leaves this device until the person has said the hole is right.
   */
  async function confirmHole(hole: number) {
    if (confirming) return;
    const ids = groupPlayers.map((p) => p.id);
    // Fall back to what is already saved. Re-confirming a hole you scored
    // earlier means the draft only holds the values you just changed, and
    // requiring a draft entry for everyone made the button silently do nothing.
    const resolved = ids.map((pid) => ({
      pid,
      strokes: draft[pid] ?? scoreFor(pid, hole),
      wasScored: scores.some((x) => x.playerId === pid && x.hole === hole),
    }));
    if (resolved.some((r) => r.strokes == null)) return;
    setConfirming(true);
    setError(null);

    const entered = resolved as { pid: string; strokes: number; wasScored: boolean }[];

    // Two phones scoring one group: if another phone saved this hole since we
    // last saw it, don't silently write over it. Show their numbers and let
    // this scorer decide. The check never holds up saving: no signal, or a
    // slow one (2.5 seconds), and the score goes straight to this phone's
    // queue as before.
    const sbCheck = typeof navigator !== "undefined" && navigator.onLine === false ? null : getSupabaseClient();
    if (sbCheck) {
      const ask = sbCheck
        .from("hole_scores")
        .select("player_id,strokes,entered_by")
        .eq("round_id", roundId)
        .eq("hole_number", hole)
        .in("player_id", ids);
      const { data: live, error: liveErr } = await Promise.race([
        ask.then((r) => r),
        new Promise<{ data: null; error: { message: string } }>((res) =>
          setTimeout(() => res({ data: null, error: { message: "slow" } }), 2500)
        ),
      ]);
      if (!liveErr && live) {
        const theirs = (live as { player_id: string; strokes: number; entered_by: string | null }[]).filter(
          (r) => r.entered_by !== (user?.id ?? null) && r.strokes !== scoreFor(r.player_id, hole)
        );
        const clash = theirs.filter((r) => entered.some((e) => e.pid === r.player_id && e.strokes !== r.strokes));
        if (clash.length > 0) {
          setScores((prev) => [
            ...prev.filter((x) => !(x.hole === hole && theirs.some((t) => t.player_id === x.playerId))),
            ...theirs.map((t) => ({ playerId: t.player_id, hole, strokes: t.strokes })),
          ]);
          setDraft({});
          const nm = (id: string) => players.find((x) => x.id === id)?.name ?? "a player";
          setError(
            `Another phone just scored hole ${hole} (${clash.map((c) => `${nm(c.player_id)} ${c.strokes}`).join(", ")}). Their scores are showing now - change them only if they're wrong.`
          );
          setConfirming(false);
          return;
        }
      }
    }

    // Which of these are actually different from what is already saved?
    const changed = entered.filter((e) => scoreFor(e.pid, hole) !== e.strokes);

    refusedRef.current = false;
    for (const e of changed) {
      await saveScore(e.pid, hole, e.strokes);
    }
    // The database said no (a confirmed card): no callouts, stay on the hole.
    if (refusedRef.current) {
      setConfirming(false);
      return;
    }

    const listAfter: HoleScore[] = [
      ...scores.filter((x) => x.hole !== hole),
      ...entered.map((e) => ({ playerId: e.pid, hole, strokes: e.strokes })),
    ];

    // Only announce when something actually changed. Re-confirming an
    // untouched hole on the way forward used to re-fire every callout on it,
    // which is where the duplicate eagle and hole-in-one pushes came from.
    if (changed.length > 0) {
      // A scramble side shares one score - announce it once per side, not
      // once per player.
      const effects = isSideBall
        ? changed.filter((e) => myMatches.some((m) => m.aPlayers[0] === e.pid || m.bPlayers[0] === e.pid))
        : changed;
      // Fixing a hole that already went in: take back what the old score said.
      const fixed = (effects.length ? effects : changed)
        .filter((e) => e.wasScored)
        .map((e) => ({ pid: e.pid, strokes: e.strokes, old: scoreFor(e.pid, hole) as number }))
        .filter((f) => f.old != null);
      const alreadyPosted = fixed.length > 0 ? await retractFixedHole(hole, fixed, scores, listAfter) : undefined;
      await runHoleEffects(hole, effects.length ? effects : changed, listAfter, alreadyPosted);
    }
    setConfirming(false);
    setConfirmedHoles((prev) => (prev.includes(hole) ? prev : [...prev, hole]));
    // The round header ("thru 5", "2 up") reads the shared live round - pull
    // it now rather than waiting on the realtime echo, which can lag a hole.
    liveRound.refresh();

    // Straight on to the next hole - that is what you want standing on a tee.
    const idx = playable.findIndex((h) => h.hole === hole);
    if (idx >= 0 && idx < playable.length - 1) setCurrent(playable[idx + 1].hole);
    // The last hole has nowhere to move on to, so the saved values sat in the
    // draft and the button kept saying "Save changes to hole 18" after saving.
    else setDraft({});
  }

  async function readScorecard(file: File) {
    setPhotoBusy(true);
    setPhotoNote(null);
    setError(null);
    try {
      const { base64, mediaType } = await imageToBase64(file);
      const res = await authedPost("/api/parse-scores", {
        imageBase64: base64,
        mediaType,
        names: groupPlayers.map((p) => p.name),
        holes: playable.map((h) => h.hole),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Couldn't read that scorecard.");
      const mapped = (data.players as { name: string; holes: { hole: number; strokes: number }[] }[])
        .map((row) => {
          const match = groupPlayers.find((p) => p.name.toLowerCase() === row.name.toLowerCase());
          return match ? { name: match.name, playerId: match.id, holes: row.holes } : null;
        })
        .filter(Boolean) as { name: string; playerId: string; holes: { hole: number; strokes: number }[] }[];
      if (mapped.length === 0) throw new Error("Couldn't match anyone in your group to that card.");
      if ((data.unmatched as string[])?.length) {
        setPhotoNote(`Ignored rows that are not in your group: ${(data.unmatched as string[]).join(", ")}.`);
      }
      setPhotoReview(mapped);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that scorecard.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function applyPhotoScores() {
    if (!photoReview) return;
    for (const row of photoReview) {
      for (const h of row.holes) {
        await saveScore(row.playerId, h.hole, h.strokes);
      }
    }
    setPhotoReview(null);
  }

  if (loading) return <p className="text-sm text-slate-400">Loading the card…</p>;

  if (!round) {
    return (
      <div className="rounded-2xl border-[1.5px] border-amber-200 bg-amber-50 p-4">
        <p className="font-black text-amber-900">Can&apos;t load this round</p>
        <p className="mt-1 text-[13px] leading-5 text-amber-900">
          {online
            ? "Something went wrong fetching the card. Pull down to try again."
            : "You are offline and this round has not been opened on this phone yet. Get a signal once and it will work offline from then on."}
        </p>
      </div>
    );
  }
  if (!round) return <p className="text-sm text-slate-400">Round not found.</p>;
  if (holes.length === 0)
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
        This course has no hole data yet. An admin needs to add par and course handicap numbers in Manage My
        Tournament, under Courses, before hole-by-hole scoring can run.
      </div>
    );
  if (!myTeeTime)
    return canManage && (round?.teeTimes.length ?? 0) > 0 ? (
      <div className="rounded-2xl border border-sand-200 bg-white p-4">
        <p className="font-black text-ink">Pick a group to score</p>
        <p className="mt-1 text-[13px] leading-5 text-slate-600">
          You are not playing in this round, but as an organizer you can enter or
          fix any group&apos;s card.
        </p>
        <div className="mt-3 space-y-1.5">
          {(round?.teeTimes ?? []).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminTeeTimeId(t.id)}
              className="flex w-full items-center justify-between rounded-xl border-[1.5px] border-sand-200 bg-[#f7f6f1] px-3 py-2 text-left"
            >
              <span className="text-[13px] font-black text-ink">{t.time || "No time set"}</span>
              <span className="text-[13px] text-slate-500">
                {t.playerIds
                  .map((id) => players.find((p) => p.id === id)?.name)
                  .filter(Boolean)
                  .join(", ") || "Empty"}
              </span>
            </button>
          ))}
        </div>
      </div>
    ) : (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-900">
        You are not in a tee time for this round yet. An admin sets those in Manage tournament.
      </div>
    );

  const draftedCount = groupPlayers.filter(
    (p) => (draft[p.id] ?? scoreFor(p.id, current)) != null
  ).length;
  const allDrafted = groupPlayers.length > 0 && draftedCount === groupPlayers.length;
  // Scramble / alternate shot: one score per side, so count sides, not people
  // ("4 still to score" with two boxes on screen).
  const sidesLeft = isSideBall
    ? myMatches
        .flatMap((m) => [m.aPlayers, m.bPlayers])
        .map((ids) => ids.filter((id) => groupIds.includes(id)))
        .filter((ids) => ids.length > 0 && ids.some((id) => (draft[id] ?? scoreFor(id, current)) == null)).length
    : 0;

  const strokesOn = (pid: string, hole: number) => strokesMap[pid]?.[hole] ?? 0;

  return (
    <div className="space-y-4">
      {!online || pending > 0 ? (
        <div
          className={`rounded-2xl border-[1.5px] p-3 ${
            online ? "border-amber-200 bg-amber-50" : "border-slate-300 bg-slate-100"
          }`}
          role="status"
          aria-live="polite"
        >
          <p className="text-[13px] font-black text-ink">
            {!online
              ? "No signal - scores are saving on your phone"
              : syncing
              ? "Catching up…"
              : `${pending} score${pending === 1 ? "" : "s"} waiting to sync`}
          </p>
          <p className="mt-0.5 text-[12px] leading-5 text-slate-600">
            Keep scoring. Everything sends itself as soon as you have a bar
            again.
          </p>
          {online && !syncing ? (
            <button
              type="button"
              onClick={() => void sync()}
              className="mt-2 rounded-xl border-[1.5px] border-fairway-900 px-3 py-1.5 text-[13px] font-black text-fairway-900"
            >
              Try now
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Progress, not navigation. You play a round one hole at a time, and
          letting people jump around was producing holes scored out of order. */}
      <div className="flex gap-1 overflow-x-auto pb-1" aria-label="Holes completed">
        {playable.map((h) => {
          const done = allInForHole(h.hole);
          const isNow = h.hole === current;
          return (
            <span
              key={h.hole}
              className={`h-1.5 min-w-[14px] flex-1 rounded-full ${
                isNow ? "bg-fairway-900" : done ? "bg-emerald-400" : "bg-sand-200"
              }`}
            />
          );
        })}
      </div>

      {completedHoles === playable.length ? (
        <RoundConfirm
          roundId={roundId}
          groupPlayers={groupPlayers}
          holes={playable}
          scores={scores}
          strokesOn={strokesOn}
          netOf={(pid) => {
            // Scramble / alternate shot: one score per side, so keep the side's strokes.
            const g = localInput?.groups.find((x) => x.playerIds.includes(pid));
            if (g && isTeamBall(g.format)) return null;
            return roundRes?.rows.find((r) => r.playerId === pid)?.net ?? null;
          }}
          capOn={(pid, hole, strokes) => capScore(strokes, playable.find((h) => h.hole === hole)?.par ?? 4, fullMap[pid]?.[hole] ?? 0, maxScore)}
          onLocked={load}
        />
      ) : null}

      {/* Once every hole is in, signing is the only thing left. Showing the
          hole card above it left "Confirm hole 18" as the most prominent
          button on a finished card. */}
      {completedHoles === playable.length && !showAllHoles ? (
        <button
          type="button"
          onClick={() => setShowAllHoles(true)}
          className="w-full rounded-2xl border-[1.5px] border-sand-200 bg-white px-4 py-3 text-[13px] font-black text-slate-500"
        >
          Need to fix a hole? Reopen the scorecard
        </button>
      ) : null}

      {/* current hole */}
      {holeInfo && (completedHoles < playable.length || showAllHoles) ? (
        <div className="rounded-2xl border-2 border-sand-200 bg-white p-4">
          <div className="mb-3 text-center">
            <p className="font-anton text-3xl tracking-tight text-ink">Hole {holeInfo.hole}</p>
            <p className="text-[13px] font-bold text-slate-500">
              Par {holeInfo.par} · Course Hcp #{localInput?.tee.si?.[holeInfo.hole] ?? holeInfo.si}
            </p>
          </div>

          {/* Where each match in this group stands, and the partner rule. */}
          {myMatches.length > 0 && localInput ? (
            <div className="mb-3 space-y-1.5">
              {myMatches.map((m) => {
                const st = matchState(localInput, m);
                const nm = (id: string) => players.find((x) => x.id === id)?.name ?? "";
                const a = m.aPlayers.map(nm).join(" & ");
                const b = m.bPlayers.map(nm).join(" & ");
                const needs = [...st.needs.A, ...st.needs.B].filter((n) => groupIds.includes(n.playerId));
                const left = playable.length - st.thru;
                // A match whose players are split across two tee times: its
                // holes only count once the OTHER group has entered them too,
                // so it can sit several holes behind this card. Say so, or it
                // reads as the other group's match showing up here by mistake.
                const elsewhere = [...m.aPlayers, ...m.bPlayers].filter((id) => !groupIds.includes(id));
                return (
                  <div key={m.id} className={`rounded-xl px-3 py-2 ${st.status === "won" || st.status === "final" ? "bg-amber-50 ring-1 ring-amber-200" : "bg-[#f3efe6]"}`}>
                    {elsewhere.length > 0 ? (
                      <p className="text-[11px] font-bold text-slate-500">
                        {elsewhere.map(nm).join(" & ")} {elsewhere.length === 1 ? "is" : "are"} in the other group - this match
                        moves once both groups enter a hole
                      </p>
                    ) : null}
                    <p className="text-[13px] font-black text-ink">
                      {matchHeadline(st, a, b)}
                      {st.thru > 0 && st.status !== "won" && st.status !== "final" && st.status !== "halved" ? (
                        <span className="font-bold text-slate-500"> · thru {st.thru}</span>
                      ) : null}
                    </p>
                    {st.nassau ? <p className="text-[11.5px] font-bold text-slate-600">{nassauLine(st, a, b)}</p> : null}
                    {st.status === "won" || st.status === "final" ? (
                      <p className="text-[11px] font-bold text-amber-800">
                        {st.nassau && st.nassau.back.status !== "won" && st.nassau.back.status !== "halved"
                          ? "Overall decided - the back nine is still on. Keep scoring every hole."
                          : "Match decided - keep scoring every hole for the net board and awards."}
                      </p>
                    ) : null}
                    {game && game.minUses > 0 && needs.some((n) => n.needed > 0) ? (
                      <p className="mt-0.5 text-[11px] font-bold text-slate-600">
                        {hasDrivePick
                          ? `Each player's drive must be used ${game.minUses} times - still needed: `
                          : `Each player's score must count on ${game.minUses} holes - still needed: `}
                        {needs.filter((n) => n.needed > 0).map((n) => `${nm(n.playerId)} ${n.needed} more`).join(" · ")}
                        {` · ${left} hole${left === 1 ? "" : "s"} left`}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="space-y-2">
            {(isSideBall
              ? myMatches.flatMap((m) => [
                  { key: `${m.id}-A`, ids: m.aPlayers.filter((id) => groupIds.includes(id)), m, side: "A" as const },
                  { key: `${m.id}-B`, ids: m.bPlayers.filter((id) => groupIds.includes(id)), m, side: "B" as const },
                ]).filter((r) => r.ids.length > 0)
              : groupPlayers.map((p) => ({ key: p.id, ids: [p.id], m: null, side: null }))
            ).map((row) => {
              const lead = groupPlayers.find((x) => x.id === row.ids[0]);
              if (!lead) return null;
              const label = row.ids.map((id) => players.find((x) => x.id === id)?.name ?? "").join(" & ");
              // Alternate shot: whose turn it is on the tee.
              const teeOff =
                isAlt && row.m && row.side && localInput ? alternateTeeOff(localInput, row.m, row.side, holeInfo.hole) : null;
              const saved = scoreFor(lead.id, holeInfo.hole);
              const val = draft[lead.id] ?? saved;
              const gets = strokesOn(lead.id, holeInfo.hole);
              const opts = scoreOptions(holeInfo.par);
              // Stableford: once you can't score a point (net double bogey), pick up - even with no max score set.
              const pickUp =
                pickUpScore(holeInfo.par, fullMap[lead.id]?.[holeInfo.hole] ?? 0, maxScore) ??
                (isStableford ? holeInfo.par + 2 + Math.max(0, gets) : null);
              const setVal = (n: number) =>
                setDraft((d) => {
                  const next = { ...d };
                  for (const id of row.ids) next[id] = n;
                  return next;
                });
              return (
                <div key={row.key} className="rounded-xl bg-[#f7f6f1] p-2.5">
                  <div className="flex items-center gap-2">
                    <PlayerAvatar avatarId={lead.avatarId} emoji={lead.avatarEmoji} name={lead.name} size={28} playerId={lead.id} />
                    <span className="flex-1 text-[14px] font-black text-ink">
                      {label}
                      {gets !== 0 ? (
                        // Individual net (one field, everyone off their own
                        // handicap): a pop never decides a hole, so keep it a
                        // quiet marker. Match games keep the loud version -
                        // there it decides who wins the hole.
                        game?.format === "net_score" && !row.m ? (
                          <span className="ml-1 text-[11px] font-semibold text-slate-400" title={`${gets} pop${gets === 1 ? "" : "s"} on this hole`}>
                            {gets > 0 ? "•".repeat(gets) : `-${-gets}`}
                          </span>
                        ) : (
                          <span className="ml-1 text-[12px] font-bold text-accent-dark">
                            {"●".repeat(Math.max(0, gets))}
                            {gets > 0 ? ` ${gets} stroke${gets === 1 ? "" : "s"} here` : ` gives ${-gets} back`}
                          </span>
                        )
                      ) : null}
                    </span>
                    {val != null ? (
                      <span className="text-[12px] font-bold text-slate-500">
                        {/* Over the cap: say what actually counts. "net 10" next to
                            "Pick up (7)" read like the cap wasn't applied. */}
                        {pickUp != null && val === pickUp ? "picked up · " : pickUp != null && val > pickUp ? `counts as ${pickUp} · ` : ""}net {Math.min(val, pickUp ?? val) - gets}
                        {isStableford ? ` · ${stablefordPoints(val - gets, holeInfo.par)} pts` : ""}
                      </span>
                    ) : (
                      <span className="text-[12px] font-bold text-slate-400">tap a score</span>
                    )}
                  </div>

                  {teeOff ? (
                    <p className="mt-1 text-[11.5px] font-bold text-fairway-900">
                      ⛳ {players.find((x) => x.id === teeOff)?.name ?? "Player"} tees off
                    </p>
                  ) : null}
                  {isStableford ? (
                    <p className="mt-1 text-[11px] font-semibold text-slate-500">
                      {(() => {
                        const zeroAt = holeInfo.par + 2 + gets; // net double bogey: no points
                        return `Stableford: ${holeInfo.par + gets} is 2 pts here. ${zeroAt} or worse scores 0 - pick up.`;
                      })()}
                    </p>
                  ) : null}

                  {/* Buttons are built from the par of THIS hole, so the same
                      tap means Par on a 3 and on a 5. The number is what gets
                      saved; the word underneath is just how golfers say it. */}
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
                    {opts.map((o) => {
                      const on = val === o.strokes;
                      return (
                        <button
                          key={o.strokes}
                          type="button"
                          disabled={confirming}
                          aria-label={`${label}: ${o.strokes}, ${o.spoken}`}
                          onClick={() => setVal(o.strokes)}
                          className={`flex flex-col items-center rounded-lg border-[1.5px] py-1.5 ${
                            on ? "border-fairway-900 bg-fairway-900 text-white" : TONE_CLASS[o.tone]
                          }`}
                        >
                          <span className="text-[17px] font-black leading-none">{o.strokes}</span>
                          <span className="mt-0.5 text-[9px] font-black uppercase leading-none">
                            {o.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-1 flex gap-1.5">
                    {pickUp != null ? (
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => setVal(pickUp)}
                        className={`flex-1 rounded-lg border-[1.5px] py-1.5 text-[12px] font-black ${
                          val === pickUp ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                        }`}
                      >
                        Pick up ({pickUp})
                      </button>
                    ) : null}
                    {typing === row.key ? (
                      // An on-screen stepper, not the browser's prompt box -
                      // that froze the page in some phones' home-screen apps.
                      <span className="flex flex-1 items-center justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`${label}: one fewer`}
                          onClick={() => setVal(Math.max(1, (val ?? opts[opts.length - 1]?.strokes ?? holeInfo.par) - 1))}
                          className="h-8 w-8 rounded-lg border-[1.5px] border-sand-200 bg-white font-black"
                        >
                          −
                        </button>
                        <span className="w-8 text-center text-[16px] font-black text-ink">{val ?? "-"}</span>
                        <button
                          type="button"
                          aria-label={`${label}: one more`}
                          onClick={() => setVal(Math.min(20, (val ?? opts[opts.length - 1]?.strokes ?? holeInfo.par) + 1))}
                          className="h-8 w-8 rounded-lg border-[1.5px] border-sand-200 bg-white font-black"
                        >
                          +
                        </button>
                        <button type="button" onClick={() => setTyping(null)} className="px-1 text-[11px] font-black text-fairway-900">
                          Done
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setTyping(row.key);
                          // Start one past the last button: that's why they're here.
                          if (val == null) setVal((opts[opts.length - 1]?.strokes ?? holeInfo.par + 4) + 1);
                        }}
                        className="flex-1 text-[11px] font-bold text-slate-400"
                      >
                        Something else? Type it
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Alternate shot: who tees off on the first hole sets the order. */}
          {isAlt && holeInfo.hole === firstHole && localInput ? (
            <div className="mt-3 space-y-2">
              {myMatches.flatMap((m) =>
                (["A", "B"] as const).map((side) => {
                  const ids = (side === "A" ? m.aPlayers : m.bPlayers).filter((id) => groupIds.includes(id));
                  if (ids.length < 2) return null;
                  const nm = (id: string) => players.find((x) => x.id === id)?.name ?? "";
                  const chosen =
                    pickOverrides[`${m.id}|${side}|${firstHole}|drive`] ??
                    (localInput.picks ?? []).find((pk) => pk.matchId === m.id && pk.side === side && pk.hole === firstHole && pk.kind === "drive")?.playerId;
                  return (
                    <div key={`tee-${m.id}-${side}`} className="rounded-xl border-[1.5px] border-sand-200 p-2.5">
                      <p className="text-[12px] font-black text-slate-600">Who tees off on hole {firstHole}? ({ids.map(nm).join(" & ")})</p>
                      <div className="mt-1.5 flex gap-1.5">
                        {ids.map((id) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => void savePick(m.id, side, firstHole, id, "drive")}
                            className={`flex-1 rounded-lg border-[1.5px] py-1.5 text-[13px] font-black ${
                              chosen === id ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                            }`}
                          >
                            {nm(id)}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1 text-[11px] font-semibold text-slate-500">They drive the odd holes, the partner the even ones. The card reminds you each hole.</p>
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {/* Partner rule: whose score counts. Drive rule: whose drive. Only
              shown when it matters for this hole. */}
          {game && game.minUses > 0 && draftInput ? (
            <div className="mt-3 space-y-2">
              {myMatches.flatMap((m) =>
                (["A", "B"] as const).map((side) => {
                  const ids = (side === "A" ? m.aPlayers : m.bPlayers).filter((id) => groupIds.includes(id));
                  if (ids.length < 2) return null;
                  const hole = holeInfo.hole;
                  const nm = (id: string) => players.find((x) => x.id === id)?.name ?? "";
                  if (hasDrivePick) {
                    const chosen =
                      pickOverrides[`${m.id}|${side}|${hole}|drive`] ??
                      (draftInput.picks ?? []).find((pk) => pk.matchId === m.id && pk.side === side && pk.hole === hole && pk.kind === "drive")?.playerId;
                    return (
                      <div key={`${m.id}-${side}`} className="rounded-xl border-[1.5px] border-sand-200 p-2.5">
                        <p className="text-[12px] font-black text-slate-600">Whose drive? ({ids.map(nm).join(" & ")})</p>
                        <div className="mt-1.5 flex gap-1.5">
                          {ids.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => void savePick(m.id, side, hole, id, "drive")}
                              className={`flex-1 rounded-lg border-[1.5px] py-1.5 text-[13px] font-black ${
                                chosen === id ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                              }`}
                            >
                              {nm(id)}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  }
                  if (game.partnerPick !== "team") return null;
                  const all = ids.every((id) => (draft[id] ?? scoreFor(id, hole)) != null);
                  if (!all) return null;
                  const st = matchState(draftInput, m);
                  const counted = st.counted[side].find((c) => c.hole === hole);
                  return (
                    <div key={`${m.id}-${side}`} className="rounded-xl border-[1.5px] border-sand-200 p-2.5">
                      <p className="text-[12px] font-black text-slate-600">Whose score counts? ({ids.map(nm).join(" & ")})</p>
                      <div className="mt-1.5 flex gap-1.5">
                        {ids.map((id) => {
                          const g = draft[id] ?? scoreFor(id, hole) ?? 0;
                          const net = g - strokesOn(id, hole);
                          const on = counted?.playerId === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              disabled={Boolean(counted?.locked)}
                              onClick={() => void savePick(m.id, side, hole, id, "ball")}
                              className={`flex-1 rounded-lg border-[1.5px] py-1.5 text-[13px] font-black disabled:opacity-80 ${
                                on ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                              }`}
                            >
                              {nm(id)} {g} <span className="text-[11px] font-bold opacity-80">(net {net})</span>
                            </button>
                          );
                        })}
                      </div>
                      {counted?.locked ? (
                        <p className="mt-1 text-[11px] font-bold text-amber-800">🔒 Locked in: {counted.lockReason}</p>
                      ) : (
                        <p className="mt-1 text-[11px] font-semibold text-slate-500">The better net is picked for you - tap to use the other score.</p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}

          {firstIncomplete && firstIncomplete.hole !== holeInfo.hole ? (
            <button
              type="button"
              onClick={() => {
                setDraft({});
                setCurrent(firstIncomplete.hole);
              }}
              className="mt-3 w-full rounded-2xl border-[1.5px] border-fairway-900 px-4 py-2.5 text-[13px] font-black text-fairway-900"
            >
              Jump to hole {firstIncomplete.hole} - the first one still open
            </button>
          ) : null}

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={holeIdx <= 0 || confirming}
              onClick={() => {
                setDraft({});
                setCurrent(playable[holeIdx - 1].hole);
              }}
              className="rounded-2xl border-[1.5px] border-slate-300 px-3 py-3 text-[13px] font-black text-slate-600 disabled:opacity-40"
            >
              ‹ Hole {holeIdx > 0 ? playable[holeIdx - 1].hole : ""}
            </button>
            <button
              type="button"
              disabled={!allDrafted || confirming}
              onClick={() => void confirmHole(holeInfo.hole)}
              className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white disabled:opacity-40"
            >
              {confirming
                ? "Saving…"
                : !allDrafted
                ? `${isSideBall ? sidesLeft : groupPlayers.length - draftedCount} still to score`
                : autoPending
                ? holeIdx >= playable.length - 1
                  ? "Saving…"
                  : "Saving - next hole…"
                : allInForHole(holeInfo.hole) && !Object.keys(draft).length
                ? `Hole ${holeInfo.hole} saved`
                : allInForHole(holeInfo.hole)
                ? `Save changes to hole ${holeInfo.hole}`
                : `Save hole ${holeInfo.hole}`}
            </button>
            <button
              type="button"
              disabled={holeIdx >= playable.length - 1 || confirming}
              onClick={() => {
                setDraft({});
                setCurrent(playable[holeIdx + 1].hole);
              }}
              className="rounded-2xl border-[1.5px] border-slate-300 px-3 py-3 text-[13px] font-black text-slate-600 disabled:opacity-40"
            >
              Hole {holeIdx < playable.length - 1 ? playable[holeIdx + 1].hole : ""} ›
            </button>
          </div>

          {allInForHole(holeInfo.hole) && !Object.keys(draft).length && !autoPending ? (
            clearAsk === holeInfo.hole ? (
              <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-center">
                <p className="text-[12px] font-black text-red-900">Clear every score on hole {holeInfo.hole} for this group?</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => setClearAsk(null)} className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-[12px] font-black text-slate-600">
                    Keep them
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClearAsk(null);
                      void clearHole(holeInfo.hole);
                    }}
                    className="flex-1 rounded-xl bg-red-700 px-3 py-2 text-[12px] font-black text-white"
                  >
                    Clear hole {holeInfo.hole}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setClearAsk(holeInfo.hole)} className="mt-2 w-full text-center text-[12px] font-bold text-slate-400 underline">
                Entered on the wrong hole? Clear hole {holeInfo.hole}
              </button>
            )
          ) : null}

          {autoPending ? (
            <button
              type="button"
              onClick={() => setHold(true)}
              className="mt-2 w-full rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-black text-amber-900"
            >
              {holeIdx >= playable.length - 1 ? "All in - saving the last hole." : "All in - moving to the next hole."} Tap to hold and check.
            </button>
          ) : (
            <p className="mt-2 text-center text-[12px] leading-5 text-slate-500">
              {isAlt && holeInfo.hole === firstHole
                ? "Pick who tees off, then save the hole."
                : game && game.minUses > 0 && (hasDrivePick || game.partnerPick === "team")
                ? hasDrivePick
                  ? "Pick whose drive you used, then save the hole."
                  : "Pick whose score counts, then save the hole."
                : "Once every score is in, the hole saves and the card moves on. Callouts go out after it saves."}
            </p>
          )}
        </div>
      ) : null}

      {/* Everything else about the round sits under the card - during
          play the hole you're on is what you came for. */}
      {canManage && (round?.teeTimes.length ?? 0) > 0 ? (
        <div className="rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">
            Scoring group
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(round?.teeTimes ?? []).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAdminTeeTimeId(t.id === myTeeTime?.id ? null : t.id)}
                className={`rounded-full border-[1.5px] px-3 py-1.5 text-[13px] font-black ${
                  t.id === myTeeTime?.id
                    ? "border-fairway-900 bg-fairway-900 text-white"
                    : "border-sand-200 bg-white text-slate-600"
                }`}
              >
                {t.time || "No time"}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-4 text-slate-500">
            As an organizer you can fix any group&apos;s card, even after it is signed.
          </p>
        </div>
      ) : null}

      {/* How it works: this round's game, strokes and rules, written from the
          real settings. Pops up by itself the first time. */}
      {localInput && game ? (
        <RoundHowItWorks
          roundId={roundId}
          roundTitle={round?.title ?? "This round"}
          game={game}
          points={myMatches[0]?.points}
          groupPlayers={groupPlayers.map((p) => ({ id: p.id, name: p.name }))}
          strokes={strokesMap}
          holesInPlay={playable.length}
          maxScore={maxScore}
          myPlayerId={myPlayer?.id ?? null}
          bonusNet={roundRes && roundRes.netCount > 0 && game.format !== "net_score" ? roundRes.netCount : 0}
          matches={myMatches}
          sideGames={localInput?.sideGames ?? []}
          netPlaceValue={localInput?.netPlaceValue ?? null}
          fieldSize={localInput ? new Set(localInput.groups.flatMap((g) => g.playerIds)).size : undefined}
        />
      ) : null}

      {/* strokes explainer */}
      <div className="rounded-2xl bg-[#f7f6f1] p-3">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">
          {isSideBall ? "Team strokes this round" : game?.format === "net_score" ? "Pops this round" : "Strokes this round"}
        </p>
        {game?.format === "net_score" && game.allowancePct !== 0 ? (
          <p className="mt-1 text-[12px] leading-5 text-slate-500">
            Your net is your gross minus your handicap, wherever the pops fall. They spread it across the holes so
            the live board is fair mid-round and ties can go to countback. The grey dots on the card mark them.
          </p>
        ) : null}
        {game?.allowancePct === 0 ? (
          <p className="mt-1 text-[13px] leading-5 text-slate-600">Handicaps are off - nobody gets strokes, gross scores count.</p>
        ) : isSideBall
          ? myMatches.flatMap((m) =>
              (["A", "B"] as const).map((side) => {
                const ids = side === "A" ? m.aPlayers : m.bPlayers;
                const label = ids.map((id) => players.find((x) => x.id === id)?.name ?? "").join(" & ");
                return (
                  <p key={`${m.id}-${side}`} className="mt-1 text-[13px] leading-5 text-slate-600">
                    {strokesSentence(label, strokesMap[ids[0]] ?? {}, playable.length)}
                  </p>
                );
              })
            )
          : groupPlayers.map((p) => (
              <p key={p.id} className="mt-1 text-[13px] leading-5 text-slate-600">
                {strokesSentence(p.name, strokesMap[p.id] ?? {}, playable.length)}
              </p>
            ))}
      </div>

      {isSideBall ? null : (
        <div className="rounded-2xl bg-[#f7f6f1] p-3">
          <LiveLeaderboard roundId={roundId} />
        </div>
      )}

      <RoundGameBoards roundId={roundId} />

      <div>
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) readScorecard(f);
          }}
        />
        <button
          type="button"
          disabled={photoBusy}
          onClick={() => photoRef.current?.click()}
          className="w-full rounded-2xl border-2 border-dashed border-sand-200 px-4 py-3 font-black text-slate-500 disabled:opacity-50"
        >
          {photoBusy ? "Reading the card…" : "📷 Fill from a scorecard photo"}
        </button>
        <p className="mt-1 text-center text-[12px] leading-5 text-slate-500">
          Works on the paper card or a screenshot from whatever app you use. You check it before it saves.
        </p>
      </div>

      {photoReview ? (
        <div className="fixed inset-0 z-[175] flex items-end justify-center bg-black/70 sm:items-center">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
            <p className="font-anton text-2xl tracking-tight text-ink">Check the card</p>
            <p className="mt-1 text-[13px] text-slate-500">
              Anything wrong here goes straight into the standings, so give it a look.
            </p>
            {photoNote ? (
              <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-900">{photoNote}</p>
            ) : null}

            <div className="mt-3 space-y-3">
              {photoReview.map((row) => (
                <div key={row.playerId}>
                  <p className="text-[13px] font-black text-ink">{row.name}</p>
                  <div className="mt-1 grid grid-cols-6 gap-1">
                    {row.holes.map((h) => (
                      <div key={h.hole} className="rounded-lg bg-[#f7f6f1] p-1 text-center">
                        <p className="text-[10px] font-black uppercase text-slate-400">H{h.hole}</p>
                        <p className="text-[14px] font-black text-ink">{h.strokes}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setPhotoReview(null)}
                className="flex-1 rounded-2xl border-[1.5px] border-slate-300 px-4 py-3 font-black text-slate-600"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={applyPhotoScores}
                disabled={busy}
                className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-50"
              >
                {busy ? "Saving…" : "Save these scores"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {celebration ? (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/80 p-6"
          onClick={() => {
            setCelebrationQueue((q) => {
              setCelebration(q[0] ?? null);
              return q.slice(1);
            });
          }}
        >
          <div className="text-center">
            <p className="text-[72px] leading-none">
              {celebration.key === "ace"
                ? "🕳️"
                : celebration.key === "snowman"
                ? "⛄"
                : celebration.key === "albatross" || celebration.key === "eagle"
                ? "🦅"
                : "🐦"}
            </p>
            <p className="mt-4 font-anton text-3xl leading-tight tracking-tight text-white">
              {celebration.text}
            </p>
            <p className="mt-4 text-sm font-bold text-white/60">
              {celebrationQueue.length > 0
                ? `Tap for the next one (${celebrationQueue.length} more)`
                : "Tap anywhere to keep scoring"}
            </p>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-sm font-bold text-red-600">{error}</p> : null}

      <div className="rounded-2xl bg-[#f3efe6] px-3 py-2 text-[13px] font-bold text-ink">
        {completedHoles} of {playable.length} holes in
        {firstIncomplete ? ` · next gap: hole ${firstIncomplete.hole}` : " · card complete"}
      </div>

      {completedHoles < playable.length ? (
        <p className="text-[12px] leading-5 text-slate-500">
          Anyone in your tee time can enter scores for the group. When all {playable.length} holes are in,
          every player confirms the card before it counts.
        </p>
      ) : null}
    </div>
  );
}
