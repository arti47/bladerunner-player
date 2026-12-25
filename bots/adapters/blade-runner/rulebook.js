/* blade-runner rulebook block (adapter.rulebook, play-bots 1.5+): does the app follow the book?
   Everything goes through the screen — the cold open, the dealt detective, the sheet's real skill
   buttons and the roll dialog — and is judged by referee.js (written from the rulebook, never from
   src/). The one hook into the page is setDice: it queues the next dice faces, read by the app's
   own rolls in the order the app rolls them (attribute die, skill die, then the advantage die; a
   push re-rolls the dice it does not keep, left to right).                                      */
const ref = require("./referee");

// The page's one dice hook: the next Math.random calls give these faces on these dice.
const setDice = `(list) => {
  window.__pbDice = (window.__pbDice || []).concat(list);
  if (window.__pbWrapped) return;
  window.__pbWrapped = true;
  const orig = Math.random;
  Math.random = function () { const n = window.__pbDice.shift(); return n ? (n[1] - 0.5) / n[0] : orig(); };
}`;

const plain = (list) => list.map((f) => f.message);
const DIE = ref.DIE;
const succOf = ref.succOf;

// ---- verbs over the screen ----
async function click(u, css) {
  const ok = await u.eval((c) => { const e = document.querySelector(c); if (!e) return false; e.click(); return true; }, css);
  if (!ok) throw new Error(`Needed "${css}" — not on screen`);
  await u.wait(150);
}
async function clickText(u, text) {
  const ok = await u.eval((t) => { const e = [...document.querySelectorAll(".modal button")].find((b) => (b.dataset.botLabel || b.textContent.trim()) === t); if (!e) return false; e.click(); return true; }, text);
  if (!ok) throw new Error(`Needed the "${text}" button in the dialog`);
  await u.wait(150);
}
async function toSheet(u) { await u.tap("nav", { where: { to: "detective" } }); await u.wait(300); }
async function sheet(u) {
  const v = await u.read("sheet-vitals");
  if (!v) throw new Error("No sheet on screen");
  const attrs = Object.fromEntries((await u.all("attribute")).map((a) => [a.key, a.level]));
  const skills = Object.fromEntries((await u.all("skill")).map((s) => [s.key, { level: s.level, attr: s.attr }]));
  const N = (x) => (x === undefined || x === "" ? null : Number(x));
  return { name: v.name, nature: v.nature, years: v.years, health: N(v.health), hmax: N(v.hmax), resolve: N(v.resolve), rmax: N(v.rmax), pp: N(v.pp),
    shifts: N(v.shifts), limit: N(v.limit), permloss: N(v.permloss) || 0, specialties: (v.specialties || "").split(",").filter(Boolean), attrs, skills };
}
// What the roll dialog shows.
const readRoll = (u) => u.eval(() => {
  const m = [...document.querySelectorAll(".modal")].pop();
  const o = m && m.querySelector("[data-bot=roll-outcome]");
  if (!o) return null;
  return { succ: +o.dataset.botSucc, pushed: o.dataset.botPushed === "1", net: +(o.dataset.botNet || 0), attr: o.dataset.botAttr, attrLevel: o.dataset.botAttrLevel,
    skillLevel: o.dataset.botSkillLevel, dice: [...m.querySelectorAll("[data-bot=die]")].map((d) => ({ size: +d.dataset.botSize, face: +d.dataset.botFace })),
    canPush: !!m.querySelector("[data-bot=roll-push]") };
});
async function waitRoll(u) { for (let i = 0; i < 40; i++) { const r = await readRoll(u); if (r) return r; await u.wait(50); } throw new Error("No roll result appeared"); }
async function done(u) { await click(u, ".modal [data-bot=roll-done]"); await u.wait(100); }
// A quick roll: tap the skill on the sheet (it rolls at once).
async function quickRoll(u, key, faces) {
  if (faces) await u.dice(faces);
  await u.tap("skill", { where: { key } });
  return waitRoll(u);
}
// A roll with options: the ⋯ beside the skill, then advantages / disadvantages / Maneuverability, then Roll.
async function optionsRoll(u, key, { adv = 0, dis = 0, maneuver = null } = {}) {
  await click(u, `.skill-row:has([data-bot=skill][data-bot-key="${key}"]) .skill__opts`);
  if (maneuver) await u.eval((lv) => { const b = [...document.querySelectorAll(".modal .chips button")].find((x) => x.textContent.trim().startsWith(lv + " ")); b && b.click(); }, maneuver);
  await u.wait(100);
  for (let i = 0; i < adv; i++) await click(u, '.modal [aria-label="increase Advantages"]');
  for (let i = 0; i < dis; i++) await click(u, '.modal [aria-label="increase Disadvantages"]');
  await clickText(u, "Roll");
  return waitRoll(u);
}
// Skills by what their attribute die is.
const pickSkill = (s, test) => Object.entries(s.skills).find(([k, x]) => k !== "driving" && test(DIE[s.attrs[x.attr]], DIE[x.level], x));
const sizes = (s, key) => [DIE[s.attrs[s.skills[key].attr]], DIE[s.skills[key].level]];

// ---- the checks ----
const SKILLS = ["hand_to_hand", "stamina", "force", "stealth", "mobility", "firearms", "observation", "medical_aid", "tech", "connections", "manipulation", "insight"];
let cycle = 0;
async function anyRoll(u) {
  const key = SKILLS[cycle++ % SKILLS.length];
  const r = await quickRoll(u, key);
  await done(u);
  return r;
}
// The chance of 0, 1 or 2 successes on one die of a size (6+ one, 10+ two).
const dieDist = (s) => [5 / s, (Math.min(s, 9) - 5) / s, Math.max(0, s - 9) / s];
function atLeast(sizesList, k) {
  let dist = [1];
  for (const s of sizesList) {
    const d = dieDist(s), next = new Array(dist.length + 2).fill(0);
    dist.forEach((p, i) => d.forEach((q, j) => { next[i + j] += p * q; }));
    dist = next;
  }
  return dist.slice(k).reduce((a, b) => a + b, 0);
}
const facesOf = (size) => (r) => r.dice.filter((d) => d.size === size).map((d) => d.face);

const dice = [
  { id: "skill-rolls", rule: "dice.faces", prepare: toSheet, roll: anyRoll, value: (r) => [], expect: { p: () => 0.5, hit: () => true } },
  { id: "d6-faces", rule: "dice.faces", from: "skill-rolls", value: facesOf(6), expect: { faces: 6 } },
  { id: "d8-faces", rule: "dice.faces", from: "skill-rolls", value: facesOf(8), expect: { faces: 8 } },
  { id: "d10-faces", rule: "dice.faces", from: "skill-rolls", value: facesOf(10), expect: { faces: 10 } },
  { id: "d12-faces", rule: "dice.steps", prepare: toSheet, rolls: 300, roll: async (u) => { const r = await optionsRoll(u, "driving", { maneuver: "A" }); await done(u); return r; }, value: facesOf(12), expect: { faces: 12 } },
  { id: "success-odds", rule: "dice.success", from: "skill-rolls", expect: { p: (r) => atLeast(r.dice.map((d) => d.size), 1), hit: (r) => r.succ >= 1 } },
  { id: "two-success-odds", rule: "dice.success", from: "skill-rolls", expect: { p: (r) => atLeast(r.dice.map((d) => d.size), 2), hit: (r) => r.succ >= 2 } },
];
// The first check only gathers rolls for the others; its own test is trivially true (p 0.5, every
// roll a "hit" would fail), so give it an honest one instead: the Base Dice are attribute + skill.
dice[0].expect = { p: () => 0.9999, hit: (r) => r.dice.length === 2 && r.dice[0].size === DIE[r.attrLevel] && r.dice[1].size === DIE[r.skillLevel] };
dice[0].rule = "dice.base";

const nerr = (cond, msg) => (cond ? [] : [msg]);
const cases = [
  { id: "one-six-is-a-success", rule: "dice.success", kind: "example", cite: "Rulebook — Core Ch03 (Rolling dice), p. 32",
    async run(u) { await toSheet(u); const s = await sheet(u); const [k] = pickSkill(s, () => true); const z = sizes(s, k); return quickRoll(u, k, [[z[0], 6], [z[1], 2]]); },
    expect: (r) => [...nerr(r.dice[0].face === 6 && r.dice[1].face === 2, `the dice were not set (${r.dice.map((d) => d.face)})`), ...nerr(r.succ === 1, `a 6 and a 2 make 1 success, the app says ${r.succ}`)] },
  { id: "five-is-not-a-success", rule: "dice.success", kind: "edge", cite: "Rulebook — Core Ch03 (Rolling dice), p. 32",
    async run(u) { await toSheet(u); const s = await sheet(u); const [k] = pickSkill(s, () => true); const z = sizes(s, k); return quickRoll(u, k, [[z[0], 5], [z[1], 5]]); },
    expect: (r) => [...nerr(r.succ === 0, `5 and 5 make no success, the app says ${r.succ}`), ...nerr(r.canPush, "a failed roll with dice that can re-roll should offer a push")] },
  { id: "ten-is-two-nine-is-one", rule: "dice.success", kind: "edge", cite: "Rulebook — Core Ch03 (Rolling dice), p. 32",
    async run(u) { await toSheet(u); const s = await sheet(u); const p = pickSkill(s, (a) => a >= 10); if (!p) throw new Error("the dealt detective has no attribute at d10 or more"); const z = sizes(s, p[0]); return quickRoll(u, p[0], [[z[0], 10], [z[1], Math.min(z[1], 9)]]); },
    expect: (r) => { const want = 2 + succOf(r.dice[1].face); return nerr(r.succ === want, `a 10 and a ${r.dice[1].face} make ${want} successes, the app says ${r.succ}`); } },
  { id: "best-faces", rule: "dice.success", kind: "edge", cite: "Rulebook — Core Ch03 (Rolling dice), p. 32",
    async run(u) { await toSheet(u); const s = await sheet(u); const [k] = pickSkill(s, () => true); const z = sizes(s, k); return quickRoll(u, k, [[z[0], z[0]], [z[1], z[1]]]); },
    expect: (r) => { const want = succOf(r.dice[0].face) + succOf(r.dice[1].face); return nerr(r.succ === want, `d${r.dice[0].size}:${r.dice[0].face} and d${r.dice[1].size}:${r.dice[1].face} make ${want}, the app says ${r.succ}`); } },
  { id: "worst-faces-cost-nothing", rule: "push.cost", kind: "edge", cite: "Rulebook — Core Ch04 (Damage and stress), p. 71",
    async run(u) { await toSheet(u); const s = await sheet(u); const [k] = pickSkill(s, () => true); const z = sizes(s, k); const r = await quickRoll(u, k, [[z[0], 1], [z[1], 1]]); await done(u); return { r, before: s, after: await sheet(u) }; },
    expect: ({ r, before, after }) => [...nerr(r.succ === 0, `two 1s make no success, the app says ${r.succ}`), ...nerr(after.health === before.health && after.resolve === before.resolve, `an unpushed roll of 1s cost Health ${before.health}→${after.health}, Resolve ${before.resolve}→${after.resolve}`)] },
  { id: "no-push-on-a-success", rule: "push.failed-only", kind: "edge", cite: "Rulebook — Core Ch01 (Pushing), p. 16",
    async run(u) { await toSheet(u); const s = await sheet(u); const [k] = pickSkill(s, () => true); const z = sizes(s, k); return quickRoll(u, k, [[z[0], 6], [z[1], 1]]); },
    expect: (r) => nerr(!r.canPush, "a roll with a success offered a push") },
  ...[["force", "STR"], ["observation", "INT"]].map(([key, attr]) => ({
    id: `push-cost-${attr}`, rule: "push.cost", kind: "example", cite: "Rulebook — Core Ch03 (Pushing), p. 33 and Ch04, p. 71",
    async run(u) {
      await toSheet(u); const before = await sheet(u); const z = sizes(before, key);
      const r1 = await quickRoll(u, key, [[z[0], 1], [z[1], 3]]);
      await u.dice([[z[1], 1]]);
      await click(u, ".modal [data-bot=roll-push]");
      const r2 = await waitRoll(u); await done(u);
      return { r1, r2, before, after: await sheet(u), attr };
    },
    expect: ({ r1, r2, before, after, attr }) => plain(ref.push({ before, after, beforeFaces: r1.dice.map((d) => d.face), afterFaces: r2.dice.map((d) => d.face), attr, nature: before.nature, label: `Pushed ${key} (1 kept, the 3 re-rolled to a 1)` })) })),
  ...[["advantage", { adv: 1 }, 1], ["disadvantage", { dis: 1 }, -1], ["cancel-out", { adv: 1, dis: 1 }, 0], ["two-advantages-cap", { adv: 2 }, 1], ["two-disadvantages-cap", { dis: 2 }, -1]].map(([id, o, net]) => ({
    id, rule: "dice.advantage", kind: "edge", cite: "Rulebook — Core Ch03 (Advantage and disadvantage), p. 32",
    async run(u) { await toSheet(u); const s = await sheet(u); const p = pickSkill(s, (a, k) => a !== k) || pickSkill(s, () => true); const r = await optionsRoll(u, p[0], o); return { r, want: ref.pool(s.attrs[s.skills[p[0]].attr], s.skills[p[0]].level, net) }; },
    expect: ({ r, want }) => plain(ref.roll({ dice: r.dice, succ: r.succ, ok: r.succ >= 1, expectSizes: want, label: id })) })),
  ...["A", "B", "C", "D"].map((lv) => ({
    id: `maneuverability-${lv}`, rule: "dice.steps", kind: "edge", cite: "Rulebook — Core Ch02 (Attributes) / Ch04 (Vehicle chases), p. 81",
    async run(u) { await toSheet(u); const s = await sheet(u); return { r: await optionsRoll(u, "driving", { maneuver: lv }), skill: s.skills.driving.level }; },
    expect: ({ r, skill }) => nerr(r.dice.length === 2 && r.dice[0].size === DIE[lv] && r.dice[1].size === DIE[skill], `Maneuverability ${lv} + Driving ${skill} should be d${DIE[lv]} + d${DIE[skill]}, the app rolled ${r.dice.map((d) => "d" + d.size).join(" + ")}`) })),
  { id: "downtime-at-full", rule: "recovery.downtime", kind: "edge", cite: "Rulebook — Core Ch04 (Recovery)",
    async run(u) { await toSheet(u); const before = await sheet(u); await click(u, "[data-bot=downtime-shift]"); await u.closeDialogs(); return { before, after: await sheet(u) }; },
    expect: ({ before, after }) => plain(ref.downtime({ before, after, nature: before.nature, care: false, hmax: after.hmax, rmax: after.rmax, label: "Downtime at full Health" })) },
  { id: "downtime-after-a-push", rule: "recovery.downtime", kind: "example", cite: "Rulebook — Core Ch04 (Recovery)",
    async run(u) {
      await toSheet(u); const s0 = await sheet(u); const z = sizes(s0, "force");
      await quickRoll(u, "force", [[z[0], 1], [z[1], 3]]); await u.dice([[z[1], 1]]); await click(u, ".modal [data-bot=roll-push]"); await waitRoll(u); await done(u);
      const before = await sheet(u); await click(u, "[data-bot=downtime-shift]"); await u.closeDialogs();
      return { before, after: await sheet(u) };
    },
    expect: ({ before, after }) => plain(ref.downtime({ before, after, nature: before.nature, care: false, hmax: after.hmax, rmax: after.rmax, label: "Downtime after losing 2" })) },
  { id: "investigation-cadence", rule: "recovery.cadence", kind: "edge", cite: "Rulebook — Core Ch04 (Recovery)",
    async run(u) {
      await toSheet(u); const steps = [];
      for (let i = 0; i < 5; i++) { const before = await sheet(u); await click(u, "[data-bot=investigation-shift]"); await u.closeDialogs(); steps.push({ before, after: await sheet(u) }); }
      return steps;
    },
    expect: (steps) => steps.flatMap(({ before, after }) => plain(ref.investigation({ before, after, married: before.specialties.includes("married_to_the_job"), label: `Investigation Shift ${before.shifts + 1}` }))) },
];

// A dealt detective, read off their sheet.
async function deal(u) {
  await u.tap("nav", { where: { to: "files" } }); await u.wait(250);
  await u.tap("new-detective"); await u.waitFor("wizard-deal", null, 4000);
  await u.tap("wizard-deal"); await u.wait(150);
  await u.tap("wizard-create"); await u.wait(500); if (!(await u.read("sheet-vitals"))) { await u.tap("nav", { where: { to: "detective" } }); } await u.waitFor("sheet-vitals", null, 4000); await u.wait(150);
  return sheet(u);
}
const random = [
  { id: "dealt-detectives", rule: "creation.years", rules: ["creation.years", "creation.replicant", "derived.health-resolve"], make: deal,
    check: (s) => [...plain(ref.creation({ years: s.years, nature: s.nature, attrs: s.attrs, skills: Object.fromEntries(Object.entries(s.skills).map(([k, x]) => [k, x.level])), specialties: s.specialties, pp: s.pp, label: s.name })),
      ...plain(ref.derived({ attrs: s.attrs, nature: s.nature, specialties: s.specialties, permLoss: s.permloss, hmax: s.hmax, rmax: s.rmax, name: s.name }))] },
  { id: "random-pushes", rule: "push.keep", rules: ["push.keep", "push.cost", "push.failed-only", "dice.success"], count: 40,
    async make(u) {
      await toSheet(u); const before = await sheet(u);
      if (before.health < 2 || before.resolve < 2) { await click(u, "[data-bot=downtime-shift]"); await u.closeDialogs(); }
      const b = await sheet(u);
      const key = SKILLS[cycle++ % SKILLS.length];
      const r1 = await quickRoll(u, key);
      if (!r1.canPush) { await done(u); return { b, r1, key }; }
      await click(u, ".modal [data-bot=roll-push]"); const r2 = await waitRoll(u); await done(u);
      return { b, r1, r2, key, after: await sheet(u) };
    },
    check: ({ b, r1, r2, key, after }) => {
      const out = plain(ref.roll({ dice: r1.dice, succ: r1.succ, ok: r1.succ >= 1, label: key }));
      if (!r2) { if (r1.succ === 0 && r1.dice.some((d) => d.face !== 1)) out.push(`${key} failed with a die that could re-roll and no push was offered`); return out; }
      return [...out, ...plain(ref.push({ before: b, after, beforeFaces: r1.dice.map((d) => d.face), afterFaces: r2.dice.map((d) => d.face), attr: r1.attr, nature: b.nature, label: `${key} pushed` })),
        ...plain(ref.roll({ dice: r2.dice, succ: r2.succ, ok: r2.succ >= 1, label: `${key} pushed` }))];
    } },
];

const data = [
  { file: "data.js", pattern: "SUCCESS_THRESHOLD = (\\d+)" },
  { file: "data.js", pattern: "DOUBLE_THRESHOLD = (\\d+)" },
  { file: "data.js", pattern: "PUSH_BANE_FACE = (\\d+)" },
  { file: "data.js", pattern: "LEVEL_DIE = \\{ A: (\\d+)" },
  { file: "data.js", pattern: "LEVEL_DIE = \\{ A: \\d+, B: (\\d+)" },
  { file: "data.js", pattern: "LEVEL_DIE = \\{ A: \\d+, B: \\d+, C: (\\d+)" },
  { file: "data.js", pattern: "LEVEL_DIE = \\{ A: \\d+, B: \\d+, C: \\d+, D: (\\d+)" },
  { file: "data.js", pattern: "downtimeHealthPerShift: \\{ human: (\\d+)" },
  { file: "data.js", pattern: "downtimeShiftsBeforeStress: (\\d+)" },
  { file: "data.js", pattern: "attrIncreases: (\\d+)" },
  { file: "data.js", pattern: "skillIncreases: (\\d+)" },
  { file: "data.js", pattern: "specialties: (\\d+), startingPromotionDie" },
  { file: "data.js", pattern: "healthMod: \\+(\\d+)" },
  { file: "data.js", pattern: "resolveMod: -(\\d+)" },
];

module.exports = {
  mode: "solo",
  setDice,
  // A fresh install: the cold open deals a detective and lands on their sheet.
  async setup(u) {
    await u.wait(300);
    await u.tap("just-play"); await u.waitFor("wizard-deal", null, 4000);
    await u.tap("wizard-deal"); await u.wait(150);
    await u.tap("wizard-create"); await u.wait(500); if (!(await u.read("sheet-vitals"))) { await u.tap("nav", { where: { to: "detective" } }); } await u.waitFor("sheet-vitals", null, 4000); await u.wait(200);
  },
  dice, cases, random, data,
};
