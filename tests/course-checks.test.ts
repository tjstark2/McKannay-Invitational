import { test } from "node:test";
import assert from "node:assert/strict";
import { ratingSlopeProblem } from "../src/lib/courseChecks";

test("rating / slope typos are caught, real numbers pass", () => {
  assert.equal(ratingSlopeProblem(72.3, 131, 72), null);
  assert.equal(ratingSlopeProblem(69.1, 55, 70), null);
  assert.equal(ratingSlopeProblem(76.4, 155, 72), null);
  assert.equal(ratingSlopeProblem(null, null, 72), null);
  assert.ok(ratingSlopeProblem(72, 13, 72)); // 131 missing a digit
  assert.ok(ratingSlopeProblem(72, 1310, 72));
  assert.ok(ratingSlopeProblem(7.2, 131, 72)); // 72 with a stray dot
  assert.ok(ratingSlopeProblem(722, 131, 72));
});
