"use client";

// The organizer's guide: every setting in Manage, what it does and when to
// change it, in plain English. Opens on the section for the tab you're on.
// The allowance table is built from the engine, so it can never disagree with
// how rounds are actually scored.

import { useEffect, useState } from "react";
import { officialAllowance, sideGameAllowance } from "@/features/trip/scoring/engine";

type Section = { id: string; title: string; body: React.ReactNode };

const TAB_SECTION: Record<string, string> = {
  basics: "order",
  players: "players",
  teams: "teams",
  courses: "courses",
  rounds: "rounds",
  scoring: "points",
  rules: "house",
  pro: "pro",
};

function AllowanceTable() {
  const rows: [string, string, string][] = [
    ["Singles", `${officialAllowance("match_play", "match")}%`, `${officialAllowance("match_play", "stroke")}%`],
    ["Best ball", `${officialAllowance("best_ball", "match")}%`, `${officialAllowance("best_ball", "stroke")}%`],
    ["Shamble", `${officialAllowance("shamble", "match")}%`, `${officialAllowance("shamble", "stroke")}%`],
    ["Alternate shot", `${officialAllowance("alternate_shot", "match")}% of the pair's total`, `${officialAllowance("alternate_shot", "stroke")}% of the pair's total`],
    ["Scramble", "35% low + 15% high (2s)", "25/20/15/10% (4s)"],
    ["Individual net / Stableford", "-", `${officialAllowance("net_score")}%`],
    ["Skins (bonus)", `${sideGameAllowance("skins")}%`, "-"],
  ];
  return (
    <table className="mt-2 w-full text-left text-[12px]">
      <thead>
        <tr className="text-[10.5px] uppercase text-slate-500">
          <th className="py-1 pr-2">Game</th>
          <th className="py-1 pr-2">Match play</th>
          <th className="py-1">Stroke play</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]} className="border-t border-slate-100">
            <td className="py-1 pr-2 font-black text-ink">{r[0]}</td>
            <td className="py-1 pr-2 text-slate-700">{r[1]}</td>
            <td className="py-1 text-slate-700">{r[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const P = ({ children }: { children: React.ReactNode }) => <p className="mt-1.5 text-[13px] leading-5 text-slate-700">{children}</p>;
const L = ({ items }: { items: React.ReactNode[] }) => (
  <ul className="mt-1.5 space-y-1 text-[13px] leading-5 text-slate-700">
    {items.map((x, i) => (
      <li key={i}>• {x}</li>
    ))}
  </ul>
);

const SECTIONS: Section[] = [
  {
    id: "order",
    title: "Setup, in order",
    body: (
      <>
        <P>The tabs run left to right in the order setup happens. Do them in order and the trip is ready. The &quot;Ready to tee off?&quot; checklist at the top of Manage shows what&apos;s left - each line jumps to the tab that fixes it.</P>
        <L
          items={[
            <><b>Basics</b> - name, dates, where the golf is (sets the clock rounds run on).</>,
            <><b>Players</b> - invite people; each sets their handicap index when they join (you can change it).</>,
            <><b>Teams</b>{" "}- put everyone on a side, or run a captain&apos;s draft. Teams lock once a round starts.</>,
            <><b>Courses</b> - par and stroke index for every hole, and each set of tees with its rating and slope.</>,
            <><b>Rounds</b> - four steps per round: when and where, the game, groups and matchups, review.</>,
            <><b>Scoring</b> - max score per hole, and the number of points to win.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: "players",
    title: "Players and handicaps",
    body: (
      <L
        items={[
          "Each player sets their handicap index once, when they join. Organizers can change it any time from the player's card.",
          "The app turns the index into a course handicap for the tees they play: index x slope / 113 + (rating - par), rounded the official way.",
          "Handicaps lock when a round starts. If you correct one during a live round, that round follows the change; finished rounds never move.",
          "A plus handicap (like +2) gives strokes back on the easiest holes.",
        ]}
      />
    ),
  },
  {
    id: "teams",
    title: "Teams",
    body: (
      <L
        items={[
          "Two teams, A and B. Name them on Basics.",
          "Uneven teams are fine - the round setup offers a choice for the extra player.",
          "Teams lock for the whole tournament once the first round starts.",
        ]}
      />
    ),
  },
  {
    id: "courses",
    title: "Courses and tees",
    body: (
      <L
        items={[
          "Copy par and stroke index for every hole from the real scorecard. If one is off, strokes land on the wrong holes.",
          "Add each set of tees with its rating and slope - they change everyone's course handicap.",
          "A round uses one set of tees, and you can move a player to different tees in step 1 of the round.",
          "If the scorecard ranks the holes differently for a set of tees, open that tee set and change its stroke index - strokes for anyone on those tees follow it.",
        ]}
      />
    ),
  },
  {
    id: "rounds",
    title: "Rounds: the four steps",
    body: (
      <>
        <L
          items={[
            <><b>1. When and where</b> - date, course, tees, 18 holes or a nine.</>,
            <><b>2. The game</b>{" "}- pick it once for everyone (or a different game per tee time), how it&apos;s won, the handicap share, points, and any bonus games. &quot;Copy&quot; reuses another round&apos;s game.</>,
            <><b>3. Groups and matchups</b>{" "}- one tap builds the tee times and fair matchups from the two teams, paired by handicap. Tap names to adjust, or run a fun draw (hat, wheel, slot machine, captain&apos;s draft).</>,
            <><b>4. Review and start</b>{" "}- every match with its strokes and the points in play. Scoring opens by itself 30 minutes before the first tee time, so you don&apos;t need to press start.</>,
          ]}
        />
        <P>Change the game any time before tee-off and the groups stay as they are. Matchups are rebuilt only if the kind of game changes (say, singles to best ball).</P>
      </>
    ),
  },
  {
    id: "games",
    title: "The games",
    body: (
      <L
        items={[
          <><b>Singles</b> - 1 v 1. Match play (win more holes), stroke play (lower net total) or Nassau.</>,
          <><b>Best ball</b>{" "}- 2 v 2, everyone plays their own ball, the better net on each hole counts. Optional partner rule: each partner&apos;s score must count at least N holes; the team taps whose score counts and the app locks it in when someone runs out of holes.</>,
          <><b>Shamble</b> - 2 v 2, everyone tees off, pick the best drive, then everyone plays their own ball in; the better net counts, like best ball. Optional drive rule.</>,
          <><b>Alternate shot</b> - 2 v 2, one ball per pair, taking turns. The pair picks who tees off on hole 1, then alternates tee shots. One score per pair.</>,
          <><b>Scramble</b>{" "}- everyone hits, play the best shot. One score per side. Optional drive rule: each player&apos;s drive used at least N times.</>,
          <><b>Individual net</b> - everyone ranked on their own net total. The top half score a point for their team.</>,
          <><b>Stableford</b> - points per hole from net score (par 2, birdie 3, eagle 4, bogey 1, worse 0). Most points wins; the top half score for their team.</>,
          <><b>Nassau</b>{" "}- a way to win any match play game: the front 9, back 9 and full 18 are three separate results, each a third of the match&apos;s points. Turn on automatic presses and a new bet starts whenever a side goes 2 down, running to the end of that nine.</>,
          <><b>Casual</b> - just track scores, no points.</>,
        ]}
      />
    ),
  },
  {
    id: "allowances",
    title: "Handicap allowances",
    body: (
      <>
        <P>
          Each game uses a share of every player&apos;s course handicap. The app starts on the official USGA figure (marked ★) and you can set any other.
          The green chip on each game says what&apos;s set - &quot;official&quot;, &quot;custom&quot;, or &quot;off (gross)&quot;.
        </P>
        <AllowanceTable />
        <P>In a match, the lowest playing handicap in that match plays off zero and the others get the difference, on the hardest holes first. Field games (net, Stableford) use each player&apos;s own. On a 9-hole round everyone gets half.</P>
      </>
    ),
  },
  {
    id: "bonus",
    title: "Bonus games",
    body: (
      <>
        <P>Bonus games run across everyone in the round, alongside the main game. Turn them on in step 2.</P>
        <L
          items={[
            <><b>Individual net</b> - everyone ranked on their own net; the top half score a point (or none - bragging rights).</>,
            <><b>Stableford</b> - the same with Stableford points; great when abilities are very mixed.</>,
            <><b>Skins</b> - the lowest net on a hole wins a skin, only if nobody ties it; ties carry over. One pot or a pot per tee time. Points: none, or 1 per skin.</>,
          ]}
        />
      </>
    ),
  },
  {
    id: "points",
    title: "Points and winning",
    body: (
      <L
        items={[
          "Each match is worth its points (1 unless you change it). A halved match gives half to each side. Nassau splits a match's points into thirds.",
          "Individual net and Stableford give a point each to the top half of the players; ties split on the back nine, then the last 6, 3 and 1.",
          "Manage > Scoring adds up the points in play and sets the number to win (half + 0.5) and to retain (half). Override either if you like.",
          "Max score per hole (Scoring tab): double par by default, or net double bogey, or no cap. Players get a Pick up button.",
        ]}
      />
    ),
  },
  {
    id: "odd",
    title: "Odd numbers",
    body: (
      <L
        items={[
          "Team games with one player left over: they join the last group as a 3 v 2 (their side's best score counts), or play net only in their own tee time.",
          "Singles with uneven teams: the extra players have no opponent and play for the net board - add a bonus net game to give them points to chase.",
          "Alternate shot needs exactly two players per side in a group; the game card warns you if a group doesn't fit.",
        ]}
      />
    ),
  },
  {
    id: "day",
    title: "On the day",
    body: (
      <L
        items={[
          "The night before, everyone gets their tee time. 12 hours out you're warned if anything is missing, and exactly what.",
          "Scoring opens 30 minutes before the first tee. One phone per group enters everyone's gross score; the app does the rest.",
          "The round closes itself 3 hours after the last score, or at 9pm local once nobody has scored for an hour: matches are recorded, points posted, awards revealed.",
          "Finish a round early from step 4. Reopen it there if a score needs fixing - it stays open until you finish it again, then the points re-post.",
        ]}
      />
    ),
  },
  {
    id: "house",
    title: "House rules",
    body: <P>Gimmes, mulligans and the like. They&apos;re shown to players on the Rules screen. Anything that changes a score (max score) lives on the Scoring tab so the two can never disagree.</P>,
  },
  {
    id: "pro",
    title: "Pro",
    body: (
      <P>
        Pro unlocks hole-by-hole scoring (which match play, Nassau, Stableford, skins, shamble and the partner and drive rules need), awards and voting,
        Trip Wrapped, custom backgrounds and the Clubhouse. Handicaps and basic scoring are always free. In basic scoring
        (one total per player), games are played on net totals with the same handicap math: singles compare net totals,
        best ball takes each pair&apos;s better net total, and a side entering one total gets a team handicap.
      </P>
    ),
  },
];

export function OrganizerGuideButton({ tab }: { tab: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-tour="mng-guide"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-between rounded-2xl border-[1.5px] border-fairway-900/20 bg-white px-4 py-2.5 text-left"
      >
        <span className="text-[13px] font-black text-ink">📘 How this tab works</span>
        <span className="text-[12px] font-black text-fairway-900">Organizer guide</span>
      </button>
      {open ? <OrganizerGuide start={TAB_SECTION[tab] ?? "order"} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function OrganizerGuide({ start, onClose }: { start: string; onClose: () => void }) {
  const [openId, setOpenId] = useState(start);
  useEffect(() => {
    document.getElementById(`guide-${start}`)?.scrollIntoView({ block: "start" });
  }, [start]);
  return (
    <div className="fixed inset-0 z-[175] flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Organizer guide"
      >
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">Organizer guide</p>
        <h2 className="mt-1 font-anton text-2xl tracking-tight text-ink">Every setting, in plain English</h2>
        <div className="mt-3 space-y-2">
          {SECTIONS.map((s) => {
            const on = openId === s.id;
            return (
              <div key={s.id} id={`guide-${s.id}`} className={`rounded-2xl border-[1.5px] ${on ? "border-fairway-900/30" : "border-sand-200"}`}>
                <button type="button" onClick={() => setOpenId(on ? "" : s.id)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
                  <span className="text-[14px] font-black text-ink">{s.title}</span>
                  <span className="font-black text-slate-300">{on ? "▾" : "›"}</span>
                </button>
                {on ? <div className="border-t border-slate-100 px-3 pb-3">{s.body}</div> : null}
              </div>
            );
          })}
        </div>
        <button type="button" onClick={onClose} className="mt-4 w-full rounded-2xl bg-fairway-900 px-4 py-3 font-black text-white">
          Close
        </button>
      </div>
    </div>
  );
}
