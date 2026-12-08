"use client";

import { addDays, dateLabelFor } from "@/lib/roundDates";

import { GameEditor } from "@/features/trip/manage/GameEditor";
import { PlayerTees } from "@/features/trip/manage/PlayerTees";
import { GroupBuilder, RoundReview } from "@/features/trip/manage/RoundQuickSetup";
import { SideGamesEditor } from "@/features/trip/manage/SideGamesEditor";
import { defaultStyle, isFieldFormat, isMatchFormat, officialAllowance, type SideGame } from "@/features/trip/scoring/engine";
import { loadMaxScore } from "@/lib/supabase/roundInput";
import { GAME_NAMES, SIDE_GAME_NAMES, styleName } from "@/features/trip/scoring/howItWorks";
import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { TripStateProvider } from "@/features/trip/state/TripStateContext";
import { SetMatchupsScreen } from "@/features/trip/screens/admin/SetMatchupsScreen";
import {
  loadRoundSetups,
  netPlaceValueOf,
  saveNetOnly,
  saveRoundGame,
  saveRoundHoles,
  saveSegments,
  saveSideGames,
  type RoundSetup,
  type Segment,
  type SegmentFormat,
} from "@/lib/supabase/roundSegments";
import {
  buildMatchesFromSegments,
  loadRoster,
  createRound,
  updateRoundFields,
  deleteRound,
  addTeeTime,
  updateTeeTime,
  deleteTeeTime,
  setTeeTimePlayers,
  startRound,
  reopenRound,
  setCurrentRound,
  type RosterPlayerLite,
} from "@/lib/supabase/roundsAdmin";
import { loadCoursesWithHoleStatus, loadCourseTees, type CourseLite, type CourseTee } from "@/lib/supabase/courseHoles";
import { loadTripSettings } from "@/lib/supabase/tripSettings";
import { fromTimeInput, isValidClock, toTimeInput } from "@/lib/teeTime";
import { notify, notifyEvent } from "@/lib/notify";
import { useAuth } from "@/features/auth/AuthContext";

const inputClass =
  "w-full rounded-xl border-[1.5px] border-sand-200 bg-white px-3 py-2 text-ink outline-none focus:border-fairway-900";
const labelClass = "block text-xs font-black uppercase tracking-wide text-slate-500";

/**
 * Do the saved matchups still match the groups? Every match must sit inside
 * one tee time, and every tee time with players from both teams must have its
 * players all in a match.
 */
export function matchesFitGroups(
  matches: string[][],
  groups: string[][],
  teamOf: (id: string) => string | undefined
): boolean {
  for (const ids of matches) {
    if (ids.length === 0) continue;
    if (!groups.some((g) => ids.every((id) => g.includes(id)))) return false;
  }
  // Someone from each team in the same group, both without a match: they
  // should have been paired. (One spare player on the bigger side is fine.)
  const inMatch = new Set(matches.flat());
  for (const g of groups) {
    const freeA = g.some((id) => teamOf(id) === "A" && !inMatch.has(id));
    const freeB = g.some((id) => teamOf(id) === "B" && !inMatch.has(id));
    if (freeA && freeB) return false;
  }
  return true;
}

export function RoundsTab({ tripId, joinCode }: { tripId: string; joinCode?: string }) {
  const { user } = useAuth();
  const [rounds, setRounds] = useState<RoundSetup[]>([]);
  const [roster, setRoster] = useState<RosterPlayerLite[]>([]);
  const [courses, setCourses] = useState<CourseLite[]>([]);
  const [teesByCourse, setTeesByCourse] = useState<Record<string, CourseTee[]>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyNote, setBusyNote] = useState<string | null>(null);
  const [allowanceInfo, setAllowanceInfo] = useState(false);
  const [teamNames, setTeamNames] = useState<{ A: string; B: string }>({ A: "Team A", B: "Team B" });
  // Step 2 edits, per round, until saved.
  const [gameDraft, setGameDraft] = useState<Record<string, Segment>>({});
  const [sideDraft, setSideDraft] = useState<Record<string, SideGame[]>>({});
  const [modeFor, setModeFor] = useState<Record<string, "same" | "each">>({});
  // Which steps are open: explicit taps win over the default (the next step to do).
  const [stepTap, setStepTap] = useState<Record<string, boolean>>({});
  const [matchupRound, setMatchupRound] = useState<string | null>(null);
  const [newTime, setNewTime] = useState<Record<string, string>>({});
  // Hole-by-hole rounds can't score without a full card, so the start gate is
  // stricter for those trips.
  const [holeByHole, setHoleByHole] = useState(false);
  // An ended tournament has crowned its champions - a new round there would
  // add points after the result is recorded, with no warning.
  const [ended, setEnded] = useState(false);
  const [isPro, setIsPro] = useState(true);
  // Starting or finishing a round tells all ten players, so both ask first.
  const [confirmStart, setConfirmStart] = useState<string | null>(null);
  const [confirmFinish, setConfirmFinish] = useState<string | null>(null);
  // The score check is re-run when Finish is tapped: with this tab left open
  // through a round, the counts were from the morning and said "16 of 16
  // players have no score" with every card in.
  const [checkingScores, setCheckingScores] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState<string | null>(null);
  // Tee-time lists get long with ten players; keep them foldable.
  const [teeOpen, setTeeOpen] = useState<Record<string, boolean>>({});
  // Trip-wide override for individual net / Stableford points (null = top half).
  const [netOverride, setNetOverride] = useState<number | null>(null);
  // How complete each round's scoring is, so finishing and reopening can warn
  // rather than silently doing something destructive.
  const [scoreState, setScoreState] = useState<
    Record<string, { withScores: number; expected: number; signed: number }>
  >({});

  const refresh = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const [rs, ros, cs, settings, ms] = await Promise.all([
      loadRoundSetups(supabase, tripId),
      loadRoster(supabase, tripId),
      loadCoursesWithHoleStatus(supabase, tripId),
      loadTripSettings(supabase, tripId),
      loadMaxScore(supabase, tripId).catch(() => ({ netOverride: null })),
    ]);
    setNetOverride(ms.netOverride ?? null);
    setRounds(rs);
    setRoster(ros);
    setCourses(cs);
    setHoleByHole(settings?.scoringMode === "hole_by_hole");
    setIsPro(settings?.isPro ?? true);
    const { data: tripRow } = await supabase.from("trips").select("wrapped_at").eq("id", tripId).maybeSingle();
    setEnded(Boolean((tripRow as { wrapped_at?: string | null } | null)?.wrapped_at));
    const { data: tn } = await supabase.from("teams").select("code,name").eq("trip_id", tripId);
    const names = { A: "Team A", B: "Team B" };
    for (const t of (tn ?? []) as { code: string; name: string | null }[]) {
      if ((t.code === "A" || t.code === "B") && t.name) names[t.code] = t.name;
    }
    setTeamNames(names);

    // Who has a score in, per round. Cheap enough to do for every round on
    // this tab, and it is what the finish and reopen warnings are built on.
    const state: Record<string, { withScores: number; expected: number; signed: number }> = {};
    for (const r of rs) {
      const expected = r.teeTimes.reduce((n, t) => n + t.playerIds.length, 0);
      const [{ data: holes }, { data: entries }, { data: signed }, { data: groupRows }, { data: matchRows }] = await Promise.all([
        supabase.from("hole_scores").select("player_id").eq("round_id", r.id),
        supabase.from("score_entries").select("player_id,gross_score").eq("round_id", r.id),
        supabase.from("round_confirmations").select("player_id").eq("round_id", r.id),
        supabase.from("group_scores").select("match_id,side,gross_score").eq("round_id", r.id),
        supabase.from("matches").select("id,match_players(player_id,side)").eq("round_id", r.id),
      ]);
      const scored = new Set<string>();
      for (const h of (holes ?? []) as { player_id: string }[]) scored.add(h.player_id);
      for (const e of (entries ?? []) as { player_id: string; gross_score: number | null }[]) {
        if (e.gross_score != null) scored.add(e.player_id);
      }
      // Totals rounds enter one score per SIDE (group_scores) - everyone on
      // that side has a score. Missing this, a free round could never finish.
      const ms = (matchRows ?? []) as { id: string; match_players: { player_id: string; side: string }[] }[];
      for (const g of (groupRows ?? []) as { match_id: string; side: string; gross_score: number | null }[]) {
        if (g.gross_score == null) continue;
        const m = ms.find((x) => x.id === g.match_id);
        for (const mp of m?.match_players ?? []) if (mp.side === g.side) scored.add(mp.player_id);
      }
      // A totals (free) round only takes scores per match side, so a player in
      // a tee time with no match - the odd one out in 3 v 4 singles - has
      // nowhere to enter a score. Counting them meant "1 of 7 players has no
      // score" and the round could never be finished.
      const inAMatch = new Set(ms.flatMap((m) => m.match_players.map((mp) => mp.player_id)));
      const expectedHere =
        settings?.scoringMode !== "hole_by_hole" && ms.length > 0
          ? r.teeTimes.reduce((n, t) => n + t.playerIds.filter((id) => inAMatch.has(id)).length, 0)
          : expected;
      state[r.id] = {
        withScores: [...scored].filter((id) => expectedHere === expected || inAMatch.has(id)).length,
        expected: expectedHere,
        signed: ((signed ?? []) as unknown[]).length,
      };
    }
    setScoreState(state);
    const tees: Record<string, CourseTee[]> = {};
    for (const c of cs) tees[c.id] = await loadCourseTees(supabase, c.id);
    setTeesByCourse(tees);
  }, [tripId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function doStartRound(roundId: string, title: string) {
    const sb = getSupabaseClient();
    if (!sb) { setError("No connection to the database."); return; }
    note("Starting…");
    const st = await startRound(sb, roundId);
    if (!st.ok) { setError(`Couldn't start the round: ${st.error}`); return; }
    const cr = await setCurrentRound(sb, tripId, roundId);
    if (!cr.ok) setError(`Round started, but couldn't set it as current: ${cr.error}`);
    await notify({
      userIds: roster.map((x) => x.accountId).filter((id) => id !== user?.id),
      title,
      message: `${title} is live. Enter your scores as you play.`,
      category: "round_day",
      url: joinCode ? `/t/${joinCode}` : "/home",
    });
    void notifyEvent("voting_concluded_sweep", tripId);
    note("Round started");
    refresh();
  }

  async function doFinishRound(roundId: string, title: string) {
    const sb = getSupabaseClient();
    if (!sb) { setError("No connection to the database."); return; }
    // Closing takes a few seconds (matches, points, awards) - keep saying so
    // until it's done instead of a toast that vanishes halfway.
    setBusyNote(`Finishing ${title} - working out points and awards…`);
    // Runs the same close as the automatic one - resolves matches, publishes
    // every card's total, confirms outstanding cards, advances to the next
    // round and tells everyone. Stamping the round finished directly skipped
    // all of that, which is how points went missing on the 2026 trip.
    const { data: sess } = await sb.auth.getSession();
    const res = await fetch("/api/rounds/finalize", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sess.session?.access_token ?? ""}`,
      },
      body: JSON.stringify({ roundId }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    setBusyNote(null);
    if (!res || !res.ok || !body.ok) {
      setError(`Couldn't finish ${title}: ${body.error ?? "no connection"}`);
      return;
    }
    void notifyEvent("voting_concluded_sweep", tripId);
    note("Round finished");
    refresh();
  }

  const note = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  function segFor(r: RoundSetup, teeTimeId: string): Segment {
    const fmt = ((r.format as SegmentFormat) || "best_ball") as SegmentFormat;
    return (
      r.segments.find((s) => s.teeTimeId === teeTimeId) ?? {
        teeTimeId,
        format: fmt,
        points: fmt === "net_score" || fmt === "stableford" || fmt === "casual" ? 0 : 1,
        // A new group starts at the official allowance for its game.
        allowancePct: officialAllowance(fmt, defaultStyle(fmt)),
        style: defaultStyle(fmt),
        minUses: 0,
        partnerPick: "team",
      }
    );
  }

  function updateSeg(roundId: string, teeTimeId: string, patch: Partial<Segment>) {
    setRounds((prev) =>
      prev.map((r) => {
        if (r.id !== roundId) return r;
        const existing = r.segments.find((s) => s.teeTimeId === teeTimeId);
        const next = existing
          ? r.segments.map((s) => (s.teeTimeId === teeTimeId ? { ...s, ...patch } : s))
          : [...r.segments, { ...segFor(r, teeTimeId), ...patch }];
        return { ...r, segments: next };
      })
    );
  }

  async function persistSegments(r: RoundSetup) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    // Did any group change WHAT it plays (singles vs best ball, say)? Then its
    // matchups no longer fit and are rebuilt from the same groups.
    const { data: before } = await supabase.from("round_segments").select("tee_time_id,format").eq("round_id", r.id);
    const was = new Map(((before ?? []) as { tee_time_id: string; format: string }[]).map((x) => [x.tee_time_id, x.format]));
    const next = r.teeTimes.map((t) => segFor(r, t.id));
    const shapeChanged = next.some((sg) => sg.teeTimeId && was.get(sg.teeTimeId) !== sg.format);
    const res = await saveSegments(supabase, r.id, next);
    if (!res.ok) {
      setBusy(false);
      return setError(res.error || "Couldn't save.");
    }
    // Did anyone move between groups by hand? Then the old matchups pair
    // people who no longer tee off together - rebuild them too. (Only the
    // game changing used to trigger it, so a swap left stale matches.)
    const { data: msNow } = await supabase.from("matches").select("id,match_players(player_id)").eq("round_id", r.id);
    const groupsMoved = !matchesFitGroups(
      ((msNow ?? []) as { match_players: { player_id: string }[] }[]).map((m) => m.match_players.map((x) => x.player_id)),
      r.teeTimes.map((t) => t.playerIds.filter((id) => !r.netOnly.includes(id))),
      teamOf
    );
    if ((shapeChanged || groupsMoved) && !r.startedAt) {
      const m = await buildMatchesFromSegments(supabase, r.id, roster);
      setBusy(false);
      if (!m.ok) return setError(m.error || "Saved, but the matchups couldn't be rebuilt.");
      note(`${r.title} saved - matchups rebuilt for the new games`);
      refresh();
      return;
    }
    // Same games, maybe new points: keep each match's points in step with its tee time.
    const { data: ms } = await supabase.from("matches").select("id,points,match_players(player_id)").eq("round_id", r.id);
    const list = (ms ?? []) as { id: string; points: number | null; match_players: { player_id: string }[] }[];
    for (const t of r.teeTimes) {
      const seg = next.find((x) => x.teeTimeId === t.id);
      if (!seg) continue;
      const mine = list.filter((m) => m.match_players.length > 0 && m.match_players.every((p) => t.playerIds.includes(p.player_id)));
      if (mine.length === 0) continue;
      const each = Number(seg.points || 0) / mine.length;
      for (const m of mine) {
        if (Math.abs(Number(m.points ?? 0) - each) > 1e-9) await supabase.from("matches").update({ points: each }).eq("id", m.id);
      }
    }
    setBusy(false);
    note(`${r.title} saved`);
    refresh();
  }

  async function patchRound(roundId: string, patch: Record<string, unknown>, msg?: string) {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const res = await updateRoundFields(supabase, roundId, patch);
    if (!res.ok) return setError(res.error || "Couldn't save.");
    if (msg) note(msg);
    refresh();
  }

  const stepOpen = (roundId: string, n: number, dflt: boolean) => stepTap[`${roundId}:${n}`] ?? dflt;
  const toggleStep = (roundId: string, n: number, dflt: boolean) =>
    setStepTap((x) => ({ ...x, [`${roundId}:${n}`]: !(x[`${roundId}:${n}`] ?? dflt) }));

  /** How many matches a tee time makes in a game. */
  function matchesIn(r: RoundSetup, t: { playerIds: string[] }, format: string): number {
    const ids = t.playerIds.filter((id) => !r.netOnly.includes(id));
    const a = ids.filter((id) => teamOf(id) === "A").length;
    const b = ids.filter((id) => teamOf(id) === "B").length;
    if (format === "match_play") return Math.min(a, b);
    if (!isMatchFormat(format)) return 0;
    return a > 0 && b > 0 ? 1 : 0;
  }

  /** The round's game as saved: its template, else the first tee time's, else the round's format. */
  function savedGame(r: RoundSetup): Segment {
    if (r.game) return r.game;
    const first = r.teeTimes.map((t) => r.segments.find((x) => x.teeTimeId === t.id)).find(Boolean) ?? r.segments[0];
    if (first) {
      const t = r.teeTimes.find((x) => x.id === first.teeTimeId);
      const n = t ? matchesIn(r, t, first.format) : 1;
      return { ...first, id: undefined, teeTimeId: null, points: n > 0 ? first.points / n : first.points || 1 };
    }
    const fmt = ((r.format as SegmentFormat) || "best_ball") as SegmentFormat;
    const st = defaultStyle(fmt);
    return { teeTimeId: null, format: fmt, style: st, allowancePct: officialAllowance(fmt, st), points: 1, minUses: 0, partnerPick: "team" };
  }

  /** Do all tee times play the same game? */
  function sameEverywhere(r: RoundSetup): boolean {
    const segs = r.teeTimes.map((t) => r.segments.find((x) => x.teeTimeId === t.id)).filter(Boolean) as Segment[];
    if (segs.length < 2) return true;
    const k = (x: Segment) => [x.format, x.style ?? "", x.allowancePct, x.minUses ?? 0, x.partnerPick ?? "team"].join("|");
    return segs.every((x) => k(x) === k(segs[0]));
  }

  function copyGameFrom(r: RoundSetup, src: RoundSetup) {
    setGameDraft((d) => ({ ...d, [r.id]: savedGame(src) }));
    setSideDraft((d) => ({ ...d, [r.id]: src.sideGames }));
    setModeFor((x) => ({ ...x, [r.id]: "same" }));
    note(`Copied ${src.title}'s game - tap Save the game to keep it`);
  }

  async function saveGame(r: RoundSetup) {
    const sb = getSupabaseClient();
    if (!sb) return;
    const tmpl = gameDraft[r.id] ?? savedGame(r);
    const mode = modeFor[r.id] ?? (sameEverywhere(r) ? "same" : "each");
    setBusy(true);
    const g = await saveRoundGame(sb, r.id, tmpl);
    if (!g.ok) {
      setBusy(false);
      return setError(g.error || "Couldn't save the game.");
    }
    if (sideDraft[r.id]) {
      const sres = await saveSideGames(sb, r.id, sideDraft[r.id]);
      if (!sres.ok) {
        setBusy(false);
        return setError(sres.error || "Couldn't save the bonus games.");
      }
    }
    setBusy(false);
    if (mode === "each") {
      await persistSegments(r);
    } else if (r.teeTimes.length > 0) {
      // Every tee time plays the round's game.
      const field = !isMatchFormat(tmpl.format);
      const next = r.teeTimes.map((t) => ({ ...tmpl, id: undefined, teeTimeId: t.id, points: field ? 0 : tmpl.points * Math.max(1, matchesIn(r, t, tmpl.format)) }));
      await persistSegments({ ...r, segments: next });
    } else {
      note(`${r.title}: game saved - now build the groups`);
      refresh();
    }
    setGameDraft((d) => {
      const { [r.id]: _x, ...rest } = d;
      return rest;
    });
    setSideDraft((d) => {
      const { [r.id]: _x, ...rest } = d;
      return rest;
    });
    setStepTap((x) => ({ ...x, [`${r.id}:2`]: false, [`${r.id}:3`]: true }));
  }

  const teamOf = (pid: string) => roster.find((p) => p.id === pid)?.team;
  const teamLabel = (code: "A" | "B") => teamNames[code];

  const startTarget = rounds.find((x) => x.id === confirmStart);
  const finishTarget = rounds.find((x) => x.id === confirmFinish);
  const reopenTarget = rounds.find((x) => x.id === confirmReopen);

  return (
    <div className="space-y-3">
      {startTarget ? (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5">
            <p className="font-black text-ink">Start {startTarget.title}?</p>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">
              This tells everyone the round is live and opens scoring. You can
              still change tee times and matchups afterwards.
            </p>
            {(() => {
              // A 36-hole day: the morning round may still be open.
              const other = rounds.filter((x) => x.id !== startTarget.id && x.startedAt && !x.finishedAt);
              return other.length > 0 ? (
                <p className="mt-2 rounded-xl bg-amber-50 p-2 text-[12px] font-bold leading-5 text-amber-900">
                  {other.map((x) => x.title).join(" and ")} {other.length === 1 ? "is" : "are"} still live - both stay open
                  until you finish them.
                </p>
              ) : null;
            })()}
            {(() => {
              // Nobody was warned that a player with no handicap plays off
              // scratch - the round started and their strokes were simply 0.
              const inRound = new Set(startTarget.teeTimes.flatMap((t) => t.playerIds));
              const missing = roster.filter((p) => inRound.has(p.id) && p.noHandicap).map((p) => p.name);
              return missing.length > 0 ? (
                <p className="mt-2 rounded-xl bg-amber-50 p-2 text-[12px] font-bold leading-5 text-amber-900">
                  {missing.join(", ")} {missing.length === 1 ? "has" : "have"} no handicap yet and will play off scratch (0). Set
                  {missing.length === 1 ? " it" : " them"}{" "}on the Teams &amp; Captains tab first if that&apos;s not right.
                </p>
              ) : null;
            })()}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmStart(null)}
                className="flex-1 rounded-2xl border-[1.5px] border-slate-300 px-4 py-3 font-black text-slate-600">
                Not yet
              </button>
              <button type="button" onClick={async () => {
                const t = startTarget;
                setConfirmStart(null);
                await doStartRound(t.id, t.title);
              }} className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white">
                Start it
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {finishTarget ? (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5">
            <p className="font-black text-ink">Finish {finishTarget.title}?</p>
            {(() => {
              const st = scoreState[finishTarget.id];
              const missing = st ? Math.max(0, st.expected - st.withScores) : 0;
              if (checkingScores) return <p className="mt-2 text-[13px] font-bold text-slate-500">Checking the scores...</p>;
              return missing > 0 ? (
                <div className="mt-2 rounded-xl border-2 border-red-300 bg-red-50 p-2.5">
                  <p className="text-[13px] font-black text-red-900">
                    Can&apos;t finish yet - {missing} of {st.expected} player
                    {st.expected === 1 ? "" : "s"} {missing === 1 ? "has" : "have"} no score
                  </p>
                  <p className="mt-0.5 text-[13px] leading-5 text-red-900">
                    Every score has to be in before a round can be closed.
                    Check who is missing on the leaderboard, or enter their card
                    yourself from Tee It Up.
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[13px] font-bold text-emerald-700">
                  All {st?.expected ?? 0} players have a score in.
                </p>
              );
            })()}
            <p className="mt-2 text-[13px] leading-5 text-slate-600">
              Scoring closes for everyone, and any awards vote for this round
              ends. You can reopen it afterwards if you need to.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmFinish(null)}
                className="flex-1 rounded-2xl border-[1.5px] border-slate-300 px-4 py-3 font-black text-slate-600">
                Not yet
              </button>
              {(() => {
                const st = scoreState[finishTarget.id];
                const missing = st ? Math.max(0, st.expected - st.withScores) : 0;
                return (
                  <button
                    type="button"
                    disabled={missing > 0 || checkingScores}
                    onClick={async () => {
                      const t = finishTarget;
                      setConfirmFinish(null);
                      await doFinishRound(t.id, t.title);
                    }}
                    className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-40"
                  >
                    {checkingScores ? "Checking..." : missing > 0 ? "Scores missing" : "Finish it"}
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      ) : null}

      {reopenTarget ? (
        <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5">
            <p className="font-black text-ink">Reopen {reopenTarget.title}?</p>
            {(() => {
              const st = scoreState[reopenTarget.id];
              const allIn = st ? st.expected > 0 && st.withScores >= st.expected : false;
              return allIn ? (
                <div className="mt-2 rounded-xl border-2 border-amber-300 bg-amber-50 p-2.5">
                  <p className="text-[13px] font-black text-amber-900">
                    This round is complete
                  </p>
                  <p className="mt-0.5 text-[13px] leading-5 text-amber-900">
                    All {st.expected} players have a score
                    {st.signed > 0 ? ` and ${st.signed} card${st.signed === 1 ? " is" : "s are"} signed` : ""}.
                    Reopening lets scores change again and reopens the awards
                    vote, so the standings can move after people have seen them.
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[13px] leading-5 text-slate-600">
                  Scoring opens again for everyone in this round.
                </p>
              );
            })()}
            <p className="mt-2 text-[13px] leading-5 text-slate-600">
              It stays open until you finish it again - it won&apos;t close by itself, so the fix always lands first.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmReopen(null)}
                className="flex-1 rounded-2xl border-[1.5px] border-slate-300 px-4 py-3 font-black text-slate-600">
                Leave it finished
              </button>
              <button type="button" onClick={async () => {
                const t = reopenTarget;
                setConfirmReopen(null);
                const sb = getSupabaseClient(); if (!sb) return;
                await reopenRound(sb, t.id);
                note("Round reopened");
                refresh();
              }} className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white">
                Reopen it
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <p className="text-[13px] leading-5 text-slate-600">
        Each round is four steps: when and where, the game, the groups and matchups, then a review of exactly what
        players get. Green ticks show what&apos;s done. Rounds open for scoring by themselves on the day.
      </p>

      {rounds.map((r) => {
        const isOpen = open === r.id;
        // Same sum the Scoring tab and standings use: match points for head-to-head
        // tee times, plus the individual net / Stableford points (top half of
        // everyone on those cards, or the organizer's override). Summing only
        // segment points showed an individual-net round as "0 pts".
        const matchTotal = r.teeTimes.reduce((sum, t) => {
          const sg = segFor(r, t.id);
          return sum + (isMatchFormat(sg.format) ? Number(sg.points || 0) : 0);
        }, 0);
        const fieldPlayers = r.teeTimes.reduce((n, t) => n + (isFieldFormat(segFor(r, t.id).format) ? t.playerIds.length : 0), 0);
        const fieldTotal = (fieldPlayers > 0 ? (netOverride && netOverride > 0 ? netOverride : Math.floor(fieldPlayers / 2)) : 0) * (netPlaceValueOf(r.game) ?? 1);
        // Bonus games count too (the review below adds them), or the header
        // read "2 pts" over a review saying 41.
        const everyone = r.teeTimes.reduce((n, t) => n + t.playerIds.length, 0);
        const holes = r.holesCount === 9 ? 9 : 18;
        const sideTotal = (sideDraft[r.id] ?? r.sideGames).reduce((n, sg) => {
          if (sg.kind === "skins") {
            if (sg.points !== "per_skin") return n;
            const pots = sg.scope === "group" ? r.teeTimes.filter((t) => t.playerIds.length > 1).length : 1;
            return n + pots * holes;
          }
          if (sg.points === "none" || sg.points === "per_skin") return n;
          if (typeof sg.points === "number") return n + Math.max(0, Math.min(everyone, sg.points));
          return n + Math.floor(everyone / 2);
        }, 0);
        const total = matchTotal + fieldTotal + sideTotal;
        // Only a head-to-head game with no points is worth a warning - field
        // games score from the whole round, and casual is 0 on purpose.
        const zeroPoint = r.teeTimes.filter((t) => {
          const sg = segFor(r, t.id);
          return isMatchFormat(sg.format) && Number(sg.points || 0) === 0;
        }).length;
        const course = courses.find((c) => c.id === r.courseId);
        const tees = r.courseId ? teesByCourse[r.courseId] ?? [] : [];
        const status = r.finishedAt ? "Finished" : r.startedAt ? "In progress" : "Not started";
        // A group holds at most 4, so 10 players needs 3 tee times, 8 needs 2.
        const neededTeeTimes = Math.ceil(roster.length / 4);
        const assigned = new Set(r.teeTimes.flatMap((t) => t.playerIds));
        const unassigned = roster.filter((p) => !assigned.has(p.id));
        const missingTimes = r.teeTimes.filter((t) => !isValidClock(t.time)).length;
        // A field round's whole job is to CREATE the tee times, so it must not
        // be blocked for not having them yet. Only head-to-head rounds need a
        // finished tee sheet before matchups can be drawn.
        const isField = r.format === "net_score" || r.format === "stableford" || r.format === "casual";
        const matchupBlockers: string[] = [];
        if (roster.length === 0) matchupBlockers.push("Add players first.");
        else if (isField) {
          // nothing else to check - the draw builds the groups and the times
        } else {
          if (r.teeTimes.length < neededTeeTimes)
            matchupBlockers.push(
              `${roster.length} players needs at least ${neededTeeTimes} tee times - you have ${r.teeTimes.length}.`
            );
          if (missingTimes > 0) matchupBlockers.push(`${missingTimes} tee time${missingTimes === 1 ? "" : "s"} still need a valid time.`);
          if (unassigned.length > 0)
            matchupBlockers.push(
              `${unassigned.length} player${unassigned.length === 1 ? " is" : "s are"} not in a tee time: ${unassigned
                .map((p) => p.name)
                .join(", ")}`.replace(/\.?$/, ".")
            );
        }
        const matchupsReady = matchupBlockers.length === 0;

        // Starting a round it can't score leaves everyone stuck on the day, so
        // check the course data is actually there first.
        const startBlockers: string[] = [];
        const badTimes = r.teeTimes.filter((t) => !isValidClock(t.time)).length;
        if (badTimes > 0)
          startBlockers.push(
            `${badTimes} tee time${badTimes === 1 ? " has" : "s have"} no valid time set - fix it in step 3`
          );
        if (!r.teeTimes.some((t) => (t.playerIds?.length ?? 0) > 0))
          startBlockers.push("nobody is in a group yet - build them in step 3");
        if (!r.courseId) startBlockers.push("this round has no course picked - pick one in step 1");
        else if (!course) startBlockers.push("the course for this round is missing");
        else {
          if (!course.rating || !course.slope)
            startBlockers.push(`${course.name} is missing its rating or slope - add it on the Courses tab`);
          if (holeByHole && course.holeCount < 18)
            startBlockers.push(
              `${course.name} only has ${course.holeCount} of 18 holes entered - finish them on the Courses tab`
            );
        }
        const canStart = startBlockers.length === 0;
        const tmpl = gameDraft[r.id] ?? savedGame(r);
        const mode = modeFor[r.id] ?? (sameEverywhere(r) ? "same" : "each");
        const sides = sideDraft[r.id] ?? r.sideGames;
        const others = rounds.filter((x) => x.id !== r.id && (x.game || x.segments.length > 0));
        const teamCountA = roster.filter((p) => p.team === "A").length;
        const teamCountB = roster.filter((p) => p.team === "B").length;
        const step1Done = Boolean(r.courseId && r.roundDate && (r.teeId || tees.length <= 1));
        const step2Done = Boolean(r.game || r.segments.length > 0);
        const step3Done = r.teeTimes.length > 0 && unassigned.length === 0 && missingTimes === 0;
        return (
          <div key={r.id} className="overflow-hidden rounded-2xl border border-sand-200 bg-white">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : r.id)}
              className="flex w-full items-center gap-3 p-3 text-left"
            >
              <span className="flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-ink">{r.title}</span>
                  {r.startedAt && !r.finishedAt ? (
                    <span className="rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-950">
                      In progress
                    </span>
                  ) : null}
                  {r.finishedAt ? (
                    <span className="rounded-full bg-emerald-200 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-900">
                      Finished
                    </span>
                  ) : null}
                </span>
                <span className="block text-[13px] text-slate-500">
                  {course?.name ?? "No course"} ·{" "}
                  {r.holesCount === 9 ? `9 holes (${r.nine === "back" ? "back" : "front"})` : "18 holes"} ·{" "}
                  {total} pts · {status}
                </span>
              </span>
              <span className="font-black text-slate-300">{isOpen ? "▾" : "›"}</span>
            </button>

            {isOpen ? (
              <div className="space-y-3 border-t border-slate-100 p-3">
                {/* ---------- 1. When and where ---------- */}
                <StepCard
                  n={1}
                  title="When and where"
                  done={step1Done}
                  summary={`${r.roundDate ? dateLabelFor(r.roundDate) : "No date"} · ${course?.name ?? "No course"} · ${
                    r.holesCount === 9 ? `9 holes (${r.nine === "back" ? "back" : "front"})` : "18 holes"
                  }`}
                  open={stepOpen(r.id, 1, !step1Done)}
                  onToggle={() => toggleStep(r.id, 1, !step1Done)}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <label className="col-span-2">
                      <span className={labelClass}>Round title</span>
                      <input className={inputClass} defaultValue={r.title}
                        onBlur={(e) => patchRound(r.id, { title: e.target.value })} />
                    </label>
                    <label>
                      <span className={labelClass}>Date</span>
                      <input className={inputClass} type="date" value={r.roundDate ?? ""}
                        onChange={(e) => {
                          const ymd = e.target.value || null;
                          patchRound(r.id, { round_date: ymd, date_label: dateLabelFor(ymd) }, ymd ? "Date set" : undefined);
                        }} />
                      {!r.roundDate ? (
                        <span className="mt-1 block text-[11px] font-bold leading-4 text-amber-700">
                          Needed for the round to open, warn and close by itself.
                        </span>
                      ) : null}
                    </label>
                    <label>
                      <span className={labelClass}>Arrival time</span>
                      <input className={inputClass} defaultValue={r.arrivalTime} placeholder="7:30 AM"
                        onBlur={(e) => patchRound(r.id, { arrival_time: e.target.value })} />
                    </label>
                    <label className="col-span-2">
                      <span className={labelClass}>Course</span>
                      <select className={inputClass} value={r.courseId ?? ""}
                        onChange={(e) => patchRound(r.id, { course_id: e.target.value || null, tee_id: null }, "Course set")}>
                        <option value="">Pick a course</option>
                        {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </label>
                    <label className="col-span-2">
                      <span className={labelClass}>Tees for this round</span>
                      {/* One tee set is the one they play - the engine uses it anyway,
                          so show it as picked rather than asking. */}
                      <select className={inputClass} value={r.teeId ?? (tees.length === 1 ? tees[0].id : "")}
                        onChange={(e) => patchRound(r.id, { tee_id: e.target.value || null }, "Tees set")}>
                        <option value="">
                          {tees.length ? "Pick a tee set" : "Add tee sets on the Courses tab"}
                        </option>
                        {tees.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} {t.rating ?? "?"}/{t.slope ?? "?"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <PlayerTees
                      roundId={r.id}
                      tripId={tripId}
                      roster={roster.map((p) => ({ id: p.id, name: p.name }))}
                      tees={tees}
                      roundTeeId={r.teeId}
                      canEdit={!r.finishedAt}
                      started={Boolean(r.startedAt)}
                    />
                  </div>
                  <div className="mt-3">
                    <p className="mb-1 text-xs font-black uppercase tracking-wide text-slate-500">Holes played</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={async () => {
                        const sb = getSupabaseClient(); if (!sb) return;
                        await saveRoundHoles(sb, r.id, 18, null); refresh();
                      }} className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-black ${r.holesCount === 18 ? "border-fairway-900 bg-fairway-900/5 text-ink" : "border-sand-200 text-slate-500"}`}>
                        18 holes
                      </button>
                      <button type="button" onClick={async () => {
                        const sb = getSupabaseClient(); if (!sb) return;
                        await saveRoundHoles(sb, r.id, 9, r.nine ?? "front"); refresh();
                      }} className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-black ${r.holesCount === 9 ? "border-fairway-900 bg-fairway-900/5 text-ink" : "border-sand-200 text-slate-500"}`}>
                        9 holes
                      </button>
                    </div>
                    {r.holesCount === 9 ? (
                      <>
                        <div className="mt-2 flex gap-2">
                          {(["front", "back"] as const).map((n) => (
                            <button key={n} type="button" onClick={async () => {
                              const sb = getSupabaseClient(); if (!sb) return;
                              await saveRoundHoles(sb, r.id, 9, n); refresh();
                            }} className={`flex-1 rounded-xl border-2 px-3 py-2 text-sm font-black capitalize ${(r.nine ?? "front") === n ? "border-accent bg-accent/10 text-ink" : "border-sand-200 text-slate-500"}`}>
                              {n} nine
                            </button>
                          ))}
                        </div>
                        <p className="mt-1 text-[12px] leading-5 text-slate-500">
                          On a 9-hole round everyone gets half their strokes{holeByHole ? ", on the hardest holes within that nine" : ""}.
                        </p>
                      </>
                    ) : null}
                  </div>
                </StepCard>

                {/* ---------- 2. The game ---------- */}
                <StepCard
                  n={2}
                  title="The game"
                  done={step2Done}
                  summary={(() => {
                    const label = (sg: Segment) =>
                      `${GAME_NAMES[sg.format] ?? sg.format}${isMatchFormat(sg.format) ? `, ${holeByHole ? styleName(sg.style ?? defaultStyle(sg.format)) : "lower net total wins"}` : ""}`;
                    // A game per tee time: name each one. It used to show the
                    // round's template ("Scramble, stroke play (varies by tee
                    // time)") even when every group was playing match play.
                    const games =
                      mode === "each" && r.teeTimes.length > 0
                        ? [...new Set(r.teeTimes.map((t) => label(segFor(r, t.id))))].join(" / ")
                        : label(tmpl);
                    return `${games}${sides.length ? ` + ${sides.map((x) => SIDE_GAME_NAMES[x.kind].toLowerCase()).join(", ")}` : ""}`;
                  })()}
                  open={stepOpen(r.id, 2, step1Done && !step2Done)}
                  onToggle={() => toggleStep(r.id, 2, step1Done && !step2Done)}
                >
                  {others.length > 0 && !r.finishedAt ? (
                    <div className="mb-2">
                      <p className="text-[11px] font-black uppercase text-slate-500">Same as another round?</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {others.map((o) => (
                          <button key={o.id} type="button" onClick={() => copyGameFrom(r, o)} className="rounded-full border-[1.5px] border-sand-200 bg-white px-3 py-1 text-[12px] font-black text-slate-600">
                            Copy {o.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="flex gap-1.5">
                    {(["same", "each"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        disabled={m === "each" && r.teeTimes.length < 2}
                        onClick={() => setModeFor((x) => ({ ...x, [r.id]: m }))}
                        className={`flex-1 rounded-lg border-[1.5px] px-2 py-1.5 text-[12px] font-black disabled:opacity-40 ${
                          mode === m ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                        }`}
                      >
                        {m === "same" ? "Everyone plays the same game" : "Different game per tee time"}
                      </button>
                    ))}
                  </div>
                  {mode === "same" ? (
                    <GameEditor
                      seg={tmpl}
                      onChange={(patch) => setGameDraft((d) => ({ ...d, [r.id]: { ...tmpl, ...patch } }))}
                      matchesInGroup={1}
                      teamCounts={{ a: Math.min(2, teamCountA), b: Math.min(2, teamCountB) }}
                      teamNames={{ a: teamLabel("A"), b: teamLabel("B") }}
                      holeByHole={holeByHole}
                      nineHoles={r.holesCount === 9}
                    />
                  ) : (
                    <div className="mt-2 space-y-2">
                      {r.teeTimes.map((t) => {
                        const sg = segFor(r, t.id);
                        const ids = t.playerIds.filter((id) => !r.netOnly.includes(id));
                        const a = ids.filter((id) => teamOf(id) === "A").length;
                        const b = ids.filter((id) => teamOf(id) === "B").length;
                        const count = sg.format === "match_play" ? Math.min(a, b) : a > 0 && b > 0 ? 1 : 0;
                        return (
                          <div key={t.id} className="rounded-xl bg-[#f7f6f1] p-2.5">
                            <p className="text-[12px] font-black text-ink">
                              {t.time} · {t.playerIds.map((id) => roster.find((p) => p.id === id)?.name ?? "").join(", ") || "nobody yet"}
                            </p>
                            <GameEditor
                              seg={sg}
                              onChange={(patch) => updateSeg(r.id, t.id, patch)}
                              matchesInGroup={count}
                              perTeeTime
                              teamCounts={{ a, b }}
                              teamNames={{ a: teamLabel("A"), b: teamLabel("B") }}
                              holeByHole={holeByHole}
                              nineHoles={r.holesCount === 9}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="mt-3">
                    <p className="text-[11px] font-black uppercase text-slate-500">Bonus games</p>
                    <p className="mb-1.5 text-[11px] leading-4 text-slate-500">Played alongside the main game by everyone in the round. Optional.</p>
                    <SideGamesEditor
                      games={sides}
                      onChange={(next) => setSideDraft((d) => ({ ...d, [r.id]: next }))}
                      players={roster.length}
                      holeByHole={holeByHole}
                      disabled={Boolean(r.finishedAt)}
                      mainFormat={mode === "same" ? tmpl.format : undefined}
                    />
                  </div>
                  <button type="button" disabled={busy || Boolean(r.finishedAt)} onClick={() => void saveGame(r)}
                    className="mt-3 w-full rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-50">
                    {busy ? "Saving…" : r.teeTimes.length ? "Save the game" : "Save the game - then build the groups"}
                  </button>
                  {r.startedAt && !r.finishedAt ? (
                    <p className="mt-1 text-[11.5px] font-bold text-amber-800">This round is live - saving changes how it&apos;s scored from now, and the board updates for everyone.</p>
                  ) : null}
                </StepCard>

                {/* ---------- 3. Groups and matchups ---------- */}
                <StepCard
                  n={3}
                  title="Groups and matchups"
                  done={step3Done}
                  summary={
                    r.teeTimes.length
                      ? `${r.teeTimes.length} tee time${r.teeTimes.length === 1 ? "" : "s"} from ${r.teeTimes[0]?.time}${unassigned.length ? ` · ${unassigned.length} not placed` : ""}`
                      : "Not built yet"
                  }
                  open={stepOpen(r.id, 3, step2Done && !step3Done)}
                  onToggle={() => toggleStep(r.id, 3, step2Done && !step3Done)}
                >
                  {!r.startedAt ? (
                    <GroupBuilder round={r} game={tmpl} roster={roster} tripId={tripId} onDone={refresh} note={note} />
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!matchupsReady}
                      onClick={() => setMatchupRound(r.id)}
                      className="rounded-xl border-[1.5px] border-accent bg-accent/10 px-3 py-2 text-sm font-black text-accent-dark disabled:border-sand-200 disabled:bg-white disabled:text-slate-400"
                    >
                      {isPro ? "🎲 Fun draw instead" : "🎲 Fun draw (Pro)"}
                    </button>
                    <span className="text-[11.5px] font-semibold text-slate-500">
                      Hat, wheel, slot machine or captain&apos;s draft - a reveal for the group.{isPro ? "" : " Part of Pro."}
                    </span>
                  </div>
                  {!matchupsReady && r.teeTimes.length > 0 ? (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] leading-5 text-amber-900">
                      <b>Before a draw:</b>
                      {matchupBlockers.map((b) => (
                        <span key={b} className="mt-0.5 block">• {b}</span>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => setTeeOpen((prev) => ({ ...prev, [r.id]: !prev[r.id] }))}
                      className="mb-1 flex w-full items-center justify-between text-left"
                    >
                      <span className="text-xs font-black uppercase tracking-wide text-slate-500">
                        Tee times by hand ({r.teeTimes.length})
                      </span>
                      <span className="text-xs font-black text-slate-400">{teeOpen[r.id] ? "Hide" : "Show"}</span>
                    </button>
                    <p className="text-[11px] leading-4 text-slate-500">Tap a name to move someone in or out of a group. Matchups rebuild from the groups when you save the game.</p>
                    <div className={`mt-2 space-y-2 ${teeOpen[r.id] ? "" : "hidden"}`}>
                      {r.teeTimes.map((t) => {
                        const sg = segFor(r, t.id);
                        return (
                          <div key={t.id} className="rounded-xl bg-[#f7f6f1] p-2.5">
                            <div className="flex items-center gap-2">
                              <input
                                type="time"
                                aria-label="Tee time"
                                className="w-32 rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 text-sm font-black"
                                defaultValue={toTimeInput(t.time)}
                                onChange={async (e) => {
                                  const next = fromTimeInput(e.target.value);
                                  if (!next) return; // cleared box: keep the old time
                                  const sb = getSupabaseClient(); if (!sb) return;
                                  await updateTeeTime(sb, t.id, next); refresh();
                                }}
                              />
                              <span className="text-[12px] text-slate-500">
                                {t.playerCount} players · {GAME_NAMES[sg.format] ?? sg.format}
                              </span>
                              <button type="button" aria-label="Remove tee time" className="ml-auto text-slate-400"
                                onClick={async () => {
                                  const sb = getSupabaseClient(); if (!sb) return;
                                  await deleteTeeTime(sb, t.id); refresh();
                                }}>
                                ✕
                              </button>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1">
                              {roster.map((p) => {
                                const inGroup = t.playerIds.includes(p.id);
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={async () => {
                                      const sb = getSupabaseClient(); if (!sb) return;
                                      const next = inGroup ? t.playerIds.filter((x) => x !== p.id) : [...t.playerIds, p.id];
                                      // "Move" means move: adding someone to this group takes
                                      // them out of the one they were in. Before, they ended up
                                      // in both - two cards for one player.
                                      if (!inGroup) {
                                        for (const other of r.teeTimes) {
                                          if (other.id !== t.id && other.playerIds.includes(p.id)) {
                                            await setTeeTimePlayers(sb, other.id, other.playerIds.filter((x) => x !== p.id));
                                          }
                                        }
                                      }
                                      await setTeeTimePlayers(sb, t.id, next); refresh();
                                    }}
                                    className={`rounded-full px-2 py-1 text-[12px] font-black ${
                                      inGroup
                                        ? teamOf(p.id) === "A" ? "bg-team-north text-white" : "bg-team-south text-white"
                                        : "bg-white text-slate-500"
                                    }`}
                                  >
                                    {p.name}
                                    {inGroup && r.netOnly.includes(p.id) ? " · net only" : ""}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex gap-2">
                        <input
                          type="time"
                          aria-label="New tee time"
                          className={inputClass}
                          value={newTime[r.id] ?? ""}
                          onChange={(e) => setNewTime({ ...newTime, [r.id]: e.target.value })}
                        />
                        <button type="button" disabled={!isValidClock(newTime[r.id] ?? "")}
                          onClick={async () => {
                            const time = fromTimeInput(newTime[r.id] ?? "");
                            if (!time) return;
                            const sb = getSupabaseClient(); if (!sb) return;
                            await addTeeTime(sb, r.id, time, r.teeTimes.length + 1);
                            setNewTime({ ...newTime, [r.id]: "" }); refresh();
                          }}
                          className="whitespace-nowrap rounded-xl bg-fairway-900 px-3 py-2 text-sm font-black text-white disabled:opacity-50">
                          Add tee time
                        </button>
                      </div>
                      {r.netOnly.length > 0 ? (
                        <div className="rounded-xl bg-sky-50 p-2.5">
                          <p className="text-[12px] font-black text-sky-900">No match this round (net board only)</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {r.netOnly.map((id) => (
                              <button key={id} type="button" onClick={async () => {
                                const sb = getSupabaseClient(); if (!sb) return;
                                await saveNetOnly(sb, r.id, r.netOnly.filter((x) => x !== id));
                                if (!r.startedAt) await buildMatchesFromSegments(sb, r.id, roster);
                                refresh();
                              }} className="rounded-full bg-white px-2 py-1 text-[12px] font-black text-sky-900">
                                {roster.find((p) => p.id === id)?.name ?? "Player"} ✕
                              </button>
                            ))}
                          </div>
                          <p className="mt-1 text-[11px] text-sky-900">Tap ✕ to put them back into their group&apos;s match.</p>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </StepCard>

                {/* ---------- 4. Review and start ---------- */}
                <StepCard
                  n={4}
                  title={r.finishedAt ? "Finished" : r.startedAt ? "Live now" : "Review and start"}
                  done={Boolean(r.startedAt)}
                  summary={r.finishedAt ? "Scores are in and points are posted" : r.startedAt ? "Scoring is open" : canStart ? "Ready when you are" : "Some setup is missing"}
                  open={stepOpen(r.id, 4, step3Done)}
                  onToggle={() => toggleStep(r.id, 4, step3Done)}
                >
                  <RoundReview round={r} tripId={tripId} roster={roster} holeByHole={holeByHole} />
                  {zeroPoint > 0 ? (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
                      {zeroPoint} tee time{zeroPoint === 1 ? " plays" : "s play"} for 0 points.
                    </div>
                  ) : null}
                  {!r.startedAt && !canStart ? (
                    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                      <p className="text-[13px] font-black text-amber-900">Can&apos;t start this round yet</p>
                      <p className="mt-0.5 text-[13px] leading-5 text-amber-900">
                        {/* Each blocker names its own fix - a generic "step 1 or Courses" sent
                            people to the wrong place for an empty group. */}
                        {startBlockers.map((b) => b.charAt(0).toUpperCase() + b.slice(1)).join(". ")}. This unlocks as soon as it&apos;s fixed.
                      </p>
                    </div>
                  ) : null}
                  {!r.startedAt && canStart ? (
                    <p className="mt-2 text-[12px] leading-5 text-slate-500">
                      No need to press start on the day - scoring opens by itself 30 minutes before the first tee time. Start it now only to open scoring early.
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!r.startedAt ? (
                      <button type="button" disabled={!canStart} onClick={() => {
                        if (!canStart) return;
                        setConfirmStart(r.id);
                      }} className="rounded-xl bg-fairway-900 px-3 py-2 text-sm font-black text-white disabled:opacity-50">
                        Start round now
                      </button>
                    ) : !r.finishedAt ? (
                      <button type="button" onClick={async () => {
                        setConfirmFinish(r.id);
                        setCheckingScores(true);
                        try { await refresh(); } finally { setCheckingScores(false); }
                      }}
                        className="rounded-xl bg-fairway-900 px-3 py-2 text-sm font-black text-white">
                        Finish round
                      </button>
                    ) : null}
                    {r.finishedAt ? (
                      <button type="button" onClick={() => setConfirmReopen(r.id)}
                        className="rounded-xl border-[1.5px] border-fairway-900 px-3 py-2 text-sm font-black text-fairway-900">
                        Reopen round
                      </button>
                    ) : null}
                  </div>
                </StepCard>

                <button type="button"
                  onClick={async () => {
                    const sb = getSupabaseClient(); if (!sb) return;
                    if (!confirm(`Delete ${r.title}? This removes its matches and scores.`)) return;
                    await deleteRound(sb, r.id); note("Round deleted"); setOpen(null); refresh();
                  }}
                  className="w-full rounded-2xl border-[1.5px] border-red-300 px-4 py-2.5 text-sm font-black text-red-600">
                  Delete this round
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      <button type="button"
        onClick={async () => {
          const sb = getSupabaseClient(); if (!sb) return;
          if (ended) return setError("The tournament has ended. Reopen it on the Basics tab to add a round.");
          // A new round defaults to the day after the last one with a date.
          const lastDate = [...rounds].reverse().find((x) => x.roundDate)?.roundDate ?? null;
          const roundDate = lastDate ? addDays(lastDate, 1) : null;
          const res = await createRound(sb, tripId, {
            title: `Round ${rounds.length + 1}`,
            roundNumber: rounds.length + 1,
            courseId: courses[0]?.id ?? null,
            dateLabel: dateLabelFor(roundDate),
            roundDate,
            arrivalTime: "",
          });
          if (!res.ok) return setError(res.error || "Couldn't add a round.");
          note("Round added"); refresh();
        }}
        className="w-full rounded-2xl border-2 border-dashed border-sand-200 px-4 py-3 font-black text-slate-500">
        + Add a round
      </button>

      {error ? (
        <div className="fixed inset-x-4 bottom-6 z-[200] rounded-2xl border-2 border-red-300 bg-white p-3 shadow-xl">
          <p className="text-[13px] font-bold leading-5 text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            className="mt-2 w-full rounded-xl bg-red-600 px-3 py-2 text-sm font-black text-white"
          >
            Close
          </button>
        </div>
      ) : null}
      {busyNote ? (
        <div className="fixed inset-x-0 bottom-8 z-[200] flex justify-center" role="status" aria-live="polite">
          <span className="flex items-center gap-2 rounded-full bg-fairway-900 px-5 py-2 text-sm font-black text-white shadow-lg">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />
            {busyNote}
          </span>
        </div>
      ) : toast ? (
        <div className="fixed inset-x-0 bottom-8 z-[200] flex justify-center">
          <span className="rounded-full bg-fairway-900 px-5 py-2 text-sm font-black text-white shadow-lg">
            {toast}
          </span>
        </div>
      ) : null}

      {/* matchups - reuses the in-tournament screen inside its own data provider */}
      {matchupRound && joinCode ? (
        <TripStateProvider initialJoinCode={joinCode}>
          <SetMatchupsScreen
            initialRoundId={matchupRound}
            onClose={() => {
              setMatchupRound(null);
              refresh();
            }}
          />
        </TripStateProvider>
      ) : null}

      {allowanceInfo ? (
        <div className="fixed inset-0 z-[160] flex items-center justify-center bg-black/70 p-5">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5">
            <h3 className="font-anton text-2xl tracking-tight text-ink">Handicap allowance</h3>
            <p className="mt-2 text-[14px] leading-6 text-slate-600">
              How much of each player&apos;s course handicap is used. Say a 14 plays a 10 in singles:
            </p>
            <ul className="mt-2 space-y-1 text-[14px] leading-6 text-slate-600">
              <li><b>100%</b> - 14 and 10, so the 14 gets 4 strokes, on stroke index holes 1 to 4.</li>
              <li><b>90%</b> - 13 and 9, so 4 strokes.</li>
              <li><b>50%</b> - 7 and 5, so 2 strokes.</li>
              <li><b>Off</b> - no strokes, straight up.</li>
            </ul>
            <p className="mt-2 text-[13px] leading-5 text-slate-500">Each one is rounded to the nearest whole number, as the official rules do.</p>
            <button type="button" onClick={() => setAllowanceInfo(false)}
              className="mt-4 w-full rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white">
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One step of a round's setup: a numbered header that folds, with its status. */
function StepCard({
  n,
  title,
  done,
  summary,
  open,
  onToggle,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl border-[1.5px] ${open ? "border-fairway-900/25" : "border-sand-200"} bg-white`}>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 p-3 text-left">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-black ${
            done ? "bg-emerald-500 text-white" : "bg-sand-200 text-slate-600"
          }`}
        >
          {done ? "✓" : n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black text-ink">{title}</span>
          {!open ? <span className="block truncate text-[12px] font-semibold text-slate-500">{summary}</span> : null}
        </span>
        <span className="font-black text-slate-300">{open ? "▾" : "›"}</span>
      </button>
      {open ? <div className="border-t border-slate-100 p-3">{children}</div> : null}
    </div>
  );
}
