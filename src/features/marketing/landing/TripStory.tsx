"use client";

import { useEffect, useRef, useState } from "react";
import { PhoneFrame } from "@/features/marketing/landing/PhoneFrame";

// A weekend told in timestamps. The phone sticks while the story scrolls past
// it, and swaps to the real screen for each moment. Screens are from a test
// tournament - keep every caption true to the app.
const STEPS: { when: string; title: string; body: string; img: string; alt: string }[] = [
  {
    when: "Friday, 7:40 AM",
    title: "Everyone knows the game before the first tee",
    body: "Each player opens a card with the format, their match and exactly which holes they get strokes on. The rules meeting in the car park is over.",
    img: "/marketing/screen-round-intro.webp",
    alt: "A round card for a singles match, listing each player's strokes",
  },
  {
    when: "Friday, 8:12 AM",
    title: "One phone per group taps the scores",
    body: "Gross scores only. The app works out the nets, moves your match - 1 down, won 4, lost 5 - and turns the card to the next hole.",
    img: "/marketing/screen-scorecard.webp",
    alt: "The hole-by-hole scorecard with score buttons and a live match status",
  },
  {
    when: "Friday, 1:30 PM",
    title: "The house watches the race",
    body: "Team points update hole by hole, with what the round would look like if it ended right now and exactly what it takes to win the trip.",
    img: "/marketing/screen-standings.webp",
    alt: "The live scoreboard with team points for two teams",
  },
  {
    when: "Friday, 6:05 PM",
    title: "The scores hand out the roasts",
    body: "The round closes and the awards appear one at a time. Sandbagger, Bogey Express, Cinderella - every one earned on the card.",
    img: "/marketing/screen-award.webp",
    alt: "An award reveal naming the round's Sandbagger",
  },
  {
    when: "Sunday, 4:48 PM",
    title: "Champions, on every phone at once",
    body: "End the tournament and the winning team, the final score and the roster take over every screen in the group.",
    img: "/marketing/screen-champion.webp",
    alt: "The champions screen for the winning team",
  },
  {
    when: "Sunday, on the ride home",
    title: "Trip Wrapped",
    body: "Every round's awards, the trip MVP and one card made for the group chat - saved straight to the camera roll.",
    img: "/marketing/screen-wrapped.webp",
    alt: "The Trip Wrapped final awards card",
  },
];

export function TripStory() {
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);
  const listRef = useRef<HTMLOListElement | null>(null);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  // Whichever step crosses the middle of the screen is the one on the phone.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
        }
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    stepRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  // The timeline fills as you read down it.
  useEffect(() => {
    const onScroll = () => {
      const el = listRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const mid = window.innerHeight / 2;
      setProgress(Math.min(1, Math.max(0, (mid - r.top) / r.height)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="grid gap-10 md:grid-cols-[1fr_340px] lg:gap-20">
      <ol ref={listRef} className="relative">
        {/* the timeline */}
        <span className="absolute bottom-6 left-[7px] top-6 w-[2px] rounded-full bg-fairway-900/10" aria-hidden="true" />
        <span
          className="absolute left-[7px] top-6 w-[2px] origin-top rounded-full bg-fairway-900"
          style={{ height: "calc(100% - 3rem)", transform: `scaleY(${progress})` }}
          aria-hidden="true"
        />
        {STEPS.map((s, i) => {
          const on = i === active;
          return (
            <li
              key={s.img}
              ref={(el) => {
                stepRefs.current[i] = el;
              }}
              data-step={i}
              className="relative pb-16 pl-10 md:flex md:min-h-[62vh] md:flex-col md:justify-center md:pb-0"
            >
              <span
                className={`absolute left-0 top-1.5 h-4 w-4 rounded-full border-[3px] transition-colors duration-300 md:top-auto ${
                  on ? "border-fairway-900 bg-accent" : i < active ? "border-fairway-900 bg-fairway-900" : "border-fairway-900/25 bg-[#f7f6f1]"
                }`}
                aria-hidden="true"
              />
              <p className={`font-display text-sm font-extrabold transition-colors ${on ? "text-accent-dark" : "text-accent-dark md:text-slate-400"}`}>{s.when}</p>
              <h3
                className={`mt-1 max-w-md font-anton text-3xl leading-[1.05] transition-colors duration-300 md:text-[2.6rem] ${
                  on ? "text-ink" : "text-ink md:text-ink/35"
                }`}
              >
                {s.title}
              </h3>
              <p className={`mt-3 max-w-md text-[17px] leading-7 transition-colors duration-300 ${on ? "text-slate-600" : "text-slate-600 md:text-slate-400"}`}>
                {s.body}
              </p>
              {/* on phones the screen sits with its step */}
              <div className="mt-6 md:hidden">
                <PhoneFrame className="w-[230px]">
                  <img src={s.img} alt={s.alt} loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" />
                </PhoneFrame>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="hidden md:block">
        <div className="sticky top-[calc(50vh-330px)]">
          <div className="relative">
            <div className="absolute -inset-12 rounded-full bg-mint/20 blur-3xl" aria-hidden="true" />
            <PhoneFrame className="relative w-[330px]">
              {STEPS.map((s, i) => (
                <img
                  key={s.img}
                  src={s.img}
                  alt={i === active ? s.alt : ""}
                  aria-hidden={i === active ? undefined : true}
                  loading={i === 0 ? "eager" : "lazy"}
                  className={`tb-motion absolute inset-0 h-full w-full object-cover object-top transition-all duration-500 ${
                    i === active ? "translate-y-0 opacity-100" : i < active ? "-translate-y-4 opacity-0" : "translate-y-4 opacity-0"
                  }`}
                />
              ))}
            </PhoneFrame>
          </div>
        </div>
      </div>
    </div>
  );
}
