"use client";

// Set up a whole round in one go: pick the game once, and the app builds the
// groups and matchups from the two team rosters (balanced by handicap), with
// tee times from a first time and a gap. Every group can still be fine-tuned
// below. Plus: copy the games from another round, and a review of exactly what
// players will get - matches, strokes, points - before anyone tees off.

import { useEffect, useMemo, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { saveSegments, type RoundSetup, type Segment } from "@/lib/supabase/roundSegments";
import { buildMatchesFromSegments, saveFieldGroups, type RosterPlayerLite } from "@/lib/supabase/roundsAdmin";
import { loadRoundInput } from "@/lib/supabase/roundInput";
import { GameEditor } from "@/features/trip/manage/GameEditor";
import { computeRound, defaultStyle, matchStrokes, officialAllowance, scrambleStrokes, strokesSentence, type RoundResult, type RoundInput } from "@/features/trip/scoring/engine";
import { gameSummary } from "@/features/trip/scoring/howItWorks";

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
  format: string
): string[][] {
  const A = [...a].sort((x, y) => x.hcp - y.hcp).map((x) => x.id);
  const B = [...b].sort((x, y) => x.hcp - y.hcp).map((x) => x.id);
  const groups: string[][] = [];
  if (format === "net_score" || format === "casual") {
    // Mix the teams in fours.
    const all: string[] = [];
    for (let i = 0; i < Math.max(A.length, B.length); i++) {
      if (A[i]) all.push(A[i]);
      if (B[i]) all.push(B[i]);
    }
    for (let i = 0; i < all.length; i += 4) groups.push(all.slice(i, i + 4));
    return groups;
  }
  // Pairs of each team per group: best ball / scramble = one 2v2 match,
  // singles = two 1v1 matches (A1 v B1, A2 v B2) in the same group.
  let i = 0;
  while (i < Math.max(A.length, B.length)) {
    const g = [...A.slice(i, i + 2), ...B.slice(i, i + 2)];
    if (g.length) groups.push(g);
    i += 2;
  }
  // A lone leftover player joins the previous group rather than playing alone.
  if (groups.length > 1 && groups[groups.length - 1].length === 1) {
    const last = groups.pop()!;
    groups[groups.length - 1].push(...last);
  }
  return groups;
}

export function RoundQuickSetup({
  round,
  rounds,
  roster,
  tripId,
  onDone,
  note,
}: {
  round: RoundSetup;
  rounds: RoundSetup[];
  roster: RosterPlayerLite[];
  tripId: string;
  onDone: () => void;
  note: (m: string) => void;
}) {
  const fmt0 = (round.segments[0]?.format ?? round.format ?? "best_ball") as Segment["format"];
  const [open, setOpen] = useState(round.teeTimes.length === 0);
  const [seg, setSeg] = useState<Segment>({
    teeTimeId: null,
    format: fmt0,
    style: defaultStyle(fmt0),
    allowancePct: officialAllowance(fmt0, defaultStyle(fmt0)),
    points: 1,
    minUses: 0,
    partnerPick: "team",
  });
  const [start, setStart] = useState("08:00");
  const [gap, setGap] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const others = rounds.filter((r) => r.id !== round.id && r.segments.length > 0);

  async function build() {
    const sb = getSupabaseClient();
    if (!sb) return;
    if (round.startedAt) return setError("This round has started - change groups one at a time below instead.");
    if (round.teeTimes.length > 0 && !confirm("This replaces this round's tee times and matchups. Scores already entered for this round stay, but check the groups after. Go ahead?")) return;
    setBusy(true);
    setError(null);
    const { data: hp } = await sb.from("players").select("id,handicap_index").eq("trip_id", tripId);
    const hcp = new Map(((hp ?? []) as { id: string; handicap_index: number | null }[]).map((p) => [p.id, Number(p.handicap_index ?? 54)]));
    const a = roster.filter((p) => p.team === "A").map((p) => ({ id: p.id, hcp: hcp.get(p.id) ?? 54 }));
    const b = roster.filter((p) => p.team === "B").map((p) => ({ id: p.id, hcp: hcp.get(p.id) ?? 54 }));
    const plan = planGroups(a, b, seg.format);
    const first = toClock(start) ?? "8:00 AM";
    const res = await saveFieldGroups(
      sb,
      round.id,
      plan.map((ids, i) => ({ time: addMinutes(first, i * gap), playerIds: ids }))
    );
    if (!res.ok) {
      setBusy(false);
      return setError(res.error ?? "Couldn't build the groups.");
    }
    // The new tee times, then the game on every one of them.
    const { data: tts } = await sb
      .from("tee_times")
      .select("id,tee_time_players(player_id)")
      .eq("round_id", round.id)
      .order("sort_order");
    const teamOf = new Map(roster.map((p) => [p.id, p.team]));
    const segs: Segment[] = ((tts ?? []) as { id: string; tee_time_players: { player_id: string }[] }[]).map((t) => {
      const ids = t.tee_time_players.map((x) => x.player_id);
      const na = ids.filter((id) => teamOf.get(id) === "A").length;
      const nb = ids.filter((id) => teamOf.get(id) === "B").length;
      const matches = seg.format === "match_play" ? Math.min(na, nb) : seg.format === "net_score" || seg.format === "casual" ? 0 : na && nb ? 1 : 0;
      return { ...seg, teeTimeId: t.id, points: seg.format === "net_score" || seg.format === "casual" ? 0 : seg.points * Math.max(1, matches) };
    });
    const s2 = await saveSegments(sb, round.id, segs);
    if (!s2.ok) {
      setBusy(false);
      return setError(s2.error ?? "Couldn't save the games.");
    }
    await sb.from("rounds").update({ format: seg.format }).eq("id", round.id);
    const m = await buildMatchesFromSegments(sb, round.id, roster);
    setBusy(false);
    if (!m.ok) return setError(m.error ?? "Couldn't make the matchups.");
    note(`${round.title}: ${plan.length} groups, ${m.built} match${m.built === 1 ? "" : "es"}`);
    setOpen(false);
    onDone();
  }

  async function copyFrom(src: RoundSetup) {
    const sb = getSupabaseClient();
    if (!sb) return;
    if (round.teeTimes.length === 0) return setError("Add tee times first (or build them above), then copy the games.");
    const segs = round.teeTimes.map((t, i) => {
      const from = src.segments.at(Math.min(i, src.segments.length - 1));
      return { ...(from as Segment), teeTimeId: t.id };
    });
    const res = await saveSegments(sb, round.id, segs);
    if (!res.ok) return setError(res.error ?? "Couldn't copy.");
    note(`Copied the games from ${src.title}`);
    onDone();
  }

  const teamCounts = useMemo(
    () => ({ a: roster.filter((p) => p.team === "A").length, b: roster.filter((p) => p.team === "B").length }),
    [roster]
  );

  return (
    <div className="rounded-2xl border-2 border-fairway-900/15 bg-white p-3">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="block text-xs font-black uppercase tracking-wide text-fairway-900">Quick setup</span>
          <span className="block text-[13px] font-semibold text-slate-600">Pick the game once - the app builds the groups and matchups.</span>
        </span>
        <span className="text-[13px] font-black text-fairway-900">{open ? "Hide" : "Open"}</span>
      </button>
      {open ? (
        <div className="mt-2 space-y-3">
          <GameEditor
            seg={seg}
            onChange={(p) => setSeg((s) => ({ ...s, ...p }))}
            matchesInGroup={seg.format === "match_play" ? 2 : 1}
            teamCounts={{ a: Math.min(2, teamCounts.a), b: Math.min(2, teamCounts.b) }}
            teamNames={{ a: "Team A", b: "Team B" }}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-black uppercase text-slate-500">First tee time</span>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="w-full rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold" />
            </label>
            <label className="block">
              <span className="text-[11px] font-black uppercase text-slate-500">Minutes between groups</span>
              <input inputMode="numeric" value={String(gap)} onChange={(e) => setGap(Number(e.target.value.replace(/[^0-9]/g, "")) || 0)} className="w-full rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold" />
            </label>
          </div>
          <p className="text-[11.5px] leading-4 text-slate-500">
            Players are paired by handicap: the two best on each team together, then the next two, and so on. Swap anyone afterwards with Set the Matchups.
          </p>
          <button type="button" disabled={busy} onClick={() => void build()} className="w-full rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white disabled:opacity-50">
            {busy ? "Building…" : round.teeTimes.length ? "Rebuild groups and matchups" : "Build groups and matchups"}
          </button>
          {others.length > 0 ? (
            <div>
              <p className="text-[11px] font-black uppercase text-slate-500">Or copy the games from</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {others.map((o) => (
                  <button key={o.id} type="button" onClick={() => void copyFrom(o)} className="rounded-full border-[1.5px] border-sand-200 bg-white px-3 py-1 text-[12px] font-black text-slate-600">
                    {o.title}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {error ? <p className="text-[12px] font-bold text-red-700">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Exactly what players will get: matches, strokes, points, and anything that's off. */
export function RoundReview({ round, tripId, roster }: { round: RoundSetup; tripId: string; roster: RosterPlayerLite[] }) {
  const [data, setData] = useState<{ input: RoundInput; result: RoundResult } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const key = JSON.stringify([round.teeTimes, round.segments, round.courseId, round.teeId, round.holesCount, round.nine]);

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
        setProblem(round.courseId ? "Add the course's holes (par and stroke index) on the Courses tab to see strokes." : "Pick a course to see the strokes.");
        setData(null);
        return;
      }
      setProblem(null);
      setData({ input: loaded.input, result: computeRound(loaded.input) });
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tripId]);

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
          </p>
          {data.input.groups.map((g, gi) => {
            const ms = data.input.matches.filter((m) => [...m.aPlayers, ...m.bPlayers].some((id) => g.playerIds.includes(id)));
            return (
              <div key={g.teeTimeId ?? gi} className="rounded-xl bg-[#f7f6f1] p-2.5">
                <p className="text-[12px] leading-5 text-slate-700">{gameSummary(g, ms[0]?.points)}</p>
                {ms.length === 0 && g.format !== "net_score" && g.format !== "casual" ? (
                  <p className="mt-1 text-[12px] font-bold text-amber-800">No matchups yet - tap Set the Matchups.</p>
                ) : null}
                {ms.map((m) => {
                  const lines =
                    g.format === "scramble"
                      ? scrambleStrokes(data.input, m).map((s) => strokesSentence((s.side === "A" ? m.aPlayers : m.bPlayers).map(name).join(" & "), s.byHole))
                      : matchStrokes(data.input, m).map((s) => strokesSentence(name(s.playerId), s.byHole));
                  return (
                    <div key={m.id} className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5">
                      <p className="text-[12.5px] font-black text-ink">
                        {m.aPlayers.map(name).join(" & ")} vs {m.bPlayers.map(name).join(" & ")} · {m.points} pt{m.points === 1 ? "" : "s"}
                      </p>
                      {lines.map((l, i) => (
                        <p key={i} className="text-[11.5px] text-slate-600">{l}</p>
                      ))}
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
