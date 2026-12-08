import { test } from "node:test";
import assert from "node:assert/strict";

// A browser-ish window with localStorage, before the module reads it.
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
};

type Row = { round_id: string; player_id: string; hole_number: number; strokes: number };

/** A fake Supabase whose writes take `delay` ms and land in arrival order. */
function fakeDb(delay: () => number) {
  const server = new Map<string, number>();
  const client = {
    from: () => ({
      upsert: (row: Row) =>
        new Promise<{ error: null }>((res) =>
          setTimeout(() => {
            server.set(`${row.player_id}:${row.hole_number}`, row.strokes);
            res({ error: null });
          }, delay())
        ),
    }),
  };
  return { server, client };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("a fix typed while the queue drains is the number that sticks", async () => {
  const q = await import("../src/lib/offlineScores");
  store.clear();
  // Offline for a few holes: 1-5 queued, hole 3 recorded as a 4.
  for (let h = 1; h <= 5; h++) q.enqueueScore({ roundId: "r", playerId: "p", hole: h, strokes: h === 3 ? 4 : 5, enteredBy: "u" });
  const { server, client } = fakeDb(() => 20);
  const flush = q.flushQueue(client as never, "r");
  // While the drain is on hole 1, the player fixes hole 3 to a 6 - and that
  // direct write hits a dead spot, so it stays queued.
  await wait(5);
  q.enqueueScore({ roundId: "r", playerId: "p", hole: 3, strokes: 6, enteredBy: "u" });
  await flush;
  assert.equal(server.get("p:3"), 6, "the old 4 must not overwrite the fix");
  assert.equal(q.pendingCount("r"), 0);
});

test("a successful old send does not wipe a newer queued score", async () => {
  const q = await import("../src/lib/offlineScores");
  store.clear();
  q.enqueueScore({ roundId: "r", playerId: "p", hole: 7, strokes: 4, enteredBy: "u" });
  const { server, client } = fakeDb(() => 20);
  const flush = q.flushQueue(client as never, "r");
  await wait(5);
  // Re-entered mid-flight.
  const ticket = q.enqueueScore({ roundId: "r", playerId: "p", hole: 7, strokes: 3, enteredBy: "u" });
  await flush;
  assert.equal(server.get("p:7"), 3);
  // Clearing the old ticket never removes the new one.
  q.enqueueScore({ roundId: "r", playerId: "p", hole: 8, strokes: 5, enteredBy: "u" });
  const t8 = q.pendingScores("r").find((s) => s.hole === 8)!.queuedAt;
  q.enqueueScore({ roundId: "r", playerId: "p", hole: 8, strokes: 6, enteredBy: "u" });
  q.dequeueScore({ roundId: "r", playerId: "p", hole: 8 }, t8);
  assert.equal(q.pendingScores("r").find((s) => s.hole === 8)?.strokes, 6);
  assert.ok(ticket > 0);
});

test("only one drain runs at a time", async () => {
  const q = await import("../src/lib/offlineScores");
  store.clear();
  for (let h = 1; h <= 4; h++) q.enqueueScore({ roundId: "r", playerId: "p", hole: h, strokes: 4, enteredBy: "u" });
  let writes = 0;
  const client = { from: () => ({ upsert: () => { writes++; return wait(5).then(() => ({ error: null })); } }) };
  const a = q.flushQueue(client as never, "r");
  const b = q.flushQueue(client as never, "r");
  assert.equal(a, b);
  await a;
  assert.equal(writes, 4);
});
