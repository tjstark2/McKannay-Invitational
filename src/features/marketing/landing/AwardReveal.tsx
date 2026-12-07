"use client";

import { useEffect, useState } from "react";
import { useInView, usePrefersReducedMotion } from "@/features/marketing/landing/motion";

// Lines in the app's own voice (see features/awards/moments.ts). Names made up.
const AWARDS: { emoji: string; eyebrow: string; title: string; name: string; line: string; stat?: string }[] = [
  {
    emoji: "💰",
    eyebrow: "Proven by the scores",
    title: "Sandbagger",
    name: "Kip L.",
    line: "Kip L. beat the field by 5 shots. Somebody frisk the bag for a fake handicap card.",
    stat: "5 shots better than the field",
  },
  {
    emoji: "🚂",
    eyebrow: "Proven by the scores",
    title: "Par Train",
    name: "Fox T.",
    line: "All aboard - Fox T. ran off 7 in a row without a bogey. Choo choo, who knew.",
    stat: "7 holes in a row at par or better",
  },
  {
    emoji: "👠",
    eyebrow: "Proven by the scores",
    title: "Cinderella",
    name: "Pip A.",
    line: "Max H. gave Pip A. 8 shots and got rolled by 3. Cinderella story. Glass slipper, rental clubs.",
  },
  {
    emoji: "🎁",
    eyebrow: "Proven by the scores",
    title: "Free Square",
    name: "Hank D.",
    line: "Hank D. got a shot on 11 holes and still made double. Bold strategy. It did not pay off.",
    stat: "11 holes with a shot and still double or worse",
  },
  {
    emoji: "🍺",
    eyebrow: "Voted by the group",
    title: "First Beer",
    name: "Leo B.",
    line: "Leo B. cracked the first one. The group respects the commitment, if not the timing.",
  },
  {
    emoji: "🔥",
    eyebrow: "The headliner",
    title: "The Comeback",
    name: "Oz F.",
    line: "4 down and dead and buried. Oz F. came back and took it off Eli K. anyway. Rude.",
  },
];

/** The post-round reveal, on a loop: drumroll, then the name. */
export function AwardReveal() {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInView<HTMLDivElement>(0.4);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setShown(true);
      return;
    }
    if (!inView) return;
    const t = window.setTimeout(
      () => {
        if (!shown) setShown(true);
        else {
          setShown(false);
          setI((n) => (n + 1) % AWARDS.length);
        }
      },
      shown ? 3600 : 1300
    );
    return () => window.clearTimeout(t);
  }, [shown, inView, reduced]);

  const a = AWARDS[i];

  return (
    <div
      ref={ref}
      className="relative flex min-h-[440px] flex-col items-center justify-center overflow-hidden rounded-[28px] bg-gradient-to-b from-[#16402c] to-[#0a1f16] px-6 py-10 text-center text-[#f6f1e3] shadow-2xl"
    >
      <div className="absolute inset-x-6 top-4 flex gap-1" aria-hidden="true">
        {AWARDS.map((x, n) => (
          <span key={x.title} className={`h-1 flex-1 rounded-full ${n < i ? "bg-accent" : n === i ? "bg-accent/70" : "bg-white/15"}`} />
        ))}
      </div>
      <div key={i} className="tb-motion flex flex-col items-center [animation:tb-rise_.5s_ease-out]">
        <span className={`tb-motion transition-all duration-500 ${shown ? "text-4xl" : "text-6xl"}`} aria-hidden="true">
          {a.emoji}
        </span>
        <p className="mt-3 font-anton text-[12px] uppercase tracking-[0.22em] text-accent">{a.eyebrow}</p>
        <h3 className="mt-1 font-anton text-3xl leading-tight">{a.title}</h3>
      </div>
      {shown ? (
        <div key={`n${i}`} className="tb-motion mt-4 flex flex-col items-center [animation:tb-rise_.5s_ease-out]">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-fairway-800 font-anton text-3xl">{a.name[0]}</span>
          <p className="mt-2 font-anton text-2xl">{a.name}</p>
          <p className="mt-2 max-w-xs text-[15px] font-semibold leading-snug text-white/90">{a.line}</p>
          {a.stat ? <span className="mt-3 rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold text-white/80">{a.stat}</span> : null}
        </div>
      ) : (
        <p className="tb-motion mt-4 text-sm text-white/70 [animation:tb-rise_.4s_ease-out]">And it goes to...</p>
      )}
    </div>
  );
}
