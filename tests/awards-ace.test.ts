import { test } from "node:test";
import assert from "node:assert/strict";
import { computePlayerFacts, computeMatchFacts } from "../src/features/awards/detectors";

const holes = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: i % 6 === 2 ? 3 : 4, si: i + 1 }));

test("an ace is its own fact, and still counts as an eagle", () => {
  const scores: Record<number, number> = {};
  for (const h of holes) scores[h.hole] = h.par;
  scores[3] = 1; // par 3, made in one
  const f = computePlayerFacts({ playerId: "p", name: "Dot", handicapIndex: 3, team: "B", holes, scores, strokes: {}, fieldMedianNetToPar: 0 })!;
  assert.deepEqual(f.aces, [3]);
  assert.equal(f.eagles, 1);
});

test("match facts use the real result, not holes won over all 18", () => {
  // B goes 7 up through 13, then A wins three of the last five after it's decided.
  const w: ("A" | "B" | "T")[] = ["B", "B", "B", "B", "B", "B", "B", "T", "T", "T", "T", "T", "T", "A", "A", "A", "T", "T"];
  const base = { matchId: "m", aPlayers: ["a"], bPlayers: ["b"], holes: w.map((x, i) => ({ hole: i + 1, winner: x })), strokesA: 0, strokesB: 11 };
  assert.equal(computeMatchFacts(base)!.margin, 4); // the old answer
  assert.equal(computeMatchFacts({ ...base, result: { winner: "B", margin: 7, stroke: false } })!.margin, 7);
  // Stroke play: A won more holes but B won on total strokes.
  const sp = computeMatchFacts({ ...base, holes: [{ hole: 1, winner: "A" }, { hole: 2, winner: "A" }, { hole: 3, winner: "B" }], result: { winner: "B", margin: 2, stroke: true } })!;
  assert.equal(sp.winner, "B");
  assert.equal(sp.comeback, 0);
  assert.equal(sp.decidedOn, null);
});
