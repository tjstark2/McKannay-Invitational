// Individual net rounds on totals: a dead heat on the points cut shares the point.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLeaderboard, deadHeatShares, netScoreConfirmed, calculateProjectedNetScorePoints } from "../src/lib/scoring";
import type { Player, Round, ScoreEntry, ScoringSettings } from "../src/types";

test("deadHeatShares: clean cut, tie inside, tie across the cut", () => {
  const f = (nets: number[]) => nets.map((net, i) => ({ id: `p${i}`, net }));
  assert.deepEqual([...deadHeatShares(f([70, 72, 75, 80]), 2)], [["p0", 1], ["p1", 1]]);
  assert.deepEqual([...deadHeatShares(f([70, 70, 75, 80]), 2)], [["p0", 1], ["p1", 1]]);
  // 75 / 76 / 76 / 76 for 2 points: winner 1, three-way tie shares 1 -> 1/3 each.
  const s = deadHeatShares(f([75, 76, 76, 76]), 2);
  assert.equal(s.get("p0"), 1);
  for (const id of ["p1", "p2", "p3"]) assert.ok(Math.abs((s.get(id) ?? 0) - 1 / 3) < 1e-9);
  assert.equal(deadHeatShares([], 2).size, 0);
});

// LAB03 round 3 plan: Big net 75 (B), TJ / Test1 / Ace all net 76.
function lab03() {
  const mk = (id: string, team: "A" | "B") => ({ id, name: id, team, handicapIndex: 0 }) as unknown as Player;
  const players = [mk("ace", "A"), mk("test1", "B"), mk("tj", "A"), mk("big", "B")];
  const ph: Record<string, number> = { ace: -2, test1: 16, tj: 13, big: 39 };
  const gross: Record<string, number> = { ace: 74, test1: 92, tj: 89, big: 114 };
  const round = {
    id: "r3",
    format: "net_score",
    courseId: "c",
    handicaps: Object.fromEntries(Object.entries(ph).map(([k, v]) => [k, { ch: v, pct: 95, ph: v }])),
  } as unknown as Round;
  const scores = players.map((p) => ({ roundId: "r3", playerId: p.id, grossScore: gross[p.id] }) as unknown as ScoreEntry);
  const courses = [{ id: "c", par: 72, rating: 72, slope: 113 }] as never;
  const settings = { netScoreHandicapAllowance: 95 } as unknown as ScoringSettings;
  return { players, round, scores, courses, settings };
}

test("final net points: a three-way dead heat on the cut splits the last point", () => {
  const { players, round, scores, courses, settings } = lab03();
  const { points } = netScoreConfirmed(players, round, scores, courses, settings);
  // Big wins 1 (B). Last point shared 3 ways: A gets 2/3 (TJ + Ace), B 1/3 (Test1).
  assert.ok(Math.abs(points.A - 2 / 3) < 1e-9);
  assert.ok(Math.abs(points.B - 4 / 3) < 1e-9);
  assert.ok(Math.abs(points.A + points.B - 2) < 1e-9, "no point goes missing");
  const proj = calculateProjectedNetScorePoints(players, round, scores, courses, settings);
  assert.ok(Math.abs(proj.A - points.A) < 1e-9 && Math.abs(proj.B - points.B) < 1e-9, "projection agrees");
});

test("while players are still out, the floor stays conservative", () => {
  const { players, round, scores, courses, settings } = lab03();
  const partial = scores.filter((s) => s.playerId !== "big");
  const { points } = netScoreConfirmed(players, round, partial, courses, settings);
  // Big (B) could still finish top, so A can only bank what is guaranteed.
  assert.ok(points.A + points.B <= 2);
});

test("individual points include a free net round's shares once every card is in", () => {
  const { players, round, scores, courses, settings } = lab03();
  const board = buildLeaderboard(players, [round], [], scores, courses, settings);
  const pts = Object.fromEntries(board.map((r) => [r.player.id, r.pointsWon]));
  assert.equal(pts.big, 1);
  for (const id of ["ace", "test1", "tj"]) assert.ok(Math.abs(pts[id] - 1 / 3) < 1e-6);
  // A card still out: nothing yet.
  const partial = buildLeaderboard(players, [round], [], scores.filter((s) => s.playerId !== "ace"), courses, settings);
  assert.ok(partial.every((r) => r.pointsWon === 0));
  // Old rounds (no per-round handicaps) are left as they were.
  const legacy = buildLeaderboard(players, [{ ...round, handicaps: undefined } as Round], [], scores, courses, settings);
  assert.ok(legacy.every((r) => r.pointsWon === 0));
});
