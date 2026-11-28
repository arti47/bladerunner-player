// The play-bots referee (bots/adapters/blade-runner/referee.js) is written from the rulebook, not
// the app. These checks pin it to the rules it claims, so a bot run's "rules" findings can be trusted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const ref = createRequire(import.meta.url)("../bots/adapters/blade-runner/referee.js");

test("bots referee: step dice, successes, Base Dice and advantage", () => {
  assert.deepEqual([5, 6, 9, 10, 12].map(ref.succOf), [0, 1, 1, 2, 2]);
  assert.deepEqual(ref.pool("A", "C", 0), [12, 8]);
  assert.deepEqual(ref.pool("A", "C", 1), [12, 8, 8]);
  assert.deepEqual(ref.pool("A", "C", -1), [12]);
  assert.equal(ref.roll({ dice: [{ size: 12, face: 10 }, { size: 8, face: 2 }], succ: 2, ok: true, expectSizes: [12, 8], label: "x" }).length, 0);
  assert.equal(ref.roll({ dice: [{ size: 12, face: 6 }, { size: 8, face: 2 }], succ: 1, ok: false, label: "x" }).length, 1, "1 success is a success");
});

test("bots referee: push costs, derived maxima, Countdown, Hypothesis Check", () => {
  const push = (attr, nature) => ref.push({ before: { health: 4, resolve: 4 }, after: { health: 3, resolve: 4 }, beforeFaces: [3, 2], afterFaces: [1, 4], attr, nature, label: "x" });
  assert.equal(push("STR", "human").length, 0, "a human's STR push costs Health");
  assert.equal(push("STR", "replicant").length, 1, "a Replicant's push costs Resolve");
  assert.equal(ref.derived({ attrs: { STR: "A", AGI: "B", INT: "C", EMP: "D" }, nature: "replicant", specialties: ["tough"], hmax: 9, rmax: 2, name: "x" }).length, 0);
  assert.equal(ref.countdown({ die: "D8", faces: [5], fired: false, after: "D10" }).length, 0);
  assert.equal(ref.countdown({ die: "D12/D6", faces: [2, 6], fired: true, after: "D6" }).length, 0);
  assert.equal(ref.countdown({ die: "D12/D12", faces: [2, 3], fired: false, after: "D12/D12" }).length, 0, "the ladder tops out");
  assert.equal(ref.hypothesis({ die: "D10", faces: [10], sizes: [10], want: "Critical Success", pp: 5, before: 0 }).length, 0);
  assert.equal(ref.hypothesis({ die: "D6", faces: [2], sizes: [6], want: "Failure", pp: -1, before: 1 }).length, 0, "points floor at 0");
});
