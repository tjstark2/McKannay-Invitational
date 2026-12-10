"use client";

import { fmtPts } from "@/lib/format";

// Manage > Scoring: the rules that change scores, in one place. Max score per
// hole, and the points race (worked out from the rounds, with an override).

import { useCallback, useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadRoundSetups, netPlaceValueOf } from "@/lib/supabase/roundSegments";
import { groupsFor, loadMaxScore } from "@/lib/supabase/roundInput";
import { roundPointsAvailable, type MaxScore } from "@/features/trip/scoring/engine";
import { loadTripSettings, saveTripSettings } from "@/lib/supabase/tripSettings";

const OPTIONS: { id: MaxScore; name: string; line: string }[] = [
  { id: "double_par", name: "Double par", line: "No hole counts for more than 2 x par (8 on a par 4). The most common trip rule." },
  { id: "net_double_bogey", name: "Net double bogey", line: "Par + 2 + the strokes you get on the hole. The official cap for posting scores." },
  { id: "none", name: "No cap", line: "Every stroke counts. Slowest, and one blow-up hole can decide a round." },
];

export function ScoringTab({ tripId, canManage }: { tripId: string; canManage: boolean }) {
  const [maxScore, setMaxScore] = useState<MaxScore | null>(null);
  const [missing, setMissing] = useState(false);
  const [total, setTotal] = useState<number | null>(null);
  const [win, setWin] = useState<string>("");
  const [retain, setRetain] = useState<string>("");
  const [msg, setMsg] = useState<string | null>(null);
  // Who holds the trophy coming in. A tie means they keep it. The standings,
  // champions screen and Wrapped all honour it, but nothing let an organizer
  // set it - so "level, the holders keep it" could never happen.
  const [defending, setDefending] = useState<"A" | "B" | null>(null);
  const [playoff, setPlayoff] = useState<"A" | "B" | null>(null);
  const [teamNames, setTeamNames] = useState<{ A: string; B: string }>({ A: "Team A", B: "Team B" });

  const load = useCallback(async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const [ms, setups, settings, mres, check] = await Promise.all([
      loadMaxScore(sb, tripId),
      loadRoundSetups(sb, tripId),
      loadTripSettings(sb, tripId),
      sb.from("matches").select("id,round_id,points,match_players(player_id,side)").in(
        "round_id",
        (await sb.from("rounds").select("id").eq("trip_id", tripId)).data?.map((r: { id: string }) => r.id) ?? []
      ),
      sb.from("scoring_settings").select("max_score").eq("trip_id", tripId).maybeSingle(),
    ]);
    const [{ data: tripRow }, { data: teamRows }] = await Promise.all([
      sb.from("trips").select("defending_team,playoff_winner").eq("id", tripId).maybeSingle(),
      sb.from("teams").select("code,name").eq("trip_id", tripId),
    ]);
    const d = (tripRow as { defending_team?: string | null } | null)?.defending_team;
    setDefending(d === "A" || d === "B" ? d : null);
    const pw = (tripRow as { playoff_winner?: string | null } | null)?.playoff_winner;
    setPlayoff(pw === "A" || pw === "B" ? pw : null);
    const names = { A: "Team A", B: "Team B" };
    for (const t of (teamRows ?? []) as { code: string; name: string | null }[]) {
      if ((t.code === "A" || t.code === "B") && t.name) names[t.code] = t.name;
    }
    setTeamNames(names);
    setMissing(Boolean(check.error));
    setMaxScore(check.error ? null : ms.maxScore);
    const matches = (mres.data ?? []) as { id: string; round_id: string; points: number | null; match_players: { player_id: string; side: string }[] }[];
    // Finished rounds count what they paid out (presses add, a lost skin
    // doesn't) - the same number the standings use.
    const posted = new Map(
      (((await sb.from("rounds").select("id,points_a,points_b,results_at,finished_at").eq("trip_id", tripId)).data ?? []) as {
        id: string; points_a: number | null; points_b: number | null; results_at: string | null; finished_at: string | null;
      }[])
        .filter((x) => x.results_at && x.finished_at)
        .map((x) => [x.id, Number(x.points_a ?? 0) + Number(x.points_b ?? 0)])
    );
    const t = setups.reduce(
      (sum, r) =>
        sum +
        (posted.has(r.id) ? posted.get(r.id)! : roundPointsAvailable({
          format: r.format,
          groups: groupsFor(r),
          netPointOverride: ms.netOverride,
          netPlaceValue: netPlaceValueOf(r.game),
          sideGames: r.sideGames,
          holesCount: r.holesCount === 9 ? 9 : 18,
          matches: matches
            .filter((m) => m.round_id === r.id)
            .map((m) => ({
              id: m.id,
              points: Number(m.points ?? 0),
              aPlayers: m.match_players.filter((x) => x.side === "A").map((x) => x.player_id),
              bPlayers: m.match_players.filter((x) => x.side === "B").map((x) => x.player_id),
            })),
        })),
      0
    );
    setTotal(t);
    setWin(settings?.winningNumber ? String(settings.winningNumber) : "");
    setRetain(settings?.retainNumber ? String(settings.retainNumber) : "");
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickMax(m: MaxScore) {
    const sb = getSupabaseClient();
    if (!sb || !canManage) return;
    setMaxScore(m);
    const { data, error } = await sb.from("scoring_settings").update({ max_score: m }).eq("trip_id", tripId).select("trip_id");
    if (error || !data?.length) {
      const ins = await sb.from("scoring_settings").upsert({ trip_id: tripId, max_score: m }, { onConflict: "trip_id" });
      if (ins.error) return setMsg("Couldn't save - only organizers can change this.");
    }
    setMsg("Saved");
    setTimeout(() => setMsg(null), 1800);
  }

  async function savePlayoff(next: "A" | "B" | null) {
    const sb = getSupabaseClient();
    if (!sb || !canManage) return;
    const prev = playoff;
    setPlayoff(next);
    const { error } = await sb.from("trips").update({ playoff_winner: next }).eq("id", tripId);
    if (error) {
      setPlayoff(prev);
      setMsg("Couldn't save - only organizers can change this.");
    } else setMsg(next ? "Playoff winner saved" : "Playoff cleared");
    setTimeout(() => setMsg(null), 1800);
  }

  async function saveDefending(next: "A" | "B" | null) {
    const sb = getSupabaseClient();
    if (!sb || !canManage) return;
    const prev = defending;
    setDefending(next);
    const { error } = await sb.from("trips").update({ defending_team: next }).eq("id", tripId);
    if (error) {
      setDefending(prev);
      setMsg("Couldn't save - only organizers can change this.");
    } else setMsg("Saved");
    setTimeout(() => setMsg(null), 1800);
  }

  async function saveRace() {
    const sb = getSupabaseClient();
    if (!sb || !canManage) return;
    const res = await saveTripSettings(sb, tripId, {
      winningNumber: win === "" ? null : Number(win),
      retainNumber: retain === "" ? null : Number(retain),
    });
    setMsg(res.ok ? "Saved" : res.error || "Couldn't save");
    setTimeout(() => setMsg(null), 1800);
  }

  // Same rule as the standings: half + 0.5 on a whole/half total, otherwise
  // the next sixth above half (thirds from Nassau legs and presses).
  const autoWin = (() => {
    if (total == null) return null;
    const half = Math.round((total / 2) * 1e6) / 1e6;
    const halves = Math.abs(total * 2 - Math.round(total * 2)) < 1e-6;
    return halves ? half + 0.5 : Math.round(((Math.floor(half * 6 + 1e-6) + 1) / 6) * 100) / 100;
  })();
  const autoRetain = total != null ? Math.round((total / 2) * 100) / 100 : null;

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-line bg-white p-3">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Max score per hole</p>
        <p className="mt-1 text-[13px] leading-5 text-slate-600">
          Applies to every game. With a cap on, the scorecard shows a <b>Pick up</b> button that records the capped score. A finished round keeps the cap it was played under.
        </p>
        {missing ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-bold text-amber-900">
            Run bundleJ.sql in Supabase to switch this on. Until then there is no cap.
          </p>
        ) : (
          <div className="mt-2 space-y-1.5">
            {OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                disabled={!canManage}
                onClick={() => void pickMax(o.id)}
                className={`w-full rounded-xl border-[1.5px] px-3 py-2 text-left ${
                  maxScore === o.id ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink"
                }`}
              >
                <span className="block text-[13px] font-black">
                  {o.name}
                  {o.id === "double_par" ? " (default)" : ""}
                </span>
                <span className={`block text-[11.5px] font-semibold ${maxScore === o.id ? "text-white/80" : "text-slate-500"}`}>{o.line}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-white p-3">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">The points race</p>
        <p className="mt-1 text-[13px] leading-5 text-slate-600">
          {total == null ? "Working it out…" : (
            <>
              <b>{total != null ? fmtPts(total) : 0} points</b>{" "}are in play, worked out from every round&apos;s matches, individual net and Stableford points, and bonus games. A team needs{" "}
              <b>{win || (retain ? Number(retain) + 0.5 : autoWin)}</b> to win; level on{" "}
              <b>{retain || (win ? Number(win) - 0.5 : autoRetain)}</b> each is a tie (if a team is defending the trophy, they keep it).
            </>
          )}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-[11px] font-black uppercase text-slate-500">Points to win</span>
            <input
              inputMode="decimal"
              disabled={!canManage}
              placeholder={autoWin != null ? `${autoWin} (auto)` : ""}
              value={win}
              onChange={(e) => setWin(e.target.value.replace(/[^0-9.]/g, ""))}
              onBlur={() => void saveRace()}
              className="w-full rounded-xl border-[1.5px] border-sand-200 px-3 py-2 font-bold"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-black uppercase text-slate-500">Level (retain)</span>
            <input
              inputMode="decimal"
              disabled={!canManage}
              placeholder={autoRetain != null ? `${autoRetain} (auto)` : ""}
              value={retain}
              onChange={(e) => setRetain(e.target.value.replace(/[^0-9.]/g, ""))}
              onBlur={() => void saveRace()}
              className="w-full rounded-xl border-[1.5px] border-sand-200 px-3 py-2 font-bold"
            />
          </label>
        </div>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">Leave blank to use the automatic numbers - they follow your rounds.</p>
        {(() => {
          // A "to win" at or under half lets both teams reach it; a "retain"
          // at or above "to win" can never be a tie. Neither was checked.
          const w = win === "" ? null : Number(win);
          const rt = retain === "" ? null : Number(retain);
          const msgs: string[] = [];
          if (w != null && total != null && total > 0 && w <= total / 2) {
            msgs.push(`With ${fmtPts(total)} points in play both teams could reach ${fmtPts(w)} - pick more than ${fmtPts(total / 2)}.`);
          }
          if (w != null && rt != null && rt >= w) msgs.push("The level (retain) number should be below the number to win.");
          return msgs.length ? (
            <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1.5 text-[11.5px] font-bold text-amber-900">{msgs.join(" ")}</p>
          ) : null;
        })()}
        <p className="mt-3 text-[11px] font-black uppercase text-slate-500">Defending champions</p>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {([null, "A", "B"] as const).map((code) => (
            <button
              key={code ?? "none"}
              type="button"
              disabled={!canManage}
              onClick={() => void saveDefending(code)}
              className={`rounded-xl border-[1.5px] px-2 py-2 text-[13px] font-black ${
                defending === code ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink"
              }`}
            >
              {code ? teamNames[code] : "Nobody"}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">
          {defending ? `On a tie, ${teamNames[defending]} keep the trophy.` : "Last year's winners? Pick them and they keep the trophy on a tie."}
        </p>

        <p className="mt-4 text-[11px] font-black uppercase text-slate-500">Playoff winner</p>
        <div className="mt-1 grid grid-cols-3 gap-2">
          {([null, "A", "B"] as const).map((code) => (
            <button
              key={code ?? "none"}
              type="button"
              disabled={!canManage}
              onClick={() => void savePlayoff(code)}
              className={`rounded-xl border-[1.5px] px-2 py-2 text-[13px] font-black ${
                playoff === code ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink"
              }`}
            >
              {code ? teamNames[code] : "Not played"}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] font-semibold text-slate-400">
          {playoff
            ? `If the trip ends level, ${teamNames[playoff]} are champions. Only used on a tie.`
            : "Ends level? Play the playoff hole, pick the winner here, then end the tournament."}
        </p>
      </div>

      {msg ? <p className="text-center text-[12px] font-bold text-emerald-700">{msg}</p> : null}
    </div>
  );
}
