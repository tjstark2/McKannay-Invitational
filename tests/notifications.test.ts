import { test } from "node:test";
import assert from "node:assert/strict";
import { inQuietHours, nextQuietEnd, wantsCategory } from "../src/features/notifications/categories";

const la = { time_zone: "America/Los_Angeles" };

test("quiet hours: held pushes go out at 6am on the player's own clock", () => {
  // 11:30pm Pacific (07:30 UTC) - quiet; due 6am Pacific the same morning.
  const late = new Date("2026-12-06T07:30:00Z");
  assert.equal(inQuietHours(la, late), true);
  assert.equal(nextQuietEnd(la, late), "2026-12-06T14:00:00.000Z");
  // 5:59am Pacific - still the same morning, one minute away.
  assert.equal(nextQuietEnd(la, new Date("2026-12-06T13:59:00Z")), "2026-12-06T14:00:00.000Z");
});

test("quiet hours: an afternoon round in California is not quiet", () => {
  // 3pm Pacific is 23:00 UTC - inside 10pm-6am only if read as UTC.
  assert.equal(inQuietHours(la, new Date("2026-12-06T23:00:00Z")), false);
});

test("live action: birdies and all-square are not on the default list", () => {
  const n = (kind: string) => ({ category: "live_action" as const, kind, title: "t", message: "m" });
  assert.equal(wantsCategory(n("eagle"), null), true);
  assert.equal(wantsCategory(n("lead_change"), null), true);
  assert.equal(wantsCategory(n("birdie"), null), false);
  assert.equal(wantsCategory(n("all_square"), null), false);
});
