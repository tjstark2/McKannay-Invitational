// The scoring engine: handicaps, strokes per match, match labels, the partner
// rule, scramble team handicaps, caps and round points.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocate,
  capScore,
  computeRound,
  courseHandicap,
  matchState,
  matchStrokes,
  playingHandicap,
  roundPointsAvailable,
  scrambleStrokes,
  strokesSentence,
  type EngineGroup,
  type EngineMatch,
  type RoundInput,
} from "../src/features/trip/scoring/engine";

// A plain course: par 4 everywhere, stroke index = hole number, rating = par,
// slope 113 - so a course handicap equals the rounded index.
const holes = Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, si: i + 1 }));
const flat = { rating: 72, slope: 113 };

const group = (playerIds: string[], over: Partial<EngineGroup> = {}): EngineGroup => ({
  teeTimeId: "t1",
  playerIds,
  format: "match_play",
  style: "match",
  allowancePct: 100,
  minUses: 0,
  partnerPick: "team",
  ...over,
});

const base = (over: Partial<RoundInput>): RoundInput => ({
  roundId: "r",
  format: "match_play",
  holes,
  holesCount: 18,
  nine: null,
  tee: flat,
  players: [],
  groups: [],
  matches: [],
  holeScores: [],
  ...over,
});

const scores = (pid: string, card: number[]) => card.map((strokes, i) => ({ roundId: "r", playerId: pid, hole: i + 1, strokes }));
const fours = (n = 18) => Array.from({ length: n }, () => 4);

test("course handicap rounds to nearest, from rating and slope", () => {
  const dunes = { rating: 71.6, slope: 135 };
  assert.equal(courseHandicap(10, dunes, 72), 12); // 11.55
  assert.equal(courseHandicap(18, dunes, 72), 21); // 21.1
  assert.equal(playingHandicap(12, 90, 18), 11); // 10.8
  assert.equal(playingHandicap(21, 90, 18), 19); // 18.9
  assert.equal(playingHandicap(13, 85, 18), 11); // 11.05 - no longer rounds up
});

test("a plus handicap gives strokes back on the easiest holes", () => {
  assert.equal(courseHandicap(-2, flat, 72), -2);
  const by = allocate(holes, -2);
  assert.deepEqual(by, { 18: -1, 17: -1 });
});

test("singles strokes come off the two players in the match, not the foursome", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 2, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 20, team: "B" as const },
    { id: "c", name: "C", handicapIndex: 5, team: "A" as const },
    { id: "d", name: "D", handicapIndex: 15, team: "B" as const },
  ];
  const m2: EngineMatch = { id: "m2", aPlayers: ["c"], bPlayers: ["d"], points: 1, teeTimeId: "t1" };
  const input = base({ players, groups: [group(["a", "b", "c", "d"])], matches: [m2] });
  const s = matchStrokes(input, m2);
  assert.equal(s.find((x) => x.playerId === "c")?.strokes, 0);
  assert.equal(s.find((x) => x.playerId === "d")?.strokes, 10);
  // On the 10 hardest holes - not holes 4-13 as when measured off the 2.
  assert.deepEqual(Object.keys(s.find((x) => x.playerId === "d")!.byHole).map(Number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("best ball at 90%: allowance on each handicap, then off the lowest of the four", () => {
  const dunes = { rating: 71.6, slope: 135 };
  const players = [
    { id: "a", name: "A", handicapIndex: 10, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 18, team: "A" as const },
    { id: "c", name: "C", handicapIndex: 10, team: "B" as const },
    { id: "d", name: "D", handicapIndex: 18, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a", "b"], bPlayers: ["c", "d"], points: 1 };
  const input = base({ tee: dunes, players, groups: [group(["a", "b", "c", "d"], { format: "best_ball", allowancePct: 90 })], matches: [m] });
  const s = matchStrokes(input, m);
  assert.equal(s.find((x) => x.playerId === "b")?.strokes, 8); // 19 - 11
  assert.equal(s.find((x) => x.playerId === "a")?.strokes, 0);
});

test("match play ends when one side can't catch up: Won 5&4", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 1 };
  const aCard = [3, 3, 3, 3, 3, ...fours(13)];
  const input = base({ players, groups: [group(["a", "b"])], matches: [m], holeScores: [...scores("a", aCard), ...scores("b", fours())] });
  const st = matchState(input, m);
  assert.equal(st.winner, "A");
  assert.equal(st.label, "Won 5&4");
  assert.equal(st.status, "won");
});

test("dormie, all square and halved labels", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 1 };
  // A wins 16 and 17... build: level through 15, A wins 16, so after 17 holes A 1 up with 1 to play.
  const aCard = [...fours(15), 3, 4];
  const live = base({ players, groups: [group(["a", "b"])], matches: [m], holeScores: [...scores("a", aCard), ...scores("b", fours(17))] });
  assert.equal(matchState(live, m).label, "Dormie 1");
  const level = base({ players, groups: [group(["a", "b"])], matches: [m], holeScores: [...scores("a", fours(18)), ...scores("b", fours(18))] });
  assert.equal(matchState(level, m).label, "Halved");
  assert.equal(matchState(level, m).winner, "T");
});

test("stroke play: lowest net total wins, labelled by strokes", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 1 };
  // A wins more holes but loses on total: 3s on 1-3 then a 9 on 4.
  const aCard = [3, 3, 3, 9, ...fours(14)];
  const input = base({ players, groups: [group(["a", "b"], { style: "stroke" })], matches: [m], holeScores: [...scores("a", aCard), ...scores("b", fours())] });
  const st = matchState(input, m);
  assert.equal(st.winner, "B");
  assert.equal(st.label, "Won by 2");
  // The same cards as match play go to A.
  const mp = base({ players, groups: [group(["a", "b"])], matches: [m], holeScores: [...scores("a", aCard), ...scores("b", fours())] });
  assert.equal(matchState(mp, m).winner, "A");
});

test("max score: double par caps a blow-up hole", () => {
  assert.equal(capScore(11, 4, 0, "double_par"), 8);
  assert.equal(capScore(11, 4, 1, "net_double_bogey"), 7);
  assert.equal(capScore(11, 4, 1, "none"), 11);
});

test("partner rule locks in a partner who is running out of holes", () => {
  const players = [
    { id: "a", name: "Jake", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "Sam", handicapIndex: 0, team: "A" as const },
    { id: "c", name: "C", handicapIndex: 0, team: "B" as const },
    { id: "d", name: "D", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a", "b"], bPlayers: ["c", "d"], points: 1 };
  // Jake always better than Sam; the rule says each counts at least 4.
  const input = base({
    players,
    groups: [group(["a", "b", "c", "d"], { format: "best_ball", minUses: 4 })],
    matches: [m],
    holeScores: [...scores("a", Array(18).fill(3)), ...scores("b", Array(18).fill(5)), ...scores("c", fours()), ...scores("d", fours())],
  });
  const st = matchState(input, m);
  const samHoles = st.counted.A.filter((h) => h.playerId === "b").map((h) => h.hole);
  assert.deepEqual(samHoles, [15, 16, 17, 18]);
  assert.ok(st.counted.A.find((h) => h.hole === 15)?.locked);
  assert.equal(st.needs.A.find((n) => n.playerId === "b")?.needed, 0);
});

test("partner rule: a team pick counts, and needs show what's left", () => {
  const players = [
    { id: "a", name: "Jake", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "Sam", handicapIndex: 0, team: "A" as const },
    { id: "c", name: "C", handicapIndex: 0, team: "B" as const },
    { id: "d", name: "D", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a", "b"], bPlayers: ["c", "d"], points: 1 };
  const input = base({
    players,
    groups: [group(["a", "b", "c", "d"], { format: "best_ball", minUses: 4 })],
    matches: [m],
    holeScores: [...scores("a", [3, 3]), ...scores("b", [4, 4]), ...scores("c", [4, 4]), ...scores("d", [4, 4])],
    picks: [{ matchId: "m", side: "A", hole: 2, playerId: "b", kind: "ball" }],
  });
  const st = matchState(input, m);
  assert.equal(st.counted.A.find((h) => h.hole === 2)?.playerId, "b");
  assert.equal(st.holes.find((h) => h.hole === 2)?.winner, "T"); // Sam's 4 v their 4
  const sam = st.needs.A.find((n) => n.playerId === "b");
  assert.equal(sam?.needed, 3);
  assert.equal(sam?.remaining, 16);
});

test("scramble team handicap: 35% low + 15% high, higher side gets the difference", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 12, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 21, team: "A" as const },
    { id: "c", name: "C", handicapIndex: 2, team: "B" as const },
    { id: "d", name: "D", handicapIndex: 4, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a", "b"], bPlayers: ["c", "d"], points: 1 };
  const input = base({ players, groups: [group(["a", "b", "c", "d"], { format: "scramble", style: "stroke" })], matches: [m] });
  const s = scrambleStrokes(input, m);
  assert.equal(s.find((x) => x.side === "A")?.teamHandicap, 7); // 4.2 + 3.15
  assert.equal(s.find((x) => x.side === "B")?.teamHandicap, 1); // 0.7 + 0.6
  assert.equal(s.find((x) => x.side === "A")?.strokes, 6);
});

test("round points: halved match splits, net points go to the top half of those playing", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 0, team: "B" as const },
    { id: "c", name: "C", handicapIndex: 0, team: "A" as const },
    { id: "d", name: "D", handicapIndex: 0, team: "B" as const },
  ];
  const net = base({
    format: "net_score",
    players,
    groups: [group(["a", "b", "c", "d"], { format: "net_score", allowancePct: 95 })],
    holeScores: [...scores("a", [3, ...fours(17)]), ...scores("b", fours()), ...scores("c", [5, ...fours(17)]), ...scores("d", [6, ...fours(17)])],
  });
  const r = computeRound(net);
  assert.equal(r.netCount, 2);
  assert.deepEqual(r.points, { a: 1, b: 1 });
  assert.equal(r.available, 2);

  const m: EngineMatch = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 2 };
  const halved = base({ players, groups: [group(["a", "b"])], matches: [m], holeScores: [...scores("a", fours()), ...scores("b", fours())] });
  assert.deepEqual(computeRound(halved).points, { a: 1, b: 1 });
});

test("stroke sentence for the round preview", () => {
  assert.equal(strokesSentence("Jake", { 3: 1, 7: 1 }), "Jake gets 2: holes 3, 7.");
  assert.equal(strokesSentence("Ace", {}), "Ace plays off scratch here - no strokes.");
  const all: Record<number, number> = {};
  for (let h = 1; h <= 18; h++) all[h] = h === 1 || h === 3 ? 2 : 1;
  assert.equal(strokesSentence("Ben", all), "Ben gets 20: one on every hole, plus a 2nd on 1, 3.");
  // 39 strokes = two on every hole and a 3rd on three (it used to list all 18 as "2nd").
  const big: Record<number, number> = {};
  for (let h = 1; h <= 18; h++) big[h] = h <= 3 ? 3 : 2;
  assert.equal(strokesSentence("Big", big), "Big gets 39: two on every hole, plus a 3rd on 1, 2, 3.");
  // A 9-hole round (back nine): every hole, with a 3rd on two - not "2 on" all nine.
  const back: Record<number, number> = {};
  for (let h = 10; h <= 18; h++) back[h] = 2;
  back[13] = 3;
  back[15] = 3;
  assert.equal(strokesSentence("Fay", back, 9), "Fay gets 20: two on every hole, plus a 3rd on 13, 15.");
  const front: Record<number, number> = {};
  for (let h = 1; h <= 9; h++) front[h] = 1;
  front[4] = 2;
  assert.equal(strokesSentence("Cal", front, 9), "Cal gets 10: one on every hole, plus a 2nd on 4.");
  // On an 18-hole round, strokes on exactly holes 1-9 are not "every hole".
  assert.equal(strokesSentence("Odd", Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 1]))), "Odd gets 9: holes 1, 2, 3, 4, 5, 6, 7, 8, 9.");
  // Not every hole: mixed extras are listed by count.
  assert.equal(strokesSentence("Mix", { 1: 2, 2: 3, 5: 1 }), "Mix gets 6: holes 1, 2, 5 (2 on 1; 3 on 2).");
});

import { planGroups } from "../src/features/trip/manage/RoundQuickSetup";

test("quick setup: 5 v 5 best ball makes 2v2 groups and folds a lone leftover in", () => {
  const a = [1, 2, 3, 4, 5].map((n) => ({ id: `a${n}`, hcp: n }));
  const b = [1, 2, 3, 4, 5].map((n) => ({ id: `b${n}`, hcp: n }));
  const g = planGroups(a, b, "best_ball");
  assert.equal(g.length, 3);
  assert.deepEqual(g[0], ["a1", "a2", "b1", "b2"]);
  assert.deepEqual(g[2], ["a5", "b5"]);
  const net = planGroups(a, b, "net_score");
  assert.equal(net.length, 3);
  assert.equal(net[2].length, 2);
});

test("a 2 v 1 best ball: the single plays the pair's better ball", () => {
  const players = [
    { id: "a", name: "A", handicapIndex: 0, team: "A" as const },
    { id: "b", name: "B", handicapIndex: 0, team: "A" as const },
    { id: "c", name: "C", handicapIndex: 0, team: "B" as const },
  ];
  const m: EngineMatch = { id: "m", aPlayers: ["a", "b"], bPlayers: ["c"], points: 1 };
  const input = base({
    players,
    groups: [group(["a", "b", "c"], { format: "best_ball" })],
    matches: [m],
    holeScores: [...scores("a", [5, ...fours(17)]), ...scores("b", [3, ...fours(17)]), ...scores("c", fours())],
  });
  const st = matchState(input, m);
  assert.equal(st.holes[0].winner, "A"); // the pair's 3 beats the single's 4
  assert.equal(st.label, "Won 1 up");
});

test("individual net: each place can be worth more than a point (8 players, 4 places x 1.5 = 6)", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const players = ids.map((id, i) => ({ id, name: id.toUpperCase(), handicapIndex: 0, team: (i % 2 === 0 ? "A" : "B") as "A" | "B" }));
  // a..h shoot 71..78: a, c (team A) and b, d (team B) are the four lowest.
  const card = (extra: number) => [4 + extra - 1, ...fours(17)];
  const input = base({
    format: "net_score",
    players,
    groups: [group(ids.slice(0, 4), { format: "net_score", teeTimeId: "t1" }), group(ids.slice(4), { format: "net_score", teeTimeId: "t2" })],
    holeScores: ids.flatMap((id, i) => scores(id, card(i))),
    netPlaceValue: 1.5,
  });
  const r = computeRound(input);
  assert.equal(r.netCount, 4);
  assert.equal(r.netValue, 1.5);
  assert.equal(r.available, 6);
  assert.deepEqual(r.points, { a: 3, b: 3 });
  assert.equal(r.shares.get("a"), 1.5);
  assert.equal(r.shares.get("e") ?? 0, 0);
  assert.equal(roundPointsAvailable({ ...input, matches: [] }), 6);

  // Default stays one point a place.
  const plain = computeRound({ ...input, netPlaceValue: null });
  assert.equal(plain.available, 4);
  assert.equal(plain.netValue, 1);
});

test("individual net at 1.5 a place: a dead heat on the cut splits the place (0.75 each)", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const players = ids.map((id, i) => ({ id, name: id.toUpperCase(), handicapIndex: 0, team: (i % 2 === 0 ? "A" : "B") as "A" | "B" }));
  // a, b, c shoot 70, 71, 72; d and e both 73 with identical cards (no countback);
  // f, g, h shoot 74+. Four places, five cards in them.
  const card = (total: number) => [4 - (72 - total), ...fours(17)];
  const totals: Record<string, number> = { a: 70, b: 71, c: 72, d: 73, e: 73, f: 74, g: 75, h: 76 };
  const input = base({
    format: "net_score",
    players,
    groups: [group(ids.slice(0, 4), { format: "net_score" }), group(ids.slice(4), { format: "net_score", teeTimeId: "t2" })],
    holeScores: ids.flatMap((id) => scores(id, card(totals[id]))),
    netPlaceValue: 1.5,
  });
  const r = computeRound(input);
  assert.equal(r.shares.get("a"), 1.5);
  assert.equal(r.shares.get("d"), 0.75);
  assert.equal(r.shares.get("e"), 0.75);
  assert.equal(r.shares.get("f") ?? 0, 0);
  // Still 6 points in all, split 3.75 / 2.25 by team (a, c, e = A; b, d = B).
  assert.equal(r.points.a + r.points.b, 6);
  assert.deepEqual(r.points, { a: 3.75, b: 2.25 });
});
