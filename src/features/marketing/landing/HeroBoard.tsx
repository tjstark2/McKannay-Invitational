"use client";

import { useEffect, useMemo, useState } from "react";
import { useInView, usePrefersReducedMotion } from "@/features/marketing/landing/motion";

/*
 * The hero: a Ryder Cup style leaderboard that plays a round of singles on
 * fast-forward. Every cell is a hole - red for the Hawks, blue for the Crew,
 * grey for a half. Matches tee off a few holes apart, close out when the lead
 * beats the holes left, and the team totals flip over as points post.
 * Names and results are made up; the scoring rules are the app's.
 */

type Cell = "A" | "B" | "H";
const MATCHES: { a: string; b: string; holes: string; birdies: number[] }[] = [
  { a: "Hank D.", b: "Jay S.", holes: "AHBAAHABAAHBAHHAAB", birdies: [4, 9, 15] },
  { a: "Gus W.", b: "Kip L.", holes: "BHAABHBBAHABHBAHBA", birdies: [2, 11] },
  { a: "Eli K.", b: "Oz F.", holes: "HABBHABHABBHHABAAA", birdies: [6, 16] },
  { a: "Cal R.", b: "Pip A.", holes: "BBHABBHABHBBAHBAHB", birdies: [1, 8, 13] },
];
const START = [0, 2, 4, 6]; // tee-time stagger, in holes
const BEFORE: [number, number] = [6.5, 5.5];
const TOTAL = 20;
const TICK_MS = 650;
const END_TICK = 18 + START[START.length - 1] + 7; // last match done, then a pause

function playMatch(holes: string, upTo: number) {
  let up = 0;
  let thru = 0;
  let over = false;
  for (let i = 0; i < Math.min(upTo, 18); i++) {
    if (over) break;
    const c = holes[i] as Cell;
    up += c === "A" ? 1 : c === "B" ? -1 : 0;
    thru = i + 1;
    if (Math.abs(up) > 18 - thru) over = true;
  }
  if (thru === 18) over = true;
  return { up, thru, over };
}

function statusLabel(up: number, thru: number, over: boolean) {
  const left = 18 - thru;
  if (thru === 0) return { big: "-", small: "on the tee" };
  if (over) {
    if (up === 0) return { big: "AS", small: "halved" };
    return { big: left > 0 ? `${Math.abs(up)}&${left}` : `${Math.abs(up)} UP`, small: "final" };
  }
  if (up === 0) return { big: "AS", small: `thru ${thru}` };
  return { big: `${Math.abs(up)} UP`, small: `thru ${thru}` };
}

function fmt(n: number) {
  const whole = Math.floor(n);
  return n % 1 ? (
    <>
      {whole || ""}
      <span className="text-[0.62em] align-top">½</span>
    </>
  ) : (
    String(n)
  );
}

/** A number that flips over when it changes, like a slotted scoreboard tile. */
function Flip({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span key={value} className={`tb-motion inline-block [animation:tb-flip_.55s_cubic-bezier(.2,.8,.2,1)] ${className}`}>
      {fmt(value)}
    </span>
  );
}

export function HeroBoard() {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInView<HTMLDivElement>(0.2);
  const [tick, setTick] = useState(reduced ? END_TICK : 3);

  useEffect(() => {
    if (reduced || !inView) return;
    const t = window.setTimeout(() => setTick((n) => (n >= END_TICK ? 0 : n + 1)), tick === 0 ? 1200 : TICK_MS);
    return () => window.clearTimeout(t);
  }, [tick, reduced, inView]);

  const rows = useMemo(
    () =>
      MATCHES.map((m, i) => {
        const played = Math.max(0, tick - START[i]);
        const s = playMatch(m.holes, played);
        return { ...m, ...s, label: statusLabel(s.up, s.thru, s.over) };
      }),
    [tick]
  );

  const posted = rows.reduce<[number, number]>(
    (acc, r) => (r.over ? [acc[0] + (r.up > 0 ? 1 : r.up === 0 ? 0.5 : 0), acc[1] + (r.up < 0 ? 1 : r.up === 0 ? 0.5 : 0)] : acc),
    [0, 0]
  );
  const trip: [number, number] = [BEFORE[0] + posted[0], BEFORE[1] + posted[1]];
  const going = rows.filter((r) => !r.over && r.thru > 0).length;
  const allDone = rows.every((r) => r.over);

  // The feed line: the most recent hole anyone finished.
  const latest = useMemo(() => {
    let best: { i: number; hole: number } | null = null;
    rows.forEach((r, i) => {
      if (r.thru > 0 && !r.over && (!best || r.thru + START[i] > best.hole + START[best.i])) best = { i, hole: r.thru };
    });
    if (!best) return allDone ? "Round final - points posted to the trip." : "First groups on the tee.";
    const { i, hole } = best as { i: number; hole: number };
    const r = rows[i];
    const c = r.holes[hole - 1];
    if (c === "H") return `${r.a} and ${r.b} halve hole ${hole}.`;
    const who = c === "A" ? r.a : r.b;
    return r.birdies.includes(hole) ? `${who} birdied hole ${hole}.` : `${who} wins hole ${hole}.`;
  }, [rows, allDone]);

  return (
    <div ref={ref} className="overflow-hidden rounded-[20px] bg-[#fbfaf5] text-ink shadow-[0_30px_80px_rgba(0,0,0,.35)] ring-1 ring-black/5">
      {/* team totals */}
      <div className="grid grid-cols-[1fr_auto_1fr]">
        <div className="flex items-center justify-between gap-3 bg-team-north px-4 py-3 text-white sm:px-6 sm:py-4">
          <span className="font-anton text-lg leading-none sm:text-3xl">Desert Hawks</span>
          <Flip value={trip[0]} className="font-anton text-4xl leading-none sm:text-6xl" />
        </div>
        <div className="flex flex-col items-center justify-center bg-ink px-3 text-center text-white sm:px-6">
          <span className="font-anton text-[11px] leading-tight text-accent sm:text-sm">{fmt(TOTAL / 2 + 0.5)} to win</span>
          <span className="mt-0.5 text-[10px] font-bold text-white/60 sm:text-xs">{TOTAL - trip[0] - trip[1]} left</span>
        </div>
        <div className="flex items-center justify-between gap-3 bg-team-south px-4 py-3 text-white sm:px-6 sm:py-4">
          <Flip value={trip[1]} className="font-anton text-4xl leading-none sm:text-6xl" />
          <span className="text-right font-anton text-lg leading-none sm:text-3xl">Cactus Crew</span>
        </div>
      </div>

      {/* round header */}
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-[12px] font-bold text-slate-500 sm:px-6">
        <span className="flex items-center gap-2 text-ink">
          {allDone ? (
            <span className="rounded-full bg-fairway-900 px-2 py-0.5 text-[10px] font-black text-white">Final</span>
          ) : (
            <span className="relative flex h-2 w-2">
              <span className="tb-motion absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-mint" />
            </span>
          )}
          Round 3, singles match play
        </span>
        <span>{allDone ? "All 4 matches in" : `${going} on the course`}</span>
      </div>

      {/* hole numbers */}
      <div className="hidden grid-cols-[150px_1fr_84px] items-end gap-3 px-6 pt-3 sm:grid">
        <span />
        <div className="grid grid-cols-[repeat(18,minmax(0,1fr))] gap-[3px] text-center text-[10px] font-bold text-slate-400">
          {Array.from({ length: 18 }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <span />
      </div>

      {/* matches */}
      <ul className="space-y-2.5 px-4 pb-4 pt-3 sm:space-y-2 sm:px-6 sm:pb-5 sm:pt-1.5">
        {rows.map((r) => {
          const lead = r.up > 0 ? "A" : r.up < 0 ? "B" : "H";
          const tone = lead === "A" ? "bg-team-north text-white" : lead === "B" ? "bg-team-south text-white" : "bg-slate-200 text-slate-600";
          return (
            <li key={r.a} className="grid grid-cols-[1fr_72px] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[150px_1fr_84px]">
              <span className="col-span-2 flex items-baseline gap-1.5 text-[13px] font-extrabold sm:col-span-1">
                <span className="text-team-north">{r.a}</span>
                <span className="text-[11px] font-bold text-slate-400">v</span>
                <span className="text-team-south">{r.b}</span>
              </span>
              <div className="grid grid-cols-[repeat(18,minmax(0,1fr))] gap-[3px]">
                {Array.from({ length: 18 }, (_, h) => {
                  const played = h < r.thru;
                  const c = r.holes[h] as Cell;
                  const bg = !played
                    ? r.over
                      ? "bg-slate-100/60"
                      : "bg-slate-100"
                    : c === "A"
                      ? "bg-team-north"
                      : c === "B"
                        ? "bg-team-south"
                        : "bg-slate-300";
                  const birdie = played && c !== "H" && r.birdies.includes(h + 1);
                  return (
                    <span
                      key={h}
                      className={`relative h-5 rounded-[3px] transition-colors duration-300 sm:h-6 ${bg} ${played && h === r.thru - 1 && !r.over ? "tb-motion [animation:tb-pop_.4s_ease-out]" : ""}`}
                    >
                      {birdie ? <span className="absolute inset-0 m-auto h-1.5 w-1.5 rounded-full bg-white/90" aria-hidden="true" /> : null}
                    </span>
                  );
                })}
              </div>
              <span className={`flex h-9 flex-col items-center justify-center rounded-lg leading-none transition-colors ${tone}`}>
                <span className="font-anton text-[17px]">{r.label.big}</span>
                <span className="mt-0.5 text-[9px] font-bold opacity-80">{r.label.small}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {/* feed */}
      <div className="flex items-center gap-2 border-t border-line bg-white px-4 py-2.5 text-[13px] sm:px-6" aria-live="off">
        <span className="shrink-0 rounded-full bg-fairway-900/10 px-2 py-0.5 text-[10px] font-black text-fairway-900">Clubhouse</span>
        <span key={latest} className="tb-motion truncate font-semibold text-slate-700 [animation:tb-rise_.35s_ease-out]">
          {latest}
        </span>
        <span className="ml-auto hidden shrink-0 text-[11px] font-bold text-slate-400 sm:inline">● birdie</span>
      </div>
    </div>
  );
}
