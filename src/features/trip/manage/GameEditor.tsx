"use client";

// One tee time's game: what they play, how it's won, the handicap allowance,
// points, and the optional partner / drive rule. Every choice shows what it
// means right where it's made, and a preview shows exactly what players will
// read in "How it works".

import { useEffect, useState } from "react";
import type { Segment, SegmentFormat } from "@/lib/supabase/roundSegments";
import { defaultStyle, officialAllowance } from "@/features/trip/scoring/engine";
import { allowanceChip, allowanceExplainer, gameSummary } from "@/features/trip/scoring/howItWorks";

const GAMES: { id: SegmentFormat; name: string; line: string; holes?: boolean }[] = [
  { id: "best_ball", name: "Best ball", line: "2 v 2, own balls, better net counts" },
  { id: "match_play", name: "Singles", line: "1 v 1, head to head" },
  { id: "scramble", name: "Scramble", line: "Pick the best shot, one ball per side" },
  { id: "alternate_shot", name: "Alternate shot", line: "2 v 2, one ball, take turns" },
  { id: "shamble", name: "Shamble", line: "Best drive, then own ball; better net counts", holes: true },
  { id: "net_score", name: "Individual net", line: "Everyone ranked by net total" },
  { id: "stableford", name: "Stableford", line: "Points per hole, most wins", holes: true },
  { id: "casual", name: "Casual", line: "Just track scores" },
];

const QUICK = [100, 95, 90, 85, 80, 0];

export function GameEditor({
  seg,
  onChange,
  matchesInGroup,
  perTeeTime = false,
  teamCounts,
  teamNames,
  holeByHole = true,
  nineHoles = false,
}: {
  /** A 9-hole round has no front and back, so no Nassau. */
  nineHoles?: boolean;
  /** Basic 9/18 scoring only knows totals: stroke play, no hole rules. */
  holeByHole?: boolean;
  seg: Segment;
  onChange: (patch: Partial<Segment>) => void;
  /** How many matches this group's players make in this game. */
  matchesInGroup: number;
  /** Editing one tee time's game (points stored for the whole tee time). */
  perTeeTime?: boolean;
  teamCounts: { a: number; b: number };
  teamNames: { a: string; b: string };
}) {
  const [customPct, setCustomPct] = useState(false);
  const [placeText, setPlaceText] = useState(String(seg.placeValue ?? 1));
  const format = seg.format;
  const style = seg.style ?? defaultStyle(format);
  const isMatch = format === "match_play" || format === "best_ball" || format === "scramble" || format === "alternate_shot" || format === "shamble";
  const isField = format === "net_score" || format === "stableford";
  const perMatch = matchesInGroup > 0 ? seg.points / matchesInGroup : seg.points;
  const chip = allowanceChip(format, style, seg.allowancePct);

  // Basic (totals) scoring can only ever be stroke play on net totals - say
  // so in the saved game too, or players read "win more holes" for a game
  // decided on totals.
  const basicStroke = (f: SegmentFormat) =>
    !holeByHole && (f === "match_play" || f === "best_ball" || f === "scramble" || f === "alternate_shot");
  useEffect(() => {
    if (nineHoles && seg.style === "nassau") onChange({ style: "match", allowancePct: officialAllowance(seg.format, "match") });
    if (basicStroke(seg.format) && seg.style !== "stroke") onChange({ style: "stroke" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seg.format, seg.style, holeByHole, nineHoles]);

  function pickGame(f: SegmentFormat) {
    const st = basicStroke(f) ? "stroke" : defaultStyle(f);
    onChange({
      format: f,
      style: st,
      // Switching game resets the allowance to that game's official figure.
      allowancePct: officialAllowance(f, st),
      minUses: 0,
      // Points are stored per tee time but shown per match. Switching from
      // best ball (1 match) to singles (2 matches) kept the tee time's 1 point,
      // so each singles match became worth 0.5 - keep the per-match number.
      points:
        f === "net_score" || f === "stableford" || f === "casual"
          ? 0
          : perTeeTime
            ? (perMatch || 1) *
              Math.max(1, f === "match_play" ? Math.min(teamCounts.a, teamCounts.b) : teamCounts.a > 0 && teamCounts.b > 0 ? 1 : 0)
            : perMatch || 1,
    });
  }

  // Odd numbers in this group, said plainly.
  const oddNote = (() => {
    if (!isMatch) return null;
    const { a, b } = teamCounts;
    if (a === 0 || b === 0) return `Only one team is in this group, so no match can be made. Add a player from ${a === 0 ? teamNames.a : teamNames.b} or make it individual net.`;
    if (format === "match_play" && a !== b) {
      const extra = Math.abs(a - b);
      return `${Math.min(a, b)} singles match${Math.min(a, b) === 1 ? "" : "es"}. ${extra} player${extra === 1 ? "" : "s"} from ${a > b ? teamNames.a : teamNames.b} won't have an opponent - they play for individual net only.`;
    }
    if (format === "alternate_shot" && (a !== 2 || b !== 2)) return `Alternate shot needs two players on each side - this group has ${a} v ${b}. Move players between tee times, or pick another game here.`;
    if (format !== "match_play" && a !== b) return `${a} v ${b}: the bigger side's better score counts against the other's - allowed, but say so to the group.`;
    return null;
  })();

  return (
    <div className="mt-2 space-y-2.5">
      <div>
        <p className="text-[11px] font-black uppercase text-slate-500">The game</p>
        <div className="mt-1 grid grid-cols-2 gap-1.5">
          {GAMES.map((g) => {
            const locked = g.holes && !holeByHole;
            return (
              <button
                key={g.id}
                type="button"
                disabled={locked}
                onClick={() => pickGame(g.id)}
                className={`rounded-xl border-[1.5px] px-2.5 py-2 text-left disabled:opacity-50 ${
                  format === g.id ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink"
                }`}
              >
                <span className="block text-[13px] font-black">{g.name}</span>
                <span className={`block text-[11px] font-semibold ${format === g.id ? "text-white/80" : "text-slate-500"}`}>
                  {locked ? "Needs hole-by-hole (Pro)" : g.line}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {isMatch && !holeByHole ? (
        <p className="rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11.5px] font-bold text-sky-900">
          Basic scoring enters totals, so this is played as stroke play on net totals: each side enters one total for the
          round, the side with more strokes gets the difference (a pair gets the average of its two handicaps; scramble and
          alternate shot use their team handicap), and the lower net total wins. Match play, Nassau, the partner rule and
          the drive rule need hole-by-hole scoring (Pro).
        </p>
      ) : null}

      {isMatch && holeByHole ? (
        <div>
          <p className="text-[11px] font-black uppercase text-slate-500">How it&apos;s won</p>
          <div className="mt-1 flex gap-1.5">
            {(nineHoles ? (["match", "stroke"] as const) : (["match", "stroke", "nassau"] as const)).map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => onChange({ style: x, allowancePct: officialAllowance(format, x) })}
                className={`flex-1 rounded-lg border-[1.5px] px-2 py-1.5 text-left ${
                  style === x ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                }`}
              >
                <span className="block text-[12px] font-black">{x === "match" ? "Match play" : x === "stroke" ? "Stroke play" : "Nassau"}</span>
                <span className={`block text-[10.5px] font-semibold ${style === x ? "text-white/80" : "text-slate-500"}`}>
                  {x === "match" ? "Win more holes" : x === "stroke" ? "Lowest net total" : "Front, back, overall"}
                </span>
              </button>
            ))}
          </div>
          {style === "nassau" ? (
            <>
              <p className="mt-1 text-[11px] leading-4 text-slate-500">
                Three matches in one: the front 9, the back 9 and the full 18, each worth a third of the points.
              </p>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(seg.presses)}
                onClick={() => onChange({ presses: !seg.presses })}
                className={`mt-1.5 w-full rounded-lg border-[1.5px] px-2.5 py-1.5 text-left ${
                  seg.presses ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                }`}
              >
                <span className="block text-[12px] font-black">{seg.presses ? "✓ Automatic presses on" : "Automatic presses off"}</span>
                <span className={`block text-[10.5px] font-semibold ${seg.presses ? "text-white/80" : "text-slate-500"}`}>
                  When a side goes 2 down, a new bet starts on the next hole to the end of that nine - worth the same as a leg.
                </span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {format !== "casual" ? (
        <div>
          <p className="text-[11px] font-black uppercase text-slate-500">Handicaps</p>
          <div
            className={`mt-1 rounded-lg px-2.5 py-1.5 text-[12px] font-black ${
              chip.tone === "ok" ? "bg-emerald-50 text-emerald-800" : chip.tone === "custom" ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-900"
            }`}
          >
            {chip.text}
          </div>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">{seg.allowancePct === 0 ? "Gross: nobody gets strokes. Turn handicaps back on with any percentage." : allowanceExplainer(format, !holeByHole)}</p>
          {format !== "scramble" ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {(format === "alternate_shot" ? [50, 40, 0] : QUICK).map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setCustomPct(false);
                    onChange({ allowancePct: pct });
                  }}
                  className={`rounded-lg border-[1.5px] px-2 py-1 text-[12px] font-black ${
                    seg.allowancePct === pct && !customPct ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                  }`}
                >
                  {pct === 0 ? "Off" : `${pct}%`}
                  {pct === officialAllowance(format, style) ? " ★" : ""}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCustomPct(true)}
                className={`rounded-lg border-[1.5px] px-2 py-1 text-[12px] font-black ${customPct ? "border-fairway-900 text-ink" : "border-sand-200 bg-white text-slate-600"}`}
              >
                Other
              </button>
              {customPct ? (
                <input
                  inputMode="numeric"
                  aria-label="Allowance percent"
                  className="w-16 rounded-lg border-[1.5px] border-sand-200 px-2 py-1 text-[12px] font-black"
                  defaultValue={String(seg.allowancePct)}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(100, Number(e.target.value.replace(/[^0-9]/g, "")) || 0));
                    onChange({ allowancePct: n });
                  }}
                />
              ) : null}
            </div>
          ) : (
            <div className="mt-1.5 flex gap-1">
              <button
                type="button"
                onClick={() => onChange({ allowancePct: 100 })}
                className={`flex-1 rounded-lg border-[1.5px] py-1 text-[12px] font-black ${seg.allowancePct > 0 ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"}`}
              >
                Team handicap ★
              </button>
              <button
                type="button"
                onClick={() => onChange({ allowancePct: 0 })}
                className={`flex-1 rounded-lg border-[1.5px] py-1 text-[12px] font-black ${seg.allowancePct === 0 ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"}`}
              >
                Off (gross)
              </button>
            </div>
          )}
          <p className="mt-1 text-[10.5px] font-semibold text-slate-400">★ = official USGA figure</p>
        </div>
      ) : null}

      {isMatch ? (
        <label className="block">
          <span className="text-[11px] font-black uppercase text-slate-500">Points per match</span>
          <div className="flex items-center gap-2">
            <input
              inputMode="decimal"
              value={String(Math.round(perMatch * 100) / 100)}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/[^0-9.]/g, "")) || 0;
                onChange({ points: n * Math.max(1, matchesInGroup) });
              }}
              className="w-20 rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold outline-none"
            />
            <span className="text-[11px] font-semibold text-slate-500">
              {matchesInGroup > 1 ? `${matchesInGroup} matches here = ${Math.round(seg.points * 100) / 100} points` : "Halved = half each"}
            </span>
          </div>
        </label>
      ) : null}

      {(format === "best_ball" || format === "scramble" || format === "shamble") && holeByHole ? (
        <div className="rounded-xl border-[1.5px] border-sand-200 bg-white p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span>
              <span className="block text-[12px] font-black text-ink">
                {format === "best_ball" ? "Each partner's score counts at least" : "Each player's drive used at least"}
              </span>
              <span className="block text-[11px] font-semibold text-slate-500">
                {format === "best_ball"
                  ? (seg.partnerPick ?? "team") === "auto"
                    ? "Stops one partner carrying the other. The app picks whose score counts so the rule is met; it tracks it."
                    : "Stops one partner carrying the other. The team picks as they go; the app tracks it."
                  : "Everyone's tee shot has to matter. Tap whose drive on each hole."}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={(seg.minUses ?? 0) > 0}
              onClick={() => onChange({ minUses: (seg.minUses ?? 0) > 0 ? 0 : format === "best_ball" ? 4 : format === "shamble" ? 4 : 3 })}
              className={`relative h-7 w-12 shrink-0 rounded-full transition ${(seg.minUses ?? 0) > 0 ? "bg-fairway-900" : "bg-slate-300"}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${(seg.minUses ?? 0) > 0 ? "left-6" : "left-1"}`} />
            </button>
          </div>
          {(seg.minUses ?? 0) > 0 ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => onChange({ minUses: Math.max(1, (seg.minUses ?? 1) - 1) })} className="h-8 w-8 rounded-lg border-[1.5px] border-sand-200 font-black">−</button>
                <span className="w-16 text-center text-[14px] font-black text-ink">{seg.minUses} {format === "best_ball" ? "holes" : "drives"}</span>
                <button type="button" onClick={() => onChange({ minUses: Math.min(9, (seg.minUses ?? 0) + 1) })} className="h-8 w-8 rounded-lg border-[1.5px] border-sand-200 font-black">+</button>
              </div>
              {format === "best_ball" ? (
                <div className="flex gap-1.5">
                  {(["team", "auto"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange({ partnerPick: m })}
                      className={`flex-1 rounded-lg border-[1.5px] px-2 py-1.5 text-left ${
                        (seg.partnerPick ?? "team") === m ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-slate-600"
                      }`}
                    >
                      <span className="block text-[12px] font-black">{m === "team" ? "Team picks" : "App picks"}</span>
                      <span className={`block text-[10.5px] font-semibold ${(seg.partnerPick ?? "team") === m ? "text-white/80" : "text-slate-500"}`}>
                        {m === "team" ? "Choose whose score on each hole" : "Better net, locked when needed"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {format === "net_score" && !perTeeTime ? (
        <label className="block">
          <span className="text-[11px] font-black uppercase text-slate-500">Points for each place</span>
          <div className="flex items-center gap-2">
            <input
              inputMode="decimal"
              value={placeText}
              onChange={(e) => {
                const t = e.target.value.replace(/[^0-9.]/g, "");
                setPlaceText(t);
                const n = Number(t);
                if (Number.isFinite(n) && n > 0) onChange({ placeValue: n === 1 ? undefined : n });
              }}
              onBlur={() => setPlaceText(String(seg.placeValue ?? 1))}
              className="w-20 rounded-lg border-[1.5px] border-sand-200 px-2 py-1.5 font-bold outline-none"
            />
            <span className="text-[11px] font-semibold text-slate-500">
              The top half score this much each. 8 players: 4 places x {seg.placeValue ?? 1} = {Math.round(4 * (seg.placeValue ?? 1) * 100) / 100} points.
            </span>
          </div>
        </label>
      ) : null}

      {isField ? (
        <p className="text-[11px] leading-4 text-slate-500">
          Points: the top half of everyone playing {format === "stableford" ? "Stableford" : "individual net"}{" "}this round score{" "}
          {format === "net_score" && (seg.placeValue ?? 1) !== 1 ? `${seg.placeValue} points each` : "a point"}{" "}for their team. Change how many places score in Manage &gt; Scoring.
        </p>
      ) : null}

      {oddNote ? <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] font-bold text-amber-900">{oddNote}</p> : null}

      <div className="rounded-lg bg-white px-2.5 py-2">
        <p className="text-[10.5px] font-black uppercase tracking-wide text-slate-400">Players will read</p>
        <p className="mt-0.5 text-[12px] leading-5 text-slate-700">
          {gameSummary(
            {
              format: format as never,
              style,
              allowancePct: seg.allowancePct,
              minUses: seg.minUses ?? 0,
              partnerPick: seg.partnerPick ?? "team",
              teamSplit: seg.teamSplit ?? null,
              presses: seg.presses ?? false,
            },
            isMatch ? Math.round(perMatch * 100) / 100 : undefined,
            !holeByHole
          )}
        </p>
      </div>
    </div>
  );
}
