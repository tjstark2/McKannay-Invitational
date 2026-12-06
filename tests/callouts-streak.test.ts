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

test("alternate shot: a player on his own plays off his full handicap", async () => {
  const { alternateShotStrokes } = await import("../src/features/trip/scoring/engine");
  const holes = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, si: i + 1 }));
  const input = {
    roundId: "r", format: "alternate_shot", holes, holesCount: 18 as const, nine: null, tee: { rating: 72, slope: 113 },
    players: [
      { id: "a1", name: "A1", handicapIndex: 18, team: "A" as const },
      { id: "a2", name: "A2", handicapIndex: 26, team: "A" as const },
      { id: "b1", name: "B1", handicapIndex: 30, team: "B" as const },
    ],
    groups: [{ teeTimeId: "t", playerIds: ["a1", "a2", "b1"], format: "alternate_shot" as const, style: "match" as const, allowancePct: 50, minUses: 0, partnerPick: "team" as const }],
    matches: [], holeScores: [],
  };
  const st = alternateShotStrokes(input, { id: "m", aPlayers: ["a1", "a2"], bPlayers: ["b1"], points: 1, teeTimeId: "t" });
  // Pair: 50% of 44 = 22. Alone: 30. The solo player gets 8.
  assert.deepEqual(st.map((s) => [s.side, s.teamHandicap, s.strokes]), [["A", 22, 0], ["B", 30, 8]]);
});
