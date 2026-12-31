/* blade-runner flows — how a bot does each thing in this app, through data-bot tags only (taps and
   reads, never the app's own code). index.js strings these together into a session.            */
const ref = require("./referee");
const wait = (ctx, ms = 120) => ctx.page.waitForTimeout(ms);
const n = ref.num;

// Report every finding a referee check returned.
async function report(ctx, bot, list) {
  if (!list.rules) { for (const f of list) await ctx.find(f.type, f.message, f.detail, bot); return; }
  // Each rule this check covers counts as run (ctx.verify); each finding goes to its own rule.
  for (const id of list.rules) await ctx.verify(bot, id, list.filter((f) => (f.rule || list.rules[0]) === id));
  for (const f of list.filter((f) => f.rule && !list.rules.includes(f.rule))) await ctx.verify(bot, f.rule, [f]);
}

async function nav(ctx, bot, to) {
  await ctx.screen.closeDialogs(3);
  const ok = await ctx.need(bot, "nav", { where: { to } }, "Go to");
  await wait(ctx, 200);
  return ok;
}

// ---- the detective ------------------------------------------------------------
// Deal a whole Blade Runner and create it. Starts from wherever the wizard is.
async function dealDetective(ctx, bot) {
  if (!(await ctx.screen.waitFor("wizard-deal", null, 2500))) { await ctx.find("stall", "The wizard did not offer to deal a detective", "", bot); return false; }
  await ctx.need(bot, "wizard-deal", null, "Wizard:");
  await wait(ctx, 200);
  if (!(await ctx.need(bot, "wizard-create", null, "Wizard:"))) return false;
  await wait(ctx, 400);
  // From the cold open the app lands on the case (the button's promise); from Files, on the sheet.
  if (!(await ctx.screen.read("sheet-vitals")) && (await ctx.screen.read("play-card"))) { await ctx.screen.tap("nav", { where: { to: "detective" } }); await wait(ctx, 400); }
  const v = await ctx.screen.read("sheet-vitals");
  if (!v) { await ctx.find("stall", "Creating a Blade Runner landed on neither their sheet nor the case", "", bot); return false; }
  bot.mem.heroName = v.name;
  ctx.log(bot, `became ${v.name} (${v.nature})`);
  await readSheet(ctx, bot);
  return true;
}

// Read the sheet into the bot's memory, and referee the derived maxima.
async function readSheet(ctx, bot) {
  const v = await ctx.screen.read("sheet-vitals");
  if (!v) return null;
  const attrs = Object.fromEntries((await ctx.screen.all("attribute")).map((a) => [a.key, a.level]));
  const skills = Object.fromEntries((await ctx.screen.all("skill")).map((s) => [s.key, { level: s.level, attr: s.attr }]));
  bot.mem.sheet = { name: v.name, nature: v.nature, attrs, skills };
  bot.mem.specialties = (v.specialties || "").split(",").filter(Boolean);
  await report(ctx, bot, ref.derived({ attrs, nature: v.nature, specialties: (v.specialties || "").split(",").filter(Boolean),
    permLoss: n(v.permloss) || 0, hmax: n(v.hmax), rmax: n(v.rmax), name: v.name }));
  return v;
}

// Make this bot's detective the active one (the table's "pass the phone").
async function becomeActive(ctx, bot) {
  if (!bot.mem.heroName) return false;
  await nav(ctx, bot, "files");
  const rows = await ctx.screen.all("detective");
  const mine = rows.find((r) => r.name === bot.mem.heroName);
  if (!mine) { await ctx.find("stall", `${bot.mem.heroName} is missing from Files`, "", bot); return false; }
  if (mine.active !== "1") await ctx.need(bot, "detective", { where: { name: bot.mem.heroName } }, "Files:");
  else await ctx.need(bot, "detective", { where: { name: bot.mem.heroName } }, "Files:");
  await wait(ctx, 250);
  const v = await ctx.screen.read("sheet-vitals");
  if (!v || v.name !== bot.mem.heroName) await ctx.find("consistency", `Picked ${bot.mem.heroName} in Files, the sheet shows ${v ? v.name : "nothing"}`, "", bot);
  return true;
}

// ---- a skill roll on the sheet (table play) ------------------------------------
async function sheetRoll(ctx, bot, key) {
  const mem = bot.mem.sheet;
  const before = await ctx.screen.read("sheet-vitals");
  if (!before || before.dead === "1") return;
  if (!(await ctx.need(bot, "skill", { where: { key } }, "Roll:"))) return;
  if (!(await ctx.screen.waitFor("roll-outcome", null, 2500))) {
    // Broken or critical stress refuses the roll with a toast — that is the rule, not a stall.
    if (n(before.health) === 0) return;
    await ctx.find("stall", `Tapped ${key} on the sheet and no result appeared`, "", bot);
    return;
  }
  const o = await ctx.screen.read("roll-outcome");
  const dice = (await ctx.screen.all("die")).map((d) => ({ size: n(d.size), face: n(d.face) }));
  const expect = o.net === "0" ? ref.pool(o.attrLevel, o.skillLevel, 0) : null;
  if (mem && mem.skills[key] && mem.skills[key].level !== o.skillLevel) await ctx.find("consistency", `${key}: the sheet says ${mem.skills[key].level}, the roll used ${o.skillLevel}`, "", bot);
  await report(ctx, bot, ref.roll({ dice, succ: n(o.succ), ok: n(o.succ) >= 1, expectSizes: expect, label: `${before.name} rolls ${key}` }));
  ctx.log(bot, `${key}: ${dice.map((d) => d.face).join("/")} — ${n(o.succ) >= 1 ? "success" : "failure"}`);
  // Push a failure, by style.
  if (n(o.succ) < 1 && (await ctx.screen.has("roll-push")) && ctx.rng.chance((ctx.style(bot) || {}).push ?? 0.5)) {
    const beforeFaces = dice.map((d) => d.face);
    await ctx.need(bot, "roll-push", null, "Push:");
    await wait(ctx, 200);
    const afterFaces = (await ctx.screen.all("die")).map((d) => n(d.face));
    const p = await ctx.screen.read("roll-outcome");
    await ctx.need(bot, "roll-done", null, "Roll:");
    await wait(ctx, 200);
    const after = await ctx.screen.read("sheet-vitals");
    await report(ctx, bot, ref.push({ before: { health: n(before.health), resolve: n(before.resolve) }, after: { health: n(after.health), resolve: n(after.resolve) },
      beforeFaces, afterFaces, attr: o.attr, nature: before.nature, label: `${before.name} pushes ${key}` }));
    await report(ctx, bot, ref.roll({ dice: afterFaces.map((f, i) => ({ size: dice[i].size, face: f })), succ: n(p.succ), ok: n(p.succ) >= 1, label: `${before.name} pushes ${key}` }));
    ctx.log(bot, `pushed: ${afterFaces.join("/")}`);
  } else if (n(o.succ) >= 1 && (await ctx.screen.has("roll-push"))) {
    await ctx.verify(bot, "push.failed-only", [{ message: `${key}: a push was offered on a roll that succeeded` }]);
    await ctx.need(bot, "roll-done", null, "Roll:");
  } else await ctx.need(bot, "roll-done", null, "Roll:");
  await wait(ctx, 150);
}

// ---- guided play (▶ Play) -------------------------------------------------------
async function openPlay(ctx, bot) {
  await nav(ctx, bot, "case");
  if (await ctx.screen.waitFor("play-card", null, 2000)) return true;
  await ctx.find("stall", "The Case tab did not open guided play", "", bot);
  return false;
}
const status = async (ctx) => {
  const s = await ctx.screen.read("play-status");
  return s ? { health: n(s.health), resolve: n(s.resolve), pp: n(s.pp), timer: s.timer, shift: n(s.shift), nature: s.nature, name: s.name } : null;
};
const choices = async (ctx) => (await ctx.screen.all("play-choice")).filter((c) => !c.disabled);

// Maybe write a line in the card's writing box (the journal in play).
async function maybeWrite(ctx, bot, what) {
  if (!(await ctx.screen.has("play-write")) || !ctx.rng.chance(0.5)) return;
  const line = `${bot.mem.heroName || bot.name} writes: "${what}"`;
  await ctx.screen.type("play-write", line);
  (ctx.mem.story ||= []).push({ kind: "journal", text: line });
}

// One beat of guided play: read the card, do what the stage asks.
async function playBeat(ctx, bot) {
  const card = await ctx.screen.read("play-card");
  if (!card) { await ctx.find("stall", "No guided-play card on screen", "", bot); return; }
  const stage = card.stage;
  const opts = await choices(ctx);
  const has = (act) => opts.find((o) => o.act === act);
  const tap = async (act, where) => { ctx.log(bot, `→ ${act}${where && where.place ? " " + where.place : ""}`); const ok = await ctx.need(bot, "play-choice", { where: { act, ...(where || {}) } }, `${stage}:`); await wait(ctx, 220); return ok; };
  const story = (text) => (ctx.mem.story ||= []).push({ kind: stage, text });

  if (!opts.length) { await ctx.find("stall", `The "${stage}" card offers nothing to do`, card.text.slice(0, 120), bot); return; }

  // At 0 Health the case shows a Broken card (no rolls): rest a Shift alone.
  if (card.broken === "1") { await tap("broken-rest"); return; }
  if (has("get-case")) { await tap("get-case"); return; }
  if (stage === "briefed") {
    if (ctx.rng.chance(0.15)) { await tap("other-case"); return; }
    await tap("take-case");
    if (!(await ctx.screen.waitFor("prompt-input", null, 1500))) { await ctx.find("stall", "Taking the case did not ask for its name", "", bot); return; }
    const title = ctx.rng.pick(["Neon Ash", "Wet Static", "Glass Orchid", "Rust Hymn", "Low Tide"]);
    await ctx.screen.type("prompt-input", title);
    await ctx.need(bot, "dialog-ok", null, "Name the case:");
    await wait(ctx, 250);
    story(`${bot.mem.heroName || bot.name} takes the case "${title}".`);
    return;
  }
  if (stage === "plan") {
    const places = opts.filter((o) => o.act === "go");
    if (!places.length) { await ctx.find("stall", "Where do you go? offers no place", "", bot); return; }
    const pick = ctx.rng.pick(places);
    const before = await status(ctx);
    await tap("go", { place: pick.place });
    const t = await ctx.screen.read("play-card");
    if (!t || t.stage !== "travel") { await ctx.find("stall", `Going to ${pick.place} did not arrive`, "", bot); return; }
    if (t.cdRolled === "1") {
      await report(ctx, bot, ref.countdown({ die: t.cdDie, faces: (t.cdFaces || "").split(",").filter(Boolean).map(Number), fired: t.cdFired === "1", after: t.cdAfter }));
      if (before && t.cdDie !== before.timer) await ctx.find("consistency", `The bar showed the timer at ${before.timer}, the check rolled ${t.cdDie}`, "", bot);
      const after = await status(ctx);
      if (after && after.timer !== t.cdAfter) await ctx.find("consistency", `The Countdown left the timer at ${t.cdAfter}, the bar shows ${after.timer}`, "", bot);
    }
    story(`${bot.mem.heroName || bot.name} heads to ${pick.place}${t.cdFired === "1" ? " — trouble on the way" : ""}.`);
    return;
  }
  if (stage === "travel") { await maybeWrite(ctx, bot, "rain on the glass, nobody looks up"); await tap("go-in"); return; }
  if (stage === "here") {
    const found = n(card.found) || 0, sus = n(card.suspects) || 0;
    const want = ctx.intent(bot, ["try", "travel", ...(sus ? ["attack"] : [])]);
    if (has("accuse") && (want === "attack" || found >= 3) && ctx.rng.chance(0.6)) { await tap("accuse"); return; }
    if (found >= 3 || (want === "travel" && found >= 1)) { await tap("next-shift"); story(`${bot.mem.heroName || bot.name} ends the Shift.`); return; }
    const skills = opts.filter((o) => /^skill-/.test(o.act));
    const pick = ctx.rng.pick(skills);
    if (!pick) { await tap("next-shift"); return; }
    ctx.mem.lastRollStatus = await status(ctx);
    await tap(pick.act);
    const r = await ctx.screen.read("play-card");
    if (!r || r.stage !== "result") { await ctx.find("stall", `${pick.act} did not produce a result`, "", bot); return; }
    await refereePlayRoll(ctx, bot, r, ctx.mem.lastRollStatus);
    return;
  }
  if (stage === "result") {
    if (card.ok === "1") {
      await maybeWrite(ctx, bot, card.finds === "person" ? "owes someone, lies about it" : "points somewhere I don't like");
      story(`${bot.mem.heroName || bot.name}: ${card.title}`);
      await tap("keep");
      return;
    }
    if (has("push") && ctx.rng.chance((ctx.style(bot) || {}).push ?? 0.5)) {
      const before = await status(ctx);
      const beforeFaces = (await ctx.screen.all("die")).map((d) => n(d.face));
      await tap("push");
      const r = await ctx.screen.read("play-card");
      const afterDice = (await ctx.screen.all("die")).map((d) => ({ size: n(d.size), face: n(d.face) }));
      const after = await status(ctx);
      await report(ctx, bot, ref.push({ before, after, beforeFaces, afterFaces: afterDice.map((d) => d.face), attr: card.attr, nature: before.nature, label: `${before.name} pushes ${card.skill}` }));
      await report(ctx, bot, ref.roll({ dice: afterDice, succ: null, ok: r ? r.ok === "1" : null, label: `${before.name} pushes ${card.skill}` }));
      story(`${bot.mem.heroName || bot.name} pushes — ${r && r.ok === "1" ? "and it pays off" : "and still nothing"}.`);
      return;
    }
    if (has("let-go")) { await tap("let-go"); return; }
    await ctx.find("stall", "A failed roll offers neither a push nor a way on", "", bot);
    return;
  }
  if (stage === "accuse") {
    const before = await status(ctx);
    await tap("test");
    const after = await ctx.screen.read("play-card");
    if (!after || !after.checkFaces) { await ctx.find("stall", "The accusation was put to the test and no result was shown", "", bot); return; }
    await report(ctx, bot, ref.hypothesis({ die: card.die, faces: after.checkFaces.split(",").map(Number), sizes: after.checkSizes.split(",").map(Number),
      want: after.checkWant, pp: n(after.checkPp), before: n(after.checkPpBefore) }));
    const s2 = await status(ctx);
    if (before && s2 && s2.pp !== before.pp + n(after.checkPp)) await ctx.find("consistency", `Promotion ${before.pp} ${n(after.checkPp) >= 0 ? "+" : ""}${after.checkPp} should read ${before.pp + n(after.checkPp)}, the bar shows ${s2.pp}`, "", bot);
    story(`${bot.mem.heroName || bot.name} accuses ${card.suspect}: ${after.checkWant}.`);
    return;
  }
  if (stage === "solved") {
    await maybeWrite(ctx, bot, "it ended in the rain, the way they do");
    await tap("file");
    // Filing passes through the awards card (2026-12-31): file it as it stands.
    if ((await ctx.screen.read("play-card"))?.stage === "awards") await tap("file-awards");
    ctx.mem.stats = ctx.mem.stats || {}; ctx.mem.stats.solved = (ctx.mem.stats.solved || 0) + 1;
    story(`${bot.mem.heroName || bot.name} files the case.`);
    return;
  }
  if (stage === "awards") { await tap("file-awards"); return; }
  await ctx.find("note", `Unknown guided-play stage "${stage}"`, "", bot);
}

// The guided roll, refereed: dice ↔ stated outcome, and the Base Dice when nothing modified them.
async function refereePlayRoll(ctx, bot, r, before) {
  const dice = (await ctx.screen.all("die")).map((d) => ({ size: n(d.size), face: n(d.face) }));
  const mem = bot.mem.sheet;
  const lv = mem && mem.skills[r.skill];
  const expect = lv && mem.attrs[lv.attr] && n(r.mods) === 0 ? ref.pool(mem.attrs[lv.attr], lv.level, 0) : null;
  await report(ctx, bot, ref.roll({ dice, succ: null, ok: r.ok === "1", expectSizes: expect, label: `Guided ${r.skill}` }));
  if (r.ok !== "1" && r.canpush !== "1" && dice.some((d) => d.face !== 1 && ref.succOf(d.face) === 0))
    await ctx.verify(bot, "push.failed-only", [{ message: `Guided ${r.skill} failed with a die that could re-roll, but no push was offered` }]);
  const after = await status(ctx);
  if (before && after && (before.health !== after.health || before.resolve !== after.resolve))
    await ctx.verify(bot, "push.cost", [{ message: `An unpushed roll changed vitals (Health ${before.health}→${after.health}, Resolve ${before.resolve}→${after.resolve})` }]);
}

module.exports = { wait, nav, dealDetective, readSheet, becomeActive, sheetRoll, openPlay, playBeat, status, report };

// =====================================================================================
// Beyond the guided case: the combat tracker, the sheet's recovery/advancement/purchases,
// a chase, the GM screen and the Kit tabs. Same rule: taps and reads through tags only.
// =====================================================================================
const faces = (row) => (row && row.faces ? row.faces.split(",").filter(Boolean).map(Number) : []);
const sizes = (row) => (row && row.sizes ? row.sizes.split(",").filter(Boolean).map(Number) : []);
async function goMenu(ctx, bot, to) {
  await nav(ctx, bot, "menu");
  if (!(await ctx.screen.waitFor("menu-item", { to }, 1500))) { await ctx.find("stall", `The Menu has no ${to}`, "", bot); return false; }
  const ok = await ctx.need(bot, "menu-item", { where: { to } }, "Menu:");
  await wait(ctx, 250);
  return ok;
}
const combatants = (ctx) => ctx.screen.all("combatant");

// Set a fight up: this bot's detective (and, at a table, the others) against one or two adversaries.
async function startFight(ctx, bot, pcs) {
  if (!(await goMenu(ctx, bot, "combat"))) return false;
  if (await ctx.screen.has("combat-end")) { await ctx.need(bot, "combat-end", null, "Combat:"); await ctx.need(bot, "dialog-ok", null, "End combat:"); await wait(ctx, 200); }
  for (const p of pcs) {
    if (pcs.length > 1) await becomeActive(ctx, p);
    if (pcs.length > 1) await goMenu(ctx, bot, "combat");
    await ctx.need(p, "combat-add-pc", null, "Combat:");
    await wait(ctx, 150);
  }
  const howMany = ctx.rng.int(1, 2);
  const picked = new Set();
  for (let i = 0; i < howMany; i++) {
    await ctx.need(bot, "combat-add-npc", null, "Combat:");
    await wait(ctx, 200);
    const rows = (await ctx.screen.all("npc-pick")).filter((r) => !picked.has(r.name));
    const r = ctx.rng.pick(rows);
    if (!r) { await ctx.find("stall", "The adversary list is empty", "", bot); return false; }
    picked.add(r.name);
    await ctx.need(bot, "npc-pick", { where: { key: r.key } }, "Add adversary:");
    await wait(ctx, 200);
    const row = (await combatants(ctx)).find((c) => c.name === r.name);
    if (!row || n(row.health) !== n(r.health)) await ctx.find("consistency", `${r.name} listed with Health ${r.health}, entered the fight with ${row ? row.health : "nothing"}`, "", bot);
  }
  await ctx.need(bot, "combat-draw", null, "Combat:");
  await wait(ctx, 250);
  const all = await combatants(ctx);
  await report(ctx, bot, ref.initiative(all.map((c) => n(c.card))));
  const sortedCards = all.map((c) => n(c.card));
  await ctx.verify(bot, "combat.initiative", (sortedCards.join() !== [...sortedCards].sort((a, b) => a - b).join()) ? [{ message: `The turn order is not lowest card first: ${sortedCards.join(", ")}` }] : []);
  const actor = all.find((c) => c.turn === "1");
  await ctx.verify(bot, "combat.initiative", (!actor || n(actor.card) !== Math.min(...sortedCards)) ? [{ message: `The lowest card (#${Math.min(...sortedCards)}) should act first, the tracker has ${actor ? actor.name + " #" + actor.card : "no one"} acting` }] : []);
  // A PC in the tracker is the sheet's own Health.
  for (const p of pcs) {
    const row = all.find((c) => c.name === p.mem.heroName);
    if (p.mem.lastVitals && row && n(row.health) !== p.mem.lastVitals.health) await ctx.find("consistency", `${p.mem.heroName}: the sheet says Health ${p.mem.lastVitals.health}, the tracker ${row.health}`, "", bot);
  }
  ctx.log(bot, `fight: ${all.map((c) => `${c.name} #${c.card}`).join(", ")}`);
  return true;
}

// One turn: whoever is acting attacks someone on the other side (if they can), then Next turn.
async function fightTurn(ctx, bot, pcNames) {
  const all = await combatants(ctx);
  const actor = all.find((c) => c.turn === "1");
  const status = await ctx.screen.read("combat-status");
  if (!actor || !status) { await ctx.find("stall", "No one is acting in the fight", "", bot); return "stop"; }
  const foes = all.filter((c) => (actor.kind === "pc" ? c.kind === "npc" : c.kind === "pc") && c.dead !== "1");
  const standing = (side) => all.filter((c) => c.kind === side && n(c.health) > 0 && c.dead !== "1");
  if (!standing("npc").length || !standing("pc").length) return "over";
  if (actor.dead !== "1" && n(actor.health) > 0 && foes.length) {
    const target = ctx.rng.pick(foes.filter((f) => n(f.health) > 0)) || ctx.rng.pick(foes);
    await attack(ctx, bot, actor, target, pcNames);
  } else if (actor.dying === "1" && (await ctx.screen.has("death-save", { name: actor.name }))) {
    await ctx.need(bot, "death-save", { where: { name: actor.name } }, "Dying:");
    await wait(ctx, 250);
    if (await ctx.screen.has("roll-done")) await ctx.need(bot, "roll-done", null, "Death save:");
    await ctx.screen.closeDialogs(2);
  }
  // Next turn: the next card acts; after the last, a new Round.
  const order = (await combatants(ctx)).map((c) => c.name);
  const idx = order.indexOf(actor.name);
  await ctx.need(bot, "combat-next", null, "Combat:");
  await wait(ctx, 200);
  const after = await combatants(ctx), st2 = await ctx.screen.read("combat-status");
  const wantNext = order[(idx + 1) % order.length];
  const nowActing = after.find((c) => c.turn === "1");
  await ctx.verify(bot, "combat.initiative", (nowActing && nowActing.name !== wantNext) ? [{ message: `After ${actor.name}, ${wantNext} should act; the tracker has ${nowActing.name}` }] : []);
  await ctx.verify(bot, "combat.initiative", (idx === order.length - 1 && n(st2.round) !== n(status.round) + 1) ? [{ message: `After the last card the Round should become ${n(status.round) + 1}, it shows ${st2.round}` }] : []);
  return "on";
}

async function attack(ctx, bot, actor, target, pcNames) {
  if (!(await ctx.need(bot, "combatant-attack", { where: { name: actor.name } }, "Attack:"))) return;
  await wait(ctx, 200);
  const picks = (await ctx.screen.all("weapon-pick")).filter((w) => w.damage !== undefined && w.damage !== "");
  const armed = picks.filter((w) => w.armed === "1");
  const pool = armed.length ? armed : picks;
  const w = ctx.rng.chance(0.25) ? ctx.rng.pick(pool.filter((x) => x.kind === "melee")) || ctx.rng.pick(pool) : ctx.rng.pick(pool.filter((x) => x.kind === "ranged")) || ctx.rng.pick(pool);
  if (!w) { await ctx.find("stall", `${actor.name} has no weapon to attack with`, "", bot); await ctx.screen.closeDialogs(2); return; }
  await ctx.need(bot, "weapon-pick", { where: { key: w.key } }, "Weapon:");
  await wait(ctx, 200);
  if (w.kind === "melee" && (await ctx.screen.waitFor("melee-target", { name: target.name }, 600))) {
    await ctx.need(bot, "melee-target", { where: { name: target.name } }, "Close combat:");
    await wait(ctx, 200);
  }
  if (w.kind === "ranged" && (await ctx.screen.has("attack-target", { name: target.name })))
    await ctx.need(bot, "attack-target", { where: { name: target.name } }, "Target:");
  const before = Object.fromEntries((await combatants(ctx)).map((c) => [c.name, n(c.health)]));
  if (!(await ctx.screen.waitFor("attack-go", null, 1500))) {
    const dlg = await ctx.screen.read("dialog");
    await ctx.find("stall", `${actor.name} picked ${w.key} (${w.kind}) and got no Attack button`, `dialog: ${dlg ? dlg.title : "none"}`, bot);
    await ctx.screen.closeDialogs(3); return;
  }
  await ctx.need(bot, "attack-go", null, "Attack:");
  await wait(ctx, 250);
  const rows = await ctx.screen.all("dice-row");
  const att = rows.find((r) => r.side === "attack"), def = rows.find((r) => r.side === "defend"), arm = rows.find((r) => r.side === "armor");
  const armorRead = await ctx.screen.read("armor-roll");
  const dmgRow = await ctx.screen.read("attack-damage");
  const crit = await ctx.screen.read("crit-roll");
  // Killer belongs to the attacker's own sheet — whichever seat plays them.
  const owner = ctx.bots.find((b) => b.mem.heroName === actor.name);
  const killer = actor.kind === "pc" && ((owner || bot).mem.specialties || []).includes("killer");
  const label = `${actor.name} → ${w.key}`;
  if (w.kind === "ranged") {
    const o = await ctx.screen.read("roll-outcome");
    if (!o) { await ctx.find("stall", `${label}: no result`, "", bot); await ctx.screen.closeDialogs(2); return; }
    await report(ctx, bot, ref.roll({ dice: faces(att).map((f, i) => ({ size: sizes(att)[i], face: f })), succ: n(o.succ), ok: n(o.succ) >= 1, label }));
    await report(ctx, bot, ref.hit({ kind: "ranged", margin: n(o.succ), attFaces: faces(att), wdamage: n(o.wdamage), critDie: o.critdie, type: o.type,
      armor: armorRead ? { rating: armorRead.rating, faces: faces(arm), sizes: sizes(arm) } : null, final: dmgRow ? n(dmgRow.final) : (n(o.succ) >= 1 && !armorRead ? null : null),
      critOffered: !!crit, critDice: crit ? n(crit.ndice) : null, killer, label }));
  } else {
    const m = await ctx.screen.read("melee-result");
    if (!m) { await ctx.find("stall", `${label}: no result`, "", bot); await ctx.screen.closeDialogs(2); return; }
    const attSucc = ref.succOf, A = faces(att), Dd = faces(def);
    const margin = m.winner === "defender" ? n(m.def) - n(m.att) : n(m.att) - n(m.def);
    if (n(m.att) !== A.reduce((s, f) => s + attSucc(f), 0) || n(m.def) !== Dd.reduce((s, f) => s + attSucc(f), 0))
      await ctx.verify(bot, "combat.opposed-melee", [{ message: `${label}: the dice make ${A.reduce((s, f) => s + attSucc(f), 0)}–${Dd.reduce((s, f) => s + attSucc(f), 0)}, the app scored ${m.att}–${m.def}` }]);
    const wantWinner = n(m.att) > n(m.def) ? "attacker" : n(m.def) > n(m.att) ? "defender" : "tie";
    await ctx.verify(bot, "combat.opposed-melee", (m.winner !== wantWinner) ? [{ message: `${label}: ${m.att}–${m.def} is a ${wantWinner === "tie" ? "tie (no hit)" : wantWinner + " win"}, the app says ${m.winner}` }] : []);
    if (m.winner !== "tie")
      await report(ctx, bot, ref.hit({ kind: "melee", margin: null, attFaces: m.winner === "defender" ? Dd : A, defFaces: m.winner === "defender" ? A : Dd, wdamage: n(m.wdamage),
        // A crit is the attacker's: two successes over the defender with a Crushing/Piercing weapon.
        critDie: m.winner === "attacker" ? m.critdie : null, type: m.winner === "attacker" ? m.type : null,
        armor: armorRead ? { rating: armorRead.rating, faces: faces(arm), sizes: sizes(arm) } : null, final: dmgRow ? n(dmgRow.final) : null,
        critOffered: !!crit, critDice: crit ? n(crit.ndice) : null, killer, label: `${label} (${margin} over)` }));
  }
  // Apply the damage, then check the target's Health.
  if (dmgRow && (await ctx.screen.has("apply-damage"))) {
    await ctx.need(bot, "apply-damage", null, "Damage:");
    await wait(ctx, 200);
    if (crit && ctx.rng.chance(0.5)) {/* leave the crit unrolled half the time: rolling it is a choice */}
    await ctx.need(bot, "roll-done", null, "Attack:");
    await wait(ctx, 200);
    const after = (await combatants(ctx)).find((c) => c.name === dmgRow.target);
    if (after) await report(ctx, bot, ref.damageApplied({ before: before[dmgRow.target], dmg: n(dmgRow.final), after: n(after.health), label: `${label} on ${dmgRow.target}` }));
    if (pcNames.includes(dmgRow.target)) (ctx.mem.pcHits ||= []).push(dmgRow.target);
    (ctx.mem.story ||= []).push({ kind: "fight", text: `${actor.name} hits ${dmgRow.target} for ${dmgRow.final}.` });
  } else {
    await ctx.need(bot, "roll-done", null, "Attack:");
  }
  await wait(ctx, 150);
  await ctx.screen.closeDialogs(2);
}

async function endFight(ctx, bot) {
  if (!(await ctx.screen.has("combat-end"))) return;
  await ctx.need(bot, "combat-end", null, "Combat:");
  await ctx.need(bot, "dialog-ok", null, "End combat:");
  await wait(ctx, 200);
}

// The sheet after a fight: the PC's Health there equals the tracker's last word.
async function vitals(ctx, bot) {
  await nav(ctx, bot, "detective");
  const v = await ctx.screen.read("sheet-vitals");
  if (!v) return null;
  const out = { name: v.name, health: n(v.health), hmax: n(v.hmax), resolve: n(v.resolve), rmax: n(v.rmax), pp: n(v.pp), humanity: n(v.humanity),
    chinyen: n(v.chinyen), shifts: n(v.shifts), limit: n(v.limit), items: n(v.items), nature: v.nature, specialties: (v.specialties || "").split(",").filter(Boolean), dead: v.dead === "1" };
  bot.mem.lastVitals = out; bot.mem.specialties = out.specialties;
  return out;
}

async function rest(ctx, bot, kind) {
  const before = await vitals(ctx, bot);
  if (!before || before.dead) return;
  const tag = kind === "downtime" ? (ctx.rng.chance(0.3) ? "downtime-care" : "downtime-shift") : "investigation-shift";
  if (!(await ctx.need(bot, tag, null, "Recovery:"))) return;
  await wait(ctx, 250);
  // A Shift can owe a death save — answer it like a player would.
  while (await ctx.screen.has("roll-done")) { await ctx.need(bot, "roll-done", null, "Shift:"); await wait(ctx, 150); }
  await ctx.screen.closeDialogs(2);
  const after = await vitals(ctx, bot);
  if (tag === "investigation-shift") await report(ctx, bot, ref.investigation({ before, after, married: before.specialties.includes("married_to_the_job"), label: `${before.name}: Investigation Shift` }));
  else await report(ctx, bot, ref.downtime({ before, after, nature: before.nature, care: tag === "downtime-care", hmax: after.hmax, rmax: after.rmax, label: `${before.name}` }));
  (ctx.mem.story ||= []).push({ kind: "rest", text: `${before.name} takes ${tag.replace(/-/g, " ")}.` });
  (ctx.mem.stats ||= {}).shifts = (ctx.mem.stats.shifts || 0) + 1;
}

async function advance(ctx, bot) {
  const v = await vitals(ctx, bot);
  if (!v || v.dead) return;
  if (v.pp >= 5 && (await ctx.screen.has("learn-specialty"))) {
    await ctx.need(bot, "learn-specialty", null, "Advancement:");
    await wait(ctx, 200);
    const pick = ctx.rng.pick(await ctx.screen.all("specialty-pick"));
    if (pick) {
      await ctx.need(bot, "specialty-pick", { where: { key: pick.key } }, "Specialty:");
      await wait(ctx, 200);
      const a = await vitals(ctx, bot);
      await report(ctx, bot, ref.specialty({ before: v.pp, after: a.pp, label: `${v.name} learns ${pick.key}` }));
      await ctx.verify(bot, "advance.specialty", (!a.specialties.includes(pick.key)) ? [{ message: `${v.name} paid for ${pick.key} and does not have it` }] : []);
      (ctx.mem.stats ||= {}).specialties = (ctx.mem.stats.specialties || 0) + 1;
    } else await ctx.screen.closeDialogs(2);
  }
  const v2 = await vitals(ctx, bot);
  if (v2.humanity >= 5 && (await ctx.screen.has("raise-skill"))) {
    await ctx.need(bot, "raise-skill", null, "Advancement:");
    await wait(ctx, 200);
    const rows = (await ctx.screen.all("skill-raise")).filter((r) => !r.disabled);
    const pick = ctx.rng.pick(rows);
    if (pick) {
      await ctx.need(bot, "skill-raise", { where: { key: pick.key } }, "Raise:");
      await wait(ctx, 200);
      const a = await vitals(ctx, bot);
      const to = (await ctx.screen.read("skill", { key: pick.key }))?.level;
      await report(ctx, bot, ref.skillStep({ from: pick.level, to, cost: n(pick.cost), before: v2.humanity, after: a.humanity, label: `${v2.name} raises ${pick.key}` }));
      (ctx.mem.stats ||= {}).skillSteps = (ctx.mem.stats.skillSteps || 0) + 1;
    } else await ctx.screen.closeDialogs(2);
  }
}

async function buy(ctx, bot) {
  const v = await vitals(ctx, bot);
  if (!v || v.dead) return;
  if (!(await ctx.need(bot, "acquire-gear", null, "Inventory:"))) return;
  await wait(ctx, 200);
  // Every listed item: the roll flag must follow the availability tier.
  const all = await ctx.page.$$eval('[data-bot="gear-pick"]', (els) => els.map((e) => ({ key: e.dataset.botKey, avail: e.dataset.botAvail, roll: e.dataset.botRoll, cost: e.dataset.botCost })));
  for (const g of all) await report(ctx, bot, ref.purchaseTier({ avail: g.avail, rollFlag: g.roll === "1", label: g.key }));
  const affordable = all.filter((g) => g.roll === "0" && g.cost !== "" && Number(g.cost) <= Math.max(v.pp, v.chinyen) && Number(g.cost) > 0);
  const g = ctx.rng.pick(affordable);
  if (!g) { await ctx.screen.closeDialogs(2); return; }
  // Items live in folded groups: open the one holding it.
  await ctx.page.evaluate((key) => { const b = document.querySelector(`[data-bot="gear-pick"][data-bot-key="${key}"]`); const d = b && b.closest("details"); if (d) d.open = true; }, g.key);
  await ctx.need(bot, "gear-pick", { where: { key: g.key } }, "Acquire:");
  await wait(ctx, 200);
  const src = v.chinyen >= Number(g.cost) ? "market" : "lapd";
  await ctx.need(bot, "gear-source", { where: { key: src } }, "Acquire:");
  await wait(ctx, 120);
  const b = await ctx.screen.read("gear-buy");
  if (!b) { await ctx.find("stall", `${g.key}: no way to buy it`, "", bot); await ctx.screen.closeDialogs(2); return; }
  if (b.disabled) { await ctx.screen.closeDialogs(2); return; }
  await ctx.need(bot, "gear-buy", null, "Acquire:");
  await wait(ctx, 250);
  const a = await vitals(ctx, bot);
  const cur = b.currency === "promotionPoints" ? "pp" : "chinyen";
  await ctx.verify(bot, "gear.buy", (a[cur] !== v[cur] - n(b.pay)) ? [{ message: `Bought ${g.key} for ${b.pay}: ${cur} should go ${v[cur]} → ${v[cur] - n(b.pay)}, the sheet shows ${a[cur]}` }] : []);
  await ctx.verify(bot, "gear.buy", (a.items !== v.items + 1) ? [{ message: `Bought ${g.key}: the inventory should grow by one, it went ${v.items} → ${a.items}` }] : []);
  (ctx.mem.stats ||= {}).purchases = (ctx.mem.stats.purchases || 0) + 1;
}

async function chase(ctx, bot) {
  if (!(await goMenu(ctx, bot, "combat"))) return;
  if (await ctx.screen.has("chase-end")) { await ctx.need(bot, "chase-end", null, "Chase:"); await wait(ctx, 150); }
  await ctx.need(bot, "chase-setup", null, "Chase:");
  await wait(ctx, 120);
  await ctx.need(bot, "chase-env", { where: { key: "foot" } }, "Chase:");
  const start = ctx.rng.int(1, 3);
  await ctx.need(bot, "chase-dist", { where: { idx: String(start) } }, "Chase:");
  await ctx.need(bot, "chase-start", null, "Chase:");
  await wait(ctx, 200);
  for (let round = 0; round < 6; round++) {
    const st = await ctx.screen.read("chase-status");
    if (!st) { await ctx.find("stall", "The chase did not start", "", bot); return; }
    for (const side of ["prey", "pursuer"]) {
      const opts = await ctx.screen.all("chase-maneuver", { side });
      const m = ctx.rng.pick(opts);
      if (m) await ctx.need(bot, "chase-maneuver", { where: { side, name: m.name } }, "Maneuver:");
    }
    await ctx.need(bot, "chase-obstacle", null, "Chase:");
    await wait(ctx, 150);
    const o = await ctx.screen.read("chase-status");
    await report(ctx, bot, ref.obstacle({ roll: n(o.obstacleRoll), die: n(o.obstacleDie) }));
    const closer = ctx.rng.chance(0.5);
    const d0 = n(o.dist);
    await ctx.need(bot, closer ? "chase-closer" : "chase-farther", null, "Chase:");
    await wait(ctx, 150);
    const s2 = await ctx.screen.read("chase-status");
    const want = closer ? Math.max(-1, d0 - 1) : Math.min(n(o.ranges), d0 + 1);
    await ctx.verify(bot, "chase.distance", (n(s2.dist) !== want) ? [{ message: `Distance ${d0} moved ${closer ? "closer" : "farther"} should be ${want}, the chase shows ${s2.dist}` }] : []);
    const caught = await ctx.screen.has("chase-caught");
    await ctx.verify(bot, "chase.distance", ((n(s2.dist) <= 0) !== caught) ? [{ message: `At distance ${s2.dist} the prey is ${n(s2.dist) <= 0 ? "caught (Engaged)" : "not caught"}, the card ${caught ? "says caught" : "does not"}` }] : []);
    if (n(s2.dist) <= 0 || n(s2.dist) >= n(o.ranges)) { (ctx.mem.story ||= []).push({ kind: "chase", text: n(s2.dist) <= 0 ? "The chase ends: caught." : "The chase ends: they got away." }); break; }
    await ctx.need(bot, "chase-next", null, "Chase:");
    await wait(ctx, 150);
  }
  await ctx.need(bot, "chase-end", null, "Chase:");
  (ctx.mem.stats ||= {}).chases = (ctx.mem.stats.chases || 0) + 1;
}

// The GM screen: turned on in Settings, its party panel must agree with every sheet, and its
// −1/+1 must land on the sheet within the track.
async function gmCheck(ctx, bot, names) {
  if (!(await goMenu(ctx, bot, "settings"))) return;
  const t = await ctx.screen.read("setting-toggle", { key: "gm" });
  if (!t) { await ctx.find("stall", "Settings has no GM screen switch", "", bot); return; }
  if (t.on !== "1") { await ctx.screen.tap("setting-toggle", { where: { key: "gm" } }); await wait(ctx, 300); }
  if (!(await goMenu(ctx, bot, "gm"))) return;
  if (!(await ctx.screen.has("tab", { key: "play" }))) { await ctx.find("stall", "The GM screen has no Play tab", "", bot); return; }
  await ctx.need(bot, "tab", { where: { key: "play" } }, "GM:");
  await wait(ctx, 200);
  const rows = await ctx.screen.all("gm-party");
  for (const name of names) if (!rows.find((r) => r.name === name)) await ctx.find("consistency", `${name} is missing from the GM party panel`, "", bot);
  const who = ctx.rng.pick(rows);
  if (!who) return;
  const act = ctx.rng.pick(["hp-down", "hp-up", "res-down", "res-up"]);
  await ctx.need(bot, "gm-adjust", { where: { name: who.name, act } }, "GM:");
  await wait(ctx, 200);
  const after = (await ctx.screen.all("gm-party")).find((r) => r.name === who.name);
  const track = act.startsWith("hp") ? ["health", "hmax"] : ["resolve", "rmax"];
  const want = act.endsWith("down") ? Math.max(0, n(who[track[0]]) - 1) : Math.min(n(who[track[1]]), n(who[track[0]]) + 1);
  await ctx.verify(bot, "vitals.floor", (n(after[track[0]]) !== want) ? [{ message: `GM ${act} on ${who.name}: ${track[0]} should be ${want}, the panel shows ${after[track[0]]}` }] : []);
  ctx.mem.gmTouched = { name: who.name, [track[0]]: n(after[track[0]]) };
  (ctx.mem.stats ||= {}).gm = (ctx.mem.stats.gm || 0) + 1;
}

// The Kit tabs drive the same case: every suspect ▶ Play is following is a lead on Leads at the
// same rating, and every find sits on the Case Board.
async function kitCheck(ctx, bot) {
  if (!(await openPlay(ctx, bot))) return;
  const card = await ctx.screen.read("play-card");
  if (!card) return;
  const sus = (card.suspectList || "").split("|").filter(Boolean).map((x) => { const [name, die] = x.split("="); return { name, die }; });
  const clues = n(card.clues) || 0;
  // Open the Kit, then Leads and Board.
  if (await ctx.screen.has("tab", { key: "leads" })) await ctx.need(bot, "tab", { where: { key: "leads" } }, "Kit:");
  else {
    await ctx.page.evaluate(() => document.querySelector(".vn__kit:not(.vn__book)")?.click());
    await wait(ctx, 250);
    if (!(await ctx.screen.waitFor("tab", { key: "leads" }, 1500))) { await ctx.find("stall", "The Kit did not open the Solo tabs", "", bot); return; }
    await ctx.need(bot, "tab", { where: { key: "leads" } }, "Kit:");
  }
  await wait(ctx, 200);
  const leads = await ctx.screen.all("lead");
  for (const s of sus) {
    const l = leads.find((x) => x.theory === `${s.name} did it`);
    if (!l) await ctx.find("consistency", `▶ Play follows ${s.name}, Leads has no hypothesis for them`, "", bot);
    else if (l.die !== s.die) await ctx.find("consistency", `${s.name}: ▶ Play rates the hunch ${s.die}, Leads ${l.die}`, "", bot);
  }
  await ctx.need(bot, "tab", { where: { key: "board" } }, "Kit:");
  await wait(ctx, 200);
  const boxes = await ctx.screen.all("board-box");
  const want = Math.min(20, sus.length + clues);
  if (boxes.length < want) await ctx.find("consistency", `▶ Play has ${sus.length} suspects and ${clues} clues; the Case Board holds ${boxes.length} boxes`, "", bot);
  await ctx.need(bot, "tab", { where: { key: "play" } }, "Kit:");
  await wait(ctx, 150);
  (ctx.mem.stats ||= {}).kit = (ctx.mem.stats.kit || 0) + 1;
}

// The GM hands out session awards (Rewards…): +5 Promotion and +5 Humanity to one detective, so
// the advancement costs can be spent and refereed.
async function gmReward(ctx, bot, name) {
  if (!(await goMenu(ctx, bot, "gm"))) return false;
  await ctx.need(bot, "tab", { where: { key: "play" } }, "GM:");
  await wait(ctx, 150);
  const before = (await ctx.screen.all("gm-party")).find((r) => r.name === name);
  if (!before) return false;
  await ctx.need(bot, "gm-adjust", { where: { name, act: "rewards" } }, "GM:");
  await wait(ctx, 150);
  for (let i = 0; i < 5; i++) { await ctx.need(bot, "reward", { where: { key: "promotionPoints", dir: "up" } }, "Rewards:"); await ctx.need(bot, "reward", { where: { key: "humanityPoints", dir: "up" } }, "Rewards:"); }
  await ctx.need(bot, "roll-done", null, "Rewards:");
  await wait(ctx, 200);
  const after = (await ctx.screen.all("gm-party")).find((r) => r.name === name);
  if (n(after.pp) !== n(before.pp) + 5) await ctx.find("consistency", `Five Promotion awards took ${name} from ${before.pp} to ${after.pp}`, "", bot);
  return true;
}

module.exports = Object.assign(module.exports, { goMenu, gmReward, startFight, fightTurn, endFight, vitals, rest, advance, buy, chase, gmCheck, kitCheck });
