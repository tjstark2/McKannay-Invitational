"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useInView, usePrefersReducedMotion } from "@/features/marketing/landing/motion";

// A playable back nine of a singles match. Max gets a stroke on the hardest
// holes, so his net is one lower there - exactly what the real card does.
const HOLES = [
  { n: 12, par: 4, hcp: 6, stroke: true },
  { n: 13, par: 3, hcp: 16, stroke: false },
  { n: 14, par: 5, hcp: 2, stroke: true },
  { n: 15, par: 4, hcp: 10, stroke: false },
  { n: 16, par: 4, hcp: 4, stroke: true },
  { n: 17, par: 3, hcp: 18, stroke: false },
  { n: 18, par: 5, hcp: 8, stroke: false },
];
const LABELS = ["Birdie", "Par", "Bogey", "Double", "Triple"];
const START_UP = 1; // you are 1 up through 11

type Who = "you" | "max";
type Result = { hole: number; you: number; max: number; won: Who | "half" };

function statusText(up: number, thru: number, done: boolean) {
  const left = 18 - thru;
  if (up === 0) return done ? "Match halved" : `All square · thru ${thru}`;
  const leader = up > 0 ? "You" : "Max H.";
  const n = Math.abs(up);
  if (done) return left > 0 ? `${leader} ${up > 0 ? "win" : "wins"} ${n} & ${left}` : `${leader} ${up > 0 ? "win" : "wins"} ${n} up`;
  return `${leader} ${n} up · thru ${thru}`;
}

/** Try-it-yourself scorecard: tap gross scores, watch the nets and the match move. */
export function ScorecardDemo() {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInView<HTMLDivElement>(0.4);
  const [idx, setIdx] = useState(0);
  const [picks, setPicks] = useState<{ you?: number; max?: number }>({});
  const [results, setResults] = useState<Result[]>([]);
  const [touched, setTouched] = useState(false);
  const busy = useRef(false);

  const up = useMemo(
    () => results.reduce((u, r) => u + (r.won === "you" ? 1 : r.won === "max" ? -1 : 0), START_UP),
    [results]
  );
  const thru = 11 + results.length;
  const done = Math.abs(up) > 18 - thru || thru === 18;
  const hole = HOLES[Math.min(idx, HOLES.length - 1)];
  const last = results[results.length - 1];

  // Both scores in: settle the hole, show the result, then move on.
  useEffect(() => {
    if (picks.you == null || picks.max == null || busy.current) return;
    busy.current = true;
    const youNet = picks.you;
    const maxNet = picks.max - (hole.stroke ? 1 : 0);
    const won: Result["won"] = youNet < maxNet ? "you" : maxNet < youNet ? "max" : "half";
    const t = window.setTimeout(() => {
      setResults((r) => [...r, { hole: hole.n, you: youNet, max: maxNet, won }]);
      setPicks({});
      setIdx((i) => i + 1);
      busy.current = false;
    }, 900);
    return () => {
      window.clearTimeout(t);
      busy.current = false;
    };
  }, [picks, hole]);

  // Until someone taps, the card plays itself so the page feels alive.
  useEffect(() => {
    if (touched || reduced || !inView) return;
    const t = window.setTimeout(
      () => {
        if (done) {
          setResults([]);
          setIdx(0);
          setPicks({});
          return;
        }
        const roll = () => hole.par + [-1, 0, 0, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
        setPicks((p) => (p.you == null ? { ...p, you: roll() } : p.max == null ? { ...p, max: roll() } : p));
      },
      done ? 3200 : 1100
    );
    return () => window.clearTimeout(t);
  }, [touched, reduced, inView, picks, done, hole]);

  const tap = (who: Who, v: number) => {
    if (done || busy.current) return;
    setTouched(true);
    setPicks((p) => ({ ...p, [who]: v }));
  };

  const reset = () => {
    setTouched(true);
    setResults([]);
    setIdx(0);
    setPicks({});
  };

  const players: { who: Who; name: string; ring: string }[] = [
    { who: "you", name: "You", ring: "#e5484d" },
    { who: "max", name: "Max H.", ring: "#3b82f6" },
  ];

  return (
    <div ref={ref} className="relative rounded-[22px] border border-line bg-white p-5 shadow-xl">
      {!touched && !done ? (
        <span className="absolute -top-3 right-5 rounded-full bg-ink px-3 py-1 text-[11px] font-black uppercase tracking-wide text-white">
          Try it - tap a score
        </span>
      ) : null}

      <div className="rounded-xl bg-[#f3efe6] px-3 py-2">
        <p key={`${up}-${thru}`} className="tb-motion text-[13px] font-black text-ink [animation:tb-rise_.35s_ease-out]">
          {statusText(up, thru, done)}
        </p>
      </div>

      {/* holes played */}
      <div className="mt-3 flex gap-1">
        {HOLES.map((h) => {
          const r = results.find((x) => x.hole === h.n);
          const bg = !r ? "bg-sand-100" : r.won === "you" ? "bg-team-north" : r.won === "max" ? "bg-team-south" : "bg-slate-300";
          return <span key={h.n} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${bg}`} />;
        })}
      </div>

      {done ? (
        <div className="py-8 text-center">
          <p className="font-anton text-4xl tracking-tight text-ink">{statusText(up, thru, true)}</p>
          <p className="mt-2 text-sm font-bold text-slate-500">The point posts to the team scoreboard the moment the round is finished.</p>
          <button type="button" onClick={reset} className="mt-5 rounded-xl bg-fairway-900 px-5 py-2.5 text-sm font-extrabold text-white">
            Play the back nine again
          </button>
        </div>
      ) : (
        <>
          <div className="mt-3 text-center">
            <p key={hole.n} className="tb-motion font-anton text-3xl tracking-tight text-ink [animation:tb-rise_.35s_ease-out]">
              Hole {hole.n}
            </p>
            <p className="text-[13px] font-bold text-slate-500">
              Par {hole.par} · Course Hcp #{hole.hcp}
            </p>
          </div>
          {players.map((p) => {
            const pick = picks[p.who];
            const dot = p.who === "max" && hole.stroke;
            return (
              <div key={p.who} className="mt-2 rounded-xl bg-[#f7f6f1] p-2.5">
                <div className="flex items-center gap-2">
                  <span className="h-7 w-7 rounded-full bg-white" style={{ boxShadow: `0 0 0 2px ${p.ring}` }} />
                  <span className="flex-1 text-[14px] font-black text-ink">
                    {p.name}
                    {dot ? <span className="ml-1 text-[12px] font-bold text-accent-dark">● 1 stroke here</span> : null}
                  </span>
                  <span className="text-[12px] font-bold text-slate-500">{pick != null ? `net ${pick - (dot ? 1 : 0)}` : "tap a score"}</span>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1.5">
                  {LABELS.map((label, i) => {
                    const v = hole.par - 1 + i;
                    const on = v === pick;
                    return (
                      <button
                        type="button"
                        key={label}
                        onClick={() => tap(p.who, v)}
                        aria-pressed={on}
                        aria-label={`${p.name}: ${v}, ${label}`}
                        className={`flex flex-col items-center rounded-lg border-[1.5px] py-1.5 transition-all active:scale-95 ${
                          on ? "border-fairway-900 bg-fairway-900 text-white" : "border-sand-200 bg-white text-ink hover:border-fairway-900/40"
                        }`}
                      >
                        <span className="text-[16px] font-black leading-none">{v}</span>
                        <span className="mt-0.5 text-[8px] font-black uppercase leading-none">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <p className="mt-3 h-5 text-center text-[13px] font-extrabold text-slate-600" aria-live="polite">
            {last
              ? `Hole ${last.hole}: ${last.won === "you" ? "you won it" : last.won === "max" ? "Max H. won it" : "halved"} - net ${last.you} v ${last.max}`
              : "Enter both scores - the app works out the rest"}
          </p>
        </>
      )}
    </div>
  );
}
