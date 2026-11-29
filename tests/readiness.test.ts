// What stops a round being played - shared by the server clock and Manage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { roundProblems, type ReadinessInput } from "../src/features/trip/readiness";

const holes18 = Array.from({ length: 18 }, (_, i) => ({ si: i + 1 }));
const base = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  holeByHole: true,
  roundDate: "2026-12-11",
  courseId: "c",
  courseHoles: holes18,
  teeTimes: [{ id: "t1", time: "8:00 AM", playerIds: ["a1", "a2", "b1", "b2"] }],
  formatOf: () => "best_ball",
  netOnly: [],
  handicapOf: () => 10,
  teamOf: (id) => (id.startsWith("a") ? "A" : "B"),
  matches: [{ playerIds: ["a1", "a2", "b1", "b2"] }],
  ...over,
});

test("a fully set-up round has no problems", () => {
  assert.deepEqual(roundProblems(base()), []);
});

test("basic tournaments don't need hole data; hole-by-hole ones do", () => {
  assert.deepEqual(roundProblems(base({ holeByHole: false, courseHoles: [] })), []);
  assert.deepEqual(roundProblems(base({ courseHoles: holes18.slice(0, 9) })).map((p) => p.key), ["holes"]);
});

test("every match group needs its matchups, field games and net-only players don't", () => {
  const two = [
    { id: "t1", time: "8:00 AM", playerIds: ["a1", "a2", "b1", "b2"] },
    { id: "t2", time: "8:10 AM", playerIds: ["a3", "b3"] },
  ];
  const p = roundProblems(base({ teeTimes: two }));
  assert.equal(p[0].text, "matchups not built for the 8:10 AM group");
  assert.deepEqual(roundProblems(base({ teeTimes: two, formatOf: (t) => (t === "t2" ? "stableford" : "best_ball") })), []);
  assert.deepEqual(roundProblems(base({ teeTimes: two, netOnly: ["a3"] })), []);
});

test("missing date, handicaps and tee times are named, with the tab that fixes them", () => {
  const p = roundProblems(base({ roundDate: null, handicapOf: (id) => (id === "b2" ? null : 9), teeTimes: [{ id: "t1", time: "TBD", playerIds: ["a1", "a2", "b1", "b2"] }] }));
  assert.deepEqual(p.map((x) => [x.key, x.tab]), [["date", "rounds"], ["times", "rounds"], ["handicaps", "players"]]);
});
