import { test } from "node:test";
import assert from "node:assert/strict";
import { totalsProblem } from "../src/lib/scoreChecks";

test("typed totals: real scores pass, typos get a sentence", () => {
  assert.equal(totalsProblem({ nine: false, front: 45, gross: 92 }), null);
  assert.equal(totalsProblem({ nine: false, front: 45, gross: null }), null);
  assert.equal(totalsProblem({ nine: true, front: null, gross: 44 }), null);
  // The back nine typed as the final.
  const back = totalsProblem({ nine: false, front: 45, gross: 47 });
  assert.ok(back && back.includes("enter 92"));
  assert.ok(totalsProblem({ nine: false, front: 4, gross: null })); // 45 missing a digit
  assert.ok(totalsProblem({ nine: false, front: 45, gross: 9.5 }));
  assert.ok(totalsProblem({ nine: false, front: 45, gross: 920 }));
  assert.ok(totalsProblem({ nine: true, front: null, gross: 140 }));
});
