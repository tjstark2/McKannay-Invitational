import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLeaderboard, calculateTeamPoints } from "../src/lib/scoring";
import type { Match, Player, Round, ScoringSettings } from "../src/types/domain";

// Real Round 2 results from the LAB01 scoring lab (best ball Nassau with presses).
const P = (id: string, team: "A" | "B"): Player => ({ id, name: id, team, handicapIndex: 10 });
const players = [P("ace", "A"), P("mo", "A"), P("tj", "A"), P("hal", "A"), P("zed", "B"), P("twin", "B"), P("t1", "B"), P("big", "B")];
const round = {
  id: "r2", roundNumber: 2, title: "Round 2", dateLabel: "", courseId: "c", format: "best_ball",
  groupSize: 2, pointsAvailable: 2, arrivalTime: "", teeTimes: [], finishedAt: "2026-12-06T00:00:00Z",
  recorded: { a: 7 / 3, b: 2 },
} as unknown as Round;
const m = (id: string, a: string[], b: string[], label: string, result: "A" | "B" | "T"): Match => ({
  id, roundId: "r2", label: id, aPlayers: a, bPlayers: b, points: 1, manualResult: result, resultLabel: label, resultSource: "engine",
});
const matches = [
  m("m1", ["ace", "mo"], ["zed", "twin"],
    "Nassau|F:B:Won 1 up|B:A:Won 3&2|O:A:Won 3&1|P4:A:Won 2&1|P9:B:Won 1 up|P14:A:Won 2&1|P18:B:Won 1 up", "A"),
  m("m2", ["tj", "hal"], ["t1", "big"],
    "Nassau|F:T:Halved|B:T:Halved|O:T:Halved|P3:B:Won 3&2|P7:T:Halved|P12:A:Won 2 up", "T"),
];
const settings: ScoringSettings = { bestBallHandicapAllowance: 90, singlesHandicapAllowance: 100, netScoreHandicapAllowance: 100 };

test("leaderboard: a Nassau credits each leg and press, a third each, halves split", () => {
  const rows = buildLeaderboard(players, [round], matches, [], [], settings);
  const pts = Object.fromEntries(rows.map((r) => [r.player.id, r.pointsWon]));
  // m1: A won back, overall, 2 presses (4/3); B won front, 2 presses (1).
  assert.equal(pts.ace, 1.333333); assert.equal(pts.mo, 1.333333);
  assert.equal(pts.zed, 1); assert.equal(pts.twin, 1);
  // m2: 3 halved legs (1/2) + halved press (1/6) + 1 press each (1/3) = 1.
  assert.equal(pts.tj, 1); assert.equal(pts.hal, 1); assert.equal(pts.t1, 1); assert.equal(pts.big, 1);
});

test("leaderboard: whole points and thirds that add to the same total sort as a tie", () => {
  const rows = buildLeaderboard(players, [round], matches, [], [], settings);
  const ones = rows.filter((r) => r.pointsWon === 1).map((r) => r.player.id).sort();
  assert.deepEqual(ones, ["big", "hal", "t1", "tj", "twin", "zed"]);
});

test("team points: a recorded round counts exactly as recorded, rounded", () => {
  const t = calculateTeamPoints(matches, players, [round], [], [], settings);
  assert.equal(t.A, 2.333333);
  assert.equal(t.B, 2);
});

import { matchesFitGroups } from "../src/features/trip/manage/RoundsTab";
test("round setup: matchups that no longer fit the groups are spotted", () => {
  const team = (id: string) => (id.startsWith("a") ? "A" : "B");
  // Built for [a1 a2 b1 b2] [a3 b3], then b2 moved to the second group.
  const matches = [["a1", "a2", "b1", "b2"], ["a3", "b3"]];
  assert.equal(matchesFitGroups(matches, [["a1", "a2", "b1", "b2"], ["a3", "b3"]], team), true);
  assert.equal(matchesFitGroups(matches, [["a1", "a2", "b1"], ["a3", "b3", "b2"]], team), false);
  // A spare player on the bigger side is fine.
  assert.equal(matchesFitGroups([["a1", "b1"]], [["a1", "a2", "b1"]], team), true);
  // A new pair that could play each other is not.
  assert.equal(matchesFitGroups([["a1", "b1"]], [["a1", "b1"], ["a2", "b2"]], team), false);
});
