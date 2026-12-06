import { test } from "node:test";
import assert from "node:assert/strict";
import { computePlayerFacts } from "../src/features/awards/detectors";
import { MOMENTS } from "../src/features/awards/moments";

const holes = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4 }));
const card = (scores: number[]) => Object.fromEntries(scores.map((s, i) => [i + 1, s]));
const facts = (id: string, scores: number[]) =>
  computePlayerFacts({
    playerId: id, name: id, handicapIndex: 10, team: "A", holes,
    scores: card(scores), strokes: {}, fieldMedianNetToPar: 0,
  } as Parameters<typeof computePlayerFacts>[0])!;

const medalist = MOMENTS.find((m) => m.id === "medalist")!;
const spoon = MOMENTS.find((m) => m.id === "wooden_spoon")!;

test("awards: a tie for low net goes to the better back nine, and says it was a tie", () => {
  // Both 72 (level). A is better on the back nine.
  const a = facts("A", [5, 5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3, 4, 4]);
  const b = facts("B", [3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 4, 4]);
  const c = facts("C", Array(18).fill(5));
  const r = { players: [b, a, c], matches: [], previousNetToPar: {} };
  const [win] = medalist.detect!(r);
  assert.deepEqual(win.playerIds, ["A"]);
  assert.match(win.stat, /tied, won on countback/);
  const [last] = spoon.detect!(r);
  assert.deepEqual(last.playerIds, ["C"]);
  assert.match(last.stat, /last in the field/);
});

test("awards: level on the back nine too, the last 6 decides", () => {
  // Same total, same back nine (36), A better over the last 6.
  const a = facts("A", [4, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5, 5, 3, 3, 3, 4, 4, 4]);
  const b = facts("B", [4, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 5, 5, 5, 4, 4, 4]);
  const c = facts("C", Array(18).fill(5));
  const [win] = medalist.detect!({ players: [b, a, c], matches: [], previousNetToPar: {} });
  assert.deepEqual(win.playerIds, ["A"]);
});
