// chase.js — foot & vehicle chases (CLAUDE.md §3.12; data in data.js CHASE).
// Chases run mapless: distance is a Range Category, both sides secretly pick a
// maneuver, the Game Runner reveals a D12 obstacle, then maneuvers resolve —
// prey first, pursuer last. Rendered as a card on the Combat screen; state in
// `brp:chase` so a chase survives a reload.
import { el, uid, rollDie, successesFor, STORAGE_PREFIX } from "./core.js";
import { rangeTrack } from "./art.js";
import * as D from "../data.js";
import { showToast, sectionTitle, resultSlot, renderToHtml, modal } from "./ui.js";
import { RollLog, Store } from "./store.js";
import { openSkillRoll, proceduralRoll, openWeaponPicker } from "./roller.js";
import * as S from "../data-solo.js";
import { lookupRange } from "./rules.js";
import { Settings } from "./settings.js";

const KEY = STORAGE_PREFIX + "chase";
const ENVIRONMENTS = [
  { key: "foot", name: "On foot" },
  { key: "ground", name: "Ground vehicle" },
  { key: "aerial", name: "Aerial (Spinner)" },
];
// Distance runs across the standard range categories; the GR sets the start,
// max Long — beyond Extreme the prey is away, at Engaged they are caught.
const RANGE_KEYS = D.RANGES.map((r) => r.key);

export const Chase = {
  get() {
    try { const c = JSON.parse(localStorage.getItem(KEY) || "null"); return c || blank(); }
    catch { return blank(); }
  },
  save(st) { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} return st; },
  clear() { try { localStorage.removeItem(KEY); } catch {} },
};
function blank() {
  return { active: false, env: "foot", round: 1, distIdx: RANGE_KEYS.indexOf("short"), obstacle: null, prey: null, pursuer: null,
    npcManeuver: null, npcRoll: null, npcSide: { prey: false, pursuer: false }, npcLevel: { prey: S.NPC_SKILL_DEFAULT, pursuer: S.NPC_SKILL_DEFAULT },
    vehicles: { prey: null, pursuer: null }, hull: { prey: null, pursuer: null }, log: [] };
}
const vehicle = (key) => D.VEHICLES.find((v) => v.key === key) || null;
const SIDES = [["prey", "Prey"], ["pursuer", "Pursuer"]];

let setupOpen = false;
// Guided play's "Get away": the tracker opens with the chase set-up unfolded.
export function openChaseSetup() { setupOpen = true; }
export function renderChaseCard(rerender) {
  const st = Chase.get();
  const commit = (mutate) => { mutate(st); Chase.save(st); rerender(); };
  const card = el("div", { class: "card" }, sectionTitle("Chase"));

  if (!st.active) {
    // Folded to one line until a chase actually starts (round 3): the setup
    // sits behind "Set up a chase", and stays open across its own re-renders.
    card.classList.add("chase-fold");
    card.append(el("p", { class: "muted" }, "Someone is running and someone is chasing. Start this only when that happens — otherwise ignore the card."));
    const setup = el("details", { class: "chase-setup", open: setupOpen || null },
      el("summary", { class: "btn btn--sm btn--ghost chase-setup__toggle", "data-bot": "chase-setup" }, "Set up a chase"));
    setup.addEventListener("toggle", () => { setupOpen = setup.open; });
    card.append(setup);
    const host = setup;
    host.append(el("details", { class: "how" },
      el("summary", {}, "How a chase runs"),
      el("p", { class: "how__line" }, el("strong", {}, "Prey and pursuer"), " ", el("span", { class: "muted" }, "are the two sides: the one running, and the one chasing.")),
      el("p", { class: "how__line" }, el("strong", {}, "1. Set the environment and distance"), " ", el("span", { class: "muted" }, "— on foot, in a car, or in a Spinner, and how far apart you start.")),
      el("p", { class: "how__line" }, el("strong", {}, "2. Each side picks a maneuver"), " ", el("span", { class: "muted" }, "for the round, without knowing the other's.")),
      el("p", { class: "how__line" }, el("strong", {}, "3. 🎲 Reveal obstacle"), " ", el("span", { class: "muted" }, "throws something in the way — traffic, a fence, a crowd.")),
      el("p", { class: "how__line" }, el("strong", {}, "4. Move the distance"), " ", el("span", { class: "muted" }, "closer or farther by who won the exchange, then take the next round. Close all the way and the prey is caught; open it far enough and they are gone."))));
    host.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Environment"),
      el("div", { class: "chips" }, ...ENVIRONMENTS.map((e) =>
        el("button", { class: "chip" + (st.env === e.key ? " chip--on" : ""), "data-bot": "chase-env", "data-bot-key": e.key, onClick: () => commit((s) => { s.env = e.key; }) }, e.name)))));
    host.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Starting distance"),
      el("div", { class: "chips" }, ...D.RANGES.map((r, i) =>
        el("button", { class: "chip" + (st.distIdx === i ? " chip--on" : ""), disabled: r.key === "extreme" || null, title: r.desc, "data-bot": "chase-dist", "data-bot-key": r.key, "data-bot-idx": i,
          onClick: () => commit((s) => { s.distIdx = i; }) }, r.name)))));
    host.append(el("div", { class: "muted sheet__note" }, D.CHASE.distance));
    host.append(el("button", { class: "btn btn--primary btn--sm", "data-bot": "chase-start", onClick: () => commit((s) => { Object.assign(s, blank(), { active: true, env: s.env, distIdx: s.distIdx }); showToast("Chase started."); }) }, "▶ Start the chase"));
    return card;
  }

  const dist = D.RANGES[st.distIdx];
  card.append(el("div", { class: "combat__status", "data-bot": "chase-status", "data-bot-round": st.round, "data-bot-dist": st.distIdx, "data-bot-ranges": D.RANGES.length,
    "data-bot-env": st.env, "data-bot-obstacle-roll": st.obstacle?.roll ?? "", "data-bot-obstacle-die": st.obstacle?.die ?? "", "data-bot-obstacle-table": D.CHASE.obstacles[st.env].length },
    el("span", { class: "combat__round" }, `Round ${st.round}`),
    el("span", { class: "muted" }, `${ENVIRONMENTS.find((e) => e.key === st.env).name} · distance ${dist ? dist.name : st.distIdx < 0 ? "Engaged or less" : "beyond Extreme"}`)));
  card.append(rangeTrack(D.RANGES, st.distIdx));

  // 1 — maneuvers (both sides choose; the app just records the choice)
  const maneuverRow = (side) => {
    const legal = D.CHASE.maneuvers.filter((m) => m.who === "both" || m.who === side);
    const row = el("div", { class: "field" },
      el("label", { class: "field__label" }, side === "prey" ? "Prey maneuver" : "Pursuer maneuver"),
      el("div", { class: "chips" }, ...legal.map((m) =>
        el("button", { class: "chip" + (st[side] === m.name ? " chip--on" : ""), title: m.text, "data-bot": "chase-maneuver", "data-bot-side": side, "data-bot-name": m.name, "data-bot-on": st[side] === m.name ? 1 : 0,
          onClick: () => commit((s) => { s[side] = s[side] === m.name ? null : m.name; }) }, m.name))));
    // Solo play has nobody to choose the NPC's side, and the table that decides it
    // sat three taps away on another tab with no link. Roll it where you are.
    // [playtest journal, finding 2]
    if (Settings.solo()) row.append(el("div", { class: "rec-actions" },
      el("button", { class: "btn btn--sm btn--roll", onClick: () => rollNpcManeuver(side) },
        `🎲 Roll it — the ${side} is an NPC`)));
    return row;
  };
  card.append(maneuverRow("prey"), maneuverRow("pursuer"));
  for (const side of ["prey", "pursuer"]) {
    const m = D.CHASE.maneuvers.find((x) => x.name === st[side]);
    if (!m) continue;
    const skill = st.env === "foot" ? m.skill : (m.vehicleSkill || m.skill);
    card.append(el("div", { class: "muted sheet__note" },
      `${side === "prey" ? "Prey" : "Pursuer"} — ${m.name}${skill ? ` (${skillName(skill)})` : ""}: ${m.text}`));
  }


  // The Solo Mode NPC Chase Maneuvers table (D8), read for ONE side — the column
  // that does not apply is never pinned, so the note cannot claim a move nobody
  // made. [playtest journal, findings 2 and 5]
  function rollNpcManeuver(side) {
    const roll = rollDie(8);
    const m = lookupRange(S.NPC_CHASE_MANEUVERS, roll);
    const choice = side === "prey" ? m.prey : m.pursuer;
    commit((s) => {
      s.npcManeuver = { side, roll, text: choice };
      s.log.unshift({ id: uid(), text: `R${s.round} NPC ${side}: ${choice} (D8=${roll})` });
    });
    try { RollLog.add({ label: `NPC Chase Maneuver — ${side}`, text: `D8=${roll} · ${choice}`, source: "combat" }); } catch {}
  }
  if (st.npcManeuver) {
    card.append(resultSlot({
      title: `NPC ${st.npcManeuver.side} — ${st.npcManeuver.roll} (D8)`,
      html: renderToHtml((b) => b.append(el("p", { class: "roll-prose" }, st.npcManeuver.text))),
      onReroll: () => rollNpcManeuver(st.npcManeuver.side),
      onDismiss: () => commit((s) => { s.npcManeuver = null; }),
    }));
  }

  // ---- vehicles ------------------------------------------------------------
  // A vehicle chase runs on the machine's stats: Maneuverability is the die a
  // DRIVING roll uses, Hull is what gunfire chews through, Armor soaks it.
  // Without this the fleet was reference-only. [§3.12]
  if (st.env !== "foot") {
    const vcard = el("div", { class: "field" }, el("label", { class: "field__label" }, "Vehicles"));
    for (const [side, label] of SIDES) {
      const v = vehicle(st.vehicles?.[side]);
      const row = el("div", { class: "chase-veh", "data-bot": "chase-veh", "data-bot-side": side, "data-bot-vehicle": v?.key || "", "data-bot-man": v?.maneuverability || "",
        "data-bot-hull": v ? (st.hull?.[side] ?? v.hull) : "", "data-bot-hmax": v?.hull ?? "", "data-bot-npc": st.npcSide?.[side] ? 1 : 0, "data-bot-level": st.npcLevel?.[side] || S.NPC_SKILL_DEFAULT });
      const sel = el("select", { class: "input roll-select", "aria-label": `${label} vehicle` });
      sel.append(el("option", { value: "" }, `${label}: on foot / unstated`));
      for (const opt of D.VEHICLES) sel.append(el("option", { value: opt.key, selected: opt.key === st.vehicles?.[side] || null }, opt.name));
      sel.addEventListener("change", () => commit((x) => {
        x.vehicles = { ...(x.vehicles || {}), [side]: sel.value || null };
        const nv = vehicle(sel.value);
        x.hull = { ...(x.hull || {}), [side]: nv ? nv.hull : null };
      }));
      row.append(sel);
      // Who is behind the wheel: your character, or somebody the dice run?
      const isNpc = !!st.npcSide?.[side];
      const who = el("div", { class: "chips" },
        el("button", { class: "chip" + (!isNpc ? " chip--on" : ""), "data-bot": "chase-who", "data-bot-side": side, "data-bot-who": "pc",
          onClick: () => commit((x) => { x.npcSide = { ...(x.npcSide || {}), [side]: false }; }) }, "Your character"),
        el("button", { class: "chip" + (isNpc ? " chip--on" : ""), "data-bot": "chase-who", "data-bot-side": side, "data-bot-who": "npc",
          onClick: () => commit((x) => { x.npcSide = { ...(x.npcSide || {}), [side]: true }; }) }, "An NPC"));
      row.append(who);
      if (isNpc) {
        const lvlSel = el("select", { class: "input roll-select", "aria-label": `${label} NPC skill level` });
        for (const lv of S.NPC_SKILL_LEVEL)
          lvlSel.append(el("option", { value: lv.name, selected: (st.npcLevel?.[side] || S.NPC_SKILL_DEFAULT) === lv.name || null },
            `${lv.name} — ${lv.dice}`));
        lvlSel.addEventListener("change", () => commit((x) => { x.npcLevel = { ...(x.npcLevel || {}), [side]: lvlSel.value }; }));
        row.append(el("div", { class: "roll-row" },
          el("label", { class: "muted roll-row__label" }, "NPC skill:"), lvlSel));
      }
      if (v) {
        const hull = st.hull?.[side] ?? v.hull;
        row.append(el("div", { class: "chase-veh__stats muted" },
          `Maneuverability ${v.maneuverability} · Hull ${hull}/${v.hull}${v.armor ? ` · Armor ${v.armor}` : " · no armor"}`));
        const bump = (d) => commit((x) => {
          const cur = x.hull?.[side] ?? v.hull;
          const next = Math.max(0, Math.min(v.hull, cur + d));
          x.hull = { ...(x.hull || {}), [side]: next };
          if (next === 0) { x.log.unshift({ id: uid(), text: `R${x.round} ${label}'s ${v.name} is wrecked` }); showToast(`${label}'s ${v.name} is wrecked.`, { kind: "warn" }); }
        });
        // A wreck is a state the card must keep showing — a toast that fades is
        // not an answer to "what happened to my car". [playtest audit]
        const wrecked = hull <= 0;
        if (wrecked) row.append(el("div", { class: "badge badge--danger" },
          `☠ Wrecked — the ${v.name} is out of the chase. Continue on foot, or end it.`));
        row.append(el("div", { class: "rec-actions" },
          el("button", { class: "btn btn--sm btn--ghost", onClick: () => bump(-1), "aria-label": `${label} hull down` }, "− Hull"),
          el("button", { class: "btn btn--sm btn--ghost", onClick: () => bump(+1), "aria-label": `${label} hull up` }, "＋ Hull"),
          el("button", { class: "btn btn--sm btn--roll", disabled: wrecked || null, "data-bot": "chase-drive", "data-bot-side": side, onClick: () => driveRoll(v, side) }, "🎲 Driving"),
          el("button", { class: "btn btn--sm btn--roll", disabled: wrecked || null, "data-bot": "chase-vweapon", "data-bot-side": side, onClick: () => vehicleWeapon(side, v) }, "⚔ Vehicle weapon")));
      }
      vcard.append(row);
    }
    card.append(vcard);
  }

  // DRIVING rolls off the vehicle's Maneuverability rather than the default.
  // An NPC rolls the vehicle's Maneuverability + their own skill level, and is
  // never pushed (Solo Mode p.010).
  function driveRoll(v, side) {
    if (st.npcSide?.[side]) { npcRoll(side, "Driving", v.maneuverability); return; }
    const ch = Store.getActive();
    if (!ch) { showToast("No active character to roll for.", { kind: "warn" }); return; }
    openSkillRoll(ch, "driving", rerender, { maneuver: v.maneuverability });
  }

  // A roll made by somebody who is not your character: two dice off the Solo
  // Mode NPC skill level (and the vehicle, when one applies), no push, no key
  // memory. The result lands inline like every other chase roll.
  function npcRoll(side, label, maneuver) {
    const lvName = st.npcLevel?.[side] || S.NPC_SKILL_DEFAULT;
    const lv = S.NPC_SKILL_LEVEL.find((x) => x.name === lvName) || S.NPC_SKILL_LEVEL[0];
    const skillSize = D.LEVEL_DIE[levelForDie(lv.dice)];
    const attrSize = maneuver ? D.LEVEL_DIE[maneuver] : skillSize;
    const faces = [attrSize, skillSize].map((size) => rollDie(size));
    const succ = faces.reduce((n, f) => n + successesFor(f), 0);
    const text = `${faces.join(" / ")} · ${succ >= 2 ? "Critical success" : succ >= 1 ? "Success" : "Failure"} · ${succ} success${succ === 1 ? "" : "es"}`;
    commit((x) => {
      x.npcRoll = { side, label, text, level: lv.name };
      x.log.unshift({ id: uid(), text: `R${x.round} NPC ${side} ${label}: ${text}` });
    });
    try { RollLog.add({ label: `NPC ${side} ${label} (${lv.name})`, text, source: "combat" }); } catch {}
  }
  // "Competent (C/C) (D8/D8)" → "C"
  function levelForDie(dice) {
    const m = String(dice).match(/D(\d+)/i);
    const size = m ? Number(m[1]) : 8;
    return Object.entries(D.LEVEL_DIE).find(([, v]) => v === size)?.[0] || "C";
  }
  if (st.npcRoll) {
    card.append(resultSlot({
      title: `NPC ${st.npcRoll.side} — ${st.npcRoll.label} (${st.npcRoll.level})`,
      html: renderToHtml((b) => b.append(el("p", { class: "roll-prose" }, st.npcRoll.text),
        el("p", { class: "muted small" }, "NPC rolls are never pushed."))),
      onDismiss: () => commit((x) => { x.npcRoll = null; }),
    }));
  }

  // Shooting from a vehicle: FIREARMS, then the damage lands on the other side's
  // Hull (armor is applied by the Game Runner — the book leaves vehicle armor to
  // narration rather than the personal-armor dice).
  function vehicleWeapon(side, v) {
    const other = side === "prey" ? "pursuer" : "prey";
    if (st.npcSide?.[side]) { npcVehicleWeapon(side, other); return; }
    const ch = Store.getActive();
    if (!ch) { showToast("No active character to roll for.", { kind: "warn" }); return; }
    modal({
      title: `${v.name} — open fire`,
      render(body, close) {
        const list = el("div", { class: "picker" });
        for (const w of D.VEHICLE_WEAPONS) {
          list.append(el("button", { class: "picker__row picker__row--btn", "data-bot": "vweapon-pick", "data-bot-key": w.key, "data-bot-damage": typeof w.damage === "number" ? w.damage : "", onClick: () => {
            close();
            if (typeof w.damage !== "number") { showToast(`${w.name}: ${w.note || "no direct damage"}`, { timeout: 5000 }); return; }
            proceduralRoll(ch, {
              skillKey: "firearms", title: `${w.name} — ${v.name}`,
              note: `Damage ${w.damage}${w.fullAuto ? " · full auto" : ""}${w.note ? ` — ${w.note}` : ""}. Hits land on the ${other === "prey" ? "prey" : "pursuer"}'s Hull.`,
              onResult: ({ successes }) => {
                if (successes < 1) { showToast("Missed."); rerender(); return; }
                const dmg = w.damage + (successes - 1);
                commit((x) => {
                  const tv = vehicle(x.vehicles?.[other]);
                  if (!tv) { showToast(`Hit for ${dmg} — no vehicle recorded for the ${other}.`, { kind: "warn" }); return; }
                  const cur = x.hull?.[other] ?? tv.hull;
                  const next = Math.max(0, cur - dmg);
                  x.hull = { ...(x.hull || {}), [other]: next };
                  x.log.unshift({ id: uid(), text: `R${x.round} ${w.name} hit for ${dmg} — ${tv.name} Hull ${next}/${tv.hull}` });
                  showToast(next === 0 ? `${tv.name} is wrecked.` : `Hit for ${dmg} — Hull ${next}/${tv.hull}.`, { kind: next === 0 ? "warn" : "info" });
                });
              },
            });
          } },
            el("span", {}, el("strong", {}, w.name), " — ",
              el("span", { class: "muted" }, `${typeof w.damage === "number" ? `Damage ${w.damage}` : "Special"}${w.critDie ? ` · Crit D${w.critDie}` : ""}${w.fullAuto ? " · full auto" : ""}`))));
        }
        body.append(list, el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
      },
    });
  }

  // An NPC gunner: pick the weapon, roll their own dice, land it on the other
  // side's Hull. No push, no key memory — neither belongs to them.
  function npcVehicleWeapon(side, other) {
    modal({ title: `NPC ${side} — open fire`, render(body, close) {
      const list = el("div", { class: "picker" });
      for (const w of D.VEHICLE_WEAPONS) {
        list.append(el("button", { class: "picker__row picker__row--btn", "data-bot": "vweapon-pick", "data-bot-key": w.key, "data-bot-damage": typeof w.damage === "number" ? w.damage : "", onClick: () => {
          close();
          if (typeof w.damage !== "number") { showToast(`${w.name}: ${w.note || "no direct damage"}`, { timeout: 5000 }); return; }
          const lvName = st.npcLevel?.[side] || S.NPC_SKILL_DEFAULT;
          const lv = S.NPC_SKILL_LEVEL.find((x) => x.name === lvName) || S.NPC_SKILL_LEVEL[0];
          const size = D.LEVEL_DIE[levelForDie(lv.dice)];
          const faces = [size, size].map((sz) => rollDie(sz));
          const succ = faces.reduce((n, f) => n + successesFor(f), 0);
          if (succ < 1) {
            commit((x) => { x.npcRoll = { side, label: w.name, text: `${faces.join(" / ")} · Failure`, level: lv.name }; });
            return;
          }
          const dmg = w.damage + (succ - 1);
          commit((x) => {
            const tv = vehicle(x.vehicles?.[other]);
            x.npcRoll = { side, label: w.name, text: `${faces.join(" / ")} · Hit for ${dmg}`, level: lv.name };
            if (!tv) return;
            const cur = x.hull?.[other] ?? tv.hull;
            const next = Math.max(0, cur - dmg);
            x.hull = { ...(x.hull || {}), [other]: next };
            x.log.unshift({ id: uid(), text: `R${x.round} NPC ${side} ${w.name} hit for ${dmg} — ${tv.name} Hull ${next}/${tv.hull}` });
          });
        } }, el("span", {}, el("strong", {}, w.name), " — ",
          el("span", { class: "muted" }, `${typeof w.damage === "number" ? `Damage ${w.damage}` : "Special"}`))));
      }
      body.append(list, el("div", { class: "modal__actions" }, el("button", { class: "btn btn--ghost", onClick: () => close() }, "Cancel")));
    } });
  }

  // 2 — obstacle. The roll lands inline under the button (same surface as the
  // Solo/GM oracles) instead of a modal you have to dismiss mid-chase.
  const rollObstacle = () => {
    const table = D.CHASE.obstacles[st.env];
    const roll = rollDie(table.length);
    const text = table[roll - 1];
    commit((s) => { s.obstacle = { roll, text, die: table.length }; s.log.unshift({ id: uid(), text: `R${s.round} obstacle: ${text}` }); });
    try { RollLog.add({ label: "Chase obstacle", text: `D${table.length}=${roll} · ${text}`, source: "combat" }); } catch {}
  };
  card.append(el("div", { class: "rec-actions" },
    el("button", { class: "btn btn--sm btn--roll", "data-bot": "chase-obstacle", onClick: rollObstacle }, "🎲 Reveal obstacle")));
  if (st.obstacle) {
    card.append(resultSlot({
      title: `Obstacle — ${st.obstacle.roll} (D${st.obstacle.die || D.CHASE.obstacles[st.env].length})`,
      html: renderToHtml((b) => b.append(el("p", { class: "roll-prose" }, st.obstacle.text))),
      onReroll: rollObstacle,
      onDismiss: () => commit((s) => { s.obstacle = null; }),
    }));
  }

  // 3 — resolve: move the distance, then advance the round
  card.append(el("div", { class: "field" }, el("label", { class: "field__label" }, "Distance"),
    el("div", { class: "rec-actions" },
      el("button", { class: "btn btn--sm", "data-bot": "chase-closer", onClick: () => commit((s) => { s.distIdx = Math.max(-1, s.distIdx - 1); flagOutcome(s); }) }, "− Closer (pursuer)"),
      el("button", { class: "btn btn--sm", "data-bot": "chase-farther", onClick: () => commit((s) => { s.distIdx = Math.min(RANGE_KEYS.length, s.distIdx + 1); flagOutcome(s); }) }, "+ Farther (prey)"))));
  if (st.distIdx <= 0) {
    const caught = el("div", { class: "card card--target-dmg", "data-bot": "chase-caught" });
    caught.append(el("div", { class: "card__eyebrow" }, "Caught"), el("p", {}, D.CHASE.caught));
    // The free attack is the PURSUER's (data.js CHASE.caught): an NPC pursuer
    // rolls it at its own level; your character rolls Hand-to-Hand, close weapons only.
    const npcPursues = !!st.npcSide?.pursuer;
    caught.append(el("div", { class: "rec-actions" },
      npcPursues
        ? el("button", { class: "btn btn--sm btn--roll", onClick: () => npcRoll("pursuer", "Hand-to-Hand free attack") }, "⚔ The NPC's free attack (Hand-to-Hand, no defence roll)")
        : el("button", { class: "btn btn--sm btn--roll", onClick: () => {
        const ch = Store.getActive();
        if (!ch) { showToast("No active character to roll for.", { kind: "warn" }); return; }
        openWeaponPicker(ch, rerender, { closeOnly: true });
      } }, "⚔ Free attack (Hand-to-Hand, no defence roll)"),
      el("button", { class: "btn btn--sm btn--ghost", onClick: () => commit((s) => { s.distIdx = 1; }) }, "They break away again")));
    card.append(caught);
  }
  card.append(el("div", { class: "muted sheet__note" }, `Caught: ${D.CHASE.caught}`));
  card.append(el("div", { class: "muted sheet__note" }, `Escape: ${D.CHASE.escape}`));

  card.append(el("div", { class: "rec-actions" },
    el("button", { class: "btn btn--primary btn--sm", "data-bot": "chase-next", onClick: () => commit((s) => { s.round++; s.obstacle = null; s.prey = null; s.pursuer = null; s.npcManeuver = null; s.npcRoll = null; showToast(`Chase round ${s.round}.`); }) }, "Next round ›"),
    el("button", { class: "btn btn--sm btn--danger", "data-bot": "chase-end", onClick: () => { Chase.clear(); rerender(); } }, "End chase")));

  const proc = el("details", { class: "rules__group" }, el("summary", {}, "Chase procedure"));
  D.CHASE.procedure.forEach((line, i) => proc.append(el("div", { class: "muted sheet__note" }, `${i + 1}. ${line}`)));
  card.append(proc);
  return card;
}

function flagOutcome(s) {
  // Engaged IS caught — the card says so, and the toast used to wait one press
  // longer than the rule it quotes. [playtest audit]
  if (s.distIdx <= 0) showToast(`Caught — ${D.CHASE.caught}`, { kind: "warn", timeout: 5000 });
  else if (s.distIdx >= RANGE_KEYS.length) showToast(`The prey is away — ${D.CHASE.escape}`, { kind: "warn", timeout: 5000 });
}
const skillName = (key) => D.SKILLS.find((s) => s.key === key)?.name || key;
