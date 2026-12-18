/* blade-runner referee — the Blade Runner RPG rules, worked out again from what the screen shows.
   Written from the rulebook (Core Rulebook Ch02–04, Solo Mode; summarised in CLAUDE.md §3), never
   from the app's code: nothing here imports from src/ or data*.js. Each check returns findings:
   [{ type: "rules", message, detail }].

   The rules it holds:
     Step dice: A = D12, B = D10, C = D8, D = D6.                                       [§3.1]
     A die showing 6+ is one success, 10+ is two. One success or more = the roll succeeds.
     Base Dice = attribute die + skill die. Advantage adds a die of the lower type;
     disadvantage removes the lower die; the net is capped at one either way.
     Push (a failed roll only): every die not showing a 1 and not a success is re-rolled;
     each 1 in the final pool costs 1 — Health for STR/AGI skills, Resolve for INT/EMP,
     always Resolve for a Replicant. Vitals never go below 0.
     Health = (STR die + AGI die) / 4 round up; Resolve = (INT die + EMP die) / 4 round up;
     Replicant +2 Health, −2 Resolve; Tough +1 Health, Hardened +1 Resolve (each, up to 3).  [§3.3]
     Countdown Event Check (Solo): roll the timer die (or dice); any success fires the event and
     resets the timer to D6; no success means no event and the timer steps up the ladder.   [§3.15]
     Hypothesis Check (Solo): roll the rating as Base Dice, no push; 2+ successes = critical
     (+5 Promotion), 1 = success (+3), 0 = failure (−3); points never go below 0.          [§3.15] */
const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const DIE = { A: 12, B: 10, C: 8, D: 6 };
const LADDER = ["D6", "D8", "D10", "D12", "D12/D6", "D12/D8", "D12/D10", "D12/D12"];
const succOf = (face) => (face >= 10 ? 2 : face >= 6 ? 1 : 0);
const sum = (faces) => faces.reduce((n, f) => n + succOf(f), 0);
const ceil4 = (a, b) => Math.ceil((a + b) / 4);
const R = (message, detail, rule) => ({ type: "rules", message, detail: detail || "", ...(rule ? { rule } : {}) });
const sorted = (a) => [...a].sort((x, y) => x - y).join(",");

// The dice a roll should use, from the attribute and skill levels and the net modifier.
function pool(attrLv, skillLv, net = 0) {
  const a = DIE[attrLv], s = DIE[skillLv];
  if (!a || !s) return null;
  if (net > 0) return [a, s, Math.min(a, s)];
  if (net < 0) return [Math.max(a, s)];
  return [a, s];
}

// A finished roll: the stated successes and outcome match the dice, every face fits its die,
// and (if we know the levels and nothing modified it) the pool is attribute die + skill die.
function roll({ dice, succ, ok, expectSizes, label }) {
  const out = [];
  for (const d of dice) if (!(d.face >= 1 && d.face <= d.size)) out.push(R(`${label}: a d${d.size} showed ${d.face}`, "", "dice.faces"));
  const want = sum(dice.map((d) => d.face));
  if (succ !== null && succ !== want) out.push(R(`${label}: the dice ${dice.map((d) => `d${d.size}:${d.face}`).join(" ")} make ${want} success${want === 1 ? "" : "es"}, the app says ${succ}`));
  if (ok !== null && ok !== (want >= 1)) out.push(R(`${label}: ${want} success${want === 1 ? "" : "es"} is a ${want >= 1 ? "success" : "failure"}, the app shows a ${ok ? "success" : "failure"}`));
  if (expectSizes && sorted(dice.map((d) => d.size)) !== sorted(expectSizes))
    out.push(R(`${label}: Base Dice should be ${expectSizes.map((s) => "d" + s).join(" + ")}, the app rolled ${dice.map((d) => "d" + d.size).join(" + ")}`, "", expectSizes.length === 2 ? "dice.base" : "dice.advantage"));
  return out;
}

// A push: kept dice (1s and successes) stay; the cost of the final 1s lands on the right track.
function push({ before, after, beforeFaces, afterFaces, attr, nature, label }) {
  const out = [];
  if (beforeFaces && afterFaces && beforeFaces.length === afterFaces.length)
    beforeFaces.forEach((f, i) => {
      if ((f === 1 || succOf(f) > 0) && afterFaces[i] !== f) out.push(R(`${label}: a push must keep a die showing ${f}, but it became ${afterFaces[i]}`, "", "push.keep"));
    });
  if (beforeFaces && sum(beforeFaces) > 0) out.push(R(`${label}: a push was offered on a roll that had already succeeded`, "", "push.failed-only"));
  const banes = (afterFaces || []).filter((f) => f === 1).length;
  const resolveTrack = nature === "replicant" || !["STR", "AGI"].includes(attr);
  const wantH = resolveTrack ? before.health : Math.max(0, before.health - banes);
  const wantR = resolveTrack ? Math.max(0, before.resolve - banes) : before.resolve;
  if (after.health !== wantH || after.resolve !== wantR)
    out.push(R(`${label}: ${banes} one${banes === 1 ? "" : "s"} after the push should cost ${banes} ${resolveTrack ? "Resolve" : "Health"} (Health ${before.health}→${wantH}, Resolve ${before.resolve}→${wantR}); the app shows Health ${after.health}, Resolve ${after.resolve}`));
  return out;
}

// The two derived maxima from what the sheet shows.
function derived({ attrs, nature, specialties = [], permLoss = 0, hmax, rmax, name }) {
  const out = [];
  const count = (k) => specialties.filter((s) => s === k).length;
  const rep = nature === "replicant";
  const wantH = ceil4(DIE[attrs.STR], DIE[attrs.AGI]) + (rep ? 2 : 0) + count("tough");
  const wantR = Math.max(0, ceil4(DIE[attrs.INT], DIE[attrs.EMP]) + (rep ? -2 : 0) + count("hardened") - permLoss);
  if (hmax !== wantH) out.push(R(`${name}: max Health should be ${wantH} (STR ${attrs.STR}, AGI ${attrs.AGI}${rep ? ", Replicant" : ""}), the sheet shows ${hmax}`));
  if (rmax !== wantR) out.push(R(`${name}: max Resolve should be ${wantR} (INT ${attrs.INT}, EMP ${attrs.EMP}${rep ? ", Replicant" : ""}), the sheet shows ${rmax}`));
  return out;
}

function countdown({ die, faces, fired, after }) {
  const out = [];
  const sizes = String(die).split("/").map((x) => parseInt(x.replace(/\D/g, ""), 10));
  if (faces.length !== sizes.length) return [R(`Countdown on ${die}: rolled ${faces.length} dice, the timer holds ${sizes.length}`)];
  faces.forEach((f, i) => { if (!(f >= 1 && f <= sizes[i])) out.push(R(`Countdown: a d${sizes[i]} showed ${f}`)); });
  const hit = faces.some((f) => f >= 6);
  if (hit !== fired) out.push(R(`Countdown on ${die} rolled ${faces.join("/")}: ${hit ? "a success fires the event" : "no success means no event"}, the app ${fired ? "fired one" : "did not"}`));
  const i = LADDER.indexOf(die);
  const wantAfter = hit ? LADDER[0] : LADDER[Math.min(LADDER.length - 1, i + 1)];
  if (i >= 0 && after !== wantAfter) out.push(R(`Countdown on ${die} (${hit ? "fired" : "no event"}): the timer should now be ${wantAfter}, the app shows ${after}`));
  return out;
}

function hypothesis({ die, faces, sizes, want, pp, before }) {
  const out = [];
  const wantSizes = String(die).split("/").map((x) => parseInt(x.replace(/\D/g, ""), 10));
  if (die && sorted(sizes) !== sorted(wantSizes)) out.push(R(`Hypothesis Check on a ${die} hunch rolled ${sizes.map((s) => "d" + s).join("+")}`));
  const s = sum(faces);
  const name = s >= 2 ? "crit" : s >= 1 ? "success" : "failure";
  const change = s >= 2 ? 5 : s >= 1 ? 3 : -3;
  if (!String(want || "").toLowerCase().startsWith(name === "crit" ? "crit" : name)) out.push(R(`Hypothesis Check ${faces.join("/")} (${s} success${s === 1 ? "" : "es"}) is a ${name}, the app says ${want}`));
  const applied = Math.max(0, before + change) - before;
  if (pp !== applied) out.push(R(`Hypothesis Check ${name}: Promotion should move ${applied >= 0 ? "+" : ""}${applied} (from ${before}), the app says ${pp >= 0 ? "+" : ""}${pp}`));
  return out;
}

module.exports = { num, DIE, LADDER, pool, roll, push, derived, countdown, hypothesis, succOf };

// ---- Combat, recovery, advancement, purchases, chases  [§3.7, §3.8, §3.10, §3.11, §3.12] ----
//   Initiative: ten cards #1–10, one each, act from the lowest up; after the last, a new Round.
//   A hit deals the weapon's Damage +1 per success beyond the first (in close combat: beyond the
//   opponent's); armor rolls 2 dice of its rating, each success stops 1; a crit needs 2 successes
//   (2 over the opponent in close combat) with a Crushing/Piercing weapon and costs 1 Crit Die
//   + 1 per further success (+1 Killer); armor that stops everything also stops the crit.
//   Damage never takes Health below 0.
//   Downtime: +1 Health (Replicant +2), +1 more with medical care, +1 Resolve, cadence to 0.
//   Investigation Shift: cadence +1; past 3 (Married to the Job: 4) costs 1 stress.
//   Specialty: 5 Promotion Points. Skill step with Humanity: D→C 5, C→B 10, B→A 15.
//   Purchases: only Premium, Rare and Luxury goods need a Connections roll; the rest are bought.
//   Chase: D12 obstacle; Engaged is caught; past Extreme the prey is away.
const ARMOR_DICE = 2;
function initiative(cards) {
  const out = [];
  if (cards.some((c) => !(c >= 1 && c <= 10))) out.push(R(`Initiative cards must be #1–10, the tracker shows ${cards.join(", ")}`));
  if (new Set(cards).size !== cards.length) out.push(R(`Two combatants hold the same initiative card (${cards.join(", ")})`));
  return out;
}
function hit({ kind, margin, attFaces, defFaces = [], wdamage, critDie, type, armor, final, critOffered, critDice, killer = false, label }) {
  const out = [];
  const att = sum(attFaces), def = sum(defFaces);
  const m = kind === "melee" ? att - def : att;
  if (margin !== null && margin !== m) out.push(R(`${label}: the dice make a margin of ${m}, the app scored ${margin}`));
  if (m < 1) return out;
  const raw = wdamage + (m - 1);
  let want = raw, stopped = 0;
  if (armor) {
    if (armor.faces.length !== ARMOR_DICE || armor.sizes.some((z) => z !== DIE[armor.rating]))
      out.push(R(`${label}: armor ${armor.rating} should roll ${ARMOR_DICE}× d${DIE[armor.rating]}, the app rolled ${armor.sizes.map((z) => "d" + z).join(" + ")}`, "", "combat.armor"));
    stopped = sum(armor.faces);
    want = Math.max(0, raw - stopped);
  }
  if (final !== null && final !== want) out.push(R(`${label}: Damage ${wdamage} + ${m - 1} = ${raw}${armor ? `, armor stops ${stopped}` : ""} → ${want}; the app deals ${final}`));
  const canCrit = !!(m >= 2 && critDie && (type === "piercing" || type === "crushing") && !(armor && want === 0));
  if (critOffered !== canCrit) out.push(R(`${label}: margin ${m}${armor && want === 0 ? " fully absorbed" : ""} — a critical injury ${canCrit ? "is due" : "is not due"}, the app ${critOffered ? "offers one" : "offers none"}`, "", "combat.crit"));
  if (canCrit && critOffered && critDice !== null && critDice !== 1 + (m - 2) + (killer ? 1 : 0))
    out.push(R(`${label}: ${1 + (m - 2) + (killer ? 1 : 0)} Crit Dice are due, the app offers ${critDice}`, "", "combat.crit"));
  return out;
}
function damageApplied({ before, dmg, after, label }) {
  const want = Math.max(0, before - dmg);
  return after === want ? [] : [R(`${label}: ${before} − ${dmg} should leave ${want} Health, the app shows ${after}`)];
}
function downtime({ before, after, nature, care, hmax, rmax, label }) {
  const out = [];
  const wantH = Math.min(hmax, before.health + (nature === "replicant" ? 2 : 1) + (care ? 1 : 0));
  const wantR = Math.min(rmax, before.resolve + 1);
  if (after.health !== wantH || after.resolve !== wantR) out.push(R(`${label}: Downtime${care ? " with care" : ""} should give Health ${wantH}, Resolve ${wantR}; the app shows ${after.health}, ${after.resolve}`));
  if (after.shifts !== 0) out.push(R(`${label}: Downtime should reset the Shift count to 0, it shows ${after.shifts}`));
  return out;
}
function investigation({ before, after, married, label }) {
  const out = [];
  const limit = married ? 4 : 3;
  if (after.limit !== limit) out.push(R(`${label}: the Downtime limit is ${limit}, the sheet says ${after.limit}`));
  const shifts = before.shifts + 1;
  if (after.shifts !== shifts) out.push(R(`${label}: an Investigation Shift should make it ${shifts}, the sheet shows ${after.shifts}`));
  const wantR = shifts > limit ? Math.max(0, before.resolve - 1) : before.resolve;
  const wantH = before.health === 0 ? Math.min(after.hmax, 1) : before.health;   // Broken and alone: +1 after a Shift
  if (after.resolve !== wantR) out.push(R(`${label}: ${shifts}/${limit} Shifts should leave Resolve ${wantR}, the sheet shows ${after.resolve}`));
  if (after.health !== wantH) out.push(R(`${label}: an Investigation Shift should leave Health ${wantH}, the sheet shows ${after.health}`, "", "recovery.broken-alone"));
  return out;
}
const STEP_COST = { D: 5, C: 10, B: 15 };
const NEXT = { D: "C", C: "B", B: "A" };
function skillStep({ from, to, cost, before, after, label }) {
  const out = [];
  if (cost !== STEP_COST[from]) out.push(R(`${label}: ${from}→${NEXT[from]} costs ${STEP_COST[from]} Humanity, the app asks ${cost}`));
  if (to !== NEXT[from]) out.push(R(`${label}: one step from ${from} is ${NEXT[from]}, the sheet shows ${to}`));
  if (after !== before - STEP_COST[from]) out.push(R(`${label}: Humanity ${before} − ${STEP_COST[from]} should be ${before - STEP_COST[from]}, the sheet shows ${after}`));
  return out;
}
function specialty({ before, after, label }) {
  return after === before - 5 ? [] : [R(`${label}: a specialty costs 5 Promotion Points (${before} → ${before - 5}), the sheet shows ${after}`)];
}
const ROLL_TIERS = ["premium", "rare", "luxury"];
function purchaseTier({ avail, rollFlag, label }) {
  const want = ROLL_TIERS.includes(String(avail).toLowerCase());
  return want === rollFlag ? [] : [R(`${label}: ${avail} goods ${want ? "need" : "do not need"} a Connections roll, the app ${rollFlag ? "asks for one" : "does not"}`)];
}
function obstacle({ roll, die }) {
  const out = [];
  if (die !== 12) out.push(R(`Chase obstacles are a D12, the app rolled a D${die}`));
  if (!(roll >= 1 && roll <= die)) out.push(R(`Chase obstacle: a D${die} showed ${roll}`));
  return out;
}

module.exports.initiative = initiative;
module.exports.hit = hit;
module.exports.damageApplied = damageApplied;
module.exports.downtime = downtime;
module.exports.investigation = investigation;
module.exports.skillStep = skillStep;
module.exports.specialty = specialty;
module.exports.purchaseTier = purchaseTier;
module.exports.obstacle = obstacle;

// ---- The tour's rules: creation, criticals, death, opposed rolls, the black market, Replicants ----
//   Creation (Ch02, §3.5): attributes start at C, skills at D. Years on the Force gives the increases:
//   Rookie +4 attribute / +8 skill / 0 specialties / Promotion D3 / Chinyen −1; Seasoned +3/+10/1/D6/0;
//   Veteran +2/+12/2/D8/+1; Old-Timer +1/+14/3/D10/+2. A Replicant is always a Rookie, gets one more
//   attribute increase (Strength or Agility), and starts with 1 fewer Promotion and Chinyen (min 0).
//   One attribute may drop C→D for one more increase.
//   Critical injuries (§3.7): Crushing 12 and Piercing 8, 10, 12 kill outright.
//   A death save is a STAMINA roll: failure kills. Stabilizing (MEDICAL AID) succeeds on 1 success.
//   Opposed rolls (§3.4): the most successes wins; a tie goes to the side being opposed.
//   Selling (§3.11): half the Cost, rounded up.
//   A Replicant revealed (§3.5): max Health +2, max Resolve −2; every push costs stress.
//   Baseline Test (§3.10): INSIGHT; pass = +1 Promotion; fail = +1 Humanity, −1 Promotion (min 0)
//   and the next step of warning → recalibration (−1 max Resolve, stress healed) → retirement.
//   Broken by stress (§3.8): one Empathy die on the critical stress table; a 1 also costs 1 max
//   Resolve for good. First Aid heals 1 Health per success.
const YEARS = { rookie: [4, 8, 0, 3, -1], seasoned: [3, 10, 1, 6, 0], veteran: [2, 12, 2, 8, 1], oldtimer: [1, 14, 3, 10, 2] };
const LV = { D: -1, C: 0, B: 1, A: 2 };
const SLV = { D: 0, C: 1, B: 2, A: 3 };
function creation({ years, nature, attrs, skills, specialties, pp, label }) {
  const out = [], y = YEARS[years];
  if (!y) return [R(`${label}: unknown Years on the Force "${years}"`)];
  if (nature === "replicant" && years !== "rookie") out.push(R(`${label}: a Replicant is always a Rookie, this one is ${years}`));
  const aBudget = y[0] + (nature === "replicant" ? 1 : 0);
  const aUsed = Object.values(attrs).reduce((s, l) => s + LV[l], 0);
  const below = Object.values(attrs).filter((l) => l === "D").length;
  if (aUsed !== aBudget) out.push(R(`${label}: ${years}${nature === "replicant" ? " Replicant" : ""} spends ${aBudget} attribute increase${aBudget === 1 ? "" : "s"}, the sheet shows ${aUsed} (${Object.entries(attrs).map(([k, v]) => k + " " + v).join(", ")})`));
  if (below > 1) out.push(R(`${label}: only one attribute may drop to D, ${below} did`));
  const sUsed = Object.values(skills).reduce((s, l) => s + SLV[l], 0);
  if (sUsed !== y[1]) out.push(R(`${label}: ${years} spends ${y[1]} skill increases, the sheet shows ${sUsed}`));
  if (specialties.length !== y[2]) out.push(R(`${label}: ${years} starts with ${y[2]} specialt${y[2] === 1 ? "y" : "ies"}, the sheet has ${specialties.length}`));
  const ppMax = y[3] + (nature === "replicant" ? -1 : 0);
  if (pp !== null && !(pp >= 0 && pp <= ppMax)) out.push(R(`${label}: starting Promotion is D${y[3]}${nature === "replicant" ? " − 1" : ""}, so 0–${ppMax}; the sheet shows ${pp}`));
  return out;
}
function critEntry({ type, roll, instant, dead, label }) {
  const out = [];
  const want = type === "crushing" ? roll === 12 : type === "piercing" ? [8, 10, 12].includes(roll) : false;
  if (want !== instant) out.push(R(`${label}: ${type} ${roll} ${want ? "kills outright" : "is not an instant kill"}, the app marks it ${instant ? "instant" : "not instant"}`));
  if (instant && !dead) out.push(R(`${label}: an instant-kill injury and the character is still alive`));
  return out;
}
function deathSave({ succ, dead, label }) {
  return (succ >= 1) === !dead ? [] : [R(`${label}: a death save with ${succ} success${succ === 1 ? "" : "es"} ${succ >= 1 ? "is survived" : "kills"}, the app has them ${dead ? "dead" : "alive"}`)];
}
function opposed({ mine, theirs, winner, label }) {
  const want = mine > theirs ? "initiator" : "opposed";
  return want === winner ? [] : [R(`${label}: ${mine}–${theirs} — ${mine > theirs ? "the initiator wins" : mine === theirs ? "a tie goes to the side being opposed" : "the opposed side wins"}, the app gives it to the ${winner}`)];
}
function sell({ cost, got, label }) {
  const want = Math.ceil(cost / 2);
  return got === want ? [] : [R(`${label}: selling pays half the Cost rounded up (${cost} → ${want}), the app paid ${got}`)];
}
function reveal({ before, after, label }) {
  const out = [];
  if (after.nature !== "replicant") out.push(R(`${label}: after the reveal the sheet still says ${after.nature}`));
  if (after.hmax !== before.hmax + 2) out.push(R(`${label}: max Health should go ${before.hmax} → ${before.hmax + 2}, it shows ${after.hmax}`));
  if (after.rmax !== Math.max(0, before.rmax - 2)) out.push(R(`${label}: max Resolve should go ${before.rmax} → ${Math.max(0, before.rmax - 2)}, it shows ${after.rmax}`));
  return out;
}
function baseline({ succ, before, after, label }) {
  const out = [];
  if (succ >= 1) {
    if (after.pp !== before.pp + 1) out.push(R(`${label}: a pass is +1 Promotion (${before.pp} → ${before.pp + 1}), the sheet shows ${after.pp}`));
    if (after.baselinefails !== 0) out.push(R(`${label}: a pass clears the failures, the sheet counts ${after.baselinefails}`));
    return out;
  }
  const fails = before.baselinefails + 1;
  if (after.baselinefails !== fails) out.push(R(`${label}: failure #${fails}, the sheet counts ${after.baselinefails}`));
  if (after.humanity !== before.humanity + 1) out.push(R(`${label}: a failure is +1 Humanity (${before.humanity} → ${before.humanity + 1}), the sheet shows ${after.humanity}`));
  if (after.pp !== Math.max(0, before.pp - 1)) out.push(R(`${label}: a failure is −1 Promotion (min 0), the sheet shows ${after.pp}`));
  if (fails === 2 && after.permloss !== before.permloss + 1) out.push(R(`${label}: the second failure (recalibration) costs 1 max Resolve for good`));
  if (fails === 2 && after.dead !== "1" && after.resolve !== after.rmax) out.push(R(`${label}: recalibration heals all stress (Resolve ${after.resolve}/${after.rmax})`));
  if (fails >= 3 && after.dead !== "1") out.push(R(`${label}: the third failure retires the Replicant, they are still serving`));
  return out;
}
function critStress({ face, size, before, after, label }) {
  const out = [];
  if (!(face >= 1 && face <= size)) out.push(R(`${label}: a d${size} showed ${face}`));
  if ((after.permloss - before.permloss) !== (face === 1 ? 1 : 0)) out.push(R(`${label}: ${face === 1 ? "a 1 costs 1 max Resolve for good" : "only a 1 costs max Resolve"}, the loss went ${before.permloss} → ${after.permloss}`));
  return out;
}
function firstAid({ succ, before, after, hmax, label }) {
  const want = Math.min(hmax, before + succ);
  return after === want ? [] : [R(`${label}: First Aid heals 1 per success (${before} + ${succ} → ${want}), the sheet shows ${after}`)];
}
Object.assign(module.exports, { creation, critEntry, deathSave, opposed, sell, reveal, baseline, critStress, firstAid, YEARS });

// ---- Rules coverage: which rule-table id (rules-table.js) each check reports under. A finding may
// name its own rule (R(…, rule)); the rest go to the first id. Every listed id is counted as run.
const RULES = {
  roll: ["dice.success", "dice.faces", "dice.base", "dice.steps", "dice.advantage"], push: ["push.cost", "push.keep", "push.failed-only", "push.replicant"],
  derived: ["derived.health-resolve"], countdown: ["solo.countdown"], hypothesis: ["solo.hypothesis"], initiative: ["combat.initiative"],
  hit: ["combat.damage", "combat.armor", "combat.crit"], damageApplied: ["vitals.floor"], downtime: ["recovery.downtime"],
  investigation: ["recovery.cadence", "recovery.broken-alone"], skillStep: ["advance.skill-step"], specialty: ["advance.specialty"],
  purchaseTier: ["gear.purchase"], obstacle: ["chase.obstacle"], creation: ["creation.years", "creation.replicant"], critEntry: ["crit.instant"],
  deathSave: ["death.save"], opposed: ["dice.opposed"], sell: ["gear.sell"], reveal: ["replicant.reveal"], baseline: ["advance.baseline"],
  critStress: ["stress.critical"], firstAid: ["recovery.first-aid"],
};
for (const [fn, ids] of Object.entries(RULES)) {
  const f = module.exports[fn];
  module.exports[fn] = (a, ...rest) => {
    const list = f(a, ...rest);
    let use = ids;
    // Only count what this call could judge: no expected sizes → no Base Dice check; a human's push → not the Replicant rule.
    if (fn === "roll") use = ["dice.success", "dice.faces", ...(a && a.expectSizes ? (a.expectSizes.length === 2 ? ["dice.base", "dice.steps"] : ["dice.advantage"]) : [])];
    if (fn === "push") use = ids.filter((id) => id !== "push.replicant" || (a && a.nature === "replicant"));
    if (fn === "creation") use = ids.filter((id) => id !== "creation.replicant" || (a && a.nature === "replicant"));
    if (fn === "investigation") use = ids.filter((id) => id !== "recovery.broken-alone" || (a && a.before && a.before.health === 0));
    list.rules = use.length ? use : ids.slice(0, 1);
    return list;
  };
}
