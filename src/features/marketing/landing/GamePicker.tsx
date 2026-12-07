"use client";

import { useState } from "react";

type Team = "A" | "B" | null;
type Row = { name: string; team: Team; gross?: number; strokes?: number; net?: number; pts?: number; value?: string; counts?: boolean };
type Game = { name: string; rule: string; hole: string; cols: "net" | "pts" | "line"; rows: Row[]; result: string };

// Worked examples - each one is scored the way the app scores it.
const GAMES: Game[] = [
  {
    name: "Singles",
    rule: "You against one opponent. Match play or stroke play, full handicap.",
    hole: "Hole 5, par 4, the 3rd-hardest hole",
    cols: "net",
    rows: [
      { name: "Hank D.", team: "A", gross: 4, strokes: 0, net: 4, counts: true },
      { name: "Jay S.", team: "B", gross: 5, strokes: 1, net: 4, counts: true },
    ],
    result: "Halved. Jay's stroke on a hard hole saves him.",
  },
  {
    name: "Best ball",
    rule: "Two v two, everyone plays their own ball. The better net on each side counts.",
    hole: "Hole 11, par 5",
    cols: "net",
    rows: [
      { name: "Hank D.", team: "A", gross: 6, strokes: 0, net: 6 },
      { name: "Gus W.", team: "A", gross: 5, strokes: 1, net: 4, counts: true },
      { name: "Jay S.", team: "B", gross: 5, strokes: 0, net: 5, counts: true },
      { name: "Kip L.", team: "B", gross: 7, strokes: 1, net: 6 },
    ],
    result: "Desert Hawks win the hole - Gus's net 4 beats Jay's 5.",
  },
  {
    name: "Scramble",
    rule: "Everyone hits, the side picks the best shot, one ball all the way in. Team handicap.",
    hole: "Hole 14, par 4",
    cols: "net",
    rows: [
      { name: "Hank & Gus", team: "A", gross: 4, strokes: 0, net: 4 },
      { name: "Jay & Kip", team: "B", gross: 3, strokes: 0, net: 3, counts: true },
    ],
    result: "Cactus Crew win it with a birdie.",
  },
  {
    name: "Alternate shot",
    rule: "One ball per pair, taking turns. Tee-off order is picked before the round.",
    hole: "Hole 8, par 3",
    cols: "net",
    rows: [
      { name: "Eli & Cal", team: "A", gross: 3, strokes: 0, net: 3, counts: true },
      { name: "Oz & Pip", team: "B", gross: 4, strokes: 0, net: 4 },
    ],
    result: "Desert Hawks win the hole.",
  },
  {
    name: "Shamble",
    rule: "Pick the best drive, then everyone plays their own ball in. Best net counts.",
    hole: "Hole 2, par 4",
    cols: "net",
    rows: [
      { name: "Eli K.", team: "A", gross: 4, strokes: 0, net: 4, counts: true },
      { name: "Cal R.", team: "A", gross: 5, strokes: 1, net: 4 },
      { name: "Oz F.", team: "B", gross: 5, strokes: 0, net: 5, counts: true },
      { name: "Pip A.", team: "B", gross: 6, strokes: 1, net: 5 },
    ],
    result: "Desert Hawks win it, net 4 to 5.",
  },
  {
    name: "Nassau",
    rule: "Three matches in one: front nine, back nine and overall. Go 2 down and a press starts a new bet for the rest of that nine.",
    hole: "After 13 holes",
    cols: "line",
    rows: [
      { name: "Front 9", team: "A", value: "Hawks win 1 up" },
      { name: "Press from 6", team: "B", value: "Crew win 1 up" },
      { name: "Back 9", team: "B", value: "Crew 1 up" },
      { name: "Overall", team: null, value: "All square" },
    ],
    result: "Presses start and settle on their own - nobody keeps bets on a napkin.",
  },
  {
    name: "Stableford",
    rule: "Points per hole on your net score: birdie 3, par 2, bogey 1, worse is 0.",
    hole: "Hole 9, par 4",
    cols: "pts",
    rows: [
      { name: "Gus W.", team: "A", gross: 4, strokes: 1, net: 3, pts: 3, counts: true },
      { name: "Hank D.", team: "A", gross: 5, strokes: 1, net: 4, pts: 2 },
      { name: "Jay S.", team: "B", gross: 4, strokes: 0, net: 4, pts: 2 },
      { name: "Kip L.", team: "B", gross: 7, strokes: 1, net: 6, pts: 0 },
    ],
    result: "A blow-up costs you one hole, not the round - good for mixed abilities.",
  },
  {
    name: "Skins",
    rule: "Lowest net wins the hole outright. A tie carries the skin to the next hole.",
    hole: "Hole 14, worth 3 after two carries",
    cols: "net",
    rows: [
      { name: "Gus W.", team: "A", gross: 4, strokes: 1, net: 3, counts: true },
      { name: "Jay S.", team: "B", gross: 4, strokes: 0, net: 4 },
      { name: "Kip L.", team: "B", gross: 5, strokes: 1, net: 4 },
      { name: "Hank D.", team: "A", gross: 5, strokes: 0, net: 5 },
    ],
    result: "Gus takes all 3. Run it as the main game or as a bonus across the whole field.",
  },
  {
    name: "Individual net",
    rule: "Everyone on their own card, ranked by net score for the round.",
    hole: "Final, 18 holes",
    cols: "net",
    rows: [
      { name: "Pip A.", team: "B", gross: 94, strokes: 29, net: 65, counts: true },
      { name: "Ike M.", team: "A", gross: 95, strokes: 27, net: 68, counts: true },
      { name: "Oz F.", team: "B", gross: 90, strokes: 21, net: 69, counts: true },
      { name: "Cal R.", team: "A", gross: 80, strokes: 0, net: 80 },
    ],
    result: "Points go to the top of the field, so every shot counts for the team.",
  },
];

function teamText(t: Team) {
  return t === "A" ? "text-team-north" : t === "B" ? "text-team-south" : "text-ink";
}

function Dots({ n }: { n: number }) {
  if (n === 0) return <span className="text-slate-300">-</span>;
  if (n > 3) return <span className="font-bold text-accent-dark">{n}</span>;
  return <span className="tracking-[0.2em] text-accent-dark">{"●".repeat(n)}</span>;
}

/** Pick a game, see one real hole of it scored. */
export function GamePicker() {
  const [i, setI] = useState(1);
  const g = GAMES[i];

  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr] md:gap-10">
      <div className="-mx-5 flex min-w-0 gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0" role="tablist" aria-label="Games">
        {GAMES.map((x, n) => (
          <button
            key={x.name}
            type="button"
            role="tab"
            aria-selected={n === i}
            onClick={() => setI(n)}
            className={`shrink-0 rounded-full px-4 py-2 text-left font-display text-[15px] font-extrabold transition-colors md:rounded-xl md:px-4 md:py-2.5 ${
              n === i ? "bg-fairway-900 text-white" : "bg-white text-fairway-900 hover:bg-fairway-900/5 md:bg-transparent"
            }`}
          >
            {x.name}
          </button>
        ))}
      </div>

      <div key={g.name} role="tabpanel" className="tb-motion min-w-0 rounded-[22px] bg-white p-5 shadow-xl ring-1 ring-black/5 [animation:tb-rise_.35s_ease-out] sm:p-7">
        <h3 className="font-anton text-4xl leading-none text-ink">{g.name}</h3>
        <p className="mt-2 max-w-lg text-[16px] leading-6 text-slate-600">{g.rule}</p>

        <div className="mt-5 rounded-2xl bg-[#f7f6f1] p-4">
          <p className="text-[13px] font-extrabold text-slate-500">{g.hole}</p>
          <table className="mt-2 w-full text-left text-[15px]">
            {g.cols !== "line" ? (
              <thead>
                <tr className="text-[11px] font-bold text-slate-400">
                  <th className="py-1 font-bold">Player</th>
                  <th className="py-1 text-center font-bold">Gross</th>
                  <th className="py-1 text-center font-bold">Strokes</th>
                  <th className="py-1 text-center font-bold">Net</th>
                  {g.cols === "pts" ? <th className="py-1 text-center font-bold">Points</th> : null}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {g.rows.map((r) => (
                <tr key={r.name} className="border-t border-black/5">
                  <td className={`py-2 font-extrabold ${teamText(r.team)}`}>{r.name}</td>
                  {g.cols === "line" ? (
                    <td className="py-2 text-right">
                      <span className={`rounded-full px-2.5 py-1 text-[12px] font-black ${r.team === "A" ? "bg-team-north text-white" : r.team === "B" ? "bg-team-south text-white" : "bg-slate-200 text-slate-600"}`}>
                        {r.value}
                      </span>
                    </td>
                  ) : (
                    <>
                      <td className="py-2 text-center font-bold text-slate-700">{r.gross}</td>
                      <td className="py-2 text-center">
                        <Dots n={r.strokes ?? 0} />
                      </td>
                      <td className="py-2 text-center">
                        <span
                          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 font-anton text-lg ${
                            r.counts && g.cols === "net" ? "bg-fairway-900 text-white" : "text-ink"
                          }`}
                        >
                          {r.net}
                        </span>
                      </td>
                      {g.cols === "pts" ? (
                        <td className="py-2 text-center">
                          <span
                            className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 font-anton text-lg ${
                              r.counts ? "bg-fairway-900 text-white" : "text-ink"
                            }`}
                          >
                            {r.pts}
                          </span>
                        </td>
                      ) : null}
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-[16px] font-extrabold text-fairway-900">{g.result}</p>
      </div>
    </div>
  );
}
