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

test("bots referee: hits, armor, crits, recovery, advancement, purchases, chases", () => {
  assert.equal(ref.hit({ kind: "ranged", margin: 2, attFaces: [10, 3], wdamage: 2, critDie: 10, type: "piercing", armor: null, final: 3, critOffered: true, critDice: 1, label: "x" }).length, 0, "Damage 2, one extra success → 3, crit due");
  assert.equal(ref.hit({ kind: "ranged", margin: 2, attFaces: [10, 3], wdamage: 2, critDie: 10, type: "piercing", armor: { rating: "C", faces: [6, 6], sizes: [8, 8] }, final: 1, critOffered: true, critDice: 1, label: "x" }).length, 0, "armor stops 2");
  assert.equal(ref.hit({ kind: "ranged", margin: 2, attFaces: [10, 3], wdamage: 2, critDie: 10, type: "piercing", armor: { rating: "C", faces: [10, 6], sizes: [8, 8] }, final: 0, critOffered: false, critDice: null, label: "x" }).length, 0, "all stopped → no crit");
  assert.equal(ref.hit({ kind: "melee", margin: null, attFaces: [8, 7], defFaces: [2, 3], wdamage: 1, critDie: null, type: null, armor: null, final: 2, critOffered: false, critDice: null, label: "x" }).length, 0, "close combat counts successes over the defender");
  assert.equal(ref.initiative([3, 7, 3]).length, 1, "a card held twice");
  assert.equal(ref.damageApplied({ before: 2, dmg: 5, after: 0, label: "x" }).length, 0, "never below 0");
  assert.equal(ref.downtime({ before: { health: 1, resolve: 1 }, after: { health: 3, resolve: 2, shifts: 0 }, nature: "replicant", care: false, hmax: 8, rmax: 3, label: "x" }).length, 0);
  assert.equal(ref.investigation({ before: { shifts: 3, resolve: 3, health: 4 }, after: { shifts: 4, limit: 3, resolve: 2, health: 4, hmax: 5 }, married: false, label: "x" }).length, 0, "past the limit costs 1 stress");
  assert.equal(ref.skillStep({ from: "C", to: "B", cost: 10, before: 12, after: 2, label: "x" }).length, 0);
  assert.equal(ref.specialty({ before: 7, after: 2, label: "x" }).length, 0);
  assert.equal(ref.purchaseTier({ avail: "Standard", rollFlag: false, label: "x" }).length, 0);
  assert.equal(ref.purchaseTier({ avail: "Premium", rollFlag: false, label: "x" }).length, 1);
  assert.equal(ref.obstacle({ roll: 12, die: 12 }).length, 0);
});

test("bots referee: the tour's rules — creation, criticals, death, opposed, selling, Replicants", () => {
  const C = { STR: "C", AGI: "C", INT: "C", EMP: "C" };
  const skills = Object.fromEntries(["a", "b", "c", "d"].map((k) => [k, "C"]));
  assert.equal(ref.creation({ years: "seasoned", nature: "human", attrs: { ...C, STR: "A", AGI: "B" }, skills: { ...skills, e: "A", f: "A", g: "A" }, specialties: ["x"], pp: 4, label: "x" }).length, 1, "13 skill steps is not 10");
  assert.equal(ref.creation({ years: "seasoned", nature: "human", attrs: { ...C, STR: "A", AGI: "A", EMP: "D" }, skills: { ...skills, e: "B", f: "B", g: "B" }, specialties: ["x"], pp: 4, label: "x" }).length, 0, "C→D buys one extra step");
  assert.equal(ref.creation({ years: "seasoned", nature: "human", attrs: { STR: "A", AGI: "A", INT: "D", EMP: "D" }, skills: { ...skills, e: "B", f: "B", g: "B" }, specialties: ["x"], pp: 4, label: "x" }).some((f) => /only one attribute/.test(f.message)), true, "only one attribute may drop to D");
  assert.equal(ref.creation({ years: "rookie", nature: "replicant", attrs: { ...C, STR: "A", AGI: "A", INT: "B" }, skills: { a: "A", b: "A", c: "B" }, specialties: [], pp: 2, label: "x" }).length, 0, "a Replicant rookie: 5 attribute steps, PP 0–2");
  assert.equal(ref.critEntry({ type: "piercing", roll: 10, instant: true, dead: true, label: "x" }).length, 0);
  assert.equal(ref.critEntry({ type: "crushing", roll: 10, instant: true, dead: true, label: "x" }).length, 1, "Crushing 10 is not an instant kill");
  assert.equal(ref.deathSave({ succ: 0, dead: false, label: "x" }).length, 1, "a failed death save kills");
  assert.equal(ref.opposed({ mine: 1, theirs: 1, winner: "opposed", label: "x" }).length, 0, "a tie goes to the opposed side");
  assert.equal(ref.sell({ cost: 3, got: 2, label: "x" }).length, 0, "half, rounded up");
  assert.equal(ref.reveal({ before: { hmax: 5, rmax: 5 }, after: { nature: "replicant", hmax: 7, rmax: 3 }, label: "x" }).length, 0);
  const B = { pp: 1, baselinefails: 1, humanity: 0, permloss: 0, resolve: 1, rmax: 4 };
  assert.equal(ref.baseline({ succ: 0, before: B, after: { pp: 0, baselinefails: 2, humanity: 1, permloss: 1, resolve: 3, rmax: 3, dead: "0" }, label: "x" }).length, 0, "the second failure recalibrates");
  assert.equal(ref.baseline({ succ: 0, before: { ...B, baselinefails: 2 }, after: { pp: 0, baselinefails: 3, humanity: 1, permloss: 0, dead: "0" }, label: "x" }).length, 1, "the third failure retires");
  assert.equal(ref.critStress({ face: 1, size: 8, before: { permloss: 0 }, after: { permloss: 1 }, label: "x" }).length, 0);
  assert.equal(ref.firstAid({ succ: 2, before: 0, after: 2, hmax: 5, label: "x" }).length, 0);
});
