"use client";

import { isMatchFormat } from "@/features/trip/scoring/engine";
import { fmtPts } from "@/lib/format";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { useTripState } from "@/features/trip/state/TripStateContext";
import { getSupabaseClient } from "@/lib/supabase/client";
import { loadTripRules, type TripRule } from "@/lib/supabase/tripRules";
import { ANSWER_LABELS, presetByKey } from "@/features/trip/rules/presetRules";
import { loadRoundSetups, type RoundSetup } from "@/lib/supabase/roundSegments";
import { groupsFor } from "@/lib/supabase/roundInput";
import { gameSummary, maxScoreLine, sideGameSummary } from "@/features/trip/scoring/howItWorks";
import { openTripHowItWorks } from "@/features/trip/guide/TripHowItWorks";
import { replayAppTour } from "@/features/trip/tour/spotlight";

type RuleTab = "overview" | "formats" | "handicaps" | "local" | "admin";

export function RulesScreen() {
  const [activeTab, setActiveTab] = useState<RuleTab>("overview");
  const { trip, teams, players, scoringSettings, rounds, matches } = useTripState();
  const [houseRules, setHouseRules] = useState<TripRule[]>([]);
  const [setups, setSetups] = useState<RoundSetup[] | null>(null);
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    let off = false;
    void loadRoundSetups(sb, trip.id).then((x) => {
      if (!off) setSetups(x);
    });
    return () => {
      off = true;
    };
  }, [trip.id]);

  const loadRules = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setHouseRules(await loadTripRules(supabase, trip.id));
  }, [trip.id]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  void players;

  const tabs = [
    { id: "overview", label: "Overview" },
    { id: "formats", label: "Formats" },
    { id: "handicaps", label: "Handicaps" },
    { id: "local", label: "Local Rules" },
    { id: "admin", label: "Admin" },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <SectionHeader
          title="Rules"
          subtitle="Official format and tournament guidelines."
        />
        <img
          src="/brand/rules-birdy.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none -mt-1 h-24 w-auto shrink-0 drop-shadow-[0_10px_14px_rgba(11,36,24,0.35)]"
        />
      </div>

      <button
        type="button"
        onClick={openTripHowItWorks}
        className="flex w-full items-center justify-between rounded-2xl border-[1.5px] border-fairway-900/20 bg-white px-4 py-3 text-left"
      >
        <span>
          <span className="block text-xs font-black uppercase tracking-wide text-slate-500">New here?</span>
          <span className="block text-[14px] font-black text-ink">How this tournament works</span>
        </span>
        <span className="text-[13px] font-black text-fairway-900">Open</span>
      </button>
      <button
        type="button"
        onClick={replayAppTour}
        className="-mt-2 w-full text-center text-[13px] font-black text-fairway-900 underline-offset-2 hover:underline"
      >
        Replay the app tour
      </button>

      <div className="grid grid-cols-3 gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-3 py-2 text-sm font-black ${
              activeTab === tab.id
                ? "bg-fairway-900 text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <>
          <Card className="p-4">
            <h2 className="font-black">Tournament Overview</h2>

            <div className="mt-4 space-y-3">
              <div className="rounded-xl bg-[#f3efe6] p-3">
                <p className="font-black">
                  {fmtPts(trip.totalPoints)} Total Points Available
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Points are split across all rounds in the schedule.
                </p>
              </div>

              <div className="rounded-xl bg-[#f3efe6] p-3">
                <p className="font-black">{fmtPts(trip.winningNumber)} Points Wins</p>
                <p className="mt-1 text-sm text-slate-600">
                  A team needs {fmtPts(trip.winningNumber)} or more points to win
                  outright.
                </p>
              </div>

              <div className="rounded-xl bg-[#f3efe6] p-3">
                <p className="font-black">{fmtPts(trip.retainNumber)}-{fmtPts(trip.retainNumber)} tie</p>
                <p className="mt-1 text-sm text-slate-600">
                  {(() => {
                    // A house rule about ties says how this group settles it
                    // (a playoff hole, a shared cup) - use it. Otherwise only
                    // claim "the defending champion keeps it" when there is one.
                    const tieRule = houseRules.find((r) => /tie|playoff/i.test(`${r.title} ${r.body ?? ""}`));
                    if (tieRule) return tieRule.body || tieRule.title;
                    if (trip.defendingTeam) {
                      const name = teams.find((t) => t.id === trip.defendingTeam)?.name ?? "The defending champion";
                      return `If it ends level, ${name} keep the cup as defending champions.`;
                    }
                    return "If it ends level, it's a tie - nobody is defending the cup.";
                  })()}
                </p>
              </div>
            </div>
          </Card>
        </>
      )}

      {activeTab === "formats" && (
        <>
          {setups === null ? (
            <Card className="p-4">
              <p className="text-sm text-slate-500">Loading the rounds…</p>
            </Card>
          ) : setups.length === 0 ? (
            <Card className="p-4">
              <p className="text-sm text-slate-500">No rounds set up yet.</p>
            </Card>
          ) : (
            setups.map((r) => {
              // Basic (totals) scoring is always stroke play on net totals - whatever
              // the saved game says - so the rules never read "win more holes".
              const games = groupsFor(r).map((g) =>
                trip.scoringMode !== "hole_by_hole" && isMatchFormat(g.format) ? { ...g, style: "stroke" as const } : g
              );
              const seen = new Set<string>();
              const unique = games.filter((g) => {
                const k = `${g.format}|${g.style}|${g.allowancePct}|${g.minUses}|${g.partnerPick}`;
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
              });
              const stateRound = rounds.find((x) => x.id === r.id);
              const roundMatches = matches.filter((m) => m.roundId === r.id);
              const ptsFor = (g: (typeof games)[number]) => {
                const m = roundMatches.find((mm) => [...mm.aPlayers, ...mm.bPlayers].some((id) => g.playerIds.includes(id)));
                return m?.points;
              };
              return (
                <Card key={r.id} className="p-4">
                  <h2 className="font-black">{r.title}</h2>
                  <p className="mt-0.5 text-xs font-bold text-slate-500">
                    {r.holesCount === 9 ? `${r.nine === "back" ? "Back" : "Front"} 9` : "18 holes"}
                    {stateRound ? ` · ${stateRound.pointsAvailable} point${stateRound.pointsAvailable === 1 ? "" : "s"} in play` : ""}
                  </p>
                  <div className="mt-2 space-y-2">
                    {unique.map((g, i) => (
                      <p key={i} className="rounded-xl bg-[#f3efe6] p-3 text-[13px] leading-5 text-slate-700">
                        {gameSummary(g, ptsFor(g), trip.scoringMode !== "hole_by_hole")}
                      </p>
                    ))}
                    {r.sideGames.map((sg) => (
                      <p key={sg.kind} className="rounded-xl bg-emerald-50 p-3 text-[13px] leading-5 text-emerald-900">
                        {sideGameSummary(sg, games.reduce((n, g) => n + g.playerIds.length, 0))}
                      </p>
                    ))}
                  </div>
                </Card>
              );
            })
          )}
          {maxScoreLine(scoringSettings.maxScore) ? (
            <Card className="p-4">
              <h2 className="font-black">Max score</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{maxScoreLine(scoringSettings.maxScore)}</p>
            </Card>
          ) : null}
        </>
      )}

      {activeTab === "handicaps" && (
        <>
          <Card className="p-4">
            <h2 className="font-black">How strokes are worked out</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-600">
              <li>
                <b>Course handicap</b> = Handicap Index × (Slope ÷ 113) + (Rating − Par), rounded to the nearest
                whole number, from the tees you play.
              </li>
              <li>
                <b>Playing handicap</b>{" "}= course handicap × the game&apos;s allowance (for example 90% in best ball),
                rounded to nearest. A plus handicap gives strokes back.
              </li>
              {trip.scoringMode === "hole_by_hole" ? (
                <>
                  <li>
                    <b>In a match</b>, the best player in that match plays off 0 and everyone else gets the
                    difference. In individual net, everyone gets their own playing handicap.
                  </li>
                  <li>Strokes go on the hardest holes first (stroke index 1 up). A 9-hole round halves them.</li>
                </>
              ) : (
                <>
                  <li>
                    <b>In a match</b>, the side with the higher handicap takes the difference off its total (a
                    pair plays off the average of its two). In individual net, everyone takes their own playing
                    handicap off their total.
                  </li>
                  <li>A 9-hole round halves them.</li>
                </>
              )}
              <li>Your handicap is locked when the round starts, so a later change only affects future rounds.</li>
            </ol>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Official allowances</h2>
            <div className="mt-3 space-y-1 rounded-xl bg-[#f3efe6] p-3 text-sm text-slate-700">
              <p>Singles, match play: 100%</p>
              <p>Singles, stroke play: 95%</p>
              <p>Best ball, match play: 90%</p>
              <p>Best ball, stroke play: 85%</p>
              <p>Individual net: 95%</p>
              <p>Scramble: 35% low + 15% high (pairs), 25/20/15/10% (fours)</p>
            </div>
            <p className="mt-2 text-[12px] text-slate-500">
              From the USGA Rules of Handicapping, Appendix C. Each round shows what it actually uses on the Formats tab.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Example</h2>
            <div className="mt-3 space-y-2 rounded-xl bg-[#f3efe6] p-3 text-sm text-slate-700">
              <p>Rating 71.6, slope 135, par 72. Index 10 and index 18.</p>
              <p>10 × (135 ÷ 113) − 0.4 = 11.55 → course handicap 12</p>
              <p>18 × (135 ÷ 113) − 0.4 = 21.1 → course handicap 21</p>
              <p>Singles at 100%: the 18 gets 9 strokes, on stroke index 1-9</p>
              <p>Best ball at 90%: 11 and 19, so 8 strokes</p>
            </div>
          </Card>
        </>
      )}

      {activeTab === "local" && (
        <>
          {houseRules.length > 0 ? (
            <>
              <Card className="border-2 border-fairway-900 p-4">
                <h2 className="font-black">House rules</h2>
                <p className="mt-1 text-[13px] leading-5 text-slate-500">
                  Set by the organizers for this tournament. These win over the
                  defaults below.
                </p>
              </Card>
              {houseRules.map((r) => {
                const preset = r.ruleKey ? presetByKey(r.ruleKey) : undefined;
                return (
                  <Card key={r.id} className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-black">{r.title}</h2>
                      {!r.isCustom ? (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-black uppercase ${
                            r.answer === "yes"
                              ? "bg-emerald-100 text-emerald-700"
                              : r.answer === "no"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {ANSWER_LABELS[r.answer]}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      {r.isCustom
                        ? r.body
                        : preset?.detail[r.answer] ?? preset?.question ?? ""}
                    </p>
                  </Card>
                );
              })}
            </>
          ) : null}

          {/* The built-in examples only show when the organizers have not set
              their own house rules - otherwise the screen reads as though rules
              nobody chose are in force. */}
          {houseRules.length === 0 ? (
          <>
          <Card className="p-4">
            <h2 className="font-black">Divots & Bad Lies</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Ball may be moved within one club length in the fairway when
              sitting in a divot or clearly damaged lie.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Gimmes</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              No gimmes unless both sides explicitly agree before the round.
              Default rule is that every putt must be holed.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Lost Ball / Out of Bounds</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Standard stroke-and-distance unless modified by local course
              rules or agreed tournament house rules.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Re-Tees / Provisionals</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Players should hit a provisional ball whenever there is reasonable
              doubt that a ball may be lost or out of bounds.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Cart Paths & Obstructions</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Free relief may be taken from cart paths, sprinkler heads, and
              immovable obstructions.
            </p>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Rules Disputes</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Any dispute should be discussed immediately. If unresolved, the
              tournament commissioner makes the final ruling.
            </p>
          </Card>
          </>
          ) : null}
        </>
      )}

      {activeTab === "admin" && (
        <>
          <Card className="p-4">
            <h2 className="font-black">Score Entry</h2>

            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600">
              <li>Players may enter gross scores for all rounds.</li>
              <li>Net scores are calculated automatically when applicable.</li>
              <li>Singles results are calculated from net scores.</li>
              <li>
                Best Ball player scores are informational unless hole-by-hole
                scoring is added later.
              </li>
            </ul>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Best Ball Results</h2>

            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-600">
              <li>Best Ball winners are entered by tournament admin.</li>
              <li>Points are awarded based on the selected winner.</li>
              <li>Individual scores remain available for history and context.</li>
            </ul>
          </Card>

          <Card className="p-4">
            <h2 className="font-black">Format Flexibility</h2>

            <p className="mt-2 text-sm leading-6 text-slate-600">
              The app is built around round formats, so the scoring engine can
              support Best Ball, Singles, and Individual Net Score. However,
              changing a round from one format to another should also update the
              match structure. For example, switching Best Ball to Singles would
              require changing three 2v2 matches into six 1v1 matches.
            </p>
          </Card>
        </>
      )}
    </div>
  );
}