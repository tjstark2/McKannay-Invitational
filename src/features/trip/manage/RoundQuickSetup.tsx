"use client";

// Set up a whole round in one go: pick the game once, and the app builds the
// groups and matchups from the two team rosters (balanced by handicap), with
// tee times from a first time and a gap. Every group can still be fine-tuned
// below. Plus: copy the games from another round, and a review of exactly what
// players will get - matches, strokes, points - before anyone tees off.

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { saveNetOnly, saveRoundGame, saveSegments, type RoundSetup, type Segment } from "@/lib/supabase/roundSegments";
import { buildMatchesFromSegments, saveFieldGroups, type RosterPlayerLite } from "@/lib/supabase/roundsAdmin";
import { loadRoundInput } from "@/lib/supabase/roundInput";
import { computeRound, isFieldFormat, matchStrokes, strokesSentence, teamBallStrokes, type RoundResult, type RoundInput } from "@/features/trip/scoring/engine";
import { gameSummary, sideGameSummary } from "@/features/trip/scoring/howItWorks";
import { roundHandicapFor, sideStrokesForTotals } from "@/lib/basicHandicaps";

function addMinutes(clock: string, mins: number): string {
  const m = clock.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return clock;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  const total = h * 60 + Number(m[2]) + mins;
  const hh = Math.floor(total / 60) % 24;
  const mm = total % 60;
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, "0")} ${ampm}`;
}

/** Minutes since midnight for "7:05 AM"; null if it can't be read. */
function clockMinutes(clock: string | undefined): number | null {
  const m = (clock ?? "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return h * 60 + Number(m[2]);
}

function toClock(input: string): string | null {
  const m = input.match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
}

/** Split two rosters into groups for a game, balanced by handicap. */
export function planGroups(
  a: { id: string; hcp: number }[],
  b: { id: string; hcp: number }[],
  format: string,
  /** A lone leftover player: join the last group ("fold") or tee off on their own ("solo"). */
  odd: "fold" | "solo" = "fold"
): string[][] {
  const A = [...a].sort((x, y) => x.hcp - y.hcp).map((x) => x.id);
  const B = [...b].sort((x, y) => x.hcp - y.hcp).map((x) => x.id);
  const groups: string[][] = [];
  if (format === "net_score" || format === "stableford" || format === "casual") {
    // Mix the teams in fours.
    const all: string[] = [];
    for (let i = 0; i < Math.max(A.length, B.length); i++) {
      if (A[i]) all.push(A[i]);
      if (B[i]) all.push(B[i]);
    }
    for (let i = 0; i < all.length; i += 4) groups.push(all.slice(i, i + 4));
    return groups;
  }
  // Pairs of each team per group: best ball / scramble / alternate shot = one
  // 2v2 match, singles = two 1v1 matches (A1 v B1, A2 v B2) in the same group.
  let i = 0;
  while (i < Math.max(A.length, B.length)) {
    const g = [...A.slice(i, i + 2), ...B.slice(i, i + 2)];
    if (g.length) groups.push(g);
    i += 2;
  }
  // A lone leftover player joins the previous group rather than playing alone.
  if (odd === "fold" && groups.length > 1 && groups[groups.length - 1].length === 1) {
    const last = groups.pop()!;
    groups[groups.length - 1].push(...last);
  }
  return groups;
}

/** Who would be left on their own by planGroups, if anyone. */
export function loneLeftover(a: number, b: number, format: string): boolean {
  if (format === "net_score" || format === "stableford" || format === "casual") return false;
  const groups = Math.ceil(Math.max(a, b) / 2);
  const lastA = a - (groups - 1) * 2;
  const lastB = b - (groups - 1) * 2;
  return groups > 1 && Math.max(0, lastA) + Math.max(0, lastB) === 1;
}

/**
 * Step 3: the app builds the groups and matchups from the two team rosters,
 * balanced by handicap, with tee times from a first time and a gap. Uses the
 * round's game from step 2.
 */
export function GroupBuilder({
  round,
  game,
  roster,
  tripId,
  onDone,
  note,
}: {
  round: RoundSetup;
  game: Segment;
  roster: RosterPlayerLite[];
  tripId: string;
  onDone: () => void;
  note: (m: string) => void;
}) {
  const [start, setStart] = useState(() => {
    const t = round.teeTimes[0]?.time;
    const m = t?.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return "08:00";
    let h = Number(m[1]) % 12;
    if (m[3].toUpperCase() === "PM") h += 12;
    return `${String(h).padStart(2, "0")}:${m[2]}`;
  });
  // Start from the gap the round already has (a booked 12:00 / 12:09 stays 9).
  const [gap, setGap] = useState(() => {
    const a = clockMinutes(round.teeTimes[0]?.time);
    const b = clockMinutes(round.teeTimes[1]?.time);
    return a != null && b != null && b > a ? b - a : 10;
  });
  // Until the organizer changes the first time or the gap, keep the tee times
  // the round already has - they're usually what the course booked.
  const [timesEdited, setTimesEdited] = useState(false);
  const [odd, setOdd] = useState<"fold" | "solo">("fold");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const teamCounts = useMemo(
    () => ({ a: roster.filter((p) => p.team === "A").length, b: roster.filter((p) => p.team === "B").length }),
    [roster]
  );
  const unteamed = roster.filter((p) => p.team !== "A" && p.team !== "B");
  const hasLeftover = loneLeftover(teamCounts.a, teamCounts.b, game.format);
  const singlesExtra = game.format === "match_play" ? Math.abs(teamCounts.a - teamCounts.b) : 0;

  const hasGroups = round.teeTimes.some((t) => (t.playerIds?.length ?? 0) > 0);
  const [confirmRebuild, setConfirmRebuild] = useState(false);

  async function build() {
    const sb = getSupabaseClient();
    if (!sb) return;
    if (round.startedAt) return setError("This round has started - change groups one at a time below instead.");
    // Only ask when there are real groups to replace - a template's empty
    // tee times aren't worth a warning. Ask in the page, not a browser box.
    if (hasGroups && !confirmRebuild) {
      setConfirmRebuild(true);
      return;
    }
    setConfirmRebuild(false);
    setBusy(true);
    setError(null);
    const { data: hp } = await sb.from("players").select("id,handicap_index").eq("trip_id", tripId);
    const hcp = new Map(((hp ?? []) as { id: string; handicap_index: number | null }[]).map((p) => [p.id, Number(p.handicap_index ?? 54)]));
    const a = roster.filter((p) => p.team === "A").map((p) => ({ id: p.id, hcp: hcp.get(p.id) ?? 54 }));
    const b = roster.filter((p) => p.team === "B").map((p) => ({ id: p.id, hcp: hcp.get(p.id) ?? 54 }));
    const plan = planGroups(a, b, game.format, odd);
    // The player teeing off alone plays the net board only.
    const solo = odd === "solo" ? plan.filter((g) => g.length === 1).flat() : [];
    const first = toClock(start) ?? "8:00 AM";
    const booked = round.teeTimes.map((t) => t.time).filter((t) => clockMinutes(t) != null);
    const res = await saveFieldGroups(
      sb,
      round.id,
      plan.map((ids, i) => ({
        time: !timesEdited && booked[i] ? booked[i] : addMinutes(first, i * gap),
        playerIds: ids,
      }))
    );
    if (!res.ok) {
      setBusy(false);
      return setError(res.error ?? "Couldn't build the groups.");
    }
    await saveNetOnly(sb, round.id, solo);
    // The new tee times, then the game on every one of them.
    const { data: tts } = await sb
      .from("tee_times")
      .select("id,tee_time_players(player_id)")
      .eq("round_id", round.id)
      .order("sort_order");
    const teamOf = new Map(roster.map((p) => [p.id, p.team]));
    const field = game.format === "net_score" || game.format === "stableford" || game.format === "casual";
    const segs: Segment[] = ((tts ?? []) as { id: string; tee_time_players: { player_id: string }[] }[]).map((t) => {
      const ids = t.tee_time_players.map((x) => x.player_id).filter((id) => !solo.includes(id));
      const na = ids.filter((id) => teamOf.get(id) === "A").length;
      const nb = ids.filter((id) => teamOf.get(id) === "B").length;
      const matches = game.format === "match_play" ? Math.min(na, nb) : field ? 0 : na && nb ? 1 : 0;
      return { ...game, teeTimeId: t.id, points: field ? 0 : game.points * Math.max(1, matches) };
    });
    const s2 = await saveSegments(sb, round.id, segs);
    if (!s2.ok) {
      setBusy(false);
      return setError(s2.error ?? "Couldn't save the games.");
    }
    await saveRoundGame(sb, round.id, game);
    const m = await buildMatchesFromSegments(sb, round.id, roster);
    setBusy(false);
    if (!m.ok) return setError(m.error ?? "Couldn't make the matchups.");
    note(`${round.title}: ${plan.length} group${plan.length === 1 ? "" : "s"}, ${m.built} match${m.built === 1 ? "" : "es"}`);
    onDone();
  }

  return (
    <div className="space-y-2.5">
      {unteamed.length > 0 ? (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-bold text-amber-900">
          Not on a team yet: {unteamed.map((p) => p.name).join(", ")}. Put them on a side in Teams first, or they won&apos;t be placed.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] font-black uppercase text-slate-500">First tee time</span>
          <input type="time" value={start} onChange={(e) => {
              setStart(e.target.value);
              setTimesEdited(true);
            }} className="w-full rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold" />
        </label>
        <label className="block">
          <span className="text-[11px] font-black uppercase text-slate-500">Minutes between groups</span>
          <input inputMode="numeric" value={String(gap)} onChange={(e) => {
              setGap(Number(e.target.value.replace(/[^0-9]/g, "")) || 0);
              setTimesEdited(true);
            }} className="w-full rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold" />
        </label>
      </div>
      {hasLeftover ? (
        <div className="rounded-xl border-[1.5px] border-amber-200 bg-amber-50/60 p-2.5">
          <p className="text-[12px] font-black text-amber-900">
            {teamCounts.a} v {teamCounts.b} - one player is left over. What should they do?
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {(
              [
                ["fold", "Join the last group", game.format === "match_play" ? "Plays net only, alongside a match" : "Makes it a 3 v 2 - their side's best score counts"],
                ["solo", "Net only, own tee time", "No match - they play for the net board"],
              ] as const
            ).map(([v, t, d]) => (
              <button
                key={v}
                type="button"
                onClick={() => setOdd(v)}
                className={`rounded-lg border-[1.5px] px-2 py-1.5 text-left ${odd === v ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"}`}
              >
                <span className="block text-[12px] font-black">{t}</span>
                <span className={`block text-[10.5px] font-semibold ${odd === v ? "text-white/80" : "text-slate-500"}`}>{d}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {singlesExtra > 0 ? (
        <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] font-bold text-amber-900">
          {teamCounts.a} v {teamCounts.b} in singles: {singlesExtra} player{singlesExtra === 1 ? "" : "s"}{" "}won&apos;t have an opponent and play for the net board only. Add a bonus net game in step 2 to give them points to play for.
        </p>
      ) : null}
      <p className="text-[11.5px] leading-4 text-slate-500">
        {isFieldFormat(game.format)
          ? "Players are grouped into tee times. Swap anyone afterwards by tapping names below."
          : "Players are paired by handicap: the two best on each team together, then the next two, and so on - so every match is even. Swap anyone afterwards by tapping names below, or run a fun draw."}
      </p>
      {(() => {
        // A missing handicap pairs as the weakest player (54) but scores off
        // scratch - say so before the build, not after.
        const missing = roster.filter((p) => p.noHandicap).map((p) => p.name);
        return missing.length > 0 && !isFieldFormat(game.format) ? (
          <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] font-bold text-amber-900">
            {missing.join(", ")} {missing.length === 1 ? "has" : "have"} no handicap yet. The pairing puts{" "}
            them last, but the scoring treats them as scratch. Set it on the Teams &amp; Captains tab first for fair matches.
          </p>
        ) : null;
      })()}
      <button type="button" disabled={busy || round.startedAt != null} onClick={() => void build()} className="w-full rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-50">
        {busy
          ? "Building…"
          : confirmRebuild
          ? "Tap again to replace the groups"
          : hasGroups
          ? "Rebuild groups and matchups"
          : "Build groups and matchups"}
      </button>
      {error ? <p className="text-[12px] font-bold text-red-700">{error}</p> : null}
    </div>
  );
}

/** Exactly what players will get: matches, strokes, points, and anything that's off. */
export function RoundReview({ round, tripId, roster, holeByHole = true }: { round: RoundSetup; tripId: string; roster: RosterPlayerLite[]; holeByHole?: boolean }) {
  const [data, setData] = useState<{ input: RoundInput; result: RoundResult } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // A player moved to other tees changes their strokes - redo the review.
  const [teesTick, setTeesTick] = useState(0);
  useEffect(() => {
    const h = (e: Event) => {
      if ((e as CustomEvent).detail === round.id) setTeesTick((n) => n + 1);
    };
    window.addEventListener("tb-player-tees-changed", h);
    return () => window.removeEventListener("tb-player-tees-changed", h);
  }, [round.id]);
  const key = JSON.stringify([round.teeTimes, round.segments, round.courseId, round.teeId, round.holesCount, round.nine, round.sideGames, teesTick]);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    let off = false;
    void (async () => {
      const { data: hp } = await sb.from("players").select("id,display_name,handicap_index").eq("trip_id", tripId);
      const teamOf = new Map(roster.map((p) => [p.id, p.team]));
      const players = ((hp ?? []) as { id: string; display_name: string; handicap_index: number | null }[]).map((p) => ({
        id: p.id,
        name: p.display_name,
        handicapIndex: Number(p.handicap_index ?? 0),
        team: (teamOf.get(p.id) ?? null) as "A" | "B" | null,
      }));
      const loaded = await loadRoundInput(sb, tripId, round, players);
      if (off) return;
      if (!loaded) {
        setProblem(
          !round.courseId
            ? "Pick a course to see the strokes."
            : holeByHole
              ? "Add the course's holes (par and stroke index) on the Courses tab to see strokes."
              : // Totals rounds don't need holes to score - only this preview does.
                "Strokes come off each player's total, so this round is ready. Add the course's holes on the Courses tab to preview them here."
        );
        setData(null);
        return;
      }
      setProblem(null);
      // Basic (totals) scoring is stroke play on net totals, whatever was saved.
      const input = holeByHole
        ? loaded.input
        : { ...loaded.input, groups: loaded.input.groups.map((g) => (g.format === "net_score" || g.format === "stableford" || g.format === "casual" ? g : { ...g, style: "stroke" as const })) };
      setData({ input, result: computeRound(input) });
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tripId, holeByHole]);

  const name = (id: string) => roster.find((p) => p.id === id)?.name ?? "Player";
  const seated = new Set(round.teeTimes.flatMap((t) => t.playerIds));
  const unseated = roster.filter((p) => !seated.has(p.id));

  return (
    <div className="rounded-2xl border-[1.5px] border-sand-200 bg-white p-3">
      <p className="text-xs font-black uppercase tracking-wide text-slate-500">Review - what players get</p>
      {unseated.length > 0 ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-bold text-amber-900">
          Not in a group yet: {unseated.map((p) => p.name).join(", ")}
        </p>
      ) : null}
      {problem ? <p className="mt-2 text-[12px] font-semibold text-slate-500">{problem}</p> : null}
      {data ? (
        <div className="mt-2 space-y-2">
          <p className="text-[13px] font-black text-ink">
            {data.result.available} point{data.result.available === 1 ? "" : "s"} in play this round
            {data.input.groups.some((g) => g.style === "nassau" && g.presses) ? <span className="font-bold text-slate-500"> - plus any Nassau presses</span> : null}
          </p>
          {round.sideGames.map((sg) => (
            <p key={sg.kind} className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12px] leading-5 text-emerald-900">
              {sideGameSummary(sg, round.teeTimes.reduce((n, t) => n + t.playerIds.length, 0))}
            </p>
          ))}
          {round.netOnly.length > 0 ? (
            <p className="rounded-lg bg-sky-50 px-2.5 py-1.5 text-[12px] font-bold text-sky-900">
              No match this round (net board only): {round.netOnly.map(name).join(", ")}
            </p>
          ) : null}
          {data.input.groups.map((g, gi) => {
            const ms = data.input.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].some((id) => g.playerIds.includes(id)));
            return (
              <div key={g.teeTimeId ?? gi} className="rounded-xl bg-[#f7f6f1] p-2.5">
                {/* Same game as the tee time above: don't repeat the whole explanation. */}
                {gi > 0 && gameSummary(data.input.groups[gi - 1], data.input.matches.find((m) => [...m.aPlayers, ...m.bPlayers].some((id) => data.input.groups[gi - 1].playerIds.includes(id)))?.points, !holeByHole) === gameSummary({ ...g, placeValue: data.input.netPlaceValue ?? undefined }, ms[0]?.points, !holeByHole) ? null : (
                  <p className="text-[12px] leading-5 text-slate-700">{gameSummary({ ...g, placeValue: data.input.netPlaceValue ?? undefined }, ms[0]?.points, !holeByHole)}</p>
                )}
                {ms.length === 0 && g.format !== "net_score" && g.format !== "stableford" && g.format !== "casual" ? (
                  (() => {
                    // One team only in this group (a player on their own, say):
                    // there's nobody to play, which isn't a setup gap.
                    const teams = new Set(g.playerIds.map((id) => data.input.players.find((p) => p.id === id)?.team).filter(Boolean));
                    return teams.size < 2 && g.playerIds.length > 0 ? (
                      <p className="mt-1 text-[12px] font-bold text-slate-600">
                        {g.playerIds.map(name).join(", ")} - no one from the other team in this group, so no match. They play for the net board.
                      </p>
                    ) : (
                      <p className="mt-1 text-[12px] font-bold text-amber-800">No matchups yet - build them in step 3.</p>
                    );
                  })()
                ) : null}
                {ms.map((m) => {
                  // Free scoring: one total per side, so the strokes are the
                  // difference off the total, not a list of holes.
                  const totalsLine = (): string => {
                    const inp = data.input;
                    const par = inp.holes.reduce((s, h) => s + h.par, 0) || 72;
                    const hc = (ids: string[]) =>
                      ids.map((id) => {
                        const p = inp.players.find((x) => x.id === id);
                        return roundHandicapFor(p?.handicapIndex ?? 0, inp.playerTees?.[id] ?? inp.tee, par, g.allowancePct, inp.holesCount);
                      });
                    const st = sideStrokesForTotals(g.format, hc(m.aPlayers), hc(m.bPlayers), inp.holesCount, g.allowancePct);
                    if (st.a === 0 && st.b === 0) return "Level - no strokes either way.";
                    const ids = st.a > 0 ? m.aPlayers : m.bPlayers;
                    const n = Math.max(st.a, st.b);
                    return `${ids.map(name).join(" & ")} ${ids.length > 1 ? "take" : "takes"} ${n} off ${ids.length > 1 ? "their" : "the"} total.`;
                  };
                  const lines = !holeByHole && (g.format === "match_play" || g.format === "best_ball" || g.format === "scramble" || g.format === "alternate_shot")
                    ? [totalsLine()]
                    : g.format === "scramble" || g.format === "alternate_shot"
                      ? teamBallStrokes(data.input, m).map((s) => strokesSentence((s.side === "A" ? m.aPlayers : m.bPlayers).map(name).join(" & "), s.byHole, data.input.holesCount))
                      : matchStrokes(data.input, m).map((s) => strokesSentence(name(s.playerId), s.byHole, data.input.holesCount));
                  return (
                    <div key={m.id} className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5">
                      <p className="text-[12.5px] font-black text-ink">
                        {m.aPlayers.map(name).join(" & ")} vs {m.bPlayers.map(name).join(" & ")} · {m.points} pt{m.points === 1 ? "" : "s"}
                      </p>
                      {m.aPlayers.length !== m.bPlayers.length && Math.min(m.aPlayers.length, m.bPlayers.length) === 1 ? (
                        <p className="text-[11.5px] font-bold text-amber-800">
                          {name((m.aPlayers.length === 1 ? m.aPlayers : m.bPlayers)[0])}{" "}plays alone against the pair&apos;s{" "}
                          {g.format === "scramble" || g.format === "alternate_shot" ? "team ball" : "better ball"} - the odd number out.
                        </p>
                      ) : null}
                      {g.allowancePct === 0 ? (
                        // Gross: one line, not "X plays off scratch" for everyone.
                        <p className="text-[11.5px] text-slate-600">No strokes - gross scores.</p>
                      ) : (
                        lines.map((l, i) => (
                          <p key={i} className="text-[11.5px] text-slate-600">{l}</p>
                        ))
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
