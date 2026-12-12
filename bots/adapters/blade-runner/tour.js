/* blade-runner tour — one long solo playthrough that uses every function and rule the app has at
   least once, refereed where the rulebook gives a number, and (with opts.record) written down as a
   step-by-step walkthrough with screenshots (npm run walkthrough builds the page from it).

   Two campaigns, two modes:
     tour-human      a dealt human detective: settings, reference, a guided case, the sheet, gear,
                     a fight, a car chase, every Kit tab, the Case Board, recovery and advancement,
                     the GM screen, a cold case filed, and a last bullet.
     tour-replicant  a Secret Replicant built by hand, step by step: a case worked through the Kit
                     and the Case Board, the reveal, Replicant pushes and Downtime, a breakdown,
                     and Baseline Tests until the LAPD retires them.

   Dice are never forced. A rule that needs a rare roll is retried honestly (capped); whatever a
   seed never reaches is listed as not shown. Every press goes through data-bot / data-bot-label
   tags, never the app's code. */
const fs = require("fs");
const path = require("path");
const F = require("./flows");
const ref = require("./referee");
const n = ref.num;
const wait = (ctx, ms = 160) => ctx.page.waitForTimeout(ms);

// ---- what the tour sets out to use: id → what it is -------------------------------------------
const COVER = {
  "cold-open": "Cold open on a fresh install", "wizard-deal": "Deal me a detective (the dealt hand)", "wizard-redeal": "Re-deal one card of the hand",
  "wizard-hand": "Build a detective step by step (all ten steps)", "wizard-secret": "Secret Replicant build", "wizard-rolls": "Wizard table rolls (nature, archetype, years, memory, relationship, name, look, home, signature)",
  "creation-budget": "Creation budgets (attribute & skill increases, specialties by Years)", "start-points": "Starting Promotion & Chinyen Points", "derived": "Derived Health & Resolve",
  "settings-theme": "Theme switch", "settings-text": "Text size", "settings-veteran": "Rookie / Veteran interface", "settings-guidance": "Guidance switch", "shortcuts": "Keyboard shortcuts",
  "rules-search": "Rules Library search", "rules-topic": "Rules Library topic", "tutorial": "How to Play panels", "quick-roll": "Quick-roll button", "palette": "Ctrl+K palette",
  "case-briefing": "Dispatch briefing (Take the case / Give me a different one)", "city-map": "The city map and its places", "countdown": "Countdown Event Check", "countdown-fire": "A Countdown Event fires",
  "countdown-escalate": "The Countdown timer escalates", "guided-roll": "A guided skill roll", "guided-push": "A guided push", "clue": "A clue kept", "suspect": "A named suspect",
  "journal-line": "A line written on the card", "notebook": "The Notebook (point clues at a suspect)", "idea": "Give me an idea (Meaning Tables)", "discovery-bank": "Bank a Discovery Check",
  "accuse": "An accusation (Hypothesis Check)", "accuse-fail": "A failed accusation", "case-solved": "A case solved and filed",
  "sheet-roll": "A skill roll on the sheet", "sheet-push": "A push on the sheet", "aiming": "Aiming gives advantage and is spent", "prone": "Prone (disadvantage to your own close combat)",
  "condition": "A condition toggled", "key-memory": "Key memory (advantage)", "opposed": "An opposed roll", "signature": "Signature item heals stress", "adjust": "Adjust vitals by hand",
  "journal": "Character journal entry", "inventory": "Add, equip and remove an item (with Undo)", "acquire-std": "Buy a Standard/Incidental item (no roll)",
  "acquire-roll": "Buy a Premium+ item (Connections roll)", "sell": "Sell an item on the black market", "lose-pp": "Lose Promotion Points",
  "fight": "A fight in the combat tracker", "initiative": "Initiative cards", "ranged": "A ranged attack", "melee": "An opposed close-combat attack", "armor": "Armor dice",
  "crit-due": "A critical injury from an attack", "crit-applied": "A critical injury applied to the target", "full-auto": "Full auto (advantage, +1 stress, spill)",
  "target-cover": "Shooting at a target in cover", "npc-death-save": "An NPC's death save", "npc-stabilize": "Stabilizing an NPC", "broken-crit": "Damage on a Broken combatant forces a crit",
  "fight-stage": "Fight stage (tap a rival to attack)", "blast-power": "A placed charge set to a Blast Power", "pc-crit": "A critical injury lands on the detective", "gm-drop": "GM drops an adversary into the fight",
  "chase-vehicle": "A vehicle chase", "chase-driving": "Driving at the vehicle's Maneuverability", "chase-npc": "An NPC side rolls its own maneuver", "chase-weapon": "A vehicle weapon on Hull",
  "chase-obstacle": "Chase obstacles (D12)", "chase-end": "A chase ends (caught or away)",
  "kit-case": "Case tab tables", "kit-shift": "Shift tab (Location, timer)", "kit-scene": "Scene tab oracles", "kit-question": "Question Check", "kit-roll-in-place": "A roll from the Scene tab",
  "kit-leads": "Leads: a hypothesis rated and checked", "kit-wrap": "Wrap: award checklists applied", "kit-notes": "Case notes (add a line, edit, read)",
  "meaning": "Meaning Tables card", "board-box": "Case Board boxes", "board-connect": "Connecting boxes", "board-discovery": "Discovery Checks", "board-clincher": "A clincher", "board-promote": "Promote to a hypothesis",
  "investigation": "Investigation Shift", "over-limit": "Working past the Downtime limit costs stress", "downtime": "Downtime Shift", "downtime-care": "Downtime with medical care",
  "first-aid": "First Aid on the Broken", "specialty": "Learn a specialty (5 PP)", "skill-step": "Raise a skill with Humanity",
  "gm-screen": "GM screen tables", "gm-adjust": "GM adjusts a detective", "gm-rewards": "GM session rewards", "gm-conditions": "GM hands out a condition",
  "case-cold": "A case filed cold", "thread": "Follow a thread from a filed case", "files": "Files: detectives and case files", "fresh-case": "Start a fresh case",
  "crit-table": "Take a critical injury (crit table)", "death-save": "A death save", "stabilize": "Stabilize (Medical Aid)", "instant-kill": "An instant-kill critical injury",
  "death": "A Blade Runner dies", "undo-death": "Undo a death",
  "reveal": "Reveal a Secret Replicant", "rep-push": "A Replicant push costs stress", "rep-downtime": "Replicant Downtime (+2 Health)",
  "breakdown": "Broken by stress (critical stress effect)", "baseline": "A Baseline Test", "baseline-fail": "A failed Baseline Test", "retired": "Retired by the LAPD",
};
module.exports.COVER = COVER;

// ---- recording ----------------------------------------------------------------------------------
const W = (ctx) => (ctx.mem.walk ||= { mode: ctx.mode, seed: ctx.seed, chapters: [], cover: {}, shots: 0 });
function chapter(ctx, title, intro) { W(ctx).chapters.push({ title, intro, steps: [] }); ctx.log(null, `— ${title} —`); }
function cover(ctx, ...ids) { const w = W(ctx); for (const id of ids) w.cover[id] = (w.cover[id] || 0) + 1; }
// One step of the walkthrough: what happened (story), the rule it showed, and a screenshot.
async function step(ctx, { title, story, rule = "", ids = [], shot = true, dice = null, image = null }) {
  const w = W(ctx);
  if (!w.chapters.length) chapter(ctx, "Prologue", "");
  cover(ctx, ...ids);
  const s = { title, story, rule, ids, dice };
  if (shot && ctx.opts.record) {
    await wait(ctx, 260);
    const f = `${ctx.mode}-${String(++w.shots).padStart(3, "0")}.jpg`;
    try { if (image) fs.writeFileSync(path.join(ctx.opts.record, f), image); else await ctx.page.screenshot({ path: path.join(ctx.opts.record, f), type: "jpeg", quality: 78 }); s.shot = f; } catch (_) {}
  }
  w.chapters[w.chapters.length - 1].steps.push(s);
  (ctx.mem.story ||= []).push({ kind: "tour", text: `${title}: ${story}` });
}
function save(ctx) {
  if (!ctx.opts.record) return;
  const w = W(ctx);
  w.missing = Object.keys(COVER).filter((k) => !w.cover[k]);
  fs.writeFileSync(path.join(ctx.opts.record, `${ctx.mode}.json`), JSON.stringify(w, null, 1));
}

// ---- pressing and reading -----------------------------------------------------------------------
// The visible buttons, newest dialog first when one is open.
async function buttons(ctx) {
  return ctx.page.$$eval("button[data-bot-label]", (els) => {
    const vis = (e) => e.getClientRects().length && !e.closest("[hidden]") && !e.closest(".is-hidden");
    const dlgs = [...document.querySelectorAll('[data-bot="dialog"]')].filter(vis);
    const top = dlgs[dlgs.length - 1];
    return els.filter(vis).filter((e) => !top || top.contains(e)).map((e, i) => ({ i, label: e.dataset.botLabel, disabled: e.disabled || e.getAttribute("aria-disabled") === "true" }));
  }).catch(() => []);
}
// Press a button by its label: exact string, or a RegExp. Inside the top dialog if one is open.
async function press(ctx, label, { optional = false, why = "" } = {}) {
  const end = Date.now() + 1500;
  do {
    const list = await buttons(ctx);
    const hit = list.filter((b) => !b.disabled && (label instanceof RegExp ? label.test(b.label) : b.label === label)).pop();
    if (hit) {
      await ctx.page.$$eval("button[data-bot-label]", (els, [label, isRx, flags]) => {
        const vis = (e) => e.getClientRects().length && !e.closest("[hidden]");
        const dlgs = [...document.querySelectorAll('[data-bot="dialog"]')].filter(vis);
        const top = dlgs[dlgs.length - 1];
        const rx = isRx ? new RegExp(label, flags) : null;
        const ok = els.filter(vis).filter((e) => (!top || top.contains(e)) && !e.disabled && (rx ? rx.test(e.dataset.botLabel) : e.dataset.botLabel === label));
        const e = ok[ok.length - 1];
        e.scrollIntoView({ block: "center" });
        e.click();
      }, [label instanceof RegExp ? label.source : label, label instanceof RegExp, label instanceof RegExp ? label.flags : ""]);
      await wait(ctx, 200);
      return true;
    }
    await wait(ctx, 80);
  } while (Date.now() < end);
  if (!optional) await ctx.find("stall", `${why || "Tour:"} no button "${label}" to press`, (await buttons(ctx)).map((b) => b.label).slice(0, 30).join(" ¦ "));
  return false;
}
const hasBtn = async (ctx, label) => (await buttons(ctx)).some((b) => !b.disabled && (label instanceof RegExp ? label.test(b.label) : b.label === label));
// Dice shown in the top dialog (or the page when no dialog is open).
async function dice(ctx, side = null) {
  return ctx.page.$$eval('[data-bot="die"]', (els, side) => {
    const vis = (e) => e.getClientRects().length && !e.closest("[hidden]");
    const dlgs = [...document.querySelectorAll('[data-bot="dialog"]')].filter(vis);
    const top = dlgs[dlgs.length - 1];
    return els.filter(vis).filter((e) => (!top || top.contains(e)) && (!side || e.closest(`[data-bot-side="${side}"]`))).map((e) => ({ size: +e.dataset.botSize, face: +e.dataset.botFace }));
  }, side).catch(() => []);
}
const outcome = (ctx) => ctx.screen.read("roll-outcome");
const sheet = async (ctx) => { const v = await ctx.screen.read("sheet-vitals"); if (!v) return null; return { ...v, health: n(v.health), hmax: n(v.hmax), resolve: n(v.resolve), rmax: n(v.rmax), pp: n(v.pp), humanity: n(v.humanity), chinyen: n(v.chinyen), shifts: n(v.shifts), limit: n(v.limit), items: n(v.items), crits: n(v.crits), baselinefails: n(v.baselinefails), permloss: n(v.permloss) }; };
const toSheet = async (ctx, bot) => { await F.nav(ctx, bot, "detective"); await wait(ctx, 200); return sheet(ctx); };
const fmt = (ds) => ds.map((d) => `d${d.size}:${d.face}`).join(" ");
const succ = (ds) => ds.reduce((s, d) => s + ref.succOf(d.face), 0);
async function closeAll(ctx) { await ctx.screen.closeDialogs(4); await wait(ctx, 120); }
async function sheetPage(ctx, name) { await press(ctx, name, { optional: true }); await wait(ctx, 250); }
const report = (ctx, bot, list) => F.report(ctx, bot, list);
async function setToggle(ctx, bot, key, on) {
  await F.goMenu(ctx, bot, "settings");
  const t = await ctx.screen.read("setting-toggle", { key });
  if (!t) { await ctx.find("stall", `Settings has no ${key} switch`, "", bot); return false; }
  if ((t.on === "1") !== on) { await ctx.screen.tap("setting-toggle", { where: { key } }); await wait(ctx, 250); }
  return true;
}
async function kitTab(ctx, bot, key) {
  await F.nav(ctx, bot, "case");
  await wait(ctx, 200);
  if (!(await ctx.screen.has("tab", { key }))) { await press(ctx, /^(Tools|Kit)/, { optional: true }); await wait(ctx, 250); }
  if (!(await ctx.screen.has("tab", { key }))) { await ctx.find("stall", `No Solo tab "${key}"`, "", bot); return false; }
  await ctx.screen.tap("tab", { where: { key } });
  await wait(ctx, 250);
  return true;
}
// The newest result slot in the panel (its title and text).
async function lastResult(ctx, title) {
  const all = await ctx.screen.all("result", title ? { title } : null);
  return all.length ? all[all.length - 1] : null;
}
// Every "dN→f" / "DN=f" / "dN = f" pair in a result's text: faces must fit their dice.
function oracleDice(text, label) {
  const out = [];
  const rx = /\b[dD](\d{1,3})\s*(?:→|=|:)\s*(\d{1,3})\b/g;
  let m; let count = 0;
  while ((m = rx.exec(text))) { count++; const size = +m[1], face = +m[2]; if (!(face >= 1 && face <= size)) out.push({ type: "rules", message: `${label}: a d${size} showed ${face}`, detail: text.slice(0, 160) }); }
  return { out, count };
}

// Every result slot on screen: its title and its body text (the time and buttons left out).
async function results(ctx) {
  return ctx.page.$$eval('[data-bot="result"]', (els) => els.filter((e) => e.getClientRects().length).map((e) => ({ title: e.dataset.botTitle, body: (e.querySelector(".result-slot__body")?.innerText || "").replace(/\s+/g, " ").trim() }))).catch(() => []);
}
// The sheet's "Adjust by hand" switch, set (not toggled) — it is remembered per device.
async function adjust(ctx, on) {
  const pressed = await ctx.page.$eval('button[data-bot-label="Adjust by hand"]', (b) => b.getAttribute("aria-pressed") === "true").catch(() => null);
  if (pressed === null) return false;
  if (pressed !== on) await press(ctx, "Adjust by hand");
  return true;
}
module.exports = Object.assign(module.exports, { results, adjust, W, chapter, cover, step, save, press, hasBtn, buttons, dice, outcome, sheet, toSheet, fmt, succ, closeAll, sheetPage, setToggle, kitTab, lastResult, oracleDice, wait });
