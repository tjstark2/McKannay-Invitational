import { test } from "node:test";
import assert from "node:assert/strict";
import { myMatchLine, myNassauLegs } from "../src/features/trip/scoring/myMatch";
import type { MatchState } from "../src/features/trip/scoring/engine";

const st = (x: Partial<MatchState>): MatchState =>
  ({ matchId: "m", format: "match_play", style: "match", thru: 0, standing: 0, status: "live", winner: null, label: "", holes: [], playerStrokes: [], sideStrokes: [], counted: { A: [], B: [] }, needs: { A: [], B: [] }, aNet: 0, bNet: 0, ...x }) as MatchState;

test("my match: match play reads from my side", () => {
  assert.equal(myMatchLine(st({ thru: 5, standing: 2 }), "A").big, "2 up");
  assert.equal(myMatchLine(st({ thru: 5, standing: 2 }), "B").big, "2 down");
  assert.equal(myMatchLine(st({ thru: 5, standing: 0 }), "B").big, "All square");
  assert.equal(myMatchLine(st({ thru: 0 }), "A").big, "Not started");
});

test("my match: a finished match says won or lost", () => {
  const done = st({ thru: 15, standing: 4, winner: "A", label: "Won 4&3" });
  assert.deepEqual(myMatchLine(done, "A"), { big: "Won 4&3", tone: "good", done: true });
  assert.deepEqual(myMatchLine(done, "B"), { big: "Lost 4&3", tone: "bad", done: true });
  assert.equal(myMatchLine(st({ thru: 18, winner: "T", label: "Halved" }), "B").big, "Halved");
});

test("my match: stroke play is shots, not holes", () => {
  assert.equal(myMatchLine(st({ style: "stroke", thru: 9, standing: 3 }), "A").big, "3 shots ahead");
  assert.equal(myMatchLine(st({ style: "stroke", thru: 9, standing: 1 }), "B").big, "1 shot behind");
  assert.equal(myMatchLine(st({ style: "stroke", thru: 9, standing: 0 }), "A").big, "Level");
});

test("my match: Nassau shows the overall and each leg", () => {
  const part = (thru: number, standing: number, winner: "A" | "B" | "T" | null = null, label = "") => ({ thru, holesInPart: 9, standing, status: "live" as const, winner, label });
  const n = st({
    style: "nassau",
    thru: 12,
    standing: 1,
    nassau: { front: part(9, 2, "A", "Won 2 up"), back: part(3, -1), overall: part(12, 1), presses: [] },
  });
  assert.equal(myMatchLine(n, "A").big, "1 up overall");
  assert.equal(myMatchLine(n, "B").big, "1 down overall");
  assert.equal(myNassauLegs(n, "A"), "Front: won 2 up · Back: 1 down");
  assert.equal(myNassauLegs(n, "B"), "Front: lost 2 up · Back: 1 up");
});
