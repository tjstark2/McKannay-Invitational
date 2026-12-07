"use client";

// "Ready to tee off?" - the organizer's checklist at the top of Manage. One
// line per thing that has to be true before golf: players and handicaps,
// teams, course data, and each round. Every line that isn't done says what's
// missing and jumps to the tab that fixes it. It uses the same readiness check
// the server uses to hold a round shut, so the two can never disagree.

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { loadCourseHoles, loadCourseTees } from "@/lib/supabase/courseHoles";
import { roundProblems, type Problem } from "@/features/trip/readiness";
import type { ManageTab } from "@/features/trip/manage/TournamentSettings";

type Line = { key: string; label: string; ok: boolean; detail: string; tab: ManageTab };

export function SetupChecklist({ tripId, onGo, refreshKey = 0 }: { tripId: string; onGo: (tab: ManageTab) => void; refreshKey?: string | number }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const [{ data: trip }, { data: players }, { data: teams }, setups, { data: members }] = await Promise.all([
      sb.from("trips").select("scoring_mode,wrapped_at,owner_id").eq("id", tripId).maybeSingle(),
      sb.from("players").select("id,display_name,handicap_index,team_id,account_id").eq("trip_id", tripId),
      sb.from("teams").select("id,code").eq("trip_id", tripId),
      loadRoundSetups(sb, tripId),
      sb.from("trip_members").select("user_id,role").eq("trip_id", tripId).eq("status", "active"),
    ]);
    const holeByHole = (trip as { scoring_mode?: string } | null)?.scoring_mode === "hole_by_hole";
    const ps = (players ?? []) as { id: string; display_name: string; handicap_index: number | null; team_id: string | null }[];
    const codeOf = new Map(((teams ?? []) as { id: string; code: string }[]).map((t) => [t.id, t.code]));
    const teamOf = (id: string) => {
      const t = ps.find((p) => p.id === id)?.team_id;
      const c = t ? codeOf.get(t) : null;
      return c === "A" || c === "B" ? (c as "A" | "B") : null;
    };
    const roundIds = setups.map((r) => r.id);
    const { data: ms } = roundIds.length
      ? await sb.from("matches").select("round_id,match_players(player_id)").in("round_id", roundIds)
      : { data: [] };
    const matchRows = (ms ?? []) as { round_id: string; match_players: { player_id: string }[] }[];
    const courseIds = [...new Set(setups.map((r) => r.courseId).filter(Boolean))] as string[];
    const holesBy = new Map<string, { si: number }[]>();
    const teesOk = new Map<string, boolean>();
    for (const c of courseIds) {
      const [holes, tees] = await Promise.all([loadCourseHoles(sb, c), loadCourseTees(sb, c)]);
      holesBy.set(c, holes);
      teesOk.set(c, tees.length === 0 || tees.some((t) => t.rating && t.slope));
    }

    const out: Line[] = [];
    const noHcp = ps.filter((p) => p.handicap_index == null);
    out.push({
      key: "players",
      label: "Players",
      ok: ps.length >= 2 && noHcp.length === 0,
      detail:
        ps.length < 2
          ? "Invite your group - share the join code"
          : noHcp.length
            ? `${ps.length} in · ${noHcp.length} missing a handicap (${noHcp.slice(0, 3).map((p) => p.display_name).join(", ")}${noHcp.length > 3 ? "..." : ""})`
            : `${ps.length} in, every handicap set`,
      tab: "players",
    });
    // Someone who joined (or accepted an invite) but was never put on a team
    // has no player row at all, so they didn't show up anywhere here - a late
    // joiner just silently wasn't playing.
    const ownerId = (trip as { owner_id?: string } | null)?.owner_id ?? null;
    const placed = new Set(((players ?? []) as { account_id?: string | null }[]).map((p) => p.account_id).filter(Boolean));
    const waiting = ((members ?? []) as { user_id: string; role: string }[]).filter(
      (m) => m.user_id !== ownerId && m.role !== "owner" && !placed.has(m.user_id)
    ).length;
    const unteamed = ps.filter((p) => !teamOf(p.id));
    const a = ps.filter((p) => teamOf(p.id) === "A").length;
    const b = ps.filter((p) => teamOf(p.id) === "B").length;
    out.push({
      key: "teams",
      label: "Teams",
      ok: ps.length > 0 && unteamed.length === 0 && waiting === 0 && a > 0 && b > 0,
      detail: waiting
        ? `${waiting} joined but not on a team yet - add them on the Players tab`
        : unteamed.length ? `${unteamed.length} not on a team yet` : a && b ? `${a} v ${b}${a !== b ? " - uneven is fine, the round setup handles the extra player" : ""}` : "Put players on both teams",
      tab: waiting ? "players" : "teams",
    });
    const holesOkFor = (c: string) => {
      const holes = holesBy.get(c) ?? [];
      return !holeByHole || (holes.length >= 18 && new Set(holes.map((h) => h.si)).size >= 18);
    };
    const badCourses = courseIds.filter((c) => !holesOkFor(c) || !teesOk.get(c));
    const needHoles = courseIds.filter((c) => !holesOkFor(c)).length;
    const needTees = courseIds.filter((c) => !teesOk.get(c)).length;
    // Say exactly what's missing - rating and slope are often in already.
    const courseNeeds = [
      needHoles ? `${courseIds.length === 1 ? "needs" : `${needHoles} ${needHoles === 1 ? "needs" : "need"}`} every hole's par and stroke index` : "",
      needTees ? `${courseIds.length === 1 ? "needs" : `${needTees} ${needTees === 1 ? "needs" : "need"}`} a tee's rating and slope` : "",
    ].filter(Boolean);
    out.push({
      key: "courses",
      label: "Courses",
      ok: courseIds.length > 0 && badCourses.length === 0,
      detail: courseIds.length === 0 ? "Add a course and pick it for each round" : badCourses.length ? `${courseIds.length === 1 ? "The course" : "Courses:"} ${courseNeeds.join("; ")}` : holeByHole
            ? "Hole data and tees in"
            : // Free rounds score totals, so holes aren't needed - but don't claim they're in.
              "Tees in - hole pars only matter for hole-by-hole scoring",
      tab: "courses",
    });
    for (const r of setups.filter((x) => !x.finishedAt)) {
      const problems: Problem[] = r.startedAt
        ? []
        : roundProblems({
            holeByHole,
            roundDate: r.roundDate,
            courseId: r.courseId,
            courseHoles: r.courseId ? holesBy.get(r.courseId) ?? [] : null,
            teeTimes: r.teeTimes,
            formatOf: (tt) => r.segments.find((s) => s.teeTimeId === tt)?.format ?? r.format,
            netOnly: r.netOnly,
            handicapOf: (id) => ps.find((p) => p.id === id)?.handicap_index,
            teamOf,
            matches: matchRows.filter((m) => m.round_id === r.id).map((m) => ({ playerIds: m.match_players.map((x) => x.player_id) })),
          }).filter((p) => p.key !== "holes" && p.key !== "handicaps"); // shown above
      out.push({
        key: `round-${r.id}`,
        label: `${r.title}${r.dateLabel ? ` · ${r.dateLabel}` : ""}`,
        ok: problems.length === 0,
        detail: r.startedAt ? "Live now" : problems.length ? `Needs: ${problems.map((p) => p.text).join(", ")}` : roundReadyLine(r),
        tab: problems[0]?.tab ?? "rounds",
      });
    }
    if (setups.length === 0) out.push({ key: "rounds", label: "Rounds", ok: false, detail: "Add your first round", tab: "rounds" });
    // The finish line: every round played, tournament not yet called.
    const wrapped = Boolean((trip as { wrapped_at?: string | null } | null)?.wrapped_at);
    if (setups.length > 0 && setups.every((x) => x.finishedAt)) {
      out.push({
        key: "finish",
        label: "Crown the champions",
        ok: wrapped,
        detail: wrapped ? "Tournament ended - Trip Wrapped is out" : "Every round is in. End the tournament on Basics to lock scores and open Trip Wrapped",
        tab: "basics",
      });
    }
    setLines(out);
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Edits inside a tab (a team pick, a handicap, a course hole) don't change
  // the tab, so also re-check every few seconds while the page is in view
  // and whenever the window comes back into focus.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void load();
    };
    const id = window.setInterval(tick, 8000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
    };
  }, [load]);

  if (!lines) return null;
  const done = lines.filter((l) => l.ok).length;
  const all = done === lines.length;
  const isOpen = open ?? !all;
  const finishLine = lines.find((l) => l.key === "finish");

  return (
    <section data-tour="mng-checklist" className={`mt-6 rounded-3xl border-[1.5px] ${all ? "border-emerald-200 bg-emerald-50/60" : "border-accent/50 bg-white"} p-4`}>
      <button type="button" onClick={() => setOpen(!isOpen)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="block font-anton text-xl tracking-tight text-ink">{finishLine ? (finishLine.ok ? "Tournament complete ✓" : "The finish line") : all ? "Ready to tee off ✓" : "Ready to tee off?"}</span>
          <span className="block text-[12.5px] font-bold text-slate-500">
            {finishLine
              ? finishLine.ok
                ? "Every round played and the champions crowned."
                : "Every round is in - one step left."
              : all
              ? "Everything's set. Rounds open by themselves 30 minutes before the first tee."
              : `${done} of ${lines.length} ready - tap a line to fix it`}
          </span>
        </span>
        <span className="font-black text-slate-300">{isOpen ? "▾" : "›"}</span>
      </button>
      {isOpen ? (
        <div className="mt-3 space-y-1.5">
          {lines.map((l) => (
            <button
              key={l.key}
              type="button"
              onClick={() => onGo(l.tab)}
              className="flex w-full items-start gap-2.5 rounded-2xl bg-[#f7f6f1] px-3 py-2.5 text-left"
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                  l.ok ? "bg-emerald-500 text-white" : "bg-amber-400 text-amber-950"
                }`}
                aria-label={l.ok ? "Done" : "Needs attention"}
              >
                {l.ok ? "✓" : "!"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black text-ink">{l.label}</span>
                <span className="block text-[12.5px] leading-5 text-slate-600">{l.detail}</span>
              </span>
              {!l.ok ? <span className="shrink-0 text-[12px] font-black text-fairway-900">Fix ›</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function roundReadyLine(r: RoundSetup): string {
  const first = r.teeTimes[0]?.time;
  return first ? `Ready - first group off at ${first}, scoring opens 30 minutes before` : "Ready";
}
