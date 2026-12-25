// roller.js — the native dice engine (CLAUDE.md Phase 3; rules §3.1/§3.7/§3.12).
// Step dice: attribute die + skill die = Base Dice. 6+ = 1 success, 10+ = 2, 2+
// successes = critical. Advantage adds a third die of the LOWER die's type;
// disadvantage removes the lower die (keep the higher). Adv/disadv cancel 1:1 and
// the net is capped at one (Ch03). Push re-rolls every die not showing a 1; each 1
// in the final pool inflicts damage (STR/AGI) or stress (INT/EMP), and Replicants
// always take stress (Ch03/Ch04). All rolls read successes; crit dice read faces.
import { el, rollDie, successesFor, isBane, titleCase, outcomeSummary, SOLO_KEY } from "./core.js";
import * as D from "../data.js";
import { NPCS } from "../data-npcs.js";
import { CRITICAL_SUCCESS } from "../data-solo.js";
import * as R from "./rules.js";
import { Store, Combat, RollLog } from "./store.js";
import { modal, showToast, announce, feel, termLegend } from "./ui.js";
import { reclampVitals, isBrokenByDamage } from "./derived.js";
import { Settings } from "./settings.js";
import * as H from "../data-house.js";
import { Board } from "./board.js";
import { weaponArt } from "./art.js";
import { navigate } from "./router.js";
import { nextTurn } from "./combat.js";

const dsize = (lvl) => D.LEVEL_DIE[lvl];
const MANEUVER_DEFAULT = "C"; // no vehicle context: default Maneuverability for Driving

// ---- pure roll helpers ----------------------------------------------------
function makeDie(size) { const face = rollDie(size); return { size, face, succ: successesFor(face), bane: isBane(face) }; }
// Build the pool for net advantage(+1)/none(0)/disadvantage(-1). [Ch03 p032]
function poolFor(attrSize, skillSize, net) {
  let sizes;
  if (net < 0) sizes = [Math.max(attrSize, skillSize)];                              // remove lower die
  else if (net > 0) sizes = [attrSize, skillSize, Math.min(attrSize, skillSize)];    // + die of lower type
  else sizes = [attrSize, skillSize];
  return sizes.map(makeDie);
}
// Push: re-roll every die that isn't a locked 1 and isn't already a success. [Ch03 p033]
function pushPool(dice) { return dice.map((d) => (d.bane || d.succ > 0 ? d : makeDie(d.size))); }
const sumSucc = (dice) => dice.reduce((n, d) => n + d.succ, 0);
const sumBane = (dice) => dice.reduce((n, d) => n + (d.bane ? 1 : 0), 0);

// `dice` (optional) is kept compact — [[size, face], …] — so the log can draw
// the roll it records. Older entries without it simply show no dice.
function logRoll({ label, text, charId = null, charName = null, source = "roll", dice = null }) {
  const entry = { label, text, charId, charName, source };
  if (Array.isArray(dice) && dice.length) entry.dice = dice.map((d) => [d.size, d.face]);
  try { RollLog.add(entry); } catch { /* storage best-effort */ }
}

// Auto advantage/disadvantage from the character's current state. [§3.6]
function autoFor(ch, skillKey) {
  let adv = 0, dis = 0;
  if (ch.state.conditions?.aiming && skillKey === "firearms") adv++;       // Aiming → next shot
  // Own conditions that bite on your own roll (Prone in close combat).
  for (const c of D.CONDITIONS)
    if (ch.state.conditions?.[c.key] && c.effect?.selfMeleeDisadvantage && skillKey === "hand_to_hand") dis++;
  for (const inj of ch.state.criticalInjuries || [])
    if ((inj.disadvantage || []).includes(skillKey)) dis++;               // crit-injury penalties
  if (ch.state.criticalStress?.skillDisadvantage) dis++;                  // "Shakes? Me Too" (#6)
  return { adv, dis };
}
// A critical-stress effect can forbid skill rolls entirely (Ch04). Blocks until 1
// Resolve is recovered (which clears the stress effect). Roleplay-only effects don't set it.
const stressBlocksRolls = (ch) => !!ch.state?.criticalStress?.noSkillRolls;
const stressBlocksPush = (ch) => !!ch.state?.criticalStress?.noPush;
const netOf = (adv, dis) => Math.sign(adv - dis); // cancel 1:1, cap at one (Ch03)
// Pushing is a player-character move — NPC rolls are never pushed. [Solo Mode p.010]
const canPush = (rc) => rc?.kind !== "npc";
// "If you FAIL a Base Dice roll, you can push the roll." [Ch01 p016 / Ch03]
// A roll that already succeeded is finished — no push, no bane risk.
// A push re-rolls every die that is neither a locked 1 nor already a success —
// so a pool of nothing but 1s cannot change, and offering the push there only
// charges the banes again. [playtest journal, finding 9]
const rerollable = (dice) => dice.some((d) => !d.bane && d.succ === 0);
const pushable = (dice) => (!D.PUSH_FAILED_ROLLS_ONLY || sumSucc(dice) < 1) && rerollable(dice);

// Aiming grants advantage to the NEXT single shot only, then is spent. [Ch08 Careful Aim]
function consumeAiming(ch, skillKey) {
  if (skillKey === "firearms" && ch?.state?.conditions?.aiming) {
    delete ch.state.conditions.aiming;
    Store.save(ch);
  }
}

// ---- armor  [Ch04 / §3.7] -------------------------------------------------
// The armor a combatant is wearing (one suit only — the best rated one carried
// and, for PCs, equipped). NPC gear names are matched against the armor table.
// The one place the engine's own state maths is exposed to another module:
// guided play (§3.18) builds the same pool the sheet does, with the same
// automatic advantages and disadvantages, and reports what it applied.
export function skillPool(ch, skillKey, { adv = 0, dis = 0 } = {}) {
  const sk = R.skill(skillKey);
  const a = autoFor(ch, skillKey);
  const net = netOf(a.adv + adv, a.dis + dis);
  const attrSize = dsize(ch.attributes[sk.attr] || "C");
  const skillSize = dsize(ch.skills[skillKey] || "D");
  const dice = poolFor(attrSize, skillSize, net);
  consumeAiming(ch, skillKey);
  return { dice, net, notes: autoNotes(ch, skillKey, a),
    sizes: dice.map((d) => d.size), faces: dice.map((d) => d.face),
    successes: sumSucc(dice), banes: sumBane(dice) };
}
// Re-roll a guided pool exactly as a push does: 1s lock, successes keep.
export function pushPoolPublic(dice) { return pushPool(dice); }
export const poolIsPushable = (dice) => pushable(dice);
// Plain-language list of what the character's own state did to the roll.
function autoNotes(ch, skillKey, a) {
  const notes = [];
  if (ch.state?.conditions?.aiming && skillKey === "firearms") notes.push("Aiming: +1");
  for (const c of D.CONDITIONS)
    if (ch.state?.conditions?.[c.key] && c.effect?.selfMeleeDisadvantage && skillKey === "hand_to_hand") notes.push(`${c.name}: −1`);
  for (const inj of ch.state?.criticalInjuries || [])
    if ((inj.disadvantage || []).includes(skillKey)) notes.push(`${inj.injury}: −1`);
  if (ch.state?.criticalStress?.skillDisadvantage) notes.push(`${ch.state.criticalStress.name}: −1`);
  return notes;
}

export function armorFor(rc) {
  const names = rc.kind === "pc"
    ? (rc.pc?.inventory?.items || []).filter((it) => it.equipped).map((it) => it.key || it.name)
    : (rc.gear || []);
  const worn = [];
  for (const n of names) {
    const key = String(n).toLowerCase();
    const a = D.ARMOR.find((x) => x.key === n || x.name.toLowerCase() === key || (key.length > 3 && x.name.toLowerCase().includes(key)));
    if (a && a.rating) worn.push(a);
  }
  if (!worn.length) return null;
  // Only one suit counts — keep the best rating (A is best).
  return worn.sort((x, y) => D.LEVELS.indexOf(x.rating) - D.LEVELS.indexOf(y.rating))[0];
}
// Roll the armor: ARMOR_DICE dice of the rating; each success stops 1 damage.
export function rollArmor(armor, damage) {
  const dice = Array.from({ length: D.ARMOR_DICE }, () => makeDie(dsize(armor.rating)));
  const stopped = sumSucc(dice) * D.ARMOR_DAMAGE_PER_SUCCESS;
  const final = Math.max(0, damage - stopped);
  return { dice, stopped, final, negatesCrit: final === 0 };
}
function armorBlock(res, armor) {
  return el("div", { class: "armor-block", "data-bot": "armor-roll", "data-bot-rating": armor.rating, "data-bot-stopped": res.stopped, "data-bot-final": res.final },
    el("div", { class: "card__eyebrow" }, `Armor — ${armor.name} (${armor.rating})`),
    diceRow(res.dice, "armor"),
    el("div", { class: "muted" }, res.stopped
      ? `Stops ${res.stopped} damage → ${res.final} gets through${res.negatesCrit ? " · critical injury negated" : ""}.`
      : "Stops nothing."));
}

// Target-state modifiers on an attack  [§3.6]. `target` is a combatant record.
function targetMods(target, melee) {
  const conds = target?.conditions || {};
  let adv = 0, dis = 0;
  const notes = [];
  for (const c of D.CONDITIONS) {
    if (!conds[c.key]) continue;
    const e = c.effect || {};
    if (melee && e.attackerMeleeAdvantage) { adv++; notes.push(`${c.name}: +1 to you`); }
    if (!melee && e.attackerRangedDisadvantage) { dis++; notes.push(`${c.name}: −1 to you`); }
  }
  return { adv, dis, notes };
}
// The attacker's own conditions (e.g. Prone in close combat).
function selfMods(source, melee) {
  const conds = source?.conditions || {};
  let dis = 0; const notes = [];
  for (const c of D.CONDITIONS) {
    if (!conds[c.key]) continue;
    if (melee && (c.effect || {}).selfMeleeDisadvantage) { dis++; notes.push(`${c.name}: −1`); }
  }
  return { dis, notes };
}
const cannotDefend = (target) => D.CONDITIONS.some((c) => (target?.conditions || {})[c.key] && (c.effect || {}).cannotDefend);

// Apply push risk to the roller's own character. [Ch04 p071]
function applyPushRisk(ch, attrKey, banes) {
  if (banes <= 0) return null;
  const stress = ch.nature === "replicant" || attrKey === "INT" || attrKey === "EMP";
  if (stress) ch.state.resolve = Math.max(0, ch.state.resolve - banes);
  else ch.state.health = Math.max(0, ch.state.health - banes);
  reclampVitals(ch);
  Store.save(ch);
  return { stress, banes };
}

// ---- shared result rendering ----------------------------------------------
// Each die wears its type: the silhouette (d6 square … d12 near-round) and a
// size tag on the face, so the pool can be read and checked at a glance.
export function dieNode(d) {
  const state = d.bane ? " die--bane" : d.succ === 2 ? " die--crit" : d.succ === 1 ? " die--succ" : "";
  const what = d.bane ? "a 1" : d.succ === 2 ? "two successes" : d.succ === 1 ? "a success" : "no success";
  return el("span", { class: `die die--d${d.size}${state}`, role: "img", "aria-label": `d${d.size} rolled ${d.face}, ${what}`, dataset: { face: String(d.face), bot: "die", botSize: String(d.size), botFace: String(d.face) } },
    el("span", { class: "die__face", "aria-hidden": "true" }, d.face),
    el("span", { class: "die__size", "aria-hidden": "true" }, `d${d.size}`));
}
// Dice are the one thing in the app that is animated for its own sake: each new
// die tumbles through faces of its own size, then lands one after another and
// flares (success) or flashes (a 1). A die kept from before a push was already
// rolled, so it does not tumble again. The true face is in the aria-label from
// the start; the scramble uses its own generator so it never draws from
// Math.random (seeded playtests and forced-face tests stay deterministic).
const rolledOnce = new WeakSet();
const reduceMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let scrambleSeed = 0x2545f491;
const scramble = (size) => { scrambleSeed = (scrambleSeed * 1103515245 + 12345) >>> 0; return 1 + (scrambleSeed % size); };
function diceRow(dice, side = null) {
  const row = el("div", { class: "dice" });
  // Play-bot reading: whose dice these are, and what they show.
  if (side) Object.assign(row.dataset, { bot: "dice-row", botSide: side, botSizes: dice.map((d) => d.size).join(","), botFaces: dice.map((d) => d.face).join(",") });
  const fresh = [];
  dice.forEach((d, i) => {
    const n = dieNode(d);
    n.style.setProperty("--i", i);
    row.append(n);
    if (!rolledOnce.has(d)) { fresh.push([n, d]); rolledOnce.add(d); }
  });
  if (fresh.length) {
    row.classList.add("dice--fresh");
    // The buzz follows how the pool landed; the clatter (if on) plays at once.
    const succ = dice.reduce((n, d) => n + (d.succ || 0), 0);
    feel("roll");
    setTimeout(() => feel(succ >= 2 ? "crit" : succ ? "succ" : "fail"), reduceMotion() ? 0 : 380 + fresh.length * 90);
  }
  if (fresh.length && !reduceMotion()) tumble(fresh);
  return row;
}
function tumble(fresh) {
  const t0 = performance.now();
  fresh.forEach(([n]) => n.classList.add("die--rolling"));
  const step = () => {
    const t = performance.now() - t0;
    let rolling = 0;
    fresh.forEach(([n, d], i) => {
      if (!n.classList.contains("die--rolling")) return;
      const face = n.querySelector(".die__face");
      if (t < 360 + i * 90) { rolling++; const f = scramble(d.size); face.textContent = f; n.dataset.face = String(f); return; }
      face.textContent = d.face;
      n.dataset.face = String(d.face);
      n.classList.remove("die--rolling");
      n.classList.add("die--landed");
    });
    if (rolling) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function outcomeLine(succ, banes, pushed = false) {
  const ok = succ >= 1, crit = succ >= 2;
  announce(`${ok ? (crit ? "Critical success" : "Success") : "Failure"}, ${succ} success${succ === 1 ? "" : "es"}.`);
  // data-count feeds the big numeral (CSS ::before) so the spoken/visible text is unchanged.
  return el("div", { class: "roll-outcome" + (crit ? " roll-outcome--crit" : ok ? " roll-outcome--succ" : " roll-outcome--fail"), dataset: { count: String(succ), bot: "roll-outcome", botSucc: String(succ), botBanes: String(banes), botPushed: pushed ? "1" : "0" } },
    el("span", { class: "roll-outcome__main " + (ok ? "is-succ" : "is-fail") + (crit ? " is-crit" : "") }, ok ? (crit ? "Critical success" : "Success") : "Failure"),
    el("span", { class: "muted" }, `${succ} success${succ === 1 ? "" : "es"}${pushed && banes ? ` · ${banes} bane${banes === 1 ? "" : "s"}` : ""}`));
}

// A dead Blade Runner takes no more actions — the sheet's DECEASED banner is the
// only thing left to act on (§3.7).
const isDead = (ch) => !!ch?.state?.dead;
function blockIfDead(ch) {
  if (!isDead(ch)) return false;
  showToast(`${ch.name} is dead — create a new Blade Runner from the wizard.`, { kind: "warn" });
  return true;
}

// ---- skill roll -----------------------------------------------------------
// quick: roll at once with only the automatic modifiers (tap-to-roll, round 3);
// the full options dialog is still one long-press or the row's options button away.
export function openSkillRoll(ch, skillKey, onDone, { maneuver = null, quick = false } = {}) {
  if (blockIfDead(ch)) return;
  if (isBrokenByDamage(ch)) { showToast("Broken (Damage) — no actions or skill rolls.", { kind: "warn" }); return; }
  if (stressBlocksRolls(ch)) { showToast(`Critical stress (${ch.state.criticalStress.name}) — no skill rolls until you recover Resolve.`, { kind: "warn" }); return; }
  const sk = R.skill(skillKey);
  const isManeuver = sk.attr === "MANEUVER";
  const st = { maneuver: maneuver || MANEUVER_DEFAULT, adv: 0, dis: 0, keyMemory: false, phase: "config", dice: null, pushed: false, note: null };
  const attrKey = isManeuver ? "MANEUVER" : sk.attr;
  const auto = () => autoFor(ch, skillKey);
  const attrLevel = () => (isManeuver ? st.maneuver : ch.attributes[sk.attr]);

  modal({
    title: `Roll — ${sk.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const rollNow = (a) => {
        const km = st.keyMemory ? 1 : 0;
        const n = netOf(a.adv + st.adv + km, a.dis + st.dis);
        st.dice = poolFor(dsize(attrLevel()), dsize(ch.skills[skillKey]), n);
        st.net = n;
        consumeAiming(ch, skillKey); // spend the aim on this shot
        logRoll({ label: sk.name, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: ch.id, charName: ch.name, source: "sheet", dice: st.dice });
        st.phase = "result"; paint();
      };
      const config = (b) => {
        const a = auto();
        // The badge must include every source the roll itself uses — key memory included.
        const advTotal = a.adv + st.adv + (st.keyMemory ? 1 : 0), disTotal = a.dis + st.dis;
        const net = netOf(advTotal, disTotal);
        b.append(el("p", { class: "muted" }, `Base Dice: ${R.attrDisplay(attrKey)} d${dsize(attrLevel())} + ${sk.name} d${dsize(ch.skills[skillKey])}.`));
        if (isManeuver) b.append(maneuverPicker(st, paint));
        b.append(advControls(st, a, paint));
        if (a.adv || a.dis) b.append(el("div", { class: "muted roll-auto" }, autoNote(ch, skillKey, a)));
        b.append(el("label", { class: "picker__row" },
          checkbox(st.keyMemory, () => { st.keyMemory = !st.keyMemory; paint(); }),
          el("span", {}, el("strong", {}, "Use key memory"), " — ", el("span", { class: "muted" }, "advantage (once per session; +1 stress if you still fail after pushing)"))));
        b.append(netBadge(net));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => rollNow(a) }, "⚄ Roll")));
      };
      const result = (b) => {
        const succ = sumSucc(st.dice), banes = sumBane(st.dice);
        b.append(rollSummary(sk.name, st.dice, st.net || 0));
        b.append(diceRow(st.dice));
        b.append(diceWords());
        const oc = outcomeLine(succ, banes, st.pushed);
        Object.assign(oc.dataset, { botSkill: skillKey, botAttr: attrKey, botNet: String(st.net || 0), botAttrLevel: String(attrLevel()), botSkillLevel: String(ch.skills[skillKey]) });
        b.append(oc);
        b.append(nextSteps(ch, sk, succ, (node) => b.insertBefore(node, b.lastChild)));
        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        if (!st.pushed && pushable(st.dice) && !stressBlocksPush(ch)) actions.append(el("button", { class: "btn btn--roll", "data-bot": "roll-push", onClick: () => {
          st.dice = pushPool(st.dice); st.pushed = true;
          const nb = sumBane(st.dice), ns = sumSucc(st.dice);
          const risk = applyPushRisk(ch, attrKey, nb);
          let msg = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
          if (st.keyMemory && ns < 1) { ch.state.resolve = Math.max(0, ch.state.resolve - 1); reclampVitals(ch); Store.save(ch); msg += " Key memory failed: +1 stress."; }
          logRoll({ label: `${sk.name} (push)`, text: outcomeSummary(ns, nb, true), charId: ch.id, charName: ch.name, source: "sheet" });
          st.note = msg; paint();
        } }, `↻ Push the roll — ${pushCost(ch, attrKey)}`));
        actions.append(el("button", { class: "btn btn--primary", "data-bot": "roll-done", onClick: () => close() }, "Done"));
        b.append(actions);
      };
      if (quick && !isManeuver) rollNow(auto()); else paint();
    },
    onClose: () => onDone && onDone(),
  });
}

// ---- opposed skill roll  [§3.1/§3.4] --------------------------------------
// Stealth↔Observation, Manipulation↔Insight, Interrogation↔Stamina, the
// Voight-Kampff test, and anything else the table calls for. Both sides roll
// Base Dice; most successes wins; a tie goes to the side being opposed. Only the
// initiator may push.
export function openOpposedSkillRoll(ch, onDone) {
  if (blockIfDead(ch)) return;
  if (isBrokenByDamage(ch)) { showToast("Broken (Damage) — no actions or skill rolls.", { kind: "warn" }); return; }
  if (stressBlocksRolls(ch)) { showToast(`Critical stress (${ch.state.criticalStress.name}) — no skill rolls until you recover Resolve.`, { kind: "warn" }); return; }
  const st = { mine: "manipulation", theirSkillKey: "insight", theirAttr: "C", theirSkill: "C",
    adv: 0, dis: 0, theirAdv: 0, theirDis: 0, phase: "config", mineDice: null, theirDice: null, pushed: false, note: null };

  modal({
    title: "Opposed roll",
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const config = (b) => {
        const sk = R.skill(st.mine);
        const a = autoFor(ch, st.mine);
        b.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Your skill"),
          el("div", { class: "chips" }, ...D.SKILLS.filter((s) => s.attr !== "MANEUVER").map((s) =>
            el("button", { class: "chip chip--sm" + (st.mine === s.key ? " chip--on" : ""), onClick: () => { st.mine = s.key; paint(); } }, s.name)))));
        b.append(el("p", { class: "muted" }, `${R.attrDisplay(sk.attr)} d${dsize(ch.attributes[sk.attr])} + ${sk.name} d${dsize(ch.skills[st.mine])}`));
        b.append(advControls(st, a, paint));
        if (a.adv || a.dis) b.append(el("div", { class: "muted roll-auto" }, autoNote(ch, st.mine, a)));
        b.append(el("hr"));
        b.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Opposing skill"),
          el("div", { class: "chips" }, ...D.SKILLS.filter((s) => s.attr !== "MANEUVER").map((s) =>
            el("button", { class: "chip chip--sm" + (st.theirSkillKey === s.key ? " chip--on" : ""), onClick: () => { st.theirSkillKey = s.key; paint(); } }, s.name)))));
        b.append(levelPicker("Their attribute", st.theirAttr, (lv) => { st.theirAttr = lv; paint(); }));
        b.append(levelPicker("Their skill", st.theirSkill, (lv) => { st.theirSkill = lv; paint(); }));
        b.append(stepRow("Their advantages", st.theirAdv, () => { if (st.theirAdv > 0) st.theirAdv--; paint(); }, () => { st.theirAdv++; paint(); }));
        b.append(stepRow("Their disadvantages", st.theirDis, () => { if (st.theirDis > 0) st.theirDis--; paint(); }, () => { st.theirDis++; paint(); }));
        b.append(netBadge(netOf(a.adv + st.adv, a.dis + st.dis)));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            st.mineDice = poolFor(dsize(ch.attributes[sk.attr]), dsize(ch.skills[st.mine]), netOf(a.adv + st.adv, a.dis + st.dis));
            st.theirDice = poolFor(dsize(st.theirAttr), dsize(st.theirSkill), netOf(st.theirAdv, st.theirDis));
            consumeAiming(ch, st.mine);
            logRoll({ label: `Opposed — ${sk.name} vs ${R.skillName(st.theirSkillKey)}`,
              text: `${sumSucc(st.mineDice)}–${sumSucc(st.theirDice)}`, charId: ch.id, charName: ch.name, source: "sheet", dice: st.mineDice });
            st.phase = "result"; paint();
          } }, "⚄ Roll opposed")));
      };
      const result = (b) => {
        const mine = sumSucc(st.mineDice), theirs = sumSucc(st.theirDice);
        b.append(el("div", { class: "card__eyebrow" }, `You — ${R.skillName(st.mine)} (${mine})`));
        b.append(diceRow(st.mineDice, "attack"));
        b.append(el("div", { class: "card__eyebrow" }, `Them — ${R.skillName(st.theirSkillKey)} (${theirs})`));
        b.append(diceRow(st.theirDice, "defend"));
        b.append(diceWords());
        b.append(el("div", { class: "roll-outcome", "data-bot": "opposed-result", "data-bot-mine": mine, "data-bot-theirs": theirs, "data-bot-winner": mine > theirs ? "initiator" : "opposed", "data-bot-pushed": st.pushed ? 1 : 0 },
          el("span", { class: "roll-outcome__main " + (mine > theirs ? "is-succ" : "is-fail") },
            mine > theirs ? "You win the opposition" : "They hold"),
          el("span", { class: "muted" }, mine === theirs ? "Tied — a tie goes to the side being opposed." : `${mine} vs ${theirs}`)));
        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        // Only the initiator may push an opposed roll. [§3.1]
        if (!st.pushed && mine <= theirs && !stressBlocksPush(ch)) actions.append(el("button", { class: "btn btn--roll", onClick: () => {
          st.mineDice = pushPool(st.mineDice); st.pushed = true;
          const risk = applyPushRisk(ch, R.skill(st.mine).attr, sumBane(st.mineDice));
          st.note = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
          logRoll({ label: `Opposed — ${R.skillName(st.mine)} (push)`, text: `${sumSucc(st.mineDice)}–${theirs}`, charId: ch.id, charName: ch.name, source: "sheet", dice: st.mineDice });
          paint();
        } }, `↻ Push (initiator only) — ${pushCost(ch, R.skill(st.mine).attr)}`));
        actions.append(el("button", { class: "btn btn--primary", "data-bot": "roll-done", onClick: () => close() }, "Done"));
        b.append(actions);
      };
      paint();
    },
    onClose: () => onDone && onDone(),
  });
}
function levelPicker(label, value, onPick) {
  return el("div", { class: "field" }, el("label", { class: "field__label" }, label),
    el("div", { class: "chips" }, ...D.LEVELS.map((lv) =>
      el("button", { class: "chip" + (value === lv ? " chip--on" : ""), onClick: () => onPick(lv) }, `${lv} · d${dsize(lv)}`))));
}

// What to do with the roll you just made. One success means the action succeeds;
// extras buy a better outcome (the book mechanises them only for attacks, first
// aid and sprinting — otherwise they are yours to spend in the fiction). A
// critical outside combat can be cashed in on the Solo Mode table, so that roll
// is offered right here rather than sending you to another screen.
function nextSteps(ch, sk, succ, addResult) {
  ch = ch || null;
  if (succ < 1) return el("div", { class: "roll-next muted" },
    "Failed — push it (each 1 left in the pool costs you), or take the failure and let it cost you something in the fiction.");
  const box = el("div", { class: "roll-next" });
  const extra = succ - 1;
  box.append(el("p", { class: "muted" }, extra
    ? `You succeed, with ${extra} extra success${extra === 1 ? "" : "es"} to spend — faster, quieter, more detail, one more question answered. (Attacks: +1 damage each. First aid: heals per success.)`
    : "You succeed. One success is enough — no extras to spend."));
  if (succ >= 2 && Settings.solo()) {
    box.append(el("button", { class: "btn btn--sm btn--roll", onClick: () => {
      const roll = rollDie(CRITICAL_SUCCESS.length);
      const res = CRITICAL_SUCCESS[roll - 1];
      logRoll({ label: `Crit Success — ${sk.name}`, text: `D${CRITICAL_SUCCESS.length}=${roll} · ${res.name}`, charId: ch?.id || null, charName: ch?.name || null, source: "sheet" });
      addResult(el("div", { class: "roll-next__crit" },
        el("strong", {}, res.name), el("p", {}, res.text),
        el("div", { class: "roll-eyebrow" }, "Bonus"), el("p", { class: "muted" }, res.bonus)));
    } }, "🎲 Crit Success (D8)"));
  }
  // House aid: a successful investigative roll earns a Discovery Check for the
  // solo Case Board (data-house.js). Banked here, spent over on Solo ▸ Board.
  if (Settings.solo() && H.DISCOVERY_SKILLS.includes(sk.key)) {
    const earn = el("button", { class: "btn btn--sm btn--ghost", onClick: () => {
      const n = Board.earn(1);
      earn.disabled = true;
      // Naming the tab was not enough — offer the jump.  [solo-flow audit]
      addResult(el("div", { class: "roll-next__earned" },
        el("span", { class: "muted" }, `Discovery Check banked (${n} waiting). House aid.`),
        el("button", { class: "btn btn--sm btn--ghost", onClick: () => {
          try { const st = JSON.parse(localStorage.getItem(SOLO_KEY) || "{}"); st.panel = "board"; localStorage.setItem(SOLO_KEY, JSON.stringify(st)); } catch {}
          navigate("solo");
        } }, "Spend it on the Board →")));
    } }, "🔍 Earn a Discovery Check");
    box.append(earn);
  }
  return box;
}

// ---- procedural roll (death save, stabilize, first aid, baseline) ---------
// Preset advantage/disadvantage, controllable push, resolves via onResult with
// { successes, banes, pushed }. Does NOT block on Broken (death saves are allowed
// while Broken — the caller sets allowPush=false in that case). [Ch04 p071/075]
export function proceduralRoll(ch, { skillKey, title, adv = 0, dis = 0, allowPush = true, note = null, onResult }) {
  const sk = R.skill(skillKey);
  const attrLv = ch.attributes[sk.attr] || "C";
  const net = netOf(adv, dis);
  const st = { dice: null, pushed: false, msg: null };
  modal({
    title: title || `Roll — ${sk.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); view(body, close); };
      const view = (b) => {
        if (!st.dice) {
          b.append(el("p", { class: "muted" }, `${sk.name}: ${R.attrDisplay(sk.attr)} d${dsize(attrLv)} + d${dsize(ch.skills[skillKey])}.`));
          if (note) b.append(el("div", { class: "roll-auto muted" }, note));
          b.append(netBadge(net));
          b.append(el("div", { class: "modal__actions" },
            el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
            el("button", { class: "btn btn--primary", onClick: () => { st.dice = poolFor(dsize(attrLv), dsize(ch.skills[skillKey]), net); logRoll({ label: title || sk.name, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: ch.id, charName: ch.name, source: "sheet", dice: st.dice }); paint(); } }, "⚄ Roll")));
          return;
        }
        b.append(diceRow(st.dice));
        b.append(diceWords());
        b.append(outcomeLine(sumSucc(st.dice), sumBane(st.dice)));
        if (st.msg) b.append(el("div", { class: "roll-risk" }, st.msg));
        const actions = el("div", { class: "modal__actions" });
        if (allowPush && !st.pushed && pushable(st.dice)) actions.append(el("button", { class: "btn btn--roll", onClick: () => {
          st.dice = pushPool(st.dice); st.pushed = true;
          const risk = applyPushRisk(ch, sk.attr, sumBane(st.dice));
          st.msg = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
          logRoll({ label: `${title || sk.name} (push)`, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice), true), charId: ch.id, charName: ch.name, source: "sheet", dice: st.dice });
          paint();
        } }, `↻ Push — ${pushCost(ch, sk.attr)}`));
        actions.append(el("button", { class: "btn btn--primary", onClick: () => { close(); onResult && onResult({ successes: sumSucc(st.dice), banes: sumBane(st.dice), pushed: st.pushed }); } }, "Apply result"));
        b.append(actions);
      };
      paint();
    },
  });
}

// A roll made by someone who is not a character on this device — an NPC at a Solo
// Mode skill level (both Base Dice at the level's die). NPC rolls are never pushed
// (Solo Mode p.010). Used where a rule needs someone else's hands: First Aid on a
// Broken character, who cannot roll for themselves (§3.6, §3.8).
export function npcProceduralRoll({ title, size, adv = 0, note = null, label = "NPC", onResult }) {
  const st = { dice: null };
  modal({
    title,
    render(body, close) {
      const paint = () => { body.replaceChildren(); view(body); };
      const view = (b) => {
        if (!st.dice) {
          b.append(el("p", { class: "muted" }, `${label}: d${size} + d${size}${adv ? " · advantage" : ""}. NPC rolls are never pushed.`));
          if (note) b.append(el("div", { class: "roll-auto muted" }, note));
          b.append(netBadge(netOf(adv, 0)));
          b.append(el("div", { class: "modal__actions" },
            el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
            el("button", { class: "btn btn--primary", onClick: () => { st.dice = poolFor(size, size, netOf(adv, 0)); logRoll({ label: title, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), source: "sheet", dice: st.dice }); paint(); } }, "⚄ Roll")));
          return;
        }
        b.append(diceRow(st.dice));
        b.append(diceWords());
        b.append(outcomeLine(sumSucc(st.dice), sumBane(st.dice)));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--primary", onClick: () => { close(); onResult && onResult({ successes: sumSucc(st.dice) }); } }, "Apply result")));
      };
      paint();
    },
  });
}

// ---- attack roll ----------------------------------------------------------
// NPC gear lines are written as choices ("Ender Assault Rifle or PK-D M1887 20
// Gauge"); matching the whole string let a fuzzy rule hit the back half and arm
// them with a weapon from neither option. [playtest journal, finding 5]
function matchWeapon(item, allWeapons) {
  if (!item) return null;
  const raw = (item.name || "").trim();
  if (!item.key && / or /i.test(raw)) {
    for (const half of raw.split(/ or /i)) {
      const hit = matchWeapon({ name: half.trim() }, allWeapons);
      if (hit) return hit;
    }
    return null;
  }
  const lower = raw.toLowerCase();
  let w = allWeapons.find((x) => (item.key && x.key === item.key) || x.name?.toLowerCase() === lower);
  if (!w && (lower.includes("pk-d") || lower.includes("blaster"))) {
    w = allWeapons.find((x) => x.key === "pkd_44");
  }
  if (!w && (lower.includes(".357") || lower.includes("subcompact") || lower.includes("revolver") || lower.includes("magnum"))) {
    w = allWeapons.find((x) => x.key === "subcompact_357");
  }
  if (!w && lower) {
    w = allWeapons.find((x) => x.name.toLowerCase().includes(lower) || lower.includes(x.name.toLowerCase()));
  }
  return w || null;
}

// `closeOnly`: a chase that ends at Engaged gives the pursuer a Hand-to-Hand
// attack (data.js CHASE.caught), so only close-combat weapons are offered.
export function openWeaponPicker(ch, onDone, { closeOnly = false } = {}) {
  if (blockIfDead(ch)) return;
  if (isBrokenByDamage(ch)) { showToast("Broken (Damage) — no actions or skill rolls.", { kind: "warn" }); return; }
  if (stressBlocksRolls(ch)) { showToast(`Critical stress (${ch.state.criticalStress.name}) — no skill rolls until you recover Resolve.`, { kind: "warn" }); return; }
  const allWeapons = D.WEAPONS || [...(D.WEAPONS_MELEE || []), ...(D.WEAPONS_RANGED || [])];
  const armedWeapons = [];
  const inventoryWeapons = [];
  for (const item of ch.inventory?.items || []) {
    const w = matchWeapon(item, allWeapons);
    if (w) {
      const wCopy = { ...w, equipped: !!item.equipped };
      if (item.equipped) {
        if (!armedWeapons.some((x) => x.key === w.key)) armedWeapons.push(wCopy);
      } else {
        if (!inventoryWeapons.some((x) => x.key === w.key) && !armedWeapons.some((x) => x.key === w.key)) {
          inventoryWeapons.push(wCopy);
        }
      }
    }
  }
  const unarmed = allWeapons.find((x) => x.key === "unarmed") || { key: "unarmed", name: "Unarmed Strike", type: "crushing", damage: 1, critDie: "STR" };
  if (closeOnly) {
    const melee = new Set((D.WEAPONS_MELEE || []).map((w) => w.key));
    for (const list of [armedWeapons, inventoryWeapons]) list.splice(0, list.length, ...list.filter((w) => melee.has(w.key)));
  }
  if (!armedWeapons.length && !inventoryWeapons.length) {
    armedWeapons.push({ ...unarmed, equipped: true });
  } else if (!armedWeapons.some((x) => x.key === "unarmed") && !inventoryWeapons.some((x) => x.key === "unarmed")) {
    armedWeapons.push({ ...unarmed, equipped: true });
  }

  modal({
    title: "Choose a weapon", sheet: true, search: true,
    render(body, close) {
      const list = el("div", { class: "picker" });
      if (armedWeapons.length) {
        body.append(el("div", { class: "card__eyebrow" }, "Armed & Ready (Equipped)"));
        for (const w of armedWeapons) {
          list.append(el("button", { class: "list__row list__row--armed list__row--weapon", onClick: () => { close(); openAttackRoll(ch, w, onDone); } },
            weaponArt(w),
            el("span", { class: "list__main" }, w.name, el("span", { class: "badge", style: "margin-left: .5rem; font-size: 0.75em; background: var(--cyan); color: var(--bg);" }, "● Armed")),
            el("span", { class: "list__sub muted" }, weaponLine(w))));
        }
      }
      if (inventoryWeapons.length) {
        body.append(el("div", { class: "card__eyebrow", style: "margin-top: 0.75rem;" }, "Stowed Inventory Weapons"));
        for (const w of inventoryWeapons) {
          list.append(el("button", { class: "list__row list__row--weapon", onClick: () => { close(); openAttackRoll(ch, w, onDone); } },
            weaponArt(w),
            el("span", { class: "list__main" }, w.name),
            el("span", { class: "list__sub muted" }, weaponLine(w))));
        }
      }
      if (armedWeapons.length || inventoryWeapons.length) body.append(list);

      const group = (label, wList) => {
        const box = el("details", { class: "rules__group", open: !armedWeapons.length && label === "Ranged" });
        box.append(el("summary", {}, label));
        for (const w of wList) box.append(el("button", { class: "list__row list__row--weapon", onClick: () => { close(); openAttackRoll(ch, w, onDone); } },
          weaponArt(w),
          el("span", { class: "list__main" }, w.name),
          el("span", { class: "list__sub muted" }, weaponLine(w))));
        return box;
      };
      if (closeOnly) { body.append(group("Close combat", D.WEAPONS_MELEE)); return; }
      body.append(group("Ranged", D.WEAPONS_RANGED));
      body.append(group("Close combat", D.WEAPONS_MELEE));
      body.append(group("Thrown / explosives", D.EXPLOSIVES.filter((e) => e.thrown)));
      // Placed charges were listed nowhere — you could own one and never use it.
      body.append(group("Placed charges", D.EXPLOSIVES.filter((e) => !e.thrown)));
    },
    onClose: () => onDone && onDone(),
  });
}

// Explosives rated by Blast Power carry a range ("2–4"), not a damage number:
// you choose the rating when you place or throw one. Resolve it into a concrete
// weapon before rolling. [Ch04/Ch08 — data.js BLAST_POWER]
export function needsBlastPower(w) {
  return !!w?.blastPower && typeof w.damage !== "number";
}
export function resolveBlastPower(weapon, onPicked) {
  if (!needsBlastPower(weapon)) { onPicked(weapon); return; }
  modal({
    title: `${weapon.name} — Blast Power`,
    render(body, close) {
      body.append(el("p", { class: "muted" }, weapon.note || "Pick the rating this charge was built at."));
      const list = el("div", { class: "picker" });
      for (const [rating, v] of Object.entries(D.BLAST_POWER)) {
        list.append(el("button", { class: "picker__row picker__row--btn", onClick: () => {
          close();
          onPicked({ ...weapon, blastRating: rating, damage: v.damage, critDie: v.critDie });
        } },
          el("span", {}, el("strong", {}, `Blast Power ${rating}`), " — ", el("span", { class: "muted" }, `Damage ${v.damage} · Crit D${v.critDie}`))));
      }
      body.append(list, el("div", { class: "modal__actions" },
        el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    },
  });
}

export function openAttackRoll(ch, weapon, onDone) {
  if (blockIfDead(ch)) return;
  if (isBrokenByDamage(ch)) { showToast("Broken (Damage) — no actions or skill rolls.", { kind: "warn" }); return; }
  if (stressBlocksRolls(ch)) { showToast(`Critical stress (${ch.state.criticalStress.name}) — no skill rolls until you recover Resolve.`, { kind: "warn" }); return; }
  if (needsBlastPower(weapon)) { resolveBlastPower(weapon, (w) => openAttackRoll(ch, w, onDone)); return; }
  const melee = D.WEAPONS_MELEE.some((w) => w.key === weapon.key);
  const skillKey = melee ? "hand_to_hand" : "firearms";
  const sk = R.skill(skillKey);
  const st = { adv: 0, dis: 0, phase: "config", dice: null, pushed: false, note: null, crit: null };

  modal({
    title: `Attack — ${weapon.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const config = (b) => {
        const a = autoFor(ch, skillKey);
        const net = netOf(a.adv + st.adv, a.dis + st.dis);
        b.append(el("p", { class: "muted" }, `${melee ? "Close combat" : "Ranged"} · ${sk.name}: ${R.attrDisplay(sk.attr)} d${dsize(ch.attributes[sk.attr])} + d${dsize(ch.skills[skillKey])}. ${weaponLine(weapon)}`));
        if (melee) b.append(el("div", { class: "muted roll-auto" }, "Close combat is opposed in play — resolve the defender in the combat tracker. This rolls your side."));
        b.append(advControls(st, a, paint));
        if (a.adv || a.dis) b.append(el("div", { class: "muted roll-auto" }, autoNote(ch, skillKey, a)));
        b.append(netBadge(net));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            const n = netOf(a.adv + st.adv, a.dis + st.dis);
            st.dice = poolFor(dsize(ch.attributes[sk.attr]), dsize(ch.skills[skillKey]), n);
            consumeAiming(ch, skillKey); // spend the aim on this shot
            logRoll({ label: `Attack — ${weapon.name}`, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: ch.id, charName: ch.name, source: "sheet", dice: st.dice });
            st.phase = "result"; paint();
          } }, "⚄ Attack")));
      };
      const result = (b) => {
        const succ = sumSucc(st.dice), banes = sumBane(st.dice);
        b.append(diceRow(st.dice));
        b.append(diceWords());
        b.append(outcomeLine(succ, banes, st.pushed));
        if (succ >= 1) b.append(damageBlock(ch, weapon, succ));
        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        if (!st.pushed && pushable(st.dice) && !stressBlocksPush(ch)) actions.append(el("button", { class: "btn btn--roll", "data-bot": "roll-push", onClick: () => {
          st.dice = pushPool(st.dice); st.pushed = true;
          const risk = applyPushRisk(ch, sk.attr, sumBane(st.dice));
          st.note = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
          logRoll({ label: `Attack — ${weapon.name} (push)`, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice), true), charId: ch.id, charName: ch.name, source: "sheet", dice: st.dice });
          paint();
        } }, `↻ Push the roll — ${pushCost(ch, sk.attr)}`));
        actions.append(el("button", { class: "btn btn--primary", "data-bot": "roll-done", onClick: () => close() }, "Done"));
        b.append(actions);
      };
      paint();
    },
    onClose: () => onDone && onDone(),
  });
}

// Damage + guided critical-injury roll for a hit. [§3.7]
// `succ` is the effective success count (for opposed rolls, the margin over the
// defender). `showDamageLine=false` lets opposed melee suppress the duplicate
// damage figure it already prints in the outcome line.
function damageBlock(ch, weapon, succ, { showDamageLine = true, onApplyCrit = null, blocked = false } = {}) {
  const box = el("div", { class: "dmg" });
  if (weapon.damage == null || typeof weapon.damage !== "number") {
    box.append(el("div", { class: "dmg__val" }, weapon.note || "Special effect — see weapon.")); return box;
  }
  const dmg = weapon.damage + Math.max(0, succ - 1); // +1 per extra success
  if (showDamageLine) box.append(el("div", { class: "dmg__val" }, `Damage to target: ${dmg}`, el("span", { class: "muted" }, ` (base ${weapon.damage}${succ > 1 ? ` +${succ - 1}` : ""})`)));
  const canCrit = succ >= 2 && weapon.critDie && (weapon.type === "piercing" || weapon.type === "crushing");
  if (!canCrit) return box;
  if (blocked) { // armor stopped all the damage — no critical injury [Ch04]
    box.append(el("div", { class: "muted" }, "Armor absorbed the hit — no critical injury."));
    return box;
  }
  const size = weapon.critDie === "STR" ? dsize(ch.attributes.STR) : weapon.critDie;
  const killer = (ch.specialties || []).some((s) => (s === "killer" || s?.key === "killer"));
  const nDice = 1 + Math.max(0, succ - 2) + (killer ? 1 : 0); // extra successes/Killer = extra crit dice, choose
  const crits = el("div", { class: "crit-picks" });
  const rollCrit = el("button", { class: "btn btn--sm btn--roll", "data-bot": "crit-roll", "data-bot-ndice": nDice, "data-bot-size": size }, `Roll critical injury (${nDice}× d${size}, choose)`);
  rollCrit.addEventListener("click", () => {
    crits.replaceChildren();
    for (let i = 0; i < nDice; i++) {
      const face = rollDie(size);
      const entry = R.critEntry(weapon.type, face);
      const row = el("div", { class: "crit-pick", "data-bot": "crit-pick", "data-bot-face": face, "data-bot-size": size, "data-bot-type": weapon.type, "data-bot-injury": entry?.injury || "",
        "data-bot-instant": entry?.instantKill ? 1 : 0, "data-bot-lethal": entry?.lethal ? 1 : 0, "data-bot-interval": entry?.deathSave || "" },
        el("span", { class: "crit-pick__roll" }, `d${size}=${face}`),
        el("span", {}, el("strong", {}, entry?.injury || "—"),
          entry ? el("span", { class: "muted" }, ` — ${entry.effect}${entry.instantKill ? " (instant kill)" : entry.lethal ? ` (lethal, ${entry.deathSave || "—"} save)` : ""}`) : null));
      if (onApplyCrit && entry) {
        row.append(el("button", { class: "btn btn--sm btn--danger", onClick: () => onApplyCrit(entry, weapon.type, face) }, "Apply"));
      }
      crits.append(row);
    }
  });
  box.append(rollCrit, crits);
  return box;
}

// Write a rolled critical injury onto a combatant (PC character record or the
// NPC's tracker entry).  [§3.7]
export function applyCritToCombatant(target, entry, type, face, commit) {
  const inj = { id: "inj-" + Date.now(), injury: entry.injury, type, roll: face, lethal: !!entry.lethal,
    deathSave: entry.deathSave || null, instantKill: !!entry.instantKill, healing: entry.healing,
    effect: entry.effect, disadvantage: entry.disadvantage || [], flag: entry.flag || null, stabilized: false };
  if (target.kind === "pc" && target.charId) {
    const pc = Store.get(target.charId);
    if (pc) {
      pc.state.criticalInjuries = [...(pc.state.criticalInjuries || []), inj];
      if (entry.instantKill) { pc.state.dead = true; pc.state.health = 0; }
      reclampVitals(pc); Store.save(pc);
    }
  }
  commit((s) => {
    const t = s.combatants.find((x) => x.id === target.id);
    if (!t) return;
    t.criticalInjuries = [...(t.criticalInjuries || []), inj];
    if (entry.instantKill) t.health = 0;
  });
  showToast(`${target.name}: ${entry.injury}${entry.instantKill ? " — killed outright" : ""}`, { kind: "warn", timeout: 4500 });
}

// ---- small UI bits --------------------------------------------------------
function advControls(st, auto, paint) {
  return el("div", { class: "adv-ctrl" },
    stepRow("Advantages", auto.adv + st.adv, () => { if (st.adv > -auto.adv) st.adv--; paint(); }, () => { st.adv++; paint(); }),
    stepRow("Disadvantages", auto.dis + st.dis, () => { if (st.dis > -auto.dis) st.dis--; paint(); }, () => { st.dis++; paint(); }));
}
function stepRow(label, val, dec, inc) {
  return el("div", { class: "adv-row" },
    el("span", {}, label),
    el("span", { class: "stepper__ctrl" },
      el("button", { class: "btn btn--sm", "aria-label": `decrease ${label}`, onClick: dec }, "−"),
      el("span", { class: "adv-row__val" }, val),
      el("button", { class: "btn btn--sm", "aria-label": `increase ${label}`, onClick: inc }, "+")));
}
function maneuverPicker(st, paint) {
  const sel = el("div", { class: "chips" });
  for (const lv of D.LEVELS) sel.append(el("button", { class: "chip" + (st.maneuver === lv ? " chip--on" : ""), onClick: () => { st.maneuver = lv; paint(); } }, `${lv} · d${dsize(lv)}`));
  return el("div", { class: "field" }, el("label", { class: "field__label" }, "Vehicle Maneuverability"), sel);
}
function netBadge(net) {
  const txt = net > 0 ? "Net: Advantage (+1 die)" : net < 0 ? "Net: Disadvantage (remove lower die)" : "Net: even (two Base Dice)";
  return el("div", { class: "net-badge" + (net > 0 ? " net-badge--adv" : net < 0 ? " net-badge--dis" : "") }, txt);
}
function autoNote(ch, skillKey, a) {
  const parts = [];
  if (a.adv && ch.state.conditions?.aiming && skillKey === "firearms") parts.push("Aiming: +1 advantage");
  for (const c of D.CONDITIONS)
    if (ch.state.conditions?.[c.key] && c.effect?.selfMeleeDisadvantage && skillKey === "hand_to_hand") parts.push(`${c.name}: −1`);
  for (const inj of ch.state.criticalInjuries || []) if ((inj.disadvantage || []).includes(skillKey)) parts.push(`${inj.injury}: −1`);
  if (ch.state.criticalStress?.skillDisadvantage) parts.push(`${ch.state.criticalStress.name}: −1`);
  // Each automatic modifier is a tag (a penalty in the danger role, a bonus in
  // the success role), so the reason a die appeared or vanished is scannable.
  return el("span", { class: "roll-auto__tags" }, el("span", { class: "roll-auto__lead" }, "Auto from state —"),
    ...(parts.length ? parts : ["none"]).map((p) => el("span", { class: "tag tag--sm" + (/−/.test(p) ? " tag--dis" : /\+/.test(p) ? " tag--adv" : "") }, p)));
}
// One line at the top of a result: what was rolled, from which dice.
// The game words a roll result uses, each a tap away from its meaning (UX bots, 2026-12-18): the
// dialogs had no room to explain them inline.
function diceWords() {
  return termLegend([["d6–d12", "Die sizes (d6–d12)"], ["Base Dice", "Base Dice"], ["Push", "Push"], ...(Settings.solo() ? [["Discovery Check", "Discovery Check"]] : [])]);
}
function rollSummary(name, dice, net) {
  const mod = net > 0 ? " · +1 advantage" : net < 0 ? " · disadvantage" : "";
  return el("div", { class: "roll-summary" }, `${name} · ${dice.map((d) => `d${d.size}`).join(" + ")}${mod}`);
}
// What a push will cost, said on the button: damage for Strength/Agility,
// stress for Intelligence/Empathy — and always stress for a Replicant.
function pushCost(ch, attrKey) {
  const stress = ch?.nature === "replicant" || attrKey === "INT" || attrKey === "EMP";
  return `each 1 costs ${stress ? "1 stress" : "1 damage"}`;
}
function checkbox(on, onChange) { const i = el("input", { type: "checkbox", checked: on || null }); i.addEventListener("change", onChange); return i; }
function weaponLine(w) {
  const rng = w.minRange ? `${titleCase(w.minRange)}–${titleCase(w.maxRange)}` : w.maxRange ? `≤${titleCase(w.maxRange)}` : "—";
  const crit = w.critDie ? ` · Crit ${w.critDie === "STR" ? "STR" : "d" + w.critDie}` : "";
  return `${w.damage != null ? "Dmg " + w.damage : "Special"}${crit}${w.type ? " · " + titleCase(w.type) : ""} · ${rng}${w.fullAuto ? " · full-auto" : ""}`;
}

// ---- in-combat rolling helpers for PCs & NPCs -----------------------------
function resolveCombatant(c) {
  const allWeapons = D.WEAPONS || [...(D.WEAPONS_MELEE || []), ...(D.WEAPONS_RANGED || [])];
  if (c.kind === "pc") {
    const pc = Store.get(c.charId);
    if (pc) {
      const armedWeapons = [];
      const inventoryWeapons = [];
      for (const item of pc.inventory?.items || []) {
        const w = matchWeapon(item, allWeapons);
        if (w) {
          const wCopy = { ...w, equipped: !!item.equipped };
          if (item.equipped) {
            if (!armedWeapons.some((x) => x.key === w.key)) armedWeapons.push(wCopy);
          } else {
            if (!inventoryWeapons.some((x) => x.key === w.key) && !armedWeapons.some((x) => x.key === w.key)) {
              inventoryWeapons.push(wCopy);
            }
          }
        }
      }
      const unarmed = allWeapons.find((x) => x.key === "unarmed") || { key: "unarmed", name: "Unarmed Strike", type: "crushing", damage: 1, critDie: "STR" };
      if (!armedWeapons.length && !inventoryWeapons.length) {
        armedWeapons.push({ ...unarmed, equipped: true });
      } else if (!armedWeapons.some((x) => x.key === "unarmed") && !inventoryWeapons.some((x) => x.key === "unarmed")) {
        armedWeapons.push({ ...unarmed, equipped: true });
      }
      const weapons = [...armedWeapons, ...inventoryWeapons];
      return { pc, kind: "pc", name: c.name, id: c.id, nature: pc.nature, attributes: pc.attributes, skills: pc.skills, armedWeapons, inventoryWeapons, weapons, gear: (pc.inventory?.items || []).map((it) => it.name) };
    }
  }
  const npc = NPCS.find((n) => n.key === c.npcKey) || { attrs: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {}, gear: [] };
  const attributes = { STR: npc.attrs?.STR || "C", AGI: npc.attrs?.AGI || "C", INT: npc.attrs?.INT || "C", EMP: npc.attrs?.EMP || "C" };
  const skills = {};
  for (const sk of D.SKILLS) skills[sk.key] = npc.skills?.[sk.key] || "D";
  const weapons = [];
  for (const gName of npc.gear || []) {
    const w = matchWeapon({ name: gName }, allWeapons);
    if (w && !weapons.some((existing) => existing.key === w.key)) weapons.push({ ...w, equipped: true });
  }
  const unarmed = allWeapons.find((x) => x.key === "unarmed") || { key: "unarmed", name: "Unarmed Strike", type: "crushing", damage: 1, critDie: "STR" };
  if (!weapons.length) weapons.push({ ...unarmed, equipped: true });
  else if (!weapons.some((x) => x.key === "unarmed")) weapons.push({ ...unarmed, equipped: true });
  return { pc: null, kind: "npc", name: c.name, id: c.id, nature: c.nature || "human", attributes, skills, armedWeapons: weapons, inventoryWeapons: [], weapons, gear: npc.gear || [] };
}

// A combatant's OWN condition chips (Aiming, Prone) were read for the target and
// never for the attacker, so the tracker rolled different dice than the sheet for
// the same state. [playtest journal, finding 7]
function selfCombatMods(c, skillKey) {
  const conds = c?.conditions || {};
  let adv = 0, dis = 0; const notes = [];
  if (conds.aiming && skillKey === "firearms") { adv++; notes.push("Aiming: +1"); }
  for (const cond of D.CONDITIONS) {
    if (!conds[cond.key]) continue;
    if (cond.effect?.selfMeleeDisadvantage && skillKey === "hand_to_hand") { dis++; notes.push(`${cond.name}: −1`); }
  }
  // A critical injury on the card disadvantages the skills it names, exactly as
  // it does on the sheet.
  for (const inj of c?.criticalInjuries || [])
    if ((inj.disadvantage || []).includes(skillKey)) { dis++; notes.push(`${inj.injury}: −1`); }
  return { adv, dis, notes };
}
// Aiming is spent by the shot it helped, on a tracker card as on a sheet.
function consumeCombatAiming(c, skillKey, commit) {
  if (skillKey !== "firearms" || !c?.conditions?.aiming) return;
  // A PC's chips ARE the sheet's conditions — spend the aim there too.
  if (c.kind === "pc" && c.charId) {
    const pc = Store.get(c.charId);
    if (pc?.state?.conditions?.aiming) { delete pc.state.conditions.aiming; Store.save(pc); }
  }
  commit((s) => {
    const t = s.combatants.find((x) => x.id === c.id);
    if (t?.conditions) { t.conditions = { ...t.conditions }; delete t.conditions.aiming; }
  });
}

// Armor worn by a tracker combatant (used by the combat card + attack flows).
export function armorForCombatant(c) {
  try { return armorFor(resolveCombatant(c)); } catch { return null; }
}

// Roll a critical injury onto a combatant — used when damage lands on someone
// who is already Broken (§3.7), and available manually from the tracker.
export function rollCritOnCombatant(c, commit) {
  const st = { type: "piercing", die: 12 };
  modal({
    title: `Critical injury — ${c.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); view(body); };
      const view = (b) => {
        b.append(el("p", { class: "muted" }, "Roll the attacker's Crit Die on the damage-type table (blunt weapons use the attacker's Strength die)."));
        b.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Damage type"),
          el("div", { class: "chips" }, ...["piercing", "crushing"].map((t) =>
            el("button", { class: "chip" + (st.type === t ? " chip--on" : ""), onClick: () => { st.type = t; paint(); } }, titleCase(t))))));
        b.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Crit Die"),
          el("div", { class: "chips" }, ...D.DIE_SIZES.map((d) =>
            el("button", { class: "chip" + (st.die === d ? " chip--on" : ""), onClick: () => { st.die = d; paint(); } }, `d${d}`)))));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            const face = rollDie(st.die);
            const entry = R.critEntry(st.type, face);
            close();
            applyCritToCombatant(c, entry, st.type, face, commit);
            logRoll({ label: `Critical injury → ${c.name}`, text: `d${st.die}=${face} · ${entry.injury}`, charId: c.charId || null, charName: c.name, source: "combat" });
          } }, "⚄ Roll injury")));
      };
      paint();
    },
  });
}

export function rollCombatSkill(c, commit) {
  if (c.dead) { showToast(`${c.name} is dead — no more rolls.`, { kind: "warn" }); return; }
  if (c.health <= 0) { showToast(`${c.name} is Broken — skill rolls blocked.`, { kind: "warn" }); return; }
  const rc = resolveCombatant(c);
  modal({
    title: `Combat Skill — ${c.name}`,
    render(body, close) {
      body.append(el("p", { class: "muted" }, "Choose a skill to roll for this combatant:"));
      const list = el("div", { class: "picker" });
      for (const sk of D.SKILLS) {
        const attrLv = rc.attributes[sk.attr] || "C";
        const skLv = rc.skills[sk.key] || "D";
        list.append(el("button", { class: "list__row", onClick: () => {
          close();
          openCombatSkillExecute(c, rc, sk, attrLv, skLv, commit);
        } },
          el("span", { class: "list__main" }, sk.name),
          el("span", { class: "list__sub muted" }, `${sk.attr} d${dsize(attrLv)} + d${dsize(skLv)}`)));
      }
      body.append(list);
      body.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    }
  });
}

function openCombatSkillExecute(c, rc, sk, attrLv, skLv, commit) {
  const st = { adv: 0, dis: 0, phase: "config", dice: null, pushed: false, note: null };
  modal({
    title: `${sk.name} — ${c.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const config = (b) => {
        b.append(el("p", { class: "muted" }, `${sk.name}: ${R.attrDisplay(sk.attr)} d${dsize(attrLv)} + d${dsize(skLv)}.`));
        b.append(advControls(st, { adv: 0, dis: 0 }, paint));
        const net = netOf(st.adv, st.dis);
        b.append(netBadge(net));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            st.dice = poolFor(dsize(attrLv), dsize(skLv), net);
            logRoll({ label: sk.name, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: rc.pc?.id || null, charName: c.name, source: "combat", dice: st.dice });
            st.phase = "result"; paint();
          } }, "⚄ Roll")));
      };
      const result = (b) => {
        const succ = sumSucc(st.dice), banes = sumBane(st.dice);
        b.append(diceRow(st.dice));
        b.append(diceWords());
        b.append(outcomeLine(succ, banes, st.pushed));
        b.append(nextSteps(rc.pc || null, sk, succ, (node) => b.insertBefore(node, b.lastChild)));
        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        if (!st.pushed && canPush(rc) && pushable(st.dice)) actions.append(el("button", { class: "btn btn--roll", onClick: () => {
          st.dice = pushPool(st.dice); st.pushed = true;
          const nb = sumBane(st.dice);
          if (rc.kind === "pc" && rc.pc) {
            const risk = applyPushRisk(rc.pc, sk.attr, nb);
            st.note = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = rc.pc.state.health; });
          } else if (rc.kind === "npc" && (sk.attr === "STR" || sk.attr === "AGI") && nb > 0) {
            st.note = `Push: ${nb} damage taken to Health.`;
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = Math.max(0, tgt.health - nb); });
          } else {
            st.note = nb > 0 ? `Push: ${nb} stress banes ignored for NPC.` : "Push: no banes.";
          }
          paint();
        } }, `↻ Push the roll — ${pushCost(rc.pc, sk.attr)}`));
        appendCombatDone(actions, close, commit);
        b.append(actions);
      };
      paint();
    }
  });
}

// Death save / stabilize for a combatant in the tracker (§3.7). The sheet has
// these for a PC; a dying NPC owed a save every interval with nowhere to roll it.
// Stabilizing is somebody's MEDICAL AID: the wounded themselves only if they are not
// Broken (at disadvantage), otherwise whoever in the fight can still act (§3.6, §3.7).
// [walkthrough audit: a Broken combatant used to stabilize themselves]
export function rollCombatDeathProcedure(c, inj, mode, commit, treaterId = null) {
  if (mode === "stabilize" && !treaterId) {
    const able = Combat.get().combatants.filter((x) => !x.dead && x.health > 0);
    if (!able.length) { showToast(`Nobody in the fight can treat ${c.name}.`, { kind: "warn" }); return; }
    modal({ title: `Stabilize ${c.name} — who treats them?`, render(body, close) {
      body.append(el("p", { class: "muted" }, c.health > 0 ? "Treating yourself is at disadvantage." : `${c.name} is Broken and cannot treat themselves.`));
      const list = el("div", { class: "picker" });
      for (const t of able) list.append(el("button", { class: "list__row", "data-bot": "treater", "data-bot-name": t.name, onClick: () => { close(); rollCombatDeathProcedure(c, inj, mode, commit, t.id); } },
        el("span", { class: "list__main" }, t.id === c.id ? `${t.name} (themselves)` : t.name), el("span", { class: "list__sub muted" }, t.kind === "pc" ? "PC" : "NPC")));
      body.append(list, el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    } });
    return;
  }
  const treater = (mode === "stabilize" && Combat.get().combatants.find((x) => x.id === treaterId)) || c;
  const rc = resolveCombatant(treater);
  const sk = R.skill(mode === "save" ? "stamina" : "medical_aid");
  const attrLv = rc.attributes[sk.attr] || "C";
  const skLv = rc.skills[sk.key] || "D";
  const st = { adv: 0, dis: mode === "save" ? 0 : (treater.id === c.id ? 1 : 0), phase: "config", dice: null };
  modal({
    title: `${mode === "save" ? "Death save" : "Stabilize"} — ${c.name}${treater.id !== c.id ? ` (${treater.name} treats)` : ""}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const config = (b) => {
        b.append(el("p", { class: "muted" }, mode === "save"
          ? `${inj.injury} is lethal — one ${sk.name} save every ${inj.deathSave}. Success: they linger and save again. Failure: they die.`
          : `${sk.name} takes one ${inj.deathSave}. Success raises the interval a category; a treated Shift-crit ends the saves. Treating yourself while not Broken is at disadvantage.`));
        b.append(el("p", { class: "muted" }, `${R.attrDisplay(sk.attr)} d${dsize(attrLv)} + d${dsize(skLv)}.`));
        b.append(advControls(st, { adv: 0, dis: 0 }, paint));
        b.append(netBadge(netOf(st.adv, st.dis)));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            st.dice = poolFor(dsize(attrLv), dsize(skLv), netOf(st.adv, st.dis));
            logRoll({ label: mode === "save" ? "Death save" : "Stabilize", text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: c.charId || null, charName: c.name, source: "combat", dice: st.dice });
            st.phase = "result"; paint();
          } }, "⚄ Roll")));
      };
      const result = (b) => {
        const succ = sumSucc(st.dice);
        b.append(diceRow(st.dice));
        b.append(diceWords());
        b.append(outcomeLine(succ, sumBane(st.dice), false));
        b.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--primary", onClick: () => {
          close();
          if (mode === "save") {
            if (succ >= 1) showToast(`${c.name} lingers — save again next ${inj.deathSave}.`);
            else {
              // The sheet first: the tracker re-reads a PC from it on every render.
              if (c.kind === "pc" && c.charId) { const pc = Store.get(c.charId); if (pc) { pc.state.dead = true; pc.state.health = 0; Store.save(pc); } }
              commit((s) => {
                const t = s.combatants.find((x) => x.id === c.id);
                if (t) { t.health = 0; t.dead = true; }
              });
              showToast(`${c.name} dies.`, { kind: "error", timeout: 5000 });
            }
          } else if (succ >= 1) {
            let msg = "";
            if (c.kind === "pc" && c.charId) {
              const pc = Store.get(c.charId);
              const pi = pc && (pc.state.criticalInjuries || []).find((x) => x.id === inj.id);
              if (pi) {
                if (pi.deathSave === "round") { pi.deathSave = "shift"; msg = "Stabilized up to a Shift interval."; }
                else { pi.stabilized = true; msg = "Stabilized — no further death saves needed."; }
                Store.save(pc);
              }
            }
            commit((s) => {
              const t = s.combatants.find((x) => x.id === c.id);
              const i = (t?.criticalInjuries || []).find((x) => x.id === inj.id);
              if (!i || (c.kind === "pc" && c.charId && msg)) return;   // a PC's wounds are read from the sheet
              if (i.deathSave === "round") { i.deathSave = "shift"; msg = "Stabilized up to a Shift interval."; }
              else { i.stabilized = true; msg = "Stabilized — no further death saves needed."; }
            });
            showToast(msg || "Stabilized.");
          } else showToast("Stabilize failed — try again after the next death save.", { kind: "warn" });
        } }, "Done")));
      };
      paint();
    }
  });
}

// The fight stage lets you tap the one you are attacking first: that target is
// carried into the attack (the ranged target chip, or straight to the opposed
// roll), and you still choose the weapon.
let pendingTarget = null;

// A tracker result's way on: "Next turn ›" moves the fight on (the usual next step), Done just
// closes. Without it the result's only control closed the dialog. [UX bots, 2026-12-12]
// Next turn never throws a hit away: while damage in this dialog is still to
// apply, the button says so and applies it first. If that damage landed on a
// Broken target it stays open, so the forced critical can be rolled.
// [understanding check, 2026-12-25]
function appendCombatDone(actions, close, commit) {
  actions.append(el("button", { class: "btn btn--ghost", "data-bot": "roll-done", onClick: () => close() }, "Done"));
  if (!Combat.get().active) return;
  const scope = () => actions.closest(".modal") || actions.parentElement || document;
  const pending = () => [...scope().querySelectorAll("[data-bot=apply-damage]")].filter((b) => !b.disabled);
  const next = el("button", { class: "btn btn--primary", "data-bot": "roll-next-turn", onClick: () => {
    const p = pending();
    if (p.length) {
      const before = scope().querySelectorAll(".card--target-dmg .btn--roll").length;
      p.forEach((b) => b.click());
      if (scope().querySelectorAll(".card--target-dmg .btn--roll").length > before) { label(); return; }
    }
    close(); nextTurn(commit);
  } }, "Next turn ›");
  const label = () => {
    const t = pending().length ? "Apply damage & next turn ›" : "Next turn ›";
    if (next.textContent !== t) { next.textContent = t; next.dataset.botLabel = t.replace(" ›", ""); }
  };
  actions.append(next);
  requestAnimationFrame(() => {
    label();
    const root = scope();
    if (root !== document) new MutationObserver(label).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled"] });
  });
}

export function rollCombatAttack(c, commit, { targetId = null } = {}) {
  pendingTarget = targetId;
  if (c.dead) { showToast(`${c.name} is dead — no more attacks.`, { kind: "warn" }); return; }
  if (c.health <= 0) { showToast(`${c.name} is Broken — attack rolls blocked.`, { kind: "warn" }); return; }
  const rc = resolveCombatant(c);
  modal({
    title: `Combat Attack — ${c.name}`, sheet: true, search: true,
    render(body, close) {
      body.append(el("p", { class: "muted" }, "Select weapon to attack with:"));
      const list = el("div", { class: "picker" });
      if (rc.armedWeapons && rc.armedWeapons.length) {
        body.append(el("div", { class: "card__eyebrow" }, "Armed & Ready (Equipped)"));
        for (const w of rc.armedWeapons) list.append(weaponPickRow(w, c, rc, commit, close, true));
      } else if (rc.weapons && rc.weapons.length) {
        body.append(el("div", { class: "card__eyebrow" }, "Ready Weapons"));
        for (const w of rc.weapons) list.append(weaponPickRow(w, c, rc, commit, close, false));
      }
      if (rc.inventoryWeapons && rc.inventoryWeapons.length) {
        body.append(el("div", { class: "card__eyebrow", style: "margin-top: 0.75rem;" }, "Stowed Inventory Weapons"));
        for (const w of rc.inventoryWeapons) list.append(weaponPickRow(w, c, rc, commit, close, false));
      }
      const group = (label, wList) => {
        const box = el("details", { class: "rules__group" });
        box.append(el("summary", {}, label));
        for (const w of wList) box.append(weaponPickRow(w, c, rc, commit, close, false));
        return box;
      };
      body.append(list);
      body.append(group("All Ranged Weapons", D.WEAPONS_RANGED));
      body.append(group("Thrown / explosives", D.EXPLOSIVES.filter((e) => e.thrown)));
      body.append(group("Placed charges", D.EXPLOSIVES.filter((e) => !e.thrown)));
      body.append(group("All Melee Weapons", D.WEAPONS_MELEE));
      body.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    }
  });
}

function weaponPickRow(w, c, rc, commit, close, isArmed = false) {
  const badge = isArmed ? el("span", { class: "badge", style: "margin-left: .5rem; font-size: 0.75em; background: var(--cyan); color: var(--bg);" }, "● Armed") : null;
  return el("button", { class: "list__row list__row--weapon" + (isArmed ? " list__row--armed" : ""), "data-bot": "weapon-pick", "data-bot-key": w.key,
    "data-bot-kind": D.WEAPONS_MELEE.some((x) => x.key === w.key) ? "melee" : "ranged", "data-bot-armed": isArmed ? 1 : 0, "data-bot-damage": typeof w.damage === "number" ? w.damage : null, onClick: () => {
    close();
    const melee = D.WEAPONS_MELEE.some((x) => x.key === w.key);
    if (melee) openOpposedMelee(c, rc, w, commit);
    else openRangedAttack(c, rc, w, commit);
  } },
    weaponArt(w),
    el("span", { class: "list__main" }, w.name, badge),
    el("span", { class: "list__sub muted" }, weaponLine(w)));
}

function openRangedAttack(c, rc, w, commit) {
  if (needsBlastPower(w)) { resolveBlastPower(w, (res) => openRangedAttack(c, rc, res, commit)); return; }
  const skKey = "firearms";
  const sk = R.skill(skKey);
  const attrLv = rc.attributes.AGI || "C";
  const skLv = rc.skills[skKey] || "D";
  const enemies = Combat.get().combatants.filter((x) => x.id !== c.id);
  const st = { adv: 0, dis: 0, aiming: false, fullAuto: false, phase: "config", dice: null, pushed: false, note: null,
    targetId: (pendingTarget && enemies.some((e) => e.id === pendingTarget) ? pendingTarget : enemies[0]?.id) || null, armorRes: null, applied: false };
  pendingTarget = null;
  const targetOf = () => Combat.get().combatants.find((x) => x.id === st.targetId) || null;

  modal({
    title: `Ranged Attack — ${w.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const config = (b) => {
        b.append(el("p", { class: "muted" }, `${c.name} · ${sk.name}: AGI d${dsize(attrLv)} + d${dsize(skLv)}. ${weaponLine(w)}`));
        if (enemies.length) b.append(targetPicker(st, enemies, paint));
        const tm = targetMods(targetOf(), false);
        b.append(el("label", { class: "picker__row" },
          checkbox(st.aiming, () => { st.aiming = !st.aiming; paint(); }),
          el("span", {}, el("strong", {}, "Aiming"), " — ", el("span", { class: "muted" }, "+1 advantage"))));
        if (w.fullAuto) {
          b.append(el("label", { class: "picker__row" },
            checkbox(st.fullAuto, () => { st.fullAuto = !st.fullAuto; paint(); }),
            el("span", {}, el("strong", {}, "Full Auto"), " — ", el("span", { class: "muted" }, "+1 advantage, +1 stress for PCs, spill extra hits to secondary targets"))));
        }
        const sm = selfCombatMods(c, skKey);
        b.append(advControls(st, { adv: 0, dis: 0 }, paint));
        if (tm.notes.length) b.append(el("div", { class: "muted roll-auto" }, "Target state — " + tm.notes.join("; ")));
        if (sm.notes.length) b.append(el("div", { class: "muted roll-auto" }, "Your state — " + sm.notes.join("; ")));
        const autoAdv = (st.aiming ? 1 : 0) + (st.fullAuto ? 1 : 0) + tm.adv + sm.adv;
        const net = netOf(autoAdv + st.adv, st.dis + tm.dis + sm.dis);
        b.append(netBadge(net));
        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            if (st.fullAuto && rc.kind === "pc" && rc.pc) {
              rc.pc.state.resolve = Math.max(0, rc.pc.state.resolve - 1);
              reclampVitals(rc.pc); Store.save(rc.pc);
            }
            st.dice = poolFor(dsize(attrLv), dsize(skLv), net);
            consumeCombatAiming(c, skKey, commit);   // the aim is spent on this shot
            logRoll({ label: `Ranged ${w.name} → ${targetOf()?.name || "no target"}`, text: outcomeSummary(sumSucc(st.dice), sumBane(st.dice)), charId: rc.pc?.id || null, charName: c.name, source: "combat", dice: st.dice });
            st.phase = "result"; paint();
          }, "data-bot": "attack-go" }, "⚄ Attack")));
      };
      const result = (b) => {
        const succ = sumSucc(st.dice), banes = sumBane(st.dice);
        b.append(diceRow(st.dice, "attack"));
        b.append(diceWords());
        const oc = outcomeLine(succ, banes, st.pushed);
        Object.assign(oc.dataset, { botKind: "ranged", botWeapon: w.key, botWdamage: typeof w.damage === "number" ? String(w.damage) : "", botFullauto: st.fullAuto ? "1" : "0",
          botSpilled: String(st.spilled || 0), botTarget: targetOf()?.name || "", botCritdie: w.critDie ? String(w.critDie) : "", botType: w.type || "" });
        b.append(oc);
        if (succ >= 1) {
          const target = targetOf();
          const extras = Math.max(0, succ - 1);
          // An extra success buys EITHER +1 damage here or one damage spilled onto
          // another target — never both. [playtest journal, finding 15]
          if (st.spilled == null) st.spilled = 0;
          const spent = st.fullAuto ? Math.min(st.spilled, extras) : 0;
          const raw = typeof w.damage === "number" ? w.damage + (extras - spent) : 1;
          let final = raw;
          if (target) {
            const armor = armorFor(resolveCombatant(target));
            if (armor) {
              if (!st.armorRes) st.armorRes = rollArmor(armor, raw);
              b.append(armorBlock(st.armorRes, armor));
              final = st.armorRes.final;
            }
          }
          b.append(damageBlock(rc.pc || { attributes: rc.attributes, specialties: [] }, w, succ,
            { showDamageLine: !st.armorRes,   // the armor block already reports what gets through
              blocked: !!st.armorRes?.negatesCrit,
              onApplyCrit: target ? (entry, type, face) => applyCritToCombatant(target, entry, type, face, commit) : null }));
          if (target) b.append(applyDamageRow(target, final, commit, st));
          // Full auto spills extra successes onto secondary targets (§3.12).
          if (st.fullAuto && extras > 0) b.append(spillRow(c, target, extras, commit, st, paint));
        }
        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        if (!st.pushed && canPush(rc) && pushable(st.dice)) actions.append(el("button", { class: "btn btn--roll", onClick: () => {
          st.dice = pushPool(st.dice); st.pushed = true; st.armorRes = null; // new damage → re-roll armor
          const nb = sumBane(st.dice);
          if (rc.kind === "pc" && rc.pc) {
            const risk = applyPushRisk(rc.pc, "AGI", nb);
            st.note = risk ? `Push: ${risk.banes} ${risk.stress ? "stress" : "damage"} taken.` : "Push: no banes.";
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = rc.pc.state.health; });
          } else if (rc.kind === "npc" && nb > 0) {
            st.note = `Push: ${nb} damage taken to Health.`;
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = Math.max(0, tgt.health - nb); });
          } else {
            st.note = "Push: no banes.";
          }
          paint();
        } }, `↻ Push the roll — ${pushCost(rc.pc, "AGI")}`));
        appendCombatDone(actions, close, commit);
        b.append(actions);
      };
      paint();
    }
  });
}


// Full auto: successes beyond the first may be spilled onto other targets in the
// line of fire (§3.12). The book leaves the split to the table, so this is a
// house aid — it applies one damage per success you assign, and is labelled as
// such in the UI.
function spillRow(attacker, primary, extra, commit, atk, paint) {
  const box = el("div", { class: "card card--target-dmg" });
  box.append(el("div", { class: "card__eyebrow" }, `Full auto — ${extra} extra success${extra === 1 ? "" : "es"} to spend`));
  const others = Combat.get().combatants.filter((x) => x.id !== attacker.id && x.id !== primary?.id);
  if (!others.length) { box.append(el("p", { class: "muted" }, "No other targets in the line of fire.")); return box; }
  const st = { left: extra - (atk?.spilled || 0) };
  const list = el("div", { class: "rec-actions" });
  const note = el("div", { class: "muted sheet__note" },
    `Each extra success is EITHER +1 damage to ${primary?.name || "the target"} OR 1 damage here. ${st.left} left to spend.`);
  for (const o of others) {
    const friendly = o.kind === "pc";
    list.append(el("button", { class: "btn btn--sm " + (friendly ? "btn--ghost" : "btn--danger"),
      disabled: atk?.applied || null,
      title: friendly ? "This is a player character — friendly fire." : null,
      onClick: () => {
      if (st.left <= 0) return;
      st.left--;
      if (atk) { atk.spilled = (atk.spilled || 0) + 1; }
      if (o.kind === "pc" && o.charId) {
        const pc = Store.get(o.charId);
        if (pc) { pc.state.health = Math.max(0, pc.state.health - 1); reclampVitals(pc); Store.save(pc); }
      }
      commit((s) => { const t = s.combatants.find((x) => x.id === o.id); if (t) t.health = Math.max(0, t.health - 1); });
      note.textContent = `Each extra success is EITHER +1 damage to ${primary?.name || "the target"} OR 1 damage here. ${st.left} left to spend.`;
      showToast(`Spill: 1 damage to ${o.name}.`);
      if (paint) paint();      // the primary damage figure drops by the same success
    } }, `1 dmg → ${o.name}${friendly ? " (friendly)" : ""}`));
  }
  box.append(list, note);
  if (atk?.applied) box.append(el("p", { class: "muted small" }, "Damage is already applied — the split is locked in."));
  return box;
}

function targetPicker(st, enemies, paint) {
  const chips = el("div", { class: "chips" });
  for (const e of enemies) {
    const conds = Object.keys(e.conditions || {}).filter((k) => e.conditions[k]).length;
    chips.append(el("button", { class: "chip" + (st.targetId === e.id ? " chip--on" : ""), "data-bot": "attack-target", "data-bot-name": e.name, "data-bot-on": st.targetId === e.id ? 1 : 0,
      onClick: () => { st.targetId = e.id; st.armorRes = null; paint(); } },
      `${e.name} ♥${e.health}${e.health <= 0 ? " Broken" : ""}${conds ? " ⚑" : ""}`));
  }
  return el("div", { class: "field" }, el("label", { class: "field__label" }, "Target"), chips);
}

// One-tap damage application, armor already accounted for. Damage taken while
// Broken (0 Health) forces a critical injury  [§3.7].
function applyDamageRow(target, dmg, commit, st) {
  const box = el("div", { class: "card card--target-dmg", "data-bot": "attack-damage", "data-bot-final": dmg, "data-bot-target": target.name, "data-bot-before": target.health });
  box.append(el("div", { class: "card__eyebrow" }, "Apply Damage to Target"));
  if (dmg <= 0) { box.append(el("p", { class: "muted" }, "No damage gets through.")); return box; }
  const btn = el("button", { class: "btn btn--sm btn--danger", disabled: st.applied || null, onClick: () => {
    const wasBroken = (Combat.get().combatants.find((x) => x.id === target.id)?.health ?? 1) <= 0;
    if (target.kind === "pc" && target.charId) {
      const pc = Store.get(target.charId);
      if (pc) { pc.state.health = Math.max(0, pc.state.health - dmg); reclampVitals(pc); Store.save(pc); }
    }
    commit((s) => {
      const t = s.combatants.find((x) => x.id === target.id);
      if (t) t.health = Math.max(0, t.health - dmg);
    });
    st.applied = true;
    btn.disabled = true;
    feel("hit");
    showToast(wasBroken
      ? `Applied ${dmg} damage to ${target.name} — already Broken: roll a critical injury.`
      : `Applied ${dmg} damage to ${target.name}.`, { kind: wasBroken ? "warn" : "info" });
    // The rule was announced in a toast with nothing to press. Offer the roll it
    // demands, right here. [playtest journal, finding 3]
    if (wasBroken) {
      const forced = el("div", { class: "rec-actions" },
        el("button", { class: "btn btn--sm btn--roll", onClick: () => rollCritOnCombatant(target, commit) },
          `☠ Roll the forced critical injury → ${target.name}`));
      box.append(forced);
    }
  }, "data-bot": "apply-damage" }, `Apply ${dmg} dmg → ${target.name} (♥ ${target.health})`);
  box.append(el("div", { class: "rec-actions" }, btn));
  if (target.health <= 0) box.append(el("p", { class: "muted small" },
    `${target.name} is already Broken — damage that lands forces a critical injury.`));
  return box;
}

function openOpposedMelee(c, rc, w, commit) {
  const enemies = Combat.get().combatants.filter((x) => x.id !== c.id);
  if (!enemies.length) {
    showToast("No active opponents in combat to oppose.", { kind: "warn" });
    return;
  }
  const picked = pendingTarget && enemies.find((e) => e.id === pendingTarget);
  pendingTarget = null;
  if (picked) { runOpposedMeleeModal(c, rc, w, picked, resolveCombatant(picked), commit); return; }
  modal({
    title: `Opposed Melee — ${w.name}`,
    render(body, close) {
      body.append(el("p", { class: "muted" }, "Select target opponent for opposed Hand-to-Hand roll:"));
      const list = el("div", { class: "picker" });
      for (const e of enemies) {
        list.append(el("button", { class: "list__row", "data-bot": "melee-target", "data-bot-name": e.name, onClick: () => {
          close();
          const rEnemy = resolveCombatant(e);
          runOpposedMeleeModal(c, rc, w, e, rEnemy, commit);
        } },
          el("span", { class: "list__main" }, e.name),
          el("span", { class: "list__sub muted" }, `♥ ${e.health}/${e.maxHealth}`)));
      }
      body.append(list);
      body.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    }
  });
}

function runOpposedMeleeModal(c, rc, w, e, rEnemy, commit) {
  const st = { attAdv: 0, attDis: 0, defAdv: 0, defDis: 0, phase: "config", attDice: null, defDice: null, pushed: false, note: null, armorRes: null, applied: false };
  const attAttrLv = rc.attributes.STR || "C", attSkLv = rc.skills.hand_to_hand || "D";
  const defAttrLv = rEnemy.attributes.STR || "C", defSkLv = rEnemy.skills.hand_to_hand || "D";

  modal({
    title: `Opposed Combat: ${c.name} vs ${e.name}`,
    render(body, close) {
      const paint = () => { body.replaceChildren(); (st.phase === "config" ? config : result)(body, close); };
      const tm = targetMods(e, true);          // defender's state helps the attacker
      const sm = selfMods(c, true);            // attacker's own state (e.g. Prone)
      const noDefence = cannotDefend(e);       // Grappled / Broken defenders don't roll
      const config = (b) => {
        b.append(el("div", { class: "card__eyebrow" }, `Attacker: ${c.name} (${w.name})`));
        b.append(el("p", { class: "muted" }, `STR d${dsize(attAttrLv)} + Hand-to-Hand d${dsize(attSkLv)}`));
        b.append(stepRow("Attacker Adv", st.attAdv, () => { if (st.attAdv > 0) st.attAdv--; paint(); }, () => { st.attAdv++; paint(); }));
        b.append(stepRow("Attacker Dis", st.attDis, () => { if (st.attDis > 0) st.attDis--; paint(); }, () => { st.attDis++; paint(); }));
        if (tm.notes.length || sm.notes.length)
          b.append(el("div", { class: "muted roll-auto" }, "Auto from state — " + [...tm.notes, ...sm.notes].join("; ")));

        b.append(el("hr"));
        b.append(el("div", { class: "card__eyebrow" }, `Defender: ${e.name}`));
        b.append(el("p", { class: "muted" }, noDefence
          ? "Cannot defend — rolls no dice."
          : `STR d${dsize(defAttrLv)} + Hand-to-Hand d${dsize(defSkLv)}`));
        if (!noDefence) {
          b.append(stepRow("Defender Adv", st.defAdv, () => { if (st.defAdv > 0) st.defAdv--; paint(); }, () => { st.defAdv++; paint(); }));
          b.append(stepRow("Defender Dis", st.defDis, () => { if (st.defDis > 0) st.defDis--; paint(); }, () => { st.defDis++; paint(); }));
        }

        b.append(el("div", { class: "modal__actions" },
          el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel"),
          el("button", { class: "btn btn--primary", onClick: () => {
            st.attDice = poolFor(dsize(attAttrLv), dsize(attSkLv), netOf(st.attAdv + tm.adv, st.attDis + sm.dis));
            st.defDice = noDefence ? [] : poolFor(dsize(defAttrLv), dsize(defSkLv), netOf(st.defAdv, st.defDis));
            logRoll({ label: `Close combat ${w.name} → ${e.name}`, text: `${sumSucc(st.attDice)}–${sumSucc(st.defDice)} (${w.name})`, charId: rc.pc?.id || null, charName: c.name, source: "combat", dice: st.attDice });
            st.phase = "result"; paint();
          }, "data-bot": "attack-go" }, "⚄ Roll Opposed")));
      };
      const result = (b) => {
        const attSucc = sumSucc(st.attDice);
        const defSucc = sumSucc(st.defDice);

        b.append(el("div", { class: "card__eyebrow" }, `Attacker: ${c.name} (${attSucc} succ)`));
        b.append(diceRow(st.attDice, "attack"));
        b.append(el("div", { class: "card__eyebrow" }, `Defender: ${e.name} (${defSucc} succ)`));
        b.append(diceRow(st.defDice, "defend"));
        b.append(diceWords());
        // Play-bot reading: the exchange as the app scored it.
        const meleeRead = (winner, raw, wdmg) => ({ "data-bot": "melee-result", "data-bot-att": attSucc, "data-bot-def": defSucc, "data-bot-winner": winner,
          "data-bot-raw": raw, "data-bot-wdamage": wdmg, "data-bot-weapon": w.key, "data-bot-target": e.name, "data-bot-nodefence": noDefence ? 1 : 0,
          "data-bot-critdie": w.critDie ?? "", "data-bot-type": w.type || "" });

        b.append(el("hr"));
        if (attSucc > defSucc) {
          const raw = (typeof w.damage === "number" ? w.damage : 1) + Math.max(0, attSucc - defSucc - 1);
          let dmg = raw;
          const armor = armorFor(rEnemy);
          if (armor) {
            if (!st.armorRes) st.armorRes = rollArmor(armor, raw);
            b.append(armorBlock(st.armorRes, armor));
            dmg = st.armorRes.final;
          }
          b.append(el("div", { class: "roll-outcome", ...meleeRead("attacker", raw, typeof w.damage === "number" ? w.damage : 1) }, el("span", { class: "roll-outcome__main is-succ" }, `${c.name} Wins!`), el("span", { class: "muted" }, `Hits for ${dmg} damage.`)));
          if (attSucc - defSucc >= 2 && w.critDie && (w.type === "piercing" || w.type === "crushing")) {
            // Crit dice/margin use the successes OVER the defender (§3.12); suppress
            // the duplicate damage line (already shown in the outcome above).
            b.append(damageBlock(rc.pc || { attributes: rc.attributes, specialties: [] }, w, attSucc - defSucc,
              { showDamageLine: false, blocked: !!st.armorRes?.negatesCrit,
                onApplyCrit: (entry, type, face) => applyCritToCombatant(e, entry, type, face, commit) }));
          }
          b.append(applyDamageRow(e, dmg, commit, st));
        } else if (defSucc > attSucc) {
          // The defender counters in CLOSE combat, so pick a melee weapon (or bare
          // hands) — `weapons[0]` handed them a slung rifle's ranged Damage.
          // [playtest journal, finding 6]
          const melee = (rEnemy.weapons || []).filter((x) => D.WEAPONS_MELEE.some((m) => m.key === x.key));
          const defW = melee.find((x) => x.key !== "unarmed") || melee[0]
            || D.WEAPONS_MELEE.find((x) => x.key === "unarmed") || { name: "Unarmed", damage: 1 };
          const raw = (typeof defW.damage === "number" ? defW.damage : 1) + Math.max(0, defSucc - attSucc - 1);
          let dmg = raw;
          const attArmor = armorFor(rc);
          if (attArmor) {
            if (!st.armorRes) st.armorRes = rollArmor(attArmor, raw);
            b.append(armorBlock(st.armorRes, attArmor));
            dmg = st.armorRes.final;
          }
          b.append(el("div", { class: "roll-outcome", ...meleeRead("defender", raw, typeof defW.damage === "number" ? defW.damage : 1) }, el("span", { class: "roll-outcome__main is-fail" }, `${e.name} Counter-Hits!`), el("span", { class: "muted" }, `${defW.name} hits ${c.name} for ${dmg} damage.`)));
          b.append(applyDamageRow(c, dmg, commit, st));
        } else {
          b.append(el("div", { class: "roll-outcome", ...meleeRead("tie", 0, 0) }, el("span", { class: "roll-outcome__main" }, "Standoff Tie"), el("span", { class: "muted" }, "Neither side lands a hit.")));
        }

        if (st.note) b.append(el("div", { class: "roll-risk" }, st.note));
        const actions = el("div", { class: "modal__actions" });
        // Only a failed roll may be pushed — in an opposed roll, that means the
        // attacker did not beat the defender. [Ch01 p016 / §3.12]
        if (!st.pushed && canPush(rc) && attSucc <= defSucc) actions.append(el("button", { class: "btn btn--roll", onClick: () => {
          st.attDice = pushPool(st.attDice); st.pushed = true; st.armorRes = null; // new margin → re-roll armor
          const nb = sumBane(st.attDice);
          if (rc.kind === "pc" && rc.pc) {
            const risk = applyPushRisk(rc.pc, "STR", nb);
            st.note = risk ? `Attacker Push: ${risk.banes} damage taken.` : "Attacker Push: no banes.";
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = rc.pc.state.health; });
          } else if (rc.kind === "npc" && nb > 0) {
            st.note = `Attacker Push: ${nb} damage taken to Health.`;
            commit((s) => { const tgt = s.combatants.find((x) => x.id === c.id); if (tgt) tgt.health = Math.max(0, tgt.health - nb); });
          } else {
            st.note = "Attacker Push: no banes.";
          }
          paint();
        } }, "↻ Attacker Push"));
        appendCombatDone(actions, close, commit);
        b.append(actions);
      };
      paint();
    }
  });
}
