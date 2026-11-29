// Scoring invariants over thousands of random rounds, every format and
// setting. If any of these breaks, a real round somewhere would show wrong
// points, a wrong label, or a partner rule that can be broken.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeRound,
  matchHeadline,
  matchState,
  nassauLine,
  skinsFor,
  type EngineGroup,
  type GameShape,
  type RoundInput,
  type ScoringStyle,
  type SideGame,
} from "../src/features/trip/scoring/engine";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const sis = [11, 7, 17, 9, 13, 3, 15, 5, 1, 18, 16, 12, 6, 8, 14, 10, 2, 4];
const pars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 3, 4, 4, 4, 5, 3, 4, 5, 4];
const holes = pars.map((par, i) => ({ hole: i + 1, par, si: sis[i] }));
const FORMATS: GameShape[] = ["match_play", "best_ball", "scramble", "alternate_shot", "shamble", "net_score", "stableford", "casual"];
const STYLES: ScoringStyle[] = ["match", "stroke", "nassau"];

function randomRound(seed: number, complete: boolean) {
  const r = rng(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const format = pick(FORMATS);
  const style = pick(STYLES);
  const holesCount = r() < 0.2 ? 9 : 18;
  const nine = holesCount === 9 ? (r() < 0.5 ? "front" : "back") : null;
  const ids = ["a1", "a2", "b1", "b2"];
  const players = ids.map((id) => ({ id, name: id.toUpperCase(), handicapIndex: Math.round((r() * 30 - 2) * 10) / 10, team: id[0] === "a" ? ("A" as const) : ("B" as const) }));
  const group: EngineGroup = {
    teeTimeId: "t",
    playerIds: ids,
    format,
    style,
    allowancePct: pick([100, 95, 90, 85, 50, 0]),
    minUses: format === "best_ball" || format === "scramble" || format === "shamble" ? pick([0, 0, 2, 4, 9]) : 0,
    partnerPick: pick(["team", "auto"] as const),
    presses: r() < 0.5,
  };
  const matches =
    format === "match_play"
      ? [
          { id: "m1", aPlayers: ["a1"], bPlayers: ["b1"], points: pick([1, 2, 3]), teeTimeId: "t" },
          { id: "m2", aPlayers: ["a2"], bPlayers: ["b2"], points: pick([1, 2, 3]), teeTimeId: "t" },
        ]
      : format === "net_score" || format === "stableford" || format === "casual"
        ? []
        : [{ id: "m1", aPlayers: ["a1", "a2"], bPlayers: ["b1", "b2"], points: pick([1, 2, 3]), teeTimeId: "t" }];
  const play = holes.filter((h) => (holesCount === 18 ? true : nine === "front" ? h.hole <= 9 : h.hole >= 10));
  const upTo = complete ? play.length : Math.floor(r() * play.length);
  const sideBall = format === "scramble" || format === "alternate_shot";
  const holeScores: RoundInput["holeScores"] = [];
  for (const h of play.slice(0, upTo)) {
    const sideScore = { A: h.par + pick([-2, -1, 0, 0, 1, 1, 2, 3, 5]), B: h.par + pick([-2, -1, 0, 0, 1, 1, 2, 3, 5]) };
    for (const p of players) {
      const strokes = sideBall ? sideScore[p.team] : Math.max(1, h.par + pick([-2, -1, 0, 0, 1, 1, 2, 3, 5]));
      holeScores.push({ roundId: "r", playerId: p.id, hole: h.hole, strokes });
    }
  }
  const sideGames: SideGame[] = [];
  if (r() < 0.4) sideGames.push({ kind: "skins", allowancePct: pick([100, 0]), points: pick(["none", "per_skin"] as const), scope: pick(["round", "group"] as const), carryOver: r() < 0.7 });
  if (r() < 0.3) sideGames.push({ kind: pick(["net", "stableford"] as const), allowancePct: 95, points: "top_half" });
  const picks: RoundInput["picks"] = [];
  if (group.minUses > 0 && r() < 0.7) {
    for (const h of play.slice(0, upTo)) {
      for (const side of ["A", "B"] as const) {
        if (r() < 0.5) picks.push({ matchId: "m1", side, hole: h.hole, playerId: pick(side === "A" ? ["a1", "a2"] : ["b1", "b2"]), kind: format === "best_ball" ? "ball" : "drive" });
      }
    }
  }
  const input: RoundInput = {
    roundId: "r",
    format,
    holes,
    holesCount,
    nine,
    tee: { rating: 71 + r() * 3, slope: 113 + Math.floor(r() * 30) },
    players,
    groups: [group],
    matches,
    holeScores,
    picks,
    maxScore: pick(["none", "double_par", "net_double_bogey"] as const),
    sideGames,
  };
  return { input, group, play, upTo };
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

test("fuzz: points never exceed what's in play, and settled never exceeds points", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const { input } = randomRound(seed, seed % 2 === 0);
    const res = computeRound(input);
    const total = res.points.a + res.points.b;
    assert.ok(total <= res.available + 1e-6, `seed ${seed}: ${total} > ${res.available}`);
    assert.ok(res.settled.a <= res.points.a + 1e-6 && res.settled.b <= res.points.b + 1e-6, `seed ${seed}: settled beyond points`);
    assert.ok(res.points.a >= 0 && res.points.b >= 0, `seed ${seed}: negative points`);
  }
});

test("fuzz: a finished round hands out every point in play, and all of it is settled", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const { input } = randomRound(seed, true);
    const res = computeRound(input);
    // Ranked games only give away fewer points when the cut is a dead heat
    // that can't be split - then the tied players share what's left, so the
    // total still adds up.
    assert.ok(near(res.points.a + res.points.b, res.available), `seed ${seed} (${input.groups[0].format}/${input.groups[0].style}): ${res.points.a + res.points.b} vs ${res.available}`);
    assert.ok(near(res.settled.a + res.settled.b, res.available), `seed ${seed}: settled ${res.settled.a + res.settled.b} vs ${res.available}`);
  }
});

test("fuzz: every finished match has a winner and a readable label", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const { input } = randomRound(seed, true);
    for (const m of input.matches) {
      const st = matchState(input, m);
      assert.ok(st.winner === "A" || st.winner === "B" || st.winner === "T", `seed ${seed}: no winner`);
      assert.ok(["won", "halved", "final"].includes(st.status), `seed ${seed}: status ${st.status}`);
      const head = matchHeadline(st, "Alpha", "Bravo");
      assert.ok(head.length > 0 && !/undefined|NaN/.test(head), `seed ${seed}: ${head}`);
      if (st.nassau) {
        const line = nassauLine(st, "Alpha", "Bravo") ?? "";
        assert.ok(!/undefined|NaN|not started/.test(line), `seed ${seed}: ${line}`);
        for (const leg of [st.nassau.front, st.nassau.back, st.nassau.overall, ...st.nassau.presses]) assert.ok(leg.winner != null, `seed ${seed}: open leg`);
      }
    }
  }
});

test("fuzz: strokes are never negative within a match and land on real holes", () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const { input, play } = randomRound(seed, false);
    const valid = new Set(play.map((h) => h.hole));
    for (const m of input.matches) {
      const st = matchState(input, m);
      for (const p of st.playerStrokes) {
        assert.ok(p.strokes >= 0, `seed ${seed}: negative match strokes`);
        const sum = Object.values(p.byHole).reduce((s, v) => s + v, 0);
        assert.equal(sum, p.strokes, `seed ${seed}: strokes don't add up`);
        for (const h of Object.keys(p.byHole)) assert.ok(valid.has(Number(h)), `seed ${seed}: stroke on hole ${h} not in play`);
      }
      for (const s of st.sideStrokes) assert.ok(s.strokes >= 0, `seed ${seed}: negative side strokes`);
    }
  }
});

test("fuzz: the partner rule can never be broken on a finished card", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const { input, group, play } = randomRound(seed, true);
    if (group.format !== "best_ball" || group.minUses === 0) continue;
    const st = matchState(input, input.matches[0]);
    const need = Math.min(group.minUses, Math.floor(play.length / 2));
    for (const side of ["A", "B"] as const) {
      for (const pid of side === "A" ? ["a1", "a2"] : ["b1", "b2"]) {
        const used = st.counted[side].filter((c) => c.playerId === pid).length;
        assert.ok(used >= need, `seed ${seed}: ${pid} counted ${used} < ${need}`);
      }
    }
  }
});

test("fuzz: skins - every hole is won, carried or lost, and nothing is double counted", () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const { input } = randomRound(seed, true);
    for (const sg of input.sideGames ?? []) {
      if (sg.kind !== "skins") continue;
      const sk = skinsFor(input, sg);
      for (const pot of sk.pots) {
        const won = pot.holes.filter((h) => h.winner).reduce((s, h) => s + h.value, 0);
        const holesN = pot.holes.length;
        if (sg.carryOver !== false) assert.equal(won + pot.carry, holesN, `seed ${seed}: skins ${won} + carry ${pot.carry} != ${holesN}`);
        else assert.ok(won <= holesN, `seed ${seed}`);
      }
    }
  }
});

test("fuzz: the same round always scores the same", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const { input } = randomRound(seed, seed % 3 === 0);
    assert.deepEqual(JSON.stringify(computeRound(input).points), JSON.stringify(computeRound(input).points));
  }
});
