/* blade-runner flows — how a bot does each thing in this app, through data-bot tags only (taps and
   reads, never the app's own code). index.js strings these together into a session.            */
const ref = require("./referee");
const wait = (ctx, ms = 120) => ctx.page.waitForTimeout(ms);
const n = ref.num;

// Report every finding a referee check returned.
async function report(ctx, bot, list) { for (const f of list) await ctx.find(f.type, f.message, f.detail, bot); }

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
  const v = await ctx.screen.read("sheet-vitals");
  if (!v) { await ctx.find("stall", "Creating a Blade Runner did not land on their sheet", "", bot); return false; }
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
    await ctx.find("rules", `${key}: a push was offered on a roll that succeeded`, "", bot);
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
    ctx.mem.stats = ctx.mem.stats || {}; ctx.mem.stats.solved = (ctx.mem.stats.solved || 0) + 1;
    story(`${bot.mem.heroName || bot.name} files the case.`);
    return;
  }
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
    await ctx.find("rules", `Guided ${r.skill} failed with a die that could re-roll, but no push was offered`, "", bot);
  const after = await status(ctx);
  if (before && after && (before.health !== after.health || before.resolve !== after.resolve))
    await ctx.find("rules", `An unpushed roll changed vitals (Health ${before.health}→${after.health}, Resolve ${before.resolve}→${after.resolve})`, "", bot);
}

module.exports = { wait, nav, dealDetective, readSheet, becomeActive, sheetRoll, openPlay, playBeat, status, report };
