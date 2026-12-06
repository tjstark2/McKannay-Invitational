// The profile: career record, scoring, partners and rivals, trip history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeProfile, type ProfileInput } from "../src/features/profile/stats";

const pars = Array.from({ length: 18 }, (_, i) => ({ courseId: "c", hole: i + 1, par: i % 6 === 0 ? 3 : i % 6 === 5 ? 5 : 4 }));
const card = (roundId: string, deltas: number[]) => pars.map((p, i) => ({ roundId, hole: p.hole, strokes: p.par + (deltas[i] ?? 0) }));

function base(): ProfileInput {
  return {
    trips: [
      { id: "t1", name: "Trip 2025", dates: "Sep 2025", location: "Hilton Head", winner: "A", finalA: 9, finalB: 6, startDate: "2025-09-10" },
      { id: "t2", name: "Trip 2026", dates: "Dec 2026", location: "La Quinta", winner: null, finalA: null, finalB: null, startDate: "2026-12-11" },
    ],
    teams: [
      { tripId: "t1", code: "A", name: "Dietz" },
      { tripId: "t1", code: "B", name: "McKannay" },
      { tripId: "t2", code: "B", name: "Bravo" },
    ],
    me: [
      { id: "me1", tripId: "t1", team: "A", handicapIndex: 12 },
      { id: "me2", tripId: "t2", team: "B", handicapIndex: 11 },
    ],
    people: [
      { id: "pal1", tripId: "t1", accountId: "acc-pal", name: "Pal" },
      { id: "riv1", tripId: "t1", accountId: "acc-riv", name: "Rival" },
      { id: "riv2", tripId: "t2", accountId: "acc-riv", name: "Rival" },
      { id: "x1", tripId: "t1", accountId: null, name: "Bot" },
    ],
    matches: [
      { id: "m1", tripId: "t1", roundId: "r1", points: 2, result: "A", aPlayers: ["me1", "pal1"], bPlayers: ["riv1", "x1"] },
      { id: "m2", tripId: "t1", roundId: "r2", points: 1, result: "B", aPlayers: ["me1"], bPlayers: ["riv1"] },
      { id: "m3", tripId: "t2", roundId: "r3", points: 1, result: "B", aPlayers: ["riv2"], bPlayers: ["me2"] },
      { id: "m4", tripId: "t2", roundId: "r3", points: 1, result: "T", aPlayers: ["riv2"], bPlayers: ["me2"] },
      { id: "m5", tripId: "t1", roundId: "r1", points: 1, result: null, aPlayers: ["me1"], bPlayers: ["riv1"] },
    ],
    rounds: [
      { id: "r1", tripId: "t1", title: "R1", courseId: "c", courseName: "Atlantic Dunes", holesCount: 18, nine: null, date: "2025-09-10", finished: true },
      { id: "r2", tripId: "t1", title: "R2", courseId: "c", courseName: "Harbour Town", holesCount: 18, nine: null, date: "2025-09-11", finished: true },
      { id: "r3", tripId: "t2", title: "R1", courseId: "c", courseName: "Dunes", holesCount: 18, nine: null, date: "2026-12-11", finished: false },
    ],
    // Round 1: 2 birdies, 1 eagle, 1 snowman (par 4 + 4 = 8), rest par. Round 2: all bogeys.
    holes: [...card("r1", [-1, -1, -2, 4]), ...card("r2", Array(18).fill(1))],
    pars,
    totals: [],
    results: [{ roundId: "r1", netToPar: -6, share: 1, stableford: null, skins: 2 }],
    awards: [
      { roundId: "r1", tripId: "t1", title: "Sandbagger" },
      { roundId: "r2", tripId: "t1", title: "Sandbagger" },
      { roundId: "r2", tripId: "t1", title: "Wooden Spoon" },
    ],
  };
}

test("profile: record, win %, points and trophies across trips", () => {
  const p = computeProfile(base());
  assert.deepEqual(p.summary.record, { w: 2, l: 1, h: 1 }); // m5 never resolved - not counted
  assert.equal(p.summary.winPct, 63); // (2 + 0.5) / 4
  assert.equal(p.summary.points, 2 + 1 + 0.5 + 1); // m1 2, m3 1, m4 half, net share 1
  assert.equal(p.summary.trips, 2);
  assert.equal(p.summary.trophies, 1);
  assert.equal(p.summary.rounds, 2);
  assert.equal(p.summary.holes, 36);
});

test("profile: scoring from hole-by-hole cards", () => {
  const s = computeProfile(base()).scoring;
  const par = pars.reduce((n, x) => n + x.par, 0);
  assert.equal(s.best18, par + (-1 - 1 - 2 + 4));
  assert.equal(s.average18, (par + 0 + par + 18) / 2);
  assert.equal(s.eagles, 1);
  assert.equal(s.birdies, 2);
  assert.equal(s.snowmen, 1);
  assert.equal(s.bestNetToPar, -6);
  assert.equal(s.skins, 2);
  assert.equal(s.doublesPlus, 1);
  assert.equal(s.bogeys, 18);
});

test("profile: best partner, nemesis and head to head follow accounts across trips", () => {
  const p = computeProfile(base());
  assert.equal(p.bestPartner?.accountId, "acc-pal");
  const riv = p.h2h.find((x) => x.accountId === "acc-riv")!;
  // m1 win, m2 loss (trip 1), m3 win, m4 halve (trip 2): same person both years.
  assert.deepEqual({ w: riv.w, l: riv.l, h: riv.h, meetings: riv.meetings }, { w: 2, l: 1, h: 1, meetings: 4 });
  assert.equal(p.favoriteVictim?.accountId, "acc-riv");
  assert.equal(p.nemesis, null);
  assert.equal(p.h2h.some((x) => x.name === "Bot"), false); // no account, can't follow them
});

test("profile: trips newest first, with outcome, final score and awards", () => {
  const p = computeProfile(base());
  assert.deepEqual(p.trips.map((t) => t.tripId), ["t2", "t1"]);
  const t1 = p.trips[1];
  assert.equal(t1.outcome, "won");
  assert.equal(t1.score, "9 - 6");
  assert.equal(t1.teamName, "Dietz");
  assert.equal(t1.awards, 3);
  assert.equal(p.trips[0].outcome, "in_progress");
  assert.deepEqual(p.awards[0], { title: "Sandbagger", count: 2 });
});

test("profile: someone who hasn't played has an empty, honest profile", () => {
  const p = computeProfile({ trips: [], teams: [], me: [], people: [], matches: [], rounds: [], holes: [], pars: [], totals: [], results: [], awards: [] });
  assert.equal(p.summary.trips, 0);
  assert.equal(p.summary.winPct, null);
  assert.equal(p.scoring.average18, null);
  assert.equal(p.bestPartner, null);
});

test("profile: a trip that ended without a recorded result says Finished; one not begun says Coming up", () => {
  const input = base();
  input.trips = input.trips.map((t) => (t.id === "t2" ? { ...t, finished: true } : t));
  assert.equal(computeProfile(input).trips.find((t) => t.tripId === "t2")?.outcome, "finished");
  input.trips = input.trips.map((t) => (t.id === "t2" ? { ...t, finished: false, upcoming: true } : t));
  assert.equal(computeProfile(input).trips.find((t) => t.tripId === "t2")?.outcome, "upcoming");
  // A recorded winner always wins over the round state.
  assert.equal(computeProfile(input).trips.find((t) => t.tripId === "t1")?.outcome, "won");
});
