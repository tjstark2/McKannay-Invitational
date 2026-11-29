// Totals-only (basic) scoring uses the engine's handicap maths.
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundHandicapFor, sideStrokesForTotals } from "../src/lib/basicHandicaps";

const dunes = { rating: 71.6, slope: 135 };

test("basic rounds use the engine's course and playing handicaps from the player's tees", () => {
  const h = roundHandicapFor(10, dunes, 72, 90, 18);
  assert.deepEqual(h, { ch: 12, pct: 90, ph: 11 });
  const nine = roundHandicapFor(10, dunes, 72, 100, 9);
  assert.equal(nine.ph, 6);
});

test("scramble totals: official team split, higher side gets the difference", () => {
  const a = [roundHandicapFor(4, { rating: 72, slope: 113 }, 72, 100, 18), roundHandicapFor(10, { rating: 72, slope: 113 }, 72, 100, 18)];
  const b = [roundHandicapFor(12, { rating: 72, slope: 113 }, 72, 100, 18), roundHandicapFor(20, { rating: 72, slope: 113 }, 72, 100, 18)];
  // A: 4 x .35 + 10 x .15 = 2.9 -> 3. B: 12 x .35 + 20 x .15 = 7.2 -> 7.
  assert.deepEqual(sideStrokesForTotals("scramble", a, b, 18, 100), { a: 0, b: 4 });
});

test("best ball totals: the pair's handicap is the average of their playing handicaps", () => {
  const flat = { rating: 72, slope: 113 };
  const a = [roundHandicapFor(10, flat, 72, 85, 18), roundHandicapFor(20, flat, 72, 85, 18)]; // 9 and 17 -> 13
  const b = [roundHandicapFor(2, flat, 72, 85, 18), roundHandicapFor(6, flat, 72, 85, 18)]; // 2 and 5 -> 4 (3.5 rounds up)
  assert.deepEqual(sideStrokesForTotals("best_ball", a, b, 18, 85), { a: 9, b: 0 });
});

test("alternate shot totals: 50% of each pair's combined course handicap", () => {
  const flat = { rating: 72, slope: 113 };
  const a = [roundHandicapFor(4, flat, 72, 50, 18), roundHandicapFor(10, flat, 72, 50, 18)];
  const b = [roundHandicapFor(12, flat, 72, 50, 18), roundHandicapFor(20, flat, 72, 50, 18)];
  assert.deepEqual(sideStrokesForTotals("alternate_shot", a, b, 18, 50), { a: 0, b: 9 });
});
