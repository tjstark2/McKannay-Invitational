import { test } from "node:test";
import assert from "node:assert/strict";
import { roundHalf } from "../src/features/trip/scoring/engine";

// Found by a 63,000-round cross-check against an independent scorer: a 9-hole
// 2-person scramble with course handicaps -1 and 9 has a team handicap of
// (35% x -1 + 15% x 9) / 2 = 0.5, which rounds to 1. Floating point made it
// 0.49999999999999994 and it rounded to 0 - one stroke short.
test("roundHalf ignores floating-point dust", () => {
  const raw = -1 * 0.35 + 9 * 0.15;
  assert.equal(roundHalf(raw / 2), 1);
  assert.equal(roundHalf(0.5), 1);
  assert.equal(roundHalf(-0.5), -1);
  assert.equal(roundHalf(2.4999999), 2);
  assert.equal(roundHalf(-2.5), -3);
  assert.equal(roundHalf(1.35), 1);
  assert.equal(roundHalf(0.1 + 0.2 + 0.2), 1); // 0.5000000000000001
});
