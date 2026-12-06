import { test } from "node:test";
import assert from "node:assert/strict";
import { detectCallouts } from "../src/features/trip/scoring/callouts";

test("double-bogey streak posts once when it reaches three, not every hole after", () => {
  const card = [1, 2, 3, 4, 5].map((hole) => ({ hole, par: 4, strokes: 6 }));
  const at = (h: number) =>
    detectCallouts({ playerName: "Ben", hole: h, par: 4, strokes: 6, roundScores: card.slice(0, h) }).some((c) => c.key === "streak");
  assert.equal(at(2), false);
  assert.equal(at(3), true);
  assert.equal(at(4), false);
  assert.equal(at(5), false);
});

test("a match levelled on its last hole is halved, not 'start again'", async () => {
  const { detectLeadChange } = await import("../src/features/trip/scoring/matchMoments");
  assert.equal(detectLeadChange(1, 0, "Matt", "Ben", 18, true)?.text, "⚖️ Matt and Ben level it on 18 and halve the match.");
  assert.equal(detectLeadChange(1, 0, "Matt", "Ben", 14)?.text, "⚖️ All square through 14. Matt and Ben start again.");
  assert.equal(detectLeadChange(0, -1, "Matt", "Ben", 18, true)?.text, "🏆 Ben wins it on 18, 1 up.");
});
