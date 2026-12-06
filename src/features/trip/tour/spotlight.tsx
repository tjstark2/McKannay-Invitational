"use client";
import { setOverlayOpen } from "@/features/trip/tour/overlayState";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

// A single tour step. `path` is the route it lives on; `appScreen` (optional)
// asks the in-tournament SPA to switch screens; `anchor` is a data-tour id to
// spotlight. No anchor = a centered card.
export type SpotStep = {
  path: string;
  appScreen?: string;
  adminTab?: string;
  tourneyTab?: string;
  anchor?: string;
  title: string;
  body: string;
};

const KEY = "tb_spot";
const EVT = "tb-tour-change";

type TourState = { steps: SpotStep[]; i: number };

function read(): TourState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TourState) : null;
  } catch {
    return null;
  }
}

function write(v: TourState | null) {
  try {
    if (v) sessionStorage.setItem(KEY, JSON.stringify(v));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVT));
}

export function startSpotlightTour(steps: SpotStep[]) {
  if (steps.length === 0) return;
  write({ steps, i: 0 });
}

// First time inside a tournament: the four tabs and what each is for. Kept
// short on purpose - the rest is taught one screen at a time, the first time
// you open each one, when you actually need it.
export function buildMemberSpotlight(code: string, isPro: boolean): SpotStep[] {
  const p = `/t/${code}`;
  const steps: SpotStep[] = [
    { path: p, title: "You're in", body: "Four tabs run the whole trip. Twenty seconds and you'll know where everything is." },
    { path: p, appScreen: "overview", anchor: "nav-overview", title: "Home becomes your round", body: "Between rounds this is your next tee time and your matchup. Once your round starts it turns into the scorecard - your match at the top, then the hole you're on." },
    { path: p, appScreen: "tournament", anchor: "nav-tournament", title: "Standings", body: "Team score, the individual leaderboard, and every match, all on one screen." },
    { path: p, appScreen: "trip", anchor: "nav-trip", title: "Trip", body: "Everyone's tee times, the teams, the players and the rules. Tap any name for their card and full profile - record, scoring and your head to head." },
    { path: p, anchor: "nav-clubhouse", title: "Clubhouse", body: "Chat, photos, and a feed of the best and worst moments as they happen." },
  ];
  if (isPro) {
    steps.push({ path: p, title: "After every round", body: "When your group finishes you'll get a nudge to check your card and vote on four quick awards. The scores hand out the rest - revealed one at a time once the round closes." });
  }
  steps.push({
    path: p,
    appScreen: "overview",
    title: "That's the tour",
    body: "Next, a one-page rundown of how it all works - the games, the points and your strokes. It's always in Trip > Rules, along with this tour.",
  });
  return steps;
}

// Admins play too, so they get the same tour plus what's theirs to run.
export function buildAdminSpotlight(code: string, isPro: boolean): SpotStep[] {
  const steps = buildMemberSpotlight(code, isPro);
  const last = steps.pop()!;
  steps.push({
    path: `/t/${code}`,
    title: "What's yours to run",
    body: "Rounds open on their own 30 minutes before the first tee and close themselves once everyone's done. You'll be told if a round isn't ready - usually matchups not built - and exactly what's missing. Everything else is in Manage.",
  });
  steps.push(last);
  return steps;
}

/**
 * The organizer's setup tour, right after creating a tournament (and from
 * "Show me around" in Manage). It follows the Manage tabs left to right, which
 * is the order setup actually happens in, and switches tabs as it goes - the
 * old one pointed at the Players tab while Manage opened on Basics, so every
 * step searched, gave up, and showed a floating card.
 */
export function buildOrganizerSetup(code: string, name: string, opts: { fromCreate?: boolean } = {}): SpotStep[] {
  const mng = `/manage/${code}`;
  const steps: SpotStep[] = [];
  if (opts.fromCreate) {
    steps.push({
      path: "/home",
      title: `"${name}" is live`,
      body: "Every tournament you run or join lives here. Two minutes and you'll know how to set the whole thing up.",
    });
  }
  steps.push(
    { path: mng, anchor: "mng-checklist", title: "Your checklist", body: "Everything left before the first tee, in one place. Each line says what's missing and jumps to the tab that fixes it. When it's all green, the trip runs itself." },
    { path: mng, adminTab: "basics", anchor: "mng-tabs", title: "Set up runs left to right", body: "Each tab is one step - basics, players, teams, courses, rounds, scoring. Do them in order and the trip is ready." },
    { path: mng, adminTab: "players", anchor: "mng-invite", title: "Get your players in", body: `Invite people by username, or send them the code ${code} - they request in and you approve them right below.` },
    { path: mng, adminTab: "players", anchor: "mng-requests", title: "Approve who joins", body: "Join requests land here. One tap to let them in. Each player sets their handicap when they join." },
    { path: mng, adminTab: "teams", anchor: "mng-panel-teams", title: "Pick the teams", body: "Put everyone on a side yourself, or name two captains and run a Captain's Draft. Teams lock once the first round starts." },
    { path: mng, adminTab: "courses", anchor: "mng-panel-courses", title: "Add each course", body: "Par and stroke index for every hole, and each set of tees with its rating and slope. Snap the scorecard to fill in the holes, then check them against the real card: strokes land on the wrong holes if one is off." },
    { path: mng, adminTab: "rounds", anchor: "mng-panel-rounds", title: "Build each round in four steps", body: "1. When and where. 2. The game - pick it once; the official handicap share is set for you, and bonus games like skins or Stableford are a switch. 3. Groups and matchups - one tap builds fair matchups from the two teams. 4. Review exactly what players will get." },
    { path: mng, adminTab: "scoring", anchor: "mng-panel-scoring", title: "Scoring", body: "Max score per hole (double par unless you change it) and the number of points to win - worked out from your rounds, with an override." },
    { path: mng, adminTab: "rounds", anchor: "mng-guide", title: "Stuck? Every tab has a guide", body: "It explains every setting in plain English - the games, handicap allowances, bonus games, odd numbers and what happens on the day." },
    { path: mng, adminTab: "rounds", title: "Then it runs itself", body: "Scoring opens 30 minutes before the first tee and closes once everyone's done - points post, awards go out. Players get a 'How it works' card for the tournament and for each round, so you won't be explaining the rules all weekend." },
    { path: mng, adminTab: "players", title: "Share the load", body: "Make a player an admin from their card and they can run rounds and scores with you. You can also hand the whole tournament over with Make owner." },
    { path: mng, anchor: "mng-enter", title: "That's setup", body: "Enter the tournament to see what your players see. You can replay this from Show me around at the bottom of Manage." },
  );
  return steps;
}

/** Ask the tournament to replay its tab tour (from Trip > Rules). */
export function replayAppTour() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("tb-replay-tour"));
}

export function endSpotlightTour() {
  write(null);
}

export function TourHost() {
  const pathname = usePathname();
  const router = useRouter();
  const [tour, setTour] = useState<TourState | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const navved = useRef<string>("");

  // hydrate + subscribe
  useEffect(() => {
    setTour(read());
    const h = () => setTour(read());
    window.addEventListener(EVT, h);
    return () => window.removeEventListener(EVT, h);
  }, []);

  const step = tour ? tour.steps[tour.i] : null;
  const onThisPage = !!step && step.path === pathname;

  // Tell the other full-screen layers a tour is up, so they wait their turn
  // (a missed-eagle card used to open on top of "You're in").
  useEffect(() => {
    setOverlayOpen("tour", Boolean(tour));
    return () => setOverlayOpen("tour", false);
  }, [tour]);

  // Navigate to the step's page if we're not on it (only once per target).
  useEffect(() => {
    if (!step) return;
    if (step.path !== pathname) {
      if (navved.current !== step.path) {
        navved.current = step.path;
        router.push(step.path);
      }
    } else {
      navved.current = "";
      if (step.appScreen) {
        window.dispatchEvent(
          new CustomEvent("tb-tour-appscreen", { detail: step.appScreen })
        );
      }
      if (step.adminTab) {
        window.dispatchEvent(
          new CustomEvent("tb-tour-admintab", { detail: step.adminTab })
        );
      }
      if (step.tourneyTab) {
        window.dispatchEvent(
          new CustomEvent("tb-tour-tourneytab", { detail: step.tourneyTab })
        );
      }
    }
  }, [step, pathname, router]);

  // Measure (and keep measuring) the anchored element on this page.
  useEffect(() => {
    setReady(false);
    setRect(null);
    if (!onThisPage || !step) return;
    if (!step.anchor) {
      setReady(true);
      return;
    }
    let tries = 0;
    let timer: number;
    const sel = `[data-tour="${step.anchor}"]`;
    const measure = () => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (el) setRect(el.getBoundingClientRect());
    };
    const find = () => {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        window.setTimeout(() => {
          measure();
          setReady(true);
        }, 380);
      } else if (tries++ < 14) {
        timer = window.setTimeout(find, 170);
      } else {
        setReady(true); // fall back to a centered card
      }
    };
    find();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [onThisPage, step]);

  if (!tour || !step || !onThisPage || !ready) return null;

  const last = tour.i + 1 >= tour.steps.length;
  const next = () => (last ? endSpotlightTour() : write({ steps: tour.steps, i: tour.i + 1 }));
  const back = () => tour.i > 0 && write({ steps: tour.steps, i: tour.i - 1 });

  // Card goes to the top when the highlight sits in the lower half, else bottom.
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const cardBottom = !rect || rect.top < vh * 0.55;

  return (
    <div className="fixed inset-0 z-[130]">
      {rect ? (
        <div
          className="pointer-events-none fixed rounded-2xl"
          style={{
            top: rect.top - 8,
            left: rect.left - 8,
            width: rect.width + 16,
            height: rect.height + 16,
            boxShadow: "0 0 0 9999px rgba(6,20,14,0.62)",
            border: "3px solid #f3b50a",
            transition: "all .25s ease",
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-[rgba(6,20,14,0.62)]" />
      )}

      <div
        className={`fixed left-1/2 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-3xl bg-white p-5 shadow-[0_16px_50px_rgba(0,0,0,0.35)] ${
          cardBottom ? "bottom-5" : "top-5"
        }`}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex gap-1">
            {tour.steps.map((_, k) => (
              <span
                key={k}
                className={`h-1.5 w-4 rounded-full ${k <= tour.i ? "bg-fairway-900" : "bg-sand-200"}`}
              />
            ))}
          </div>
          <button onClick={() => setConfirmSkip(true)} className="text-sm font-bold text-slate-400">
            Skip
          </button>
        </div>
        <h3 className="text-xl font-black text-fairway-900">{step.title}</h3>
        <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          {tour.i > 0 ? (
            <button onClick={back} className="rounded-2xl px-4 py-3 text-sm font-bold text-slate-500">
              Back
            </button>
          ) : null}
          <button
            onClick={next}
            className="flex-1 rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white"
          >
            {last ? "Got it - let's go" : "Next"}
          </button>
        </div>
      </div>

      {confirmSkip ? (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-[0_16px_50px_rgba(0,0,0,0.4)]">
            <div className="text-3xl">✋</div>
            <h3 className="mt-2 text-xl font-black text-fairway-900">Skip the walkthrough?</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
              It&apos;s short, and it shows where everything lives. You can replay it any time - from Trip &gt; Rules, or Show me around in Manage if you&apos;re running things.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={() => setConfirmSkip(false)}
                className="w-full rounded-2xl bg-fairway-900 px-4 py-3.5 font-black text-white"
              >
                Keep showing me
              </button>
              <button
                onClick={endSpotlightTour}
                className="w-full rounded-2xl px-4 py-2.5 text-sm font-bold text-slate-400"
              >
                Skip anyway
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
