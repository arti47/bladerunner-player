// combat.js — local combat tracker (CLAUDE.md Phase 4; rules §3.12).
// Ten initiative cards #1–10 drawn once at combat start; combatants act low→high;
// the order persists across Rounds. PCs (from Store) and NPC adversaries (bestiary
// in data-npcs.js) share the field. Local-only for Phase 4 — Phase 5 (sync.js)
// mirrors this to Firebase with two-way vitals sync.
import { el, clear, titleCase, uid } from "./core.js";
import * as D from "../data.js";
import { NPCS } from "../data-npcs.js";
import { Store, Combat } from "./store.js";
import { maxHealth, reclampVitals } from "./derived.js";
import { modal, showToast, confirmModal, undoToast, rowMenu, termLegend } from "./ui.js";
import { Sync } from "./sync.js";
import { rollCombatAttack, rollCombatSkill, armorForCombatant as armorFor, rollCritOnCombatant, rollCombatDeathProcedure } from "./roller.js";
import { renderChaseCard } from "./chase.js";
import { Settings } from "./settings.js";
import { navigate } from "./router.js";
import { avatar, emptyScene, portraitPlaceholder } from "./art.js";

const INIT_CARDS = D.INITIATIVE_CARDS; // 10

// Apply remote (shared) combat updates from other party members. Registered once.
let lastMount = null, remoteBound = false;
function bindRemoteCombat() {
  if (remoteBound || !Sync.enabled) return;
  remoteBound = true;
  Sync.onCombat((remote) => {
    if (!remote) return;
    Combat.applyRemote(remote);
    if ((location.hash.slice(1) || "") === "combat" && lastMount) renderCombat(lastMount);
  });
}

// A newcomer opening this screen has no idea what an initiative card is or in
// what order to press things — so the tracker explains itself, in order.
const HOW = [
  ["1. Add everyone in the fight", "— your character, then each adversary. Adversaries come with their own stats."],
  ["2. ⚄ Draw initiative", "once. Everyone gets a number; low numbers act first and that order holds for the whole fight."],
  ["3. On your turn", "press ⚔ Attack on your own card (or 🎲 Skill for anything else). The app rolls it, works out the damage and offers to apply it to the target."],
  ["4. Next turn ›", "moves the marker on. When it wraps around, the round counter goes up."],
  ["5. End combat", "when it is over. Wounds and stress stay on the character sheets — heal them in Rest & Recovery."],
];
function howCard() {
  const d = el("details", { class: "card how how--card" },
    el("summary", {}, "How a fight runs — press these in order"));
  for (const [what, when] of HOW) d.append(el("p", { class: "how__line" }, el("strong", {}, what), " ", el("span", { class: "muted" }, when)));
  return d;
}

export function renderCombat(mount) {
  lastMount = mount;
  bindRemoteCombat();
  const state = Combat.get();
  syncPcs(state);
  clear(mount);
  const commit = (mutate) => { mutate(state); Combat.save(state); renderCombat(mount); };
  if (askAdversary) { askAdversary = false; requestAnimationFrame(() => addNpc(commit)); }
  const wrap = el("section", { class: "screen" }, el("h1", { class: "screen__title" }, "Combat Tracker"));
  // The way back to the solo loop, which sent you here.  [solo-flow audit]
  if (Settings.solo()) wrap.append(el("div", { class: "solo-return" },
    el("button", { class: "btn btn--sm btn--ghost", onClick: () => navigate("solo") }, "← Go to the case")));

  // ---- top controls -------------------------------------------------------
  const controls = el("div", { class: "card" });
  if (state.active) {
    controls.append(el("div", { class: "combat__status" },
      el("span", { class: "combat__round", "data-bot": "combat-status", "data-bot-round": state.round, "data-bot-turn": state.turnIndex ?? 0 }, `Round ${state.round}`),
      el("span", { class: "muted" }, `${state.combatants.length} combatant${state.combatants.length === 1 ? "" : "s"} · act low→high`)));
    // Next turn is the press a fight repeats most: it lives in the sticky bar at the thumb
    // (after the combatants, below), not up here. [UX bots, 2026-12-12]
    controls.append(el("div", { class: "rec-actions" },
      el("button", { class: "btn btn--sm", onClick: () => commit((s) => drawInitiative(s)) }, "Re-draw initiative")));
  } else {
    controls.append(el("p", { class: "muted" }, "Add combatants, then draw initiative to begin. Surprise/ambush → set a combatant to card #1."));
    controls.append(el("button", { class: "btn btn--primary btn--sm", "data-bot": "combat-draw", disabled: !state.combatants.length || null, onClick: () => commit((s) => drawInitiative(s)) }, "⚄ Draw initiative & begin"));
  }
  const add = el("div", { class: "rec-actions" });
  add.append(el("button", { class: "btn btn--sm", "data-bot": "combat-add-pc", onClick: () => addActivePc(commit) }, "＋ Add my character"));
  add.append(el("button", { class: "btn btn--sm", "data-bot": "combat-add-npc", onClick: () => addNpc(commit) }, "＋ Add adversary"));
  controls.append(add);
  controls.append(termLegend([["Health", "Health"], ["Initiative", "Initiative card"], ["Push", "Push"], ["Base Dice", "Base Dice"], ["d6–d12", "Die sizes (d6–d12)"], ["Replicant", "Replicant"]]));
  wrap.append(controls);

  // ---- combatant list -----------------------------------------------------
  if (!state.combatants.length) {
    wrap.append(el("div", { class: "card" }, emptyScene("fight", "empty-scene--center"), el("p", { class: "muted empty empty--combat" },
      "No combatants yet — press Add my character or Add adversary above to start a fight.")));
    wrap.append(renderChaseCard(() => renderCombat(mount)));
    wrap.append(howCard());
    mount.append(wrap); return;
  }
  const ordered = state.active ? [...state.combatants].sort((a, b) => a.card - b.card) : state.combatants;
  const activeId = state.active ? ordered[state.turnIndex % ordered.length]?.id : null;
  const list = el("div", { class: "list" });
  const turnChanged = activeId && activeId !== lastActiveId;
  lastActiveId = activeId;
  // Ending the fight is the one irreversible press here — it sits after the
  // combatants, away from Next turn, where it cannot be hit by mistake.
  const endCombat = state.active ? el("div", { class: "combat__end" },
    el("button", { class: "btn btn--sm btn--danger", "data-bot": "combat-end", onClick: async () => { if (await confirmModal("End combat and clear the tracker?", { title: "End combat", okLabel: "End", danger: true })) { Combat.clear(); renderCombat(mount); } } }, "End combat")) : null;
  // Turn order at a glance: mini cards in order, the current one lit; tap one
  // to open that row and bring it into view (round 3).
  // The fight as a stage (radical redesign): everyone as a portrait token in
  // turn order, with their card and Health. Tapping the one acting opens their
  // row; tapping anyone else ATTACKS them with whoever is acting (you still pick
  // the weapon — the target is already chosen).
  if (state.active && ordered.length > 1) {
    const initials = (name) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
    const actor = ordered.find((x) => x.id === activeId);
    const strip = el("div", { class: "init-strip fight-stage", role: "group", "aria-label": "Turn order" });
    for (const c of ordered) {
      const isActor = c.id === activeId;
      const canHit = actor && !isActor && !actor.dead && actor.health > 0;
      const face = c.kind === "pc" ? portraitPlaceholder(c.name, "fight-token__face") : avatar(c.name, "fight-token__face");
      strip.append(el("button", { class: "init-strip__card fight-token" + (isActor ? " init-strip__card--on" : "") + (c.health <= 0 ? " init-strip__card--down" : "") + (c.kind === "pc" ? " fight-token--pc" : ""),
        // The spoken name starts with what the token shows ("#3 ST"), so a voice user can say it (WCAG 2.5.3).
        "aria-label": `${c.card ? `#${c.card}` : "No card"} ${initials(c.name)} — ${c.name}${isActor ? ", acting now" : canHit ? `, attack with ${actor.name}` : ""}`,
        "data-bot": "fight-token", "data-bot-name": c.name, "data-bot-card": c.card ?? "", "data-bot-acting": isActor ? 1 : 0, "data-bot-canhit": canHit ? 1 : 0,
        onClick: () => {
          if (canHit) { rollCombatAttack(actor, commit, { targetId: c.id }); return; }
          openRows.add(c.id); renderCombat(mount); requestAnimationFrame(() => document.querySelector(`.combatant[data-cid="${c.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
        } },
        el("span", { class: "init-strip__no" }, c.card ? `#${c.card}` : "—"),
        face,
        el("span", { class: "fight-token__hp", style: `--v:${c.maxHealth ? Math.max(0, c.health) / c.maxHealth : 0}` }),
        el("span", { class: "init-strip__name" }, initials(c.name)),
        canHit ? el("span", { class: "fight-token__aim", "aria-hidden": "true" }, "🎯") : null));
    }
    wrap.append(strip);
    // On an enemy's turn, say who rolls for them: in solo play it is you, and
    // Next turn skips their attack. [understanding check, 2026-12-25]
    // A Broken or dead combatant can't act (data.js CONDITIONS broken_damage). [quick test 2026-12-31, F5]
    if (actor && (actor.dead || actor.health <= 0)) {
      // When everyone on the actor's side is down, the fight is over: say so, and offer End combat here.
      const sideDown = ordered.filter((x) => x.kind === actor.kind).every((x) => x.dead || x.health <= 0);
      wrap.append(el("p", { class: "fight-stage__tip fight-stage__tip--npc", "data-bot": "fight-tip" },
        sideDown
          ? `${actor.name} is ${actor.dead ? "dead" : "down"}, and so is everyone on that side — the fight is over.`
          : `${actor.name} is ${actor.dead ? "dead" : "down"} and can't act — press Next turn.`,
        sideDown ? " Press End combat below." : null));
    } else if (actor && actor.kind === "npc") {
      const prey = ordered.find((x) => x.kind === "pc" && x.id !== actor.id) || ordered.find((x) => x.id !== actor.id);
      wrap.append(el("p", { class: "fight-stage__tip fight-stage__tip--npc", "data-bot": "fight-tip" },
        prey ? `You play ${actor.name} too. To have ${actor.name} attack ${prey.name}, tap ${prey.name} — or press Next turn if ${actor.name} holds back.`
          : `You play ${actor.name} too. Tap someone for ${actor.name} to attack — or press Next turn if ${actor.name} holds back.`));
    } else if (actor) wrap.append(el("p", { class: "muted small fight-stage__tip", "data-bot": "fight-tip" }, `${actor.name} is acting — tap someone to attack them.`));
  }
  for (const c of ordered) {
    // Compact rows: while setting up, everyone is open; in a fight, the one
    // whose turn it is opens itself and the rest stay a single line unless
    // you open them.
    // A dying combatant is never folded away — the save it owes is on the row.
    const dying = (c.criticalInjuries || []).some((i) => i.lethal && !i.instantKill && !i.stabilized) && !c.dead;
    const open = !state.active || c.id === activeId || openRows.has(c.id) || dying;
    list.append(combatantCard(c, c.id === activeId, commit, open, turnChanged && c.id === activeId));
  }
  wrap.append(list);
  const npcActing = state.active && ordered.length > 1 ? ordered.find((x) => x.id === activeId && x.kind === "npc" && !x.dead && x.health > 0) : null;
  // When everyone on one side is down the fight is over: End combat becomes the one amber button.
  const fightOver = state.active && ["pc", "npc"].some((k) => { const side = ordered.filter((x) => x.kind === k); return side.length && side.every((x) => x.dead || x.health <= 0); });
  if (state.active) wrap.append(el("div", { class: "next-bar" + (fightOver ? " next-bar--split" : "") },
    fightOver ? el("button", { class: "btn btn--primary", "data-bot": "combat-over-end", onClick: () => document.querySelector("[data-bot=combat-end]")?.click() }, "End combat — the fight is over") : null,
    el("button", { class: fightOver ? "btn btn--ghost" : "btn btn--primary", "data-bot": "combat-next", onClick: () => nextTurn(commit) },
      // On an enemy's turn the big button says what it does to them. [understanding check]
      npcActing ? `Next turn — ${npcActing.name} holds back ›` : "Next turn ›")));
  if (turnChanged) requestAnimationFrame(() => list.querySelector(".combatant--turn")?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  wrap.append(renderChaseCard(() => renderCombat(mount)));
  wrap.append(howCard());
  if (endCombat) wrap.append(endCombat);
  mount.append(wrap);
}

function combatantCard(c, isTurn, commit, open = true, turnIsNew = false) {
  const broken = c.health <= 0;
  const dying = (c.criticalInjuries || []).some((i) => i.lethal && !i.instantKill && !i.stabilized) && !c.dead;
  // Health that dropped since the last paint flashes once (round 3).
  const was = lastHealth.get(c.id);
  const hit = lastHealth.has(c.id) && c.health < was;
  lastHealth.set(c.id, c.health);
  const card = el("div", { class: "card combatant" + (isTurn ? " combatant--turn" : "") + (turnIsNew ? " combatant--turn-new" : "")
    + (broken || dying || c.dead ? " combatant--broken" : "") + (dying ? " combatant--dying" : "") + (hit ? " combatant--hit" : "") + (open ? "" : " combatant--closed"),
    dataset: { cid: c.id, bot: "combatant", botName: c.name, botKind: c.kind, botCard: String(c.card ?? ""), botHealth: String(c.health), botHmax: String(c.maxHealth),
      botDead: c.dead ? "1" : "0", botDying: dying ? "1" : "0", botTurn: isTurn ? "1" : "0", botNature: c.nature || "", botArmor: armorFor(c)?.rating || "" } });
  // The change itself rises off the row once (round 5): "−2" lost, "+1" healed.
  if (was != null && was !== c.health) card.append(el("span", { class: "float-num float-num--" + (c.health < was ? "loss" : "gain"), "aria-hidden": "true" },
    `${c.health < was ? "\u2212" : "+"}${Math.abs(c.health - was)}`));
  const armor = armorFor(c);
  // A one-line summary: card, name, a Health bar, and what state they are in.
  const bar = el("span", { class: "hbar", role: "img", "aria-label": `Health ${c.health} of ${c.maxHealth}` });
  for (let i = 1; i <= c.maxHealth; i++) bar.append(el("span", { class: "hbar__seg" + (i <= c.health ? " hbar__seg--on" : "") }));
  const toggle = el("button", { class: "iconbtn combatant__toggle", "aria-expanded": open ? "true" : "false",
    "aria-label": `${open ? "Collapse" : "Expand"} ${c.name}`,
    onClick: () => { if (openRows.has(c.id)) openRows.delete(c.id); else openRows.add(c.id); commit(() => {}); } }, open ? "▲" : "▼");
  card.append(el("div", { class: "combatant__top" },
    el("button", { class: "combatant__init" + (c.card ? "" : " combatant__init--none"), title: "Initiative card",
      "aria-label": `initiative card for ${c.name}${c.card ? ` — currently #${c.card}` : " — not set"}`,
      onClick: () => editCard(c, commit) }, c.card ? `#${c.card}` : "—"),
    c.kind === "npc" ? avatar(c.name, "combatant__avatar") : null,
    el("span", { class: "combatant__id" },
      el("span", { class: "combatant__name" }, c.name, el("span", { class: "muted combatant__kind" }, ` · ${c.kind === "pc" ? "PC" : "NPC"}`)),
      el("span", { class: "combatant__line" }, bar, el("span", { class: "combatant__hp" }, `${c.health}/${c.maxHealth}`),
        armor ? el("span", { class: "pip", title: `${armor.name} — roll ${D.ARMOR_DICE}× d${D.LEVEL_DIE[armor.rating]} when hit` }, `🛡 ${armor.rating}`) : null,
        c.dead ? el("span", { class: "badge badge--danger" }, "☠ Dead") : dying ? el("span", { class: "badge badge--danger" }, "Dying") : broken ? el("span", { class: "badge badge--danger" }, "Broken") : null)),
    toggle));
  if (!open) return card;
  card.append(el("div", { class: "combatant__vitals" },
    el("span", { class: "track__num track__num--health" }, `♥ ${c.health}/${c.maxHealth}`),
    // Remove lives behind ⋯ (round 3), away from the Health steppers.
    rowMenu(`More for ${c.name}`, [{ label: "✕ Remove from the fight", aria: `remove ${c.name}`, danger: true, onClick: () => {
      const at = Combat.get().combatants.findIndex((x) => x.id === c.id), kept = JSON.parse(JSON.stringify(c));
      commit((s) => { s.combatants = s.combatants.filter((x) => x.id !== c.id); });
      undoToast(`Removed ${c.name} from the fight.`, () => {
        const s = Combat.get();
        if (!s.active || s.combatants.some((x) => x.id === kept.id)) return;
        s.combatants.splice(Math.min(at, s.combatants.length), 0, kept);
        Combat.save(s);
        if (location.hash.slice(1) === "combat" && lastMount) renderCombat(lastMount);
      });
    } }]),
    el("span", { class: "stepper__ctrl" },
      el("button", { class: "btn btn--sm", "aria-label": `damage ${c.name}`, onClick: () => damageCombatant(c, commit) }, "−"),
      el("button", { class: "btn btn--sm", "aria-label": `heal ${c.name}`, onClick: () => commit((s) => adjust(s, c.id, +1)) }, "+"))));
  // Conditions (§3.6) — these drive the attack engine's advantage/disadvantage.
  const chips = el("div", { class: "chips combatant__conds" });
  for (const cond of D.CONDITIONS) {
    if (cond.key.startsWith("broken")) continue; // derived from Health
    const on = !!(c.conditions || {})[cond.key];
    chips.append(el("button", { class: "chip chip--sm" + (on ? " chip--on" : ""), title: cond.text, "data-bot": "combatant-cond", "data-bot-name": c.name, "data-bot-key": cond.key, "data-bot-on": on ? 1 : 0,
      onClick: () => {
        // A PC's chips are the sheet's own conditions.
        if (c.kind === "pc" && c.charId) {
          const pc = Store.get(c.charId);
          if (pc) { pc.state.conditions = { ...(pc.state.conditions || {}) }; if (on) delete pc.state.conditions[cond.key]; else pc.state.conditions[cond.key] = true; Store.save(pc); }
        }
        commit((s) => {
          const t = s.combatants.find((x) => x.id === c.id);
          if (!t) return;
          t.conditions = { ...(t.conditions || {}) };
          if (on) delete t.conditions[cond.key]; else t.conditions[cond.key] = true;
        });
      } }, cond.name));
  }
  card.append(chips);
  // A lethal critical owes a save every interval (§3.7) — say so, and offer the roll.
  for (const inj of c.criticalInjuries || []) {
    const lethalTxt = inj.instantKill ? " · instant kill" : inj.lethal ? ` · lethal — ${inj.deathSave} save` : "";
    card.append(el("div", { class: "muted sheet__note" },
      `☠ ${inj.injury}${lethalTxt}${inj.stabilized ? " · stabilized" : ""} — ${inj.effect}`));
    if (inj.lethal && !inj.instantKill && !inj.stabilized && !c.dead) {
      card.append(el("div", { class: "rec-actions" },
        el("button", { class: "btn btn--sm btn--roll", "data-bot": "death-save", "data-bot-name": c.name, onClick: () => rollCombatDeathProcedure(c, inj, "save", commit) }, "Death save (STAMINA)"),
        el("button", { class: "btn btn--sm", "data-bot": "stabilize", "data-bot-name": c.name, onClick: () => rollCombatDeathProcedure(c, inj, "stabilize", commit) }, "Stabilize (MEDICAL AID)")));
    }
  }
  card.append(el("div", { class: "rec-actions combatant__actions" },
    el("button", { class: "btn btn--sm btn--roll", "data-bot": "combatant-attack", "data-bot-name": c.name, onClick: () => rollCombatAttack(c, commit) }, "⚔ Attack"),
    el("button", { class: "btn btn--sm", onClick: () => rollCombatSkill(c, commit) }, "🎲 Skill")));
  return card;
}

// A player character in the tracker IS their sheet: Health, conditions, critical
// injuries and death are read from it on every render, so a push bane, a heal, a
// GM's damage or a Prone toggled on the sheet reaches the fight (and the attack
// engine reads the real state). Writes from the tracker go to the sheet first.
function syncPcs(state) {
  let changed = false;
  for (const c of state.combatants) {
    if (c.kind !== "pc" || !c.charId) continue;
    const pc = Store.get(c.charId);
    if (!pc) continue;
    const next = { name: pc.name, nature: pc.nature, health: pc.state.health, maxHealth: maxHealth(pc),
      conditions: { ...(pc.state.conditions || {}) }, criticalInjuries: [...(pc.state.criticalInjuries || [])], dead: !!pc.state.dead };
    if (JSON.stringify(next) !== JSON.stringify({ name: c.name, nature: c.nature, health: c.health, maxHealth: c.maxHealth,
      conditions: c.conditions || {}, criticalInjuries: c.criticalInjuries || [], dead: !!c.dead })) { Object.assign(c, next); changed = true; }
  }
  if (changed) Combat.save(state);
}

// Which rows you opened by hand, and whose turn was last shown — per page load.
const openRows = new Set();
const lastHealth = new Map();
let lastActiveId = null;

function adjust(state, id, delta) {
  const c = state.combatants.find((x) => x.id === id);
  if (c) c.health = Math.max(0, Math.min(c.maxHealth, c.health + delta));
  // keep a PC's own sheet in step with the tracker
  if (c?.kind === "pc" && c.charId) {
    const pc = Store.get(c.charId);
    if (pc) { pc.state.health = c.health; reclampVitals(pc); Store.save(pc); }
  }
}
// Damage taken while already Broken forces an automatic critical injury [§3.7].
function damageCombatant(c, commit) {
  const wasBroken = c.health <= 0;
  commit((s) => adjust(s, c.id, -1));
  if (wasBroken) {
    showToast(`${c.name} is Broken — further damage forces a critical injury.`, { kind: "warn" });
    rollCritOnCombatant(c, commit);
  }
}
function editCard(c, commit) {
  modal({ title: `Initiative — ${c.name}`, render(body, close) {
    body.append(el("p", { class: "muted" }, "Set the initiative card (Surprise/Ambush → #1; Fast Reflexes → pick the better of a fresh draw)."));
    const grid = el("div", { class: "init-grid" });
    for (let i = 1; i <= INIT_CARDS; i++) grid.append(el("button", { class: "chip" + (c.card === i ? " chip--on" : ""), onClick: () => { close(); commit((s) => { const t = s.combatants.find((x) => x.id === c.id); t.card = i; }); } }, `#${i}`));
    body.append(grid);
    body.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
  } });
}

// Does this combatant draw an extra initiative card and choose? (Fast Reflexes
// specialty, Synaptic Implants augmentation — both carry extraInitiativeCards.)
function extraCards(c) {
  if (c.kind !== "pc" || !c.charId) return 0;
  const pc = Store.get(c.charId);
  if (!pc) return 0;
  const owned = (pc.specialties || []).map((s) => (typeof s === "string" ? s : s?.key));
  let n = D.SPECIALTIES.filter((sp) => owned.includes(sp.key) && sp.effect?.extraInitiativeCards)
    .reduce((t, sp) => t + sp.effect.extraInitiativeCards, 0);
  const gearNames = (pc.inventory?.items || []).map((it) => (it.name || "").toLowerCase());
  for (const aug of D.AUGMENTATIONS)
    if (/initiative card/i.test(aug.text) && gearNames.some((g) => g.includes(aug.name.toLowerCase()))) n += 1;
  return n;
}
function drawInitiative(state) {
  const deck = Array.from({ length: INIT_CARDS }, (_, i) => i + 1);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  let next = 0;
  const drawn = [];
  state.combatants.forEach((c) => {
    const picks = [deck[next++ % INIT_CARDS]];
    for (let k = 0; k < extraCards(c); k++) picks.push(deck[next++ % INIT_CARDS]); // draw extra, keep the best (lowest acts first)
    c.card = Math.min(...picks);
    if (picks.length > 1) drawn.push(`${c.name}: ${picks.join("/")} → #${c.card}`);
  });
  state.active = true; state.round = 1; state.turnIndex = 0;
  showToast(drawn.length ? `Initiative drawn — ${drawn.join("; ")}` : "Initiative drawn — act from #1 upward.",
    { timeout: drawn.length ? 5000 : 2600 });
}
export function nextTurn(commit) {
  commit((s) => {
    const n = s.combatants.length;
    s.turnIndex = (s.turnIndex ?? 0) + 1;
    if (s.turnIndex >= n) { s.turnIndex = 0; s.round += 1; showToast(`Round ${s.round}.`); }
  });
}

// ---- adding combatants ----------------------------------------------------
// Guided play's "Fight it out": the active detective is put in the fight and the
// tracker opens on the adversary picker. [understanding check, 2026-12-25]
let askAdversary = false;
export function prepareFight() {
  const pc = Store.getActive();
  if (pc) {
    const s = Combat.get();
    if (!s.combatants.some((c) => c.charId === pc.id)) {
      s.combatants.push({ id: uid(), charId: pc.id, kind: "pc", name: pc.name, nature: pc.nature, health: pc.state.health, maxHealth: maxHealth(pc), card: null });
      Combat.save(s);
    }
  }
  askAdversary = true;
}
function addActivePc(commit) {
  const pc = Store.getActive();
  if (!pc) { showToast("No active character — create one first.", { kind: "warn" }); return; }
  commit((s) => {
    if (s.combatants.some((c) => c.charId === pc.id)) { showToast(`${pc.name} is already in combat.`, { kind: "warn" }); return; }
    s.combatants.push({ id: uid(), charId: pc.id, kind: "pc", name: pc.name, nature: pc.nature, health: pc.state.health, maxHealth: maxHealth(pc), card: null });
  });
}
function addNpc(commit) {
  modal({ title: "Add adversary", sheet: true, search: true, render(body, close) {
    body.append(el("p", { class: "muted" }, "Typical NPCs from the core bestiary. Add as many as the scene needs."));
    body.append(termLegend([["Health", "Health"], ["Replicant", "Replicant"]]));
    const list = el("div", { class: "picker" });
    for (const n of NPCS) list.append(el("button", { class: "list__row", "data-bot": "npc-pick", "data-bot-key": n.key, "data-bot-name": n.name, "data-bot-health": n.health, onClick: () => {
      close();
      commit((s) => s.combatants.push({ id: uid(), kind: "npc", npcKey: n.key, name: n.name, nature: n.nature, health: n.health, maxHealth: n.health, card: null }));
      showToast(`${n.name} added.`);
    } }, el("span", { class: "list__main" }, n.name),
      el("span", { class: "list__sub muted" }, `STR ${n.attrs.STR} AGI ${n.attrs.AGI} · Health ${n.health} · ${(n.gear || []).join(", ") || "—"}`)));
    body.append(list);
    body.append(el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
  } });
}
