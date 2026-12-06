// The formats wave: Stableford, skins, alternate shot and Nassau, each with
// its official handicap allowance.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alternateShotStrokes,
  alternateTeeOff,
  computeRound,
  matchState,
  officialAllowance,
  roundPointsAvailable,
  skinsFor,
  stablefordPoints,
  walkMatchPlay,
  type EngineGroup,
  type RoundInput,
} from "../src/features/trip/scoring/engine";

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
const P = (id: string, hcp: number, team: "A" | "B") => ({ id, name: id.toUpperCase(), handicapIndex: hcp, team });

test("official allowances for the new games", () => {
  assert.equal(officialAllowance("stableford"), 95);
  assert.equal(officialAllowance("alternate_shot"), 50);
  assert.equal(officialAllowance("match_play", "nassau"), 100);
  assert.equal(officialAllowance("best_ball", "nassau"), 90);
});

test("stableford points: double bogey 0, bogey 1, par 2, birdie 3, eagle 4", () => {
  assert.deepEqual([6, 5, 4, 3, 2].map((n) => stablefordPoints(n, 4)), [0, 1, 2, 3, 4]);
  assert.equal(stablefordPoints(9, 4), 0);
});

test("stableford: most points wins, top half score, 95% of your own handicap", () => {
  // a off 0 makes pars (36 pts). b is a 10 (95% -> 10 strokes on holes 1-10) making bogeys: 10 net pars + 8 bogeys = 28.
  // c is a 20 (95% -> 19) making bogeys: 18 net pars + 1 net birdie on hole 1 = 37. d off 0 bogeys = 18.
  const players = [P("a", 0, "A"), P("b", 10, "B"), P("c", 20, "A"), P("d", 0, "B")];
  const input = base({
    format: "stableford",
    players,
    groups: [group(["a", "b", "c", "d"], { format: "stableford", allowancePct: 95 })],
    holeScores: [...scores("a", fours()), ...scores("b", Array(18).fill(5)), ...scores("c", Array(18).fill(5)), ...scores("d", Array(18).fill(5))],
  });
  const res = computeRound(input);
  const g = res.games.find((x) => x.kind === "stableford")!;
  assert.deepEqual(g.rows.map((r) => [r.playerId, r.stableford]), [["c", 37], ["a", 36], ["b", 28], ["d", 18]]);
  assert.equal(g.count, 2);
  assert.equal(g.shares.get("c"), 1);
  assert.equal(g.shares.get("a"), 1);
  assert.equal(res.points.a, 2);
  assert.equal(res.available, 2);
});

test("skins: lowest net wins outright, ties carry over to the next hole", () => {
  const players = [P("a", 0, "A"), P("b", 0, "B"), P("c", 0, "A")];
  const a = fours(); const b = fours(); const c = fours();
  a[0] = 3; // a wins hole 1
  b[1] = 3; c[1] = 3; // tie on 2 - carries
  c[2] = 3; // c wins hole 3 worth 2
  const input = base({
    players,
    groups: [group(["a", "b", "c"], { format: "casual" })],
    holeScores: [...scores("a", a.slice(0, 4)), ...scores("b", b.slice(0, 4)), ...scores("c", c.slice(0, 4))],
    sideGames: [{ kind: "skins", allowancePct: 100, points: "per_skin", scope: "round", carryOver: true }],
  });
  const sk = skinsFor(input, input.sideGames![0]);
  assert.equal(sk.won.get("a"), 1);
  assert.equal(sk.won.get("c"), 2);
  assert.equal(sk.won.get("b") ?? 0, 0);
  const holes4 = sk.pots[0].holes;
  assert.equal(holes4[3].winner, null); // hole 4 all par - carries
  assert.equal(sk.pots[0].carry, 1);
  const res = computeRound(input);
  assert.equal(res.points.a, 3); // a's 1 + c's 2, both Team A
  assert.equal(res.settled.a, 3); // skins are banked as they're won
});

test("skins strokes are off the lowest in the pot", () => {
  const players = [P("a", 2, "A"), P("b", 6, "B")];
  const input = base({
    players,
    groups: [group(["a", "b"], { format: "casual" })],
    holeScores: [...scores("a", [4]), ...scores("b", [5])],
    sideGames: [{ kind: "skins", allowancePct: 100, points: "none" }],
  });
  // b gets 4 strokes (holes 1-4): his 5 on hole 1 nets 4, ties a's 4. No skin.
  const sk = skinsFor(input, input.sideGames![0]);
  assert.equal(sk.pots[0].holes[0].winner, null);
  const res = computeRound(input);
  assert.equal(res.available, 0); // bragging rights only
});

test("alternate shot: 50% of each pair's combined handicap, higher pair gets the difference", () => {
  const players = [P("a1", 4, "A"), P("a2", 10, "A"), P("b1", 12, "B"), P("b2", 20, "B")];
  const m = { id: "m", aPlayers: ["a1", "a2"], bPlayers: ["b1", "b2"], points: 1, teeTimeId: "t1" };
  const input = base({ players, groups: [group(["a1", "a2", "b1", "b2"], { format: "alternate_shot", allowancePct: 50 })], matches: [m] });
  const s = alternateShotStrokes(input, m);
  assert.equal(s[0].teamHandicap, 7); // (4 + 10) / 2
  assert.equal(s[1].teamHandicap, 16); // (12 + 20) / 2
  assert.equal(s[1].strokes, 9);
  assert.equal(s[0].strokes, 0);
});

test("alternate shot: one score per side, and the partners take turns on the tee", () => {
  const players = [P("a1", 0, "A"), P("a2", 0, "A"), P("b1", 0, "B"), P("b2", 0, "B")];
  const m = { id: "m", aPlayers: ["a1", "a2"], bPlayers: ["b1", "b2"], points: 1, teeTimeId: "t1" };
  const input = base({
    players,
    groups: [group(["a1", "a2", "b1", "b2"], { format: "alternate_shot", allowancePct: 50 })],
    matches: [m],
    // The pair enters one score; it's saved on both partners.
    holeScores: [...scores("a1", [3, 4]), ...scores("a2", [3, 4]), ...scores("b1", [4, 4]), ...scores("b2", [4, 4])],
    picks: [{ matchId: "m", side: "A", hole: 1, playerId: "a2", kind: "drive" }],
  });
  const st = matchState(input, m);
  assert.equal(st.label, "1 up");
  assert.equal(st.thru, 2);
  assert.equal(alternateTeeOff(input, m, "A", 1), "a2");
  assert.equal(alternateTeeOff(input, m, "A", 2), "a1");
  assert.equal(alternateTeeOff(input, m, "A", 3), "a2");
  assert.equal(alternateTeeOff(input, m, "B", 1), null); // not picked yet
});

test("nassau: front, back and overall are three matches, a third of the points each", () => {
  const players = [P("a", 0, "A"), P("b", 0, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 3, teeTimeId: "t1" };
  const a = fours(); const b = fours();
  // Front: a wins holes 1 and 2 -> 2 up with 1 to play after 8: won 2&1.
  a[0] = 3; a[1] = 3;
  // Back: b wins 10, 11, 12 -> won 3&2. Overall: b 1 up.
  b[9] = 3; b[10] = 3; b[11] = 3;
  const input = base({
    players,
    groups: [group(["a", "b"], { style: "nassau" })],
    matches: [m],
    holeScores: [...scores("a", a), ...scores("b", b)],
  });
  const st = matchState(input, m);
  assert.ok(st.nassau);
  assert.equal(st.nassau!.front.winner, "A");
  assert.equal(st.nassau!.front.label, "Won 2&1");
  assert.equal(st.nassau!.back.winner, "B");
  assert.equal(st.nassau!.back.label, "Won 3&2");
  assert.equal(st.nassau!.overall.winner, "B");
  assert.equal(st.nassau!.overall.label, "Won 1 up");
  const res = computeRound(input);
  assert.equal(res.points.a, 1);
  assert.equal(res.points.b, 2);
});

test("nassau: the front can be decided while the back is still live", () => {
  const players = [P("a", 0, "A"), P("b", 0, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 3, teeTimeId: "t1" };
  const a = fours(11); const b = fours(11);
  for (let i = 0; i < 5; i++) a[i] = 3; // a 5 up after 5 - front won 5&4
  const input = base({ players, groups: [group(["a", "b"], { style: "nassau" })], matches: [m], holeScores: [...scores("a", a), ...scores("b", b)] });
  const st = matchState(input, m);
  assert.equal(st.nassau!.front.label, "Won 5&4");
  assert.equal(st.nassau!.back.label, "All square");
  assert.equal(st.nassau!.back.thru, 2);
  const res = computeRound(input);
  assert.equal(res.settled.a, 1); // only the front is banked
});

test("match play walk: dormie and halved on a 9-hole leg", () => {
  const r = (w: ("A" | "B" | "T")[]) => w.map((winner, i) => ({ hole: i + 1, winner }));
  assert.equal(walkMatchPlay(r(["A", "T", "T", "T", "T", "T", "T", "T"]), 9).label, "Dormie 1");
  assert.equal(walkMatchPlay(r(["A", "B", "T", "T", "T", "T", "T", "T", "T"]), 9).label, "Halved");
});

test("points in play include side games", () => {
  const groups = [group(["a", "b", "c", "d"], { format: "best_ball", allowancePct: 90 })];
  const matches = [{ id: "m", aPlayers: ["a", "c"], bPlayers: ["b", "d"], points: 1, teeTimeId: "t1" }];
  assert.equal(roundPointsAvailable({ matches, groups, format: "best_ball", netPointOverride: null }), 1);
  assert.equal(
    roundPointsAvailable({ matches, groups, format: "best_ball", netPointOverride: null, sideGames: [{ kind: "net", allowancePct: 95, points: "top_half" }] }),
    3
  );
  assert.equal(
    roundPointsAvailable({ matches, groups, format: "best_ball", netPointOverride: null, sideGames: [{ kind: "skins", allowancePct: 100, points: "none" }] }),
    1
  );
});

test("a tee with its own stroke index puts strokes on that tee's hardest holes", () => {
  const players = [P("a", 0, "A"), P("b", 2, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 1, teeTimeId: "t1" };
  // Forward tees rank the holes in reverse: hole 18 is the hardest.
  const reverse: Record<number, number> = {};
  for (let h = 1; h <= 18; h++) reverse[h] = 19 - h;
  const input = base({
    players,
    groups: [group(["a", "b"])],
    matches: [m],
    playerTees: { b: { rating: 72, slope: 113, si: reverse } },
  });
  const st = matchState(input, m);
  const b = st.playerStrokes.find((x) => x.playerId === "b")!;
  assert.deepEqual(b.byHole, { 18: 1, 17: 1 });
});

test("shamble: best ball scoring at the best ball allowance, with the drive rule tracked", () => {
  const players = [P("a1", 0, "A"), P("a2", 0, "A"), P("b1", 0, "B"), P("b2", 0, "B")];
  const m = { id: "m", aPlayers: ["a1", "a2"], bPlayers: ["b1", "b2"], points: 1, teeTimeId: "t1" };
  const input = base({
    players,
    groups: [group(["a1", "a2", "b1", "b2"], { format: "shamble", allowancePct: 90, minUses: 3 })],
    matches: [m],
    holeScores: [...scores("a1", [4, 5]), ...scores("a2", [3, 5]), ...scores("b1", [4, 4]), ...scores("b2", [4, 4])],
    picks: [{ matchId: "m", side: "A", hole: 1, playerId: "a2", kind: "drive" }],
  });
  assert.equal(officialAllowance("shamble"), 90);
  const st = matchState(input, m);
  assert.equal(st.label, "All square"); // A wins 1 with a 3, B wins 2
  assert.equal(st.needs.A.find((n) => n.playerId === "a2")?.needed, 2);
});

test("nassau presses: 2 down starts a new bet to the end of that nine", () => {
  const players = [P("a", 0, "A"), P("b", 0, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 3, teeTimeId: "t1" };
  const a = fours(); const b = fours();
  b[0] = 3; b[1] = 3; // B 2 up after 2 -> A presses from hole 3
  a[2] = 3; a[3] = 3; a[4] = 3; // A wins 3, 4, 5
  const input = base({ players, groups: [group(["a", "b"], { style: "nassau", presses: true })], matches: [m], holeScores: [...scores("a", a), ...scores("b", b)] });
  const st = matchState(input, m);
  // A presses from 3; A then goes 2 up in that press, so B presses from 5.
  assert.deepEqual(st.nassau!.presses.map((p) => p.startHole), [3, 5]);
  assert.equal(st.nassau!.presses[0].winner, "A"); // 3 up on holes 3-9
  assert.equal(st.nassau!.presses[1].winner, "A"); // 1 up on holes 5-9
  assert.equal(st.nassau!.front.winner, "A"); // 1 up on the front
  const res = computeRound(input);
  assert.equal(res.available, 5); // 3 legs + 2 presses, a point each
  // Front A, both presses A, back halved, overall A 1 up.
  assert.equal(res.points.a, 4.5);
  assert.equal(res.points.b, 0.5);
});

test("nassau presses off: no presses", () => {
  const players = [P("a", 0, "A"), P("b", 0, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 3, teeTimeId: "t1" };
  const b = fours(); b[0] = 3; b[1] = 3;
  const input = base({ players, groups: [group(["a", "b"], { style: "nassau" })], matches: [m], holeScores: [...scores("a", fours()), ...scores("b", b)] });
  assert.equal(matchState(input, m).nassau!.presses.length, 0);
});

test("game moments: skins, Nassau legs and presses are posted once, when they happen", async () => {
  const { gameMoments } = await import("../src/features/trip/scoring/gameMoments");
  const players = [P("a", 0, "A"), P("b", 0, "B")];
  const m = { id: "m", aPlayers: ["a"], bPlayers: ["b"], points: 3, teeTimeId: "t1" };
  const a = fours(); const b = fours();
  a[0] = 3; // a wins hole 1 and its skin
  b[1] = 3; b[2] = 3; b[3] = 3; // b wins 2,3,4
  const mk = (n: number) =>
    base({
      players,
      groups: [group(["a", "b"], { style: "nassau", presses: true })],
      matches: [m],
      holeScores: [...scores("a", a.slice(0, n)), ...scores("b", b.slice(0, n))],
      sideGames: [{ kind: "skins", allowancePct: 100, points: "none" }],
    });
  const nameOf = (id: string) => id.toUpperCase();
  const h1 = gameMoments(mk(0), mk(1), { matchIds: ["m"], nameOf });
  assert.deepEqual(h1.map((x) => x.text), ["💰 A wins the skin on 1."]);
  // After hole 3, B is 1 up in the front; after hole 4 A is 2 down -> press from 5.
  const h4 = gameMoments(mk(3), mk(4), { matchIds: ["m"], nameOf });
  assert.ok(h4.some((x) => x.key === "nassau_press" && /hole 5/.test(x.text)));
  assert.ok(h4.some((x) => x.text === "💰 B wins the skin on 4."));
  // B is 2 up with 1 to play after 8: the front settles there (2&1), posted once.
  const h8 = gameMoments(mk(7), mk(8), { matchIds: ["m"], nameOf });
  assert.deepEqual(h8.filter((x) => x.key === "nassau_front").map((x) => x.text), ["B takes the front nine 2&1."]);
  assert.equal(gameMoments(mk(8), mk(9), { matchIds: ["m"], nameOf }).filter((x) => x.key === "nassau_front").length, 0);
});
