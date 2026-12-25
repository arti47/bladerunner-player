/* The human campaign of the tour (see tour.js). Each chapter is one ctx.act; a chapter that breaks
   reports a stall and the tour goes on to the next. */
const F = require("./flows");
const ref = require("./referee");
const T = require("./tour");
const n = ref.num;
const { press, hasBtn, dice, outcome, sheet, toSheet, fmt, succ, closeAll, step, chapter, cover, wait, kitTab, lastResult, oracleDice } = T;
const rep = (ctx, bot, list) => F.report(ctx, bot, list);
const S = (ctx) => (ctx.mem.tour ||= {});

// ---- 1. Cold open and a dealt detective ---------------------------------------------------------
async function opening(ctx, bot) {
  chapter(ctx, "A fresh install", "The app opens on the city, with nothing set up. One button starts the game.");
  await wait(ctx, 400);
  await step(ctx, { title: "The cold open", story: "Rain on a skyline that isn't any real city. Dispatch has a case. There is no menu to read first — one button: Just start playing.", ids: ["cold-open"] });
  await ctx.need(bot, "just-play", null, "Cold open:");
  await wait(ctx, 400);
  await step(ctx, { title: "Step 1 of the wizard", story: "Just start playing turned Solo Mode on and, with no detective on this phone yet, opened the creation wizard. The top of step 1 offers to deal a whole detective.", rule: "Creation follows the book's 15 steps (§3.5); the wizard folds them into ten screens." });
  await ctx.need(bot, "wizard-deal", null, "Wizard:");
  await wait(ctx, 300);
  // A human campaign: re-deal the Nature card until it lands Human (the D6 decides, 1–3 Human).
  let tries = 0;
  while (tries < 12 && /Replicant/.test(await ctx.page.$eval(".hand", (e) => e.textContent).catch(() => ""))) { await press(ctx, "Re-deal Nature"); tries++; }
  await step(ctx, { title: "The dealt hand", story: `The deal rolls every table in order — nature, archetype, years on the force, then spends the budgets legally — and lays the detective out as eight cards.${tries ? ` The Nature card came up Replicant; this campaign wants a human, so it was re-dealt ${tries} time${tries === 1 ? "" : "s"} (every re-deal is a fresh D6).` : ""}`, rule: "Nature: D6, 1–3 Human, 4–6 Replicant. Re-dealing a card keeps everything upstream and re-rolls what depends on it, so the hand stays legal.", ids: ["wizard-deal", ...(tries ? ["wizard-redeal"] : [])] });
  await press(ctx, "Re-deal Look & home");
  await press(ctx, "Re-deal Key memory");
  await step(ctx, { title: "Re-dealing single cards", story: "Re-dealt the look (appearance, signature item, home) and the key memory. Each card rolls only its own tables.", rule: "Key memory is five tables (when, where, who, what, how it felt). Home is a D12 (1–4: the LAPD apartment in Sector 5).", ids: ["wizard-redeal", "wizard-rolls"] });
  await ctx.need(bot, "wizard-create", null, "Wizard:");
  await wait(ctx, 500);
  if (!(await sheet(ctx))) { await ctx.screen.tap("nav", { where: { to: "detective" } }); await wait(ctx, 400); }   // from the cold open it lands on the case
  const v = await sheet(ctx);
  if (!v) { await ctx.find("stall", "Creating the detective opened neither the sheet nor the case", "", bot); return false; }
  bot.mem.heroName = v.name;
  await F.readSheet(ctx, bot);
  const attrs = Object.fromEntries(v.attrs.split(",").map((x) => x.split("=")));
  const skills = Object.fromEntries(v.skills.split(",").map((x) => x.split("=")));
  await rep(ctx, bot, ref.creation({ years: v.years, nature: v.nature, attrs, skills, specialties: (v.specialties || "").split(",").filter(Boolean), pp: v.pp, label: v.name }));
  S(ctx).attrs = attrs; S(ctx).skills = skills;
  await step(ctx, { title: `${v.name}, ${v.nature}`, story: `${v.name} is issued an LAPD ID card: ${v.years}, ${v.archetype.replace(/_/g, " ")}. Health ${v.hmax}, Resolve ${v.rmax}; ${v.pp} Promotion Point${v.pp === 1 ? "" : "s"}, ${v.chinyen} Chinyen.`, rule: `Health = (STR die + AGI die) ÷ 4 rounded up; Resolve = (INT die + EMP die) ÷ 4 rounded up (§3.3). ${ref.YEARS[v.years] ? `${v.years}: +${ref.YEARS[v.years][0]} attribute and +${ref.YEARS[v.years][1]} skill increases, ${ref.YEARS[v.years][2]} specialties, Promotion D${ref.YEARS[v.years][3]}.` : ""} The referee re-derived all of it from the sheet.`, ids: ["creation-budget", "start-points", "derived"] });
  return true;
}

// ---- 2. Settings, reference, quick tools ---------------------------------------------------------
async function reference(ctx, bot) {
  chapter(ctx, "Settings and reference", "Before the first case: how the app can look, where the rules live, and the shortcuts.");
  await F.goMenu(ctx, bot, "settings");
  await press(ctx, "Light"); await wait(ctx, 300);
  await step(ctx, { title: "Noir by day", story: "Settings ▸ Appearance: the light theme — warm paper, slate ink. The walkthrough is shot in the dark theme, the app's primary look, so it goes straight back.", ids: ["settings-theme"] });
  await press(ctx, "Dark");
  await press(ctx, "Text size 130%"); await wait(ctx, 200); await press(ctx, "Text size 100%");
  cover(ctx, "settings-text");
  await T.setToggle(ctx, bot, "veteran", true);
  await T.setToggle(ctx, bot, "guidance", false); await T.setToggle(ctx, bot, "guidance", true);
  await step(ctx, { title: "Rookie or Veteran", story: "Veteran interface on: the Solo tabs and the status line stay on screen during play. Text size and the guidance notes switch here too. Back to Rookie for the case — the scene-first view.", ids: ["settings-veteran", "settings-guidance", "settings-text"] });
  await T.setToggle(ctx, bot, "veteran", false);
  if (await press(ctx, /^Keyboard shortcuts/, { optional: true })) { await step(ctx, { title: "Keyboard shortcuts", story: "On a keyboard: [ ] step through tabs, / jumps to search, ? lists the keys, Ctrl+K opens the palette, 1–9 press a guided choice.", ids: ["shortcuts"] }); await closeAll(ctx); }
  await F.goMenu(ctx, bot, "rules");
  const search = ctx.page.locator('input[type="search"]:visible').first();
  await search.fill("push").catch(() => {});
  await wait(ctx, 300);
  await step(ctx, { title: "The Rules Library", story: "Search-first: typing \"push\" pulls the glossary meaning, the rule and every place it applies. Nothing is listed until you search or pick a topic.", ids: ["rules-search"] });
  await search.fill("").catch(() => {});
  await press(ctx, /^Critical Injuries\d*$/, { optional: true });
  await wait(ctx, 250);
  await step(ctx, { title: "A topic: critical injuries", story: "The Critical Injuries topic lists both D12 tables — Crushing and Piercing — with which entries are lethal, their death-save interval and how long they take to heal.", rule: "Crushing 12 and Piercing 8, 10 and 12 kill outright (§3.7).", ids: ["rules-topic"] });
  await F.goMenu(ctx, bot, "tutorial");
  for (const key of ["basics", "solo", "board", "cheat"]) if (await ctx.screen.has("tab", { key })) { await ctx.screen.tap("tab", { where: { key } }); await wait(ctx, 150); }
  if (await ctx.screen.has("tab", { key: "cheat" })) { await ctx.screen.tap("tab", { where: { key: "cheat" } }); await wait(ctx, 250); }
  await step(ctx, { title: "How to Play", story: "The tutorial opens with what a roleplaying game is, then walks the setup, the solo loop and the Case Board; the cheat sheet draws the dice pool and the push from the live rules data.", ids: ["tutorial"] });
  // Quick roll and the palette.
  await toSheet(ctx, bot);
  if (await press(ctx, "Quick roll — pick a skill", { optional: true })) {
    await wait(ctx, 250);
    await step(ctx, { title: "Quick roll", story: "The floating dice button rolls any skill from any screen — the list marks key skills ★ and trained ones •.", ids: ["quick-roll"] });
    await closeAll(ctx);
  }
  await ctx.page.keyboard.press("Control+k"); await wait(ctx, 300);
  if (await ctx.screen.has("dialog")) { await ctx.page.keyboard.type("Board"); await wait(ctx, 250); await step(ctx, { title: "Ctrl+K", story: "The command palette reaches every screen, Solo tab, skill roll and meaning table by typing.", ids: ["palette"] }); await closeAll(ctx); }
  return true;
}

// ---- 3. The first case, guided -------------------------------------------------------------------
async function guidedCase(ctx, bot, { maxBeats = 70, wantSolve = true, title = "Case one — guided play" } = {}) {
  chapter(ctx, title, "▶ Play is the default way in. One card at a time: where you are, what happened, and two to four things to do. Underneath it drives the official Solo Mode machinery.");
  await F.openPlay(ctx, bot);
  const seen = new Set();
  let nb = false, idea = false;
  for (let k = 0; k < maxBeats; k++) {
    const card = await ctx.screen.read("play-card");
    if (!card) break;
    const st = card.stage;
    const opts = (await ctx.screen.all("play-choice")).filter((c) => !c.disabled);
    // Optional beats the tour wants once: an idea from the Meaning Tables, and the notebook.
    if (!idea && opts.some((o) => o.act === "idea")) {
      await ctx.need(bot, "play-choice", { where: { act: "idea" } }, "Idea:"); await wait(ctx, 250); idea = true;
      await step(ctx, { title: "Give me an idea", story: `Stuck for what the place looks like, ${bot.mem.heroName} asks the Meaning Tables. Two words come back as a prompt on the card, and into the notes.`, rule: "House aid, not canon: six two-column D100 tables of original words. They award nothing.", ids: ["idea", "meaning"] });
      continue;
    }
    const nSus = (card.suspectList || "").split("|").filter(Boolean).length;
    // The journal on the card, once, deliberately (play also writes now and then by chance).
    if (!S(ctx).wrote && (await ctx.screen.has("play-write"))) {
      const line = `${bot.mem.heroName} writes: "Everyone here is lying about the same hour."`;
      await ctx.screen.type("play-write", line); S(ctx).wrote = true;
      await step(ctx, { title: "Writing it down", story: `The card asks what it means. ${line} The line is filed with the find — in the notes, on its Case Board box and in the notebook — and read back later.`, ids: ["journal-line"] });
    }
    // Bank a Discovery Check off an investigative success (the Case Board's economy).
    if (!S(ctx).banked && opts.some((o) => o.act === "bank-check")) {
      await ctx.need(bot, "play-choice", { where: { act: "bank-check" } }, "Bank:"); await wait(ctx, 250); S(ctx).banked = true;
      await step(ctx, { title: "A Discovery Check banked", story: "A successful investigative roll earns a Discovery Check for the Case Board; it waits in the bank until spent on the Board tab.", rule: "House aid: Observation, Tech, Medical Aid, Connections, Manipulation or Insight successes earn checks.", ids: ["discovery-bank"] });
      continue;
    }
    if (!nb && st === "plan" && nSus >= 2 && (await ctx.screen.has("play-notebook"))) {
      await ctx.need(bot, "play-notebook", null, "Notebook:"); await wait(ctx, 300);
      await step(ctx, { title: "The notebook", story: "The pen on the play bar opens the case as a notebook: every suspect with their hunch die and the clues that point at them, the evidence, and the lines written so far. Point new clues at them chooses which hypothesis new evidence strengthens.", rule: "Each piece of evidence upgrades a suspect's hypothesis one step (Solo Mode, Hypothesis tracker).", ids: ["notebook"] });
      if (await press(ctx, /^Point new clues at/, { optional: true })) await wait(ctx, 200);
      await closeAll(ctx); nb = true;
      continue;
    }
    // The first failed roll that can be pushed is pushed — a player's choice, not the dice's.
    if (!S(ctx).pushedOnce && st === "result" && card.ok !== "1" && opts.some((o) => o.act === "push")) {
      S(ctx).pushedOnce = true;
      const before = await F.status(ctx);
      const bf = (await dice(ctx)).map((d) => d.face);
      await ctx.need(bot, "play-choice", { where: { act: "push" } }, "Push:"); await wait(ctx, 250);
      const after = await ctx.screen.read("play-card");
      const ad = await dice(ctx);
      const s2 = await F.status(ctx);
      await rep(ctx, bot, ref.push({ before, after: s2, beforeFaces: bf, afterFaces: ad.map((d) => d.face), attr: card.attr, nature: before.nature, label: `Guided push of ${card.skill}` }));
      if (after) await guidedStep(ctx, bot, st, card, after, before, seen);
      continue;
    }
    const before = await F.status(ctx);
    await F.playBeat(ctx, bot);
    const after = await ctx.screen.read("play-card");
    if (!after) break;
    await guidedStep(ctx, bot, st, card, after, before, seen);
    if (st === "solved" || (after.stage === "plan" && S(ctx).filed)) { if (!wantSolve || S(ctx).filed) break; }
    if (S(ctx).filed && wantSolve) break;
  }
  return true;
}
// Write one walkthrough step for a guided beat (the first time each kind of moment happens, and
// every roll, push, accusation and filing).
async function guidedStep(ctx, bot, st, card, after, before, seen) {
  const who = bot.mem.heroName;
  const once = (k) => { if (seen.has(k)) return false; seen.add(k); return true; };
  if (st === "plan" && card.title && /case/i.test(card.text) && after.stage === "briefed") {
    await step(ctx, { title: "Dispatch", story: `${who} asks dispatch for work. The briefing comes first — assignment, why it matters, the complication, the personal hook — with Take the case or Give me a different one.`, rule: "Solo Mode Case Briefing: Assignment D6×D10, Relevance D12, Complication D12, Personal Hook D12.", ids: ["case-briefing"] });
    return;
  }
  if (st === "briefed" && after.stage !== "briefed") {
    await step(ctx, { title: "Case opened", story: `${who} takes it and names the file. The briefing is written into the case notes; the Shift counter starts at 1 and the Countdown timer at D6.`, ids: ["case-briefing", "city-map"] });
    return;
  }
  if (st === "plan" && after.stage === "travel") {
    const fired = after.cdFired === "1";
    const ids = ["city-map"];
    if (after.cdRolled === "1") ids.push("countdown", fired ? "countdown-fire" : "countdown-escalate");
    await step(ctx, { title: `On the way: ${after.title || "a new place"}`, story: `Three real places come off the Location tables, pinned on the city map. ${who} picks one.${after.cdRolled === "1" ? ` The Countdown timer rolls ${after.cdDie}: ${after.cdFaces}. ${fired ? "A success — something happens on the way, and the timer resets." : "No success — nothing yet, but the timer climbs to " + after.cdAfter + "."}` : ""}`, rule: after.cdRolled === "1" ? "Countdown Event Check (Solo Mode): once per Shift when you head somewhere new. Any 6+ fires the event and resets to D6; otherwise the die steps up D6→D8→D10→D12→D12/D6…" : "", ids, dice: after.cdFaces ? after.cdFaces : null });
    return;
  }
  if (st === "here" && after.stage === "result") {
    S(ctx).rolls = (S(ctx).rolls || 0) + 1;
    if (S(ctx).rolls > 2 && after.ok !== "1" && after.canpush !== "1") return;
    if (S(ctx).rolls > 3 && ctx.rng.chance(0.6)) return;
    const ds = await dice(ctx);
    const ok = after.ok === "1";
    await step(ctx, { title: `${after.skill ? after.skill.replace(/_/g, " ") : "A roll"}: ${ok ? "it works" : "nothing"}`, story: `${who} tries ${after.skill ? after.skill.replace(/_/g, " ") : "it"}. Dice ${fmt(ds)} — ${succ(ds)} success${succ(ds) === 1 ? "" : "es"}.${ok ? " Something turns up." : after.canpush === "1" ? " The card offers a push, and says what it will cost." : ""}`, rule: "Base Dice = attribute die + skill die (A d12, B d10, C d8, D d6). 6+ is a success, 10+ two (§3.1).", ids: ["guided-roll"], dice: fmt(ds) });
    return;
  }
  if (st === "result" && card.ok !== "1" && after.stage === "result" && after.pushed === "1") {
    const ds = await dice(ctx);
    await step(ctx, { title: "Pushing it", story: `${who} pushes: every die that isn't a 1 or a success rolls again → ${fmt(ds)}. ${after.ok === "1" ? "This time it gives." : "Still nothing."} Each 1 left costs ${/^(STR|AGI)$/.test(card.attr) ? "Health" : "Resolve"}.`, rule: "A push re-rolls a failed roll once; each 1 costs 1 damage (STR/AGI) or 1 stress (INT/EMP) — Replicants always take stress (§3.1).", ids: ["guided-push"], dice: fmt(ds) });
    return;
  }
  if (st === "result" && card.ok === "1") {
    const isPerson = card.finds === "person";
    const name = String(card.title || "").replace(/^You (find something|get a name): /, "");
    if (once(isPerson ? "person" : "clue") || ctx.rng.chance(0.25))
      await step(ctx, { title: isPerson ? `A name: ${name}` : `Evidence: ${name}`, story: isPerson ? `${who} has a name — ${name}. A named person off Case Table 3 joins the case as a suspect with a hunch die, and a box on the Case Board.` : `${who} keeps the find. Imagining Clues gave its meaning and form; it flies onto the Case Board and upgrades the hunch on the suspect it points at.`, rule: isPerson ? "Case Table 3 (Main NPCs): type D8, then occupation, quirk and both names on D6s. A new suspect's hypothesis starts at D6." : "Imagining Clues (Solo Mode): Meaning D8, Evidence Descriptor D6→D10, Evidence Type D6→D12.", ids: [isPerson ? "suspect" : "clue", ...((await ctx.page.$('[data-bot="play-write"]')) ? ["journal-line"] : [])] });
    return;
  }
  if (st === "here" && after.stage === "accuse") {
    await step(ctx, { title: `Accusing ${after.suspect || "a suspect"}`, story: `${who} has seen enough. The accusation card shows the hunch die built from the evidence and asks to put it to the test.`, rule: "Hypothesis Check (Solo Mode): roll the hypothesis rating as Base Dice, no push. 2+ successes: critical, +5 Promotion; 1: success, +3; 0: failure, −3.", ids: ["accuse"] });
    return;
  }
  if (st === "accuse") {
    const okc = /crit|success/i.test(after.checkWant || "");
    await step(ctx, { title: okc ? "It holds" : "It falls apart", story: `The hunch dice: ${after.checkFaces || "?"} — ${after.checkWant}. Promotion ${n(after.checkPp) >= 0 ? "+" : ""}${after.checkPp}.${okc ? " The case is solved." : " Wrong person; the lead is dropped and the case goes on."}`, rule: "Points never go below 0: the applied change is what the record shows.", ids: [okc ? "accuse" : "accuse-fail"], dice: after.checkFaces });
    return;
  }
  if (st === "solved") {
    S(ctx).filed = true;
    await step(ctx, { title: "Filed", story: `${who} writes how it went down; the line becomes the filed outcome. The case goes into Files with the Shifts it took and what it paid, stamped SOLVED.`, ids: ["case-solved"] });
    return;
  }
  if (st === "result" && after.stage === "here" && card.ok === "1" && (await ctx.screen.has("play-choice", { act: "bank-check" }))) cover(ctx, "discovery-bank");
}

module.exports = { opening, reference, guidedCase };

// ---- 4. The sheet ---------------------------------------------------------------------------------
// Roll a skill through its options dialog; `prep(ctx)` runs on the options screen. Returns the result.
async function optionsRoll(ctx, bot, key, name, prep) {
  if (!(await press(ctx, `Roll options for ${name}`))) return null;
  await wait(ctx, 200);
  if (prep) await prep(ctx);
  await press(ctx, "Roll");
  await wait(ctx, 250);
  const o = await outcome(ctx);
  const ds = await dice(ctx);
  return o ? { o, ds, net: n(o.net), succ: n(o.succ) } : null;
}
async function theSheet(ctx, bot) {
  chapter(ctx, "The detective's sheet", "Between cases, the sheet: four pages you swipe — Status, Skills, Gear, Record. Every roll on it goes through the same dice engine as guided play.");
  let v = await toSheet(ctx, bot);
  const lv = (k) => S(ctx).skills?.[k] || "D";
  const at = (k) => S(ctx).attrs?.[k] || "C";
  await step(ctx, { title: "Status", story: `${v.name}'s Status page: Health ${v.health}/${v.hmax} as a heartbeat, Resolve ${v.resolve}/${v.rmax} as a wave, the three point counters, conditions and any wounds.`, ids: [] });
  // Aiming → the next Firearms shot has advantage, then the aim is spent.
  await press(ctx, "Aiming"); cover(ctx, "condition");
  const r1 = await optionsRoll(ctx, bot, "firearms", "Firearms");
  if (r1) {
    await rep(ctx, bot, ref.roll({ dice: r1.ds, succ: r1.succ, ok: r1.succ >= 1, expectSizes: ref.pool(at("AGI"), lv("firearms"), 1), label: "Firearms while Aiming" }));
    await step(ctx, { title: "Taking aim", story: `${v.name} marks Aiming, then shoots at a paper target: the options dialog already counts the advantage — a third die of the lower type. Dice ${fmt(r1.ds)}, ${r1.succ} success${r1.succ === 1 ? "" : "es"}.`, rule: "Aiming gives advantage to the next single shot, then it is spent (§3.6). Advantage adds a die of the lower Base Die's type; disadvantage removes the lower die; they cancel and the net is capped at one (§3.1).", ids: ["aiming", "sheet-roll"], dice: fmt(r1.ds) });
    await press(ctx, "Done");
    const after = await sheet(ctx);
    await ctx.verify(bot, "condition.aiming", (/aiming/.test(after.conditions || "")) ? [{ message: "Aiming was not spent by the shot" }] : []);
  }
  // Prone → disadvantage to your own close combat.
  await press(ctx, "Prone");
  const r2 = await optionsRoll(ctx, bot, "hand_to_hand", "Hand-to-Hand Combat");
  if (r2) {
    await rep(ctx, bot, ref.roll({ dice: r2.ds, succ: r2.succ, ok: r2.succ >= 1, expectSizes: ref.pool(at("STR"), lv("hand_to_hand"), -1), label: "Hand-to-Hand while Prone" }));
    await step(ctx, { title: "Prone", story: `Knocked flat, ${v.name} swings from the floor: Prone takes the lower die away. Dice ${fmt(r2.ds)}.`, rule: "Prone: disadvantage on your own close combat, advantage to anyone attacking you in close combat (§3.6).", ids: ["prone", "condition"], dice: fmt(r2.ds) });
    await press(ctx, "Done");
  }
  await press(ctx, "Prone");
  // Key memory: advantage, once per session.
  const r3 = await optionsRoll(ctx, bot, "insight", "Insight", async (c) => { await c.page.locator('[data-bot="dialog"] input[type="checkbox"]').first().check().catch(() => {}); await wait(c, 150); });
  if (r3) {
    await rep(ctx, bot, ref.roll({ dice: r3.ds, succ: r3.succ, ok: r3.succ >= 1, expectSizes: ref.pool(at("EMP"), lv("insight"), 1), label: "Insight with the key memory" }));
    await step(ctx, { title: "The key memory", story: `${v.name} reaches for the memory that made them — and reads the witness better for it. Dice ${fmt(r3.ds)}.`, rule: "Key memory: advantage once per session; if the roll still fails after a push, 1 stress (Ch02).", ids: ["key-memory"], dice: fmt(r3.ds) });
    await press(ctx, "Done");
  }
  // A failed Strength/Agility roll, pushed: each 1 costs Health.
  for (let t = 0; t < 10; t++) {
    v = await sheet(ctx);
    if (v.health <= 1) break;
    await ctx.screen.tap("skill", { where: { key: "force" } });
    await wait(ctx, 300);
    const o = await outcome(ctx);
    if (!o) { await closeAll(ctx); break; }
    if (n(o.succ) >= 1 || !(await ctx.screen.has("roll-push"))) { await press(ctx, "Done"); continue; }
    const before = await dice(ctx);
    await ctx.screen.tap("roll-push"); await wait(ctx, 250);
    const afterD = await dice(ctx);
    const p = await outcome(ctx);
    await press(ctx, "Done");
    const a = await sheet(ctx);
    await rep(ctx, bot, ref.push({ before: { health: v.health, resolve: v.resolve }, after: { health: a.health, resolve: a.resolve }, beforeFaces: before.map((d) => d.face), afterFaces: afterD.map((d) => d.face), attr: "STR", nature: v.nature, label: "Force, pushed" }));
    await step(ctx, { title: "Forcing a door, then pushing", story: `${v.name} puts a shoulder to a jammed shutter: ${fmt(before)} — nothing. Pushed: ${fmt(afterD)}${n(p.succ) >= 1 ? ", and it gives" : ", and it holds"}. ${afterD.filter((d) => d.face === 1).length ? `${afterD.filter((d) => d.face === 1).length} one${afterD.filter((d) => d.face === 1).length === 1 ? "" : "s"}: Health ${v.health} → ${a.health}.` : "No ones, no cost."}`, rule: "Only a failed roll can be pushed; 1s and successes stay, the rest roll again. Each 1 on a Strength or Agility push is 1 damage (§3.1).", ids: ["sheet-push", "sheet-roll"], dice: fmt(afterD) });
    break;
  }
  // Opposed: Stealth vs Observation.
  if (await press(ctx, "Opposed roll", { optional: true })) {
    await press(ctx, "Stealth"); await wait(ctx, 100);
    await press(ctx, "Observation"); await wait(ctx, 100);
    await press(ctx, "Roll opposed"); await wait(ctx, 250);
    const r = await ctx.screen.read("opposed-result");
    if (r) {
      await rep(ctx, bot, ref.opposed({ mine: n(r.mine), theirs: n(r.theirs), winner: r.winner, label: "Stealth vs Observation" }));
      const mine = await dice(ctx, "attack"), theirs = await dice(ctx, "defend");
      await step(ctx, { title: "Stealth against Observation", story: `${v.name} slips past a doorman: their Stealth ${fmt(mine)} (${r.mine}) against his Observation ${fmt(theirs)} (${r.theirs}). ${r.winner === "initiator" ? "Through, unseen." : n(r.mine) === n(r.theirs) ? "A tie — and a tie goes to the doorman." : "He looks up."}`, rule: "Opposed rolls: both sides roll Base Dice; most successes wins; a tie goes to the side being opposed; only the initiator may push (§3.4).", ids: ["opposed"], dice: `${fmt(mine)} vs ${fmt(theirs)}` });
    }
    await press(ctx, "Done", { optional: true });
    await closeAll(ctx);
  }
  // Adjust by hand, then the signature item heals the stress.
  v = await sheet(ctx);
  await T.adjust(ctx, true);
  await press(ctx, "decrease Resolve");
  const v2 = await sheet(ctx);
  cover(ctx, "adjust");
  if (await press(ctx, /^Signature item/, { optional: true })) {
    const v3 = await sheet(ctx);
    await ctx.verify(bot, "gear.signature", (v3.resolve !== Math.min(v3.rmax, v2.resolve + 1)) ? [{ message: `The signature item heals 1 stress (Resolve ${v2.resolve} → ${v2.resolve + 1}), the sheet shows ${v3.resolve}` }] : []);
    await step(ctx, { title: "The signature item", story: `A bad night: Resolve dialled down by hand to ${v2.resolve}. ${v.name} turns the signature item over in their fingers — Resolve back to ${v3.resolve}. Once per Shift.`, rule: "Interacting with your signature item heals 1 stress once per session (Ch02); the sheet refuses it at full Resolve.", ids: ["signature", "adjust"] });
  }
  await T.adjust(ctx, false);
  // Inventory: add, equip, remove, undo.
  await press(ctx, "Gear"); await wait(ctx, 250);
  await press(ctx, "＋ Add item");
  await ctx.screen.type("prompt-input", "Rain-soaked matchbook"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 250);
  await ctx.page.$$eval('[data-bot="inv-item"]', (rows) => { const r = rows.find((x) => x.dataset.botName === "Rain-soaked matchbook"); r && r.querySelector("button").click(); });
  await wait(ctx, 200);
  await press(ctx, "remove Rain-soaked matchbook");
  await press(ctx, "Undo", { optional: true });
  const has = (await ctx.screen.all("inv-item")).some((r) => r.name === "Rain-soaked matchbook");
  if (!has) await ctx.find("consistency", "Undo did not bring the removed item back", "", bot);
  await step(ctx, { title: "The pockets", story: "Inventory is a plain list, as the book has it: add a matchbook, equip it, remove it — and Undo puts it back. No weight, no slots, no ammunition.", rule: "Inventory is an equipment list plus the Promotion and Chinyen counters (§3.11, checkpoint ruling).", ids: ["inventory"] });
  // Journal.
  await press(ctx, "Record"); await wait(ctx, 250);
  if (await press(ctx, "＋ Add entry", { optional: true })) { await ctx.screen.type("prompt-input", "The rain never stops in this sector. Neither do I."); await ctx.screen.tap("dialog-ok"); await wait(ctx, 250); cover(ctx, "journal"); }
  await step(ctx, { title: "The record", story: "The Record page keeps the character's own roll log and a journal; any roll can be pinned into the journal.", ids: ["journal"] });
  return true;
}

// ---- 5. Gear: buying and selling -------------------------------------------------------------------
async function gear(ctx, bot) {
  chapter(ctx, "Buying and selling", "Gear comes from the LAPD (Promotion Points) or the black market (Chinyen). Only Premium goods and rarer need a Connections roll.");
  let v = await toSheet(ctx, bot);
  await press(ctx, "Gear"); await wait(ctx, 200);
  // Make sure there is something to spend: the GM-less table can top up Chinyen by hand.
  if (v.chinyen < 6) { await press(ctx, "Status"); await T.adjust(ctx, true); for (let i = v.chinyen; i < 6; i++) await press(ctx, "increase Chinyen"); await T.adjust(ctx, false); await press(ctx, "Gear"); v = await sheet(ctx); }
  // A Standard purchase: no roll.
  await ctx.screen.tap("acquire-gear"); await wait(ctx, 250);
  const all = await ctx.page.$$eval('[data-bot="gear-pick"]', (els) => els.map((e) => ({ key: e.dataset.botKey, avail: e.dataset.botAvail, roll: e.dataset.botRoll, cost: e.dataset.botCost, name: e.textContent.trim().slice(0, 60) })));
  for (const g of all) await rep(ctx, bot, ref.purchaseTier({ avail: g.avail, rollFlag: g.roll === "1", label: g.key }));
  const std = all.filter((g) => g.roll === "0" && +g.cost > 0 && +g.cost <= v.chinyen);
  const g1 = ctx.rng.pick(std);
  if (g1) {
    await ctx.page.evaluate((key) => { const b = document.querySelector(`[data-bot="gear-pick"][data-bot-key="${key}"]`); const d = b && b.closest("details"); if (d) d.open = true; }, g1.key);
    await step(ctx, { title: "Acquire gear", story: `The whole catalog, grouped, with each item's availability and cost. ${v.name} picks ${g1.key.replace(/_/g, " ")} (${g1.avail}, cost ${g1.cost}).`, rule: "Availability tiers: Incidental and Standard are simply bought; Premium, Rare and Luxury need a Connections roll (§3.11).", ids: [] });
    await ctx.screen.tap("gear-pick", { where: { key: g1.key } }); await wait(ctx, 200);
    await ctx.screen.tap("gear-source", { where: { key: "market" } }); await wait(ctx, 150);
    const b = await ctx.screen.read("gear-buy");
    if (b && !b.disabled) { await ctx.screen.tap("gear-buy"); await wait(ctx, 300); }
    const a = await sheet(ctx);
    if (b) {
      await ctx.verify(bot, "gear.buy", (a.chinyen !== v.chinyen - n(b.pay)) ? [{ message: `Bought ${g1.key} for ${b.pay} Chinyen: ${v.chinyen} → ${v.chinyen - n(b.pay)}, the sheet shows ${a.chinyen}` }] : []);
      await step(ctx, { title: `Bought: ${g1.key.replace(/_/g, " ")}`, story: `${g1.avail} goods need no Connections roll — ${b.pay} Chinyen changes hands and it goes in the pockets. Chinyen ${v.chinyen} → ${a.chinyen}.`, ids: ["acquire-std"] });
    }
    v = a;
  } else await closeAll(ctx);
  // A Premium+ purchase: the Connections roll decides; a failure keeps the points and burns a Shift.
  await ctx.screen.tap("acquire-gear"); await wait(ctx, 250);
  const prem = all.filter((g) => g.roll === "1" && +g.cost > 0 && +g.cost <= Math.max(v.chinyen, v.pp));
  const g2 = ctx.rng.pick(prem);
  if (g2) {
    await ctx.page.evaluate((key) => { const b = document.querySelector(`[data-bot="gear-pick"][data-bot-key="${key}"]`); const d = b && b.closest("details"); if (d) d.open = true; }, g2.key);
    await ctx.screen.tap("gear-pick", { where: { key: g2.key } }); await wait(ctx, 200);
    const src = v.chinyen >= +g2.cost * 2 ? "market" : v.chinyen >= +g2.cost ? "market" : "lapd";
    await ctx.screen.tap("gear-source", { where: { key: src } }); await wait(ctx, 150);
    const have = src === "market" ? v.chinyen : v.pp;
    if (have >= +g2.cost * 2) { await ctx.page.locator('[data-bot="dialog"] input[type="checkbox"]').first().check().catch(() => {}); await wait(ctx, 150); }
    const b = await ctx.screen.read("gear-roll");
    if (b && !b.disabled) {
      await ctx.screen.tap("gear-roll"); await wait(ctx, 300);
      if (await press(ctx, "Roll", { optional: true })) {
        const ds = await dice(ctx); const ok = succ(ds) >= 1;
        await step(ctx, { title: `${g2.avail}: a Connections roll`, story: `${g2.key.replace(/_/g, " ")} is ${g2.avail} — it needs someone who knows someone.${b.double === "1" ? " Paying double for advantage." : ""} Connections ${fmt(ds)}: ${ok ? "a contact comes through" : "nobody bites"}.`, rule: "A failed Connections roll wastes the time: the points are kept and a Shift is burned. Paying double gives advantage (§3.11).", ids: ["acquire-roll"], dice: fmt(ds) });
        await press(ctx, "Apply result", { optional: true });
        await wait(ctx, 300);
        while (await ctx.screen.has("roll-done")) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); }
        await closeAll(ctx);
        const a = await sheet(ctx);
        const cur = b.currency === "promotionPoints" ? "pp" : "chinyen";
        const want = ok ? v[cur] - n(b.pay) : v[cur];
        await ctx.verify(bot, "gear.purchase", (a[cur] !== want) ? [{ message: `${g2.key}: a ${ok ? "successful" : "failed"} Connections roll should leave ${cur} at ${want}, the sheet shows ${a[cur]}` }] : []);
        await ctx.verify(bot, "gear.purchase", (a.shifts !== v.shifts + 1) ? [{ message: `${g2.key}: a Premium purchase takes a Shift (cadence ${v.shifts} → ${v.shifts + 1}), the sheet shows ${a.shifts}` }] : []);
        await ctx.verify(bot, "gear.purchase", (ok && a.items !== v.items + 1) ? [{ message: `${g2.key}: bought, but the inventory went ${v.items} → ${a.items}` }] : []);
        S(ctx).bought = ok ? g2.key : null;
        v = a;
      }
    } else await closeAll(ctx);
  } else await closeAll(ctx);
  // Sell something on the black market: half the Cost, rounded up.
  if (await press(ctx, "¥ Sell an item", { optional: true }) || await press(ctx, "Sell an item", { optional: true })) {
    await wait(ctx, 250);
    const rows = (await ctx.screen.all("sell-pick")).filter((r) => !r.disabled && r.price !== "" && !/badge|blaster|kia|spinner/i.test(r.name));
    const pick = rows.find((r) => r.roll === "1") || rows[0];
    if (pick) {
      const before = await sheet(ctx);
      await ctx.screen.tap("sell-pick", { where: { name: pick.name } }); await wait(ctx, 300);
      let ok = true, ds = [];
      if (pick.roll === "1" && (await press(ctx, "Roll", { optional: true }))) { ds = await dice(ctx); ok = succ(ds) >= 1; await press(ctx, "Apply result", { optional: true }); await wait(ctx, 200); }
      await closeAll(ctx);
      const a = await sheet(ctx);
      if (ok) await rep(ctx, bot, ref.sell({ cost: n(pick.cost), got: a.chinyen - before.chinyen, label: `Selling ${pick.name}` }));
      else await ctx.verify(bot, "gear.sell", (a.chinyen !== before.chinyen) ? [{ message: `No buyer for ${pick.name}, yet Chinyen moved ${before.chinyen} → ${a.chinyen}` }] : []);
      await step(ctx, { title: "Selling on the black market", story: `${v.name} sells the ${pick.name} (${pick.avail}, cost ${pick.cost}).${pick.roll === "1" ? ` ${pick.avail} goods need a buyer: Connections ${fmt(ds)} — ${ok ? "found one" : "no takers, it stays in the pocket"}.` : ""} Chinyen ${before.chinyen} → ${a.chinyen}.`, rule: "Selling pays half the Cost, rounded up; Premium and rarer goods need a buyer — a Connections roll (§3.11).", ids: ["sell"], dice: ds.length ? fmt(ds) : null });
    } else await closeAll(ctx);
  }
  // Misconduct: lose a Promotion Point.
  await press(ctx, "Record"); await wait(ctx, 200);
  v = await sheet(ctx);
  if (v.pp > 0 && (await press(ctx, "− Lose Promotion Points", { optional: true }))) {
    if (await press(ctx, /^Lose 1$/, { optional: true })) { const a = await sheet(ctx); await ctx.verify(bot, "advance.pp-loss", (a.pp !== v.pp - 1) ? [{ message: `Losing 1 Promotion Point: ${v.pp} → ${v.pp - 1}, the sheet shows ${a.pp}` }] : []); cover(ctx, "lose-pp"); }
    else { await press(ctx, "Roll Connections", { optional: true }); await press(ctx, "Roll", { optional: true }); await press(ctx, "Apply result", { optional: true }); cover(ctx, "lose-pp"); }
    await closeAll(ctx);
  }
  return true;
}

module.exports.more = [["sheet", theSheet], ["gear", gear]];
// Chapter order (tour-run reads it): the chase, the Kit and the Board want a detective who can
// still roll, so the fight — which usually leaves them Broken — comes after them.
module.exports.ORDER = ["sheet", "gear", "chase", "kit", "board", "fight", "recovery", "gm", "advancement", "closing", "last"];

// ---- 6. A fight ---------------------------------------------------------------------------------
const combatants = (ctx) => ctx.screen.all("combatant");
const faces = (row) => (row && row.faces ? row.faces.split(",").filter(Boolean).map(Number) : []);
const sizes = (row) => (row && row.sizes ? row.sizes.split(",").filter(Boolean).map(Number) : []);
// One attack from the tracker, refereed, with every option the moment allows: target chosen (or
// carried in from the fight stage), full auto, a crit rolled and applied, spill, forced crits.
async function tourAttack(ctx, bot, actor, target, { weapon = null, fullAuto = false, viaStage = false, blast = null } = {}) {
  const pcName = bot.mem.heroName;
  if (viaStage) { await ctx.screen.tap("fight-token", { where: { name: target.name } }); }
  else if (!(await ctx.need(bot, "combatant-attack", { where: { name: actor.name } }, "Attack:"))) return null;
  await wait(ctx, 250);
  let picks = (await ctx.screen.all("weapon-pick")).filter((w) => w.damage !== "" && w.damage !== undefined);
  let w = weapon ? (await ctx.page.$$eval('[data-bot="weapon-pick"]', (els, k) => els.filter((e) => e.dataset.botKey === k).map((e) => ({ key: e.dataset.botKey, kind: e.dataset.botKind })), weapon))[0] : null;
  if (w) await ctx.page.evaluate((k) => { const b = [...document.querySelectorAll('[data-bot="weapon-pick"]')].find((e) => e.dataset.botKey === k); const d = b && b.closest("details"); if (d) d.open = true; }, w.key);
  if (!w) { const armed = picks.filter((x) => x.armed === "1"); w = ctx.rng.pick(armed.length ? armed : picks); }
  if (!w) { await closeAll(ctx); return null; }
  await ctx.screen.tap("weapon-pick", { where: { key: w.key } }); await wait(ctx, 250);
  if (blast) {
    await press(ctx, new RegExp(`^Blast Power ${blast}`), { optional: true }); await wait(ctx, 250);
  }
  if (w.kind === "melee") { if (await ctx.screen.waitFor("melee-target", { name: target.name }, 600)) { await ctx.screen.tap("melee-target", { where: { name: target.name } }); await wait(ctx, 200); } }
  else if (!viaStage && (await ctx.screen.has("attack-target", { name: target.name }))) { await ctx.screen.tap("attack-target", { where: { name: target.name } }); await wait(ctx, 150); }
  if (fullAuto) { await ctx.page.locator('[data-bot="dialog"] label:has-text("Full Auto") input').first().check().catch(() => {}); await wait(ctx, 150); }
  if (!(await ctx.screen.waitFor("attack-go", null, 1500))) { await closeAll(ctx); return null; }
  const pcBefore = actor.kind === "pc" ? await ctx.page.evaluate(() => 0) : 0;
  await ctx.screen.tap("attack-go"); await wait(ctx, 300);
  const rows = await ctx.screen.all("dice-row");
  const att = rows.find((r) => r.side === "attack"), def = rows.find((r) => r.side === "defend"), arm = rows.find((r) => r.side === "armor");
  const armorRead = await ctx.screen.read("armor-roll");
  const res = { weapon: w.key, kind: w.kind, att: faces(att), attSizes: sizes(att), def: faces(def), armor: armorRead, target: target.name };
  // Full auto spills one extra success onto someone else in the line of fire.
  const spill = await buttons1(ctx, /^1 dmg → /);
  if (fullAuto && spill.length) { const pick = spill.find((b) => !/friendly/.test(b)) || spill[0]; await press(ctx, pick); res.spilled = pick; }
  const dmgRow = await ctx.screen.read("attack-damage");
  const crit = await ctx.screen.read("crit-roll");
  const o = await ctx.screen.read("roll-outcome");
  const m = await ctx.screen.read("melee-result");
  res.o = o; res.m = m; res.dmg = dmgRow ? n(dmgRow.final) : 0; res.crit = !!crit;
  const killer = actor.kind === "pc" && (bot.mem.specialties || []).includes("killer");
  if (w.kind !== "melee" && o) {
    await rep(ctx, bot, ref.roll({ dice: res.att.map((f, i) => ({ size: res.attSizes[i], face: f })), succ: n(o.succ), ok: n(o.succ) >= 1, label: `${actor.name} → ${w.key}` }));
    if (!res.spilled) await rep(ctx, bot, ref.hit({ kind: "ranged", margin: n(o.succ), attFaces: res.att, wdamage: n(o.wdamage), critDie: o.critdie, type: o.type,
      armor: armorRead ? { rating: armorRead.rating, faces: faces(arm), sizes: sizes(arm) } : null, final: dmgRow ? n(dmgRow.final) : null, critOffered: !!crit, critDice: crit ? n(crit.ndice) : null, killer, label: `${actor.name} → ${w.key}` }));
  } else if (m && m.winner !== "tie") {
    await rep(ctx, bot, ref.hit({ kind: "melee", margin: null, attFaces: m.winner === "defender" ? res.def : res.att, defFaces: m.winner === "defender" ? res.att : res.def, wdamage: n(m.wdamage),
      critDie: m.winner === "attacker" ? m.critdie : null, type: m.winner === "attacker" ? m.type : null, armor: armorRead ? { rating: armorRead.rating, faces: faces(arm), sizes: sizes(arm) } : null,
      final: dmgRow ? n(dmgRow.final) : null, critOffered: !!crit, critDice: crit ? n(crit.ndice) : null, killer, label: `${actor.name} → ${w.key} (close)` }));
  }
  if (dmgRow && (await ctx.screen.has("apply-damage"))) {
    const before = (await combatants(ctx)).find((c) => c.name === dmgRow.target);
    await ctx.screen.tap("apply-damage"); await wait(ctx, 250);
    res.applied = true; res.target = dmgRow.target; res.wasBroken = before && n(before.health) <= 0;
    if (await hasBtn(ctx, /^☠ Roll the forced critical injury|^Roll the forced critical injury/)) {
      await press(ctx, /Roll the forced critical injury/); await wait(ctx, 200);
      await press(ctx, "Roll injury"); res.forced = true;
    }
  }
  // Then the crit: roll the Crit Dice, referee each against the tables, apply one.
  if (crit) {
    await ctx.screen.tap("crit-roll"); await wait(ctx, 200);
    const cp = await ctx.screen.all("crit-pick");
    for (const c of cp) await rep(ctx, bot, ref.critEntry({ type: c.type, roll: n(c.face), instant: c.instant === "1", dead: c.instant === "1", label: `${c.type} crit ${c.face}` }));
    const choose = cp.find((c) => c.lethal === "1") || cp[0];
    res.critPick = choose;
    if (choose) await ctx.page.$$eval('[data-bot="crit-pick"]', (els, f) => { const e = els.find((x) => x.dataset.botFace === f); const b = e && e.querySelector("button"); b && b.click(); }, choose.face);
    await wait(ctx, 200);
  }
  // The result dialog, as the player saw it, for the walkthrough.
  if (ctx.opts.record) { await wait(ctx, 200); res.image = await ctx.page.screenshot({ type: "jpeg", quality: 78 }).catch(() => null); }
  await ctx.screen.tap("roll-done").catch(() => {}); await wait(ctx, 150);
  await closeAll(ctx);
  return res;
}
async function buttons1(ctx, rx) { return (await T.buttons(ctx)).filter((b) => !b.disabled && rx.test(b.label)).map((b) => b.label); }

async function fight(ctx, bot) {
  chapter(ctx, "A fight", "Shots in a stairwell. The combat tracker runs the book's initiative, armor, critical injuries and the death procedure for both sides.");
  const me = bot.mem.heroName;
  await F.goMenu(ctx, bot, "combat");
  if (await ctx.screen.has("combat-end")) { await ctx.screen.tap("combat-end"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 200); }
  await ctx.screen.tap("combat-add-pc"); await wait(ctx, 200);
  for (const key of ["lapd_officer", "street_thug", "street_urchin"]) { await ctx.screen.tap("combat-add-npc"); await wait(ctx, 200); await ctx.screen.tap("npc-pick", { where: { key } }); await wait(ctx, 200); }
  await ctx.screen.tap("combat-draw"); await wait(ctx, 300);
  const all = await combatants(ctx);
  await rep(ctx, bot, ref.initiative(all.map((c) => n(c.card))));
  await step(ctx, { title: "Initiative", story: `${all.map((c) => `${c.name} #${c.card}`).join(", ")}. A dirty cop in riot gear, a thug with a knife and a kid with another. Lowest card acts first; the order holds for the whole fight.`, rule: "Ten initiative cards, drawn once; act from #1 up. Fast Reflexes draws an extra card and keeps the better (§3.12).", ids: ["fight", "initiative"] });
  // The thug ducks into cover — the first shot at him is at disadvantage.
  await ctx.page.$$eval('[data-bot="combatant-cond"]', (els) => { const e = els.find((x) => x.dataset.botName === "Street Thug" && x.dataset.botKey === "in_cover"); e && e.click(); });
  await wait(ctx, 150);
  const seen = new Set();
  let usedStage = false, usedBlast = false, autoPc = false;
  for (let turn = 0; turn < 40; turn++) {
    const list = await combatants(ctx);
    const actor = list.find((c) => c.turn === "1");
    if (!actor) break;
    const npcs = list.filter((c) => c.kind === "npc" && c.dead !== "1");
    const pc = list.find((c) => c.kind === "pc");
    if (!pc || pc.dead === "1" || !npcs.length) break;
    if (!npcs.some((x) => n(x.health) > 0) && seen.has("broken")) break;
    // A dying combatant owes a save on their turn (or a stabilize from someone).
    const dying = list.find((c) => c.dying === "1" && c.dead !== "1");
    if (dying && !seen.has("save-" + dying.name)) {
      seen.add("save-" + dying.name);
      const mode = !seen.has("stab") && dying.kind === "npc" && ctx.rng.chance(0.5) ? "stabilize" : "death-save";
      if (mode === "stabilize") seen.add("stab");
      await ctx.screen.tap(mode, { where: { name: dying.name } }); await wait(ctx, 250);
      let treater = null;
      if (mode === "stabilize" && (await ctx.screen.has("treater"))) {
        const ts = await ctx.screen.all("treater");
        treater = (ts.find((t) => t.name === me) || ts[0]).name;
        await ctx.screen.tap("treater", { where: { name: treater } }); await wait(ctx, 250);
      }
      await press(ctx, "Roll"); await wait(ctx, 200);
      const ds = await dice(ctx); const sc = succ(ds);
      await press(ctx, "Done");
      const after = (await combatants(ctx)).find((c) => c.name === dying.name);
      if (mode === "death-save") await rep(ctx, bot, ref.deathSave({ succ: sc, dead: after && after.dead === "1", label: `${dying.name}'s death save` }));
      await step(ctx, { title: mode === "death-save" ? `${dying.name}: a death save` : `Stabilizing ${dying.name}`, story: mode === "death-save" ? `${dying.name} is bleeding out. Stamina ${fmt(ds)} — ${sc >= 1 ? "they hang on, and owe another save next interval" : "they die on the stairs"}.` : `${treater || me} kneels by ${dying.name}: Medical Aid ${fmt(ds)} — ${sc >= 1 ? "the bleeding slows; the interval steps up from a Round to a Shift" : "not enough"}.`, rule: "A lethal critical injury means a STAMINA death save every interval (a Round or a Shift); fail and die. Someone's MEDICAL AID stabilizes — never a Broken patient's own — and a success steps the interval up; a treated Shift-crit ends the saves (§3.7).", ids: [dying.kind === "npc" ? (mode === "death-save" ? "npc-death-save" : "npc-stabilize") : mode === "death-save" ? "death-save" : "stabilize"], dice: fmt(ds) });
    }
    if (actor.dead !== "1" && n(actor.health) > 0) {
      const foes = actor.kind === "pc" ? npcs.filter((x) => x.dead !== "1") : [pc].filter((x) => n(x.health) > 0);
      const target = foes.find((x) => n(x.health) <= 0 && !seen.has("broken")) || ctx.rng.pick(foes.filter((x) => n(x.health) > 0)) || foes[0];
      if (target) {
        let opts = {};
        if (actor.kind === "pc") {
          if (!usedStage) { opts = { viaStage: true }; usedStage = true; }
          else if (!autoPc) { opts = { weapon: "ender_assault", fullAuto: true }; autoPc = true; }
          else if (!usedBlast) { opts = { weapon: "explosive", blast: "C" }; usedBlast = true; }
          else opts = { weapon: ctx.rng.chance(0.3) ? "unarmed" : null };
        }
        const r = await tourAttack(ctx, bot, actor, target, opts);
        if (r) await fightStep(ctx, bot, actor, target, r, opts, seen);
      }
    }
    await ctx.screen.tap("combat-next"); await wait(ctx, 200);
  }
  const fin = await combatants(ctx);
  await step(ctx, { title: "After the shooting", story: fin.map((c) => `${c.name}: ${c.dead === "1" ? "dead" : n(c.health) <= 0 ? "Broken" : `${c.health}/${c.hmax} Health`}`).join("; ") + ".", ids: [] });
  bot.mem.lastFight = Object.fromEntries(fin.map((c) => [c.name, n(c.health)]));
  await ctx.screen.tap("combat-end"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 250);
  const v = await toSheet(ctx, bot);
  if (bot.mem.lastFight[me] !== undefined && v.health !== bot.mem.lastFight[me]) await ctx.find("consistency", `${me} left the fight on ${bot.mem.lastFight[me]} Health, the sheet shows ${v.health}`, "", bot);
  return true;
}
async function fightStep(ctx, bot, actor, target, r, opts, seen) {
  const me = bot.mem.heroName;
  const ids = [r.kind === "melee" ? "melee" : "ranged"];
  if (r.armor) ids.push("armor");
  if (opts.fullAuto) ids.push("full-auto");
  if (opts.blast) ids.push("blast-power");
  if (opts.viaStage) ids.push("fight-stage");
  if (r.crit) ids.push("crit-due");
  if (r.critPick) ids.push("crit-applied"); if (r.critPick && target.kind === "pc") ids.push("pc-crit");
  if (r.critPick && r.critPick.instant === "1") ids.push("instant-kill");
  if (r.forced) { ids.push("broken-crit"); seen.add("broken"); }
  if (target.name === "Street Thug" && !seen.has("cover") && r.kind !== "melee") { ids.push("target-cover"); seen.add("cover"); }
  const first = ids.filter((i) => !seen.has("id-" + i));
  const notable = first.length || r.crit || r.forced;
  if (!notable && ctx.rng.chance(0.75)) return;
  ids.forEach((i) => seen.add("id-" + i));
  const sc = r.o ? n(r.o.succ) : null;
  const what = r.kind === "melee"
    ? `${actor.name} closes with ${target.name}: ${r.m ? `${r.m.att}–${r.m.def}, ${r.m.winner === "tie" ? "a standoff" : r.m.winner === "attacker" ? `${actor.name} lands it` : `${target.name} counter-hits`}` : "a scuffle"}.`
    : `${actor.name} fires the ${r.weapon.replace(/_/g, " ")}${opts.fullAuto ? " on full auto" : ""} at ${target.name}: ${fmt(r.att.map((f, i) => ({ size: r.attSizes[i], face: f })))} — ${sc} success${sc === 1 ? "" : "es"}.`;
  const bits = [what];
  if (r.armor) bits.push(`Armor ${r.armor.rating} rolls two dice and stops ${r.armor.stopped}.`);
  if (r.spilled) bits.push(`One extra success sprays into ${r.spilled.replace(/^1 dmg → /, "")}.`);
  if (r.applied) bits.push(`${r.dmg} damage lands on ${r.target}.`);
  if (r.critPick) bits.push(`Critical: d${r.critPick.size} = ${r.critPick.face} on the ${r.critPick.type} table — ${r.critPick.injury}${r.critPick.instant === "1" ? ", killed outright" : r.critPick.lethal === "1" ? `, lethal (${r.critPick.interval} saves)` : ""}.`);
  if (r.forced) bits.push(`${r.target} was already Broken, so the damage forces a critical injury.`);
  const rules = [];
  if (r.kind === "melee") rules.push("Close combat is opposed: the winner hits even if the defender also scores; a tie is a miss; only the attacker may push (§3.12).");
  else rules.push("A ranged attack is a straight FIREARMS roll; damage = weapon Damage + 1 per extra success (§3.7, §3.12).");
  if (ids.includes("target-cover")) rules.push("Shooting at someone in cover is at disadvantage (§3.6).");
  if (opts.fullAuto) rules.push(`Full auto: advantage${actor.kind === "pc" ? ", +1 stress to the shooter" : ""}; each extra success is either +1 damage or one damage to a second target (§3.12).`);
  if (opts.blast) rules.push("A placed charge is set to a Blast Power (A–C), which fixes its Damage and Crit Die.");
  if (r.armor) rules.push("Armor rolls 2 dice of its rating; each success stops 1 damage, and stopping all of it stops the crit (§3.7).");
  if (r.crit) rules.push("Two successes (two over the defender in close combat) with a piercing or crushing weapon is a critical injury: 1 Crit Die plus 1 per further success, choose one (§3.7).");
  await step(ctx, { title: `${actor.name} → ${target.name}`, story: bits.join(" "), rule: rules.join(" "), ids, image: r.image, dice: r.att.length ? fmt(r.att.map((f, i) => ({ size: r.attSizes[i] || 0, face: f }))) : null });
}

module.exports.more.push(["fight", fight]);

// ---- 7. A chase through the sky lanes ------------------------------------------------------------
async function chase(ctx, bot) {
  chapter(ctx, "A chase in the air", "The suspect bolts on a Spinner Cycle. A vehicle chase runs on the machines: Maneuverability is the die a Driving roll uses, Hull is what gunfire chews through.");
  const me = bot.mem.heroName;
  await F.goMenu(ctx, bot, "combat");
  if (await ctx.screen.has("chase-end")) { await ctx.screen.tap("chase-end"); await wait(ctx, 150); }
  await ctx.screen.tap("chase-setup"); await wait(ctx, 150);
  await ctx.screen.tap("chase-env", { where: { key: "aerial" } }); await wait(ctx, 120);
  await ctx.screen.tap("chase-dist", { where: { idx: "2" } }); await wait(ctx, 120);
  await ctx.screen.tap("chase-start"); await wait(ctx, 250);
  const pick = async (side, key) => { await ctx.page.evaluate(([label, key]) => { const s = document.querySelector(`select[aria-label="${label} vehicle"]`); if (s) { s.value = key; s.dispatchEvent(new Event("change", { bubbles: true })); } }, [side === "prey" ? "Prey" : "Pursuer", key]); await wait(ctx, 200); };
  await pick("prey", "spinner_cycle");
  await pick("pursuer", "spinner");
  await ctx.screen.tap("chase-who", { where: { side: "prey", who: "npc" } }); await wait(ctx, 150);
  const veh = async (side) => ctx.screen.read("chase-veh", { side });
  await step(ctx, { title: "Setting up the chase", story: `Distance Medium. The suspect (an NPC, Competent) is on an LAPD Spinner Cycle — Maneuverability A, Hull 2, no armor. ${me} follows in the Detective Special — Maneuverability B, Hull 4, Armor C.`, rule: "Chases run mapless: distance is a Range Category; each round both sides pick a maneuver, an obstacle is revealed, then they roll (§3.12). An NPC side rolls its own dice — the vehicle's Maneuverability plus its Solo Mode skill level — and is never pushed (Solo Mode p.010).", ids: ["chase-vehicle"] });
  for (let round = 0; round < 7; round++) {
    const st = await ctx.screen.read("chase-status");
    if (!st) break;
    await ctx.screen.tap("chase-maneuver", { where: { side: "pursuer", name: "Pursue / Flee" } }); await wait(ctx, 120);
    await press(ctx, "Roll it — the prey is an NPC"); await wait(ctx, 200);
    const nm = (await ctx.screen.all("result")).find((r) => /^NPC prey — \d/.test(r.title));
    const nmText = nm ? `D8 = ${nm.title.match(/— (\d+)/)[1]}: ${nm.text.replace(nm.title, "").replace(/\s*(Reroll|Dismiss).*$/, "").trim()}` : "—";
    await ctx.screen.tap("chase-obstacle"); await wait(ctx, 200);
    const ob = await ctx.screen.read("chase-status");
    await rep(ctx, bot, ref.obstacle({ roll: n(ob.obstacleRoll), die: n(ob.obstacleDie) }));
    // Both sides drive.
    await ctx.screen.tap("chase-drive", { where: { side: "pursuer" } }); await wait(ctx, 250);
    await press(ctx, "Roll"); await wait(ctx, 250);
    const mine = await dice(ctx);
    const pv = await veh("pursuer");
    const skills = S(ctx).skills || {};
    await rep(ctx, bot, ref.roll({ dice: mine, succ: null, ok: null, expectSizes: ref.pool(pv.man, skills.driving || "D", 0), label: "Driving the Spinner" }));
    await ctx.screen.tap("roll-done").catch(() => {}); await wait(ctx, 150); await closeAll(ctx);
    await ctx.screen.tap("chase-drive", { where: { side: "prey" } }); await wait(ctx, 250);
    const npc = (await ctx.screen.all("result")).find((r) => /Driving/.test(r.title));
    const nf = (npc && npc.text.match(/(\d+) \/ (\d+)/)) || null;
    const theirs = nf ? [+nf[1], +nf[2]] : [];
    await ctx.verify(bot, "chase.vehicle", (nf && (theirs[0] > 12 || theirs[1] > 8)) ? [{ message: `The NPC's Driving should be d12 (Maneuverability A) + d8 (Competent); it rolled ${theirs.join(" / ")}` }] : []);
    const ms = succ(mine), ts = theirs.reduce((s, f) => s + ref.succOf(f), 0);
    const closer = ms > ts;
    const d0 = n(ob.dist);
    await ctx.screen.tap(closer ? "chase-closer" : "chase-farther"); await wait(ctx, 200);
    const s2 = await ctx.screen.read("chase-status");
    const want = closer ? Math.max(-1, d0 - 1) : Math.min(n(ob.ranges), d0 + 1);
    await ctx.verify(bot, "chase.distance", (n(s2.dist) !== want) ? [{ message: `Distance ${d0} moved ${closer ? "closer" : "farther"} should be ${want}, the chase shows ${s2.dist}` }] : []);
    const ids = ["chase-obstacle", "chase-driving", "chase-npc"];
    let shot = "";
    // From round two, open fire with the Spinner's autocannon.
    if (round >= 1 && n((await veh("prey")).hull) > 0) {
      const hb = n((await veh("prey")).hull);
      await ctx.screen.tap("chase-vweapon", { where: { side: "pursuer" } }); await wait(ctx, 250);
      await ctx.screen.tap("vweapon-pick", { where: { key: "autocannon" } }); await wait(ctx, 250);
      await press(ctx, "Roll"); await wait(ctx, 200);
      const gd = await dice(ctx); const gs = succ(gd);
      await press(ctx, "Apply result"); await wait(ctx, 250);
      const ha = n((await veh("prey")).hull);
      const wantHull = gs >= 1 ? Math.max(0, hb - (3 + gs - 1)) : hb;
      await ctx.verify(bot, "chase.vehicle", (ha !== wantHull) ? [{ message: `Autocannon (Damage 3) with ${gs} success${gs === 1 ? "" : "es"} on Hull ${hb} should leave ${wantHull}, the chase shows ${ha}` }] : []);
      shot = ` ${me} opens up with the autocannon: Firearms ${fmt(gd)} — ${gs >= 1 ? `a hit for ${3 + gs - 1}, Hull ${hb} → ${ha}${ha === 0 ? ": the cycle is wrecked" : ""}` : "wide"}.`;
      ids.push("chase-weapon");
    }
    const caught = n(s2.dist) <= 0, away = n(s2.dist) >= n(ob.ranges), wrecked = n((await veh("prey")).hull) <= 0;
    await step(ctx, { title: `Chase, round ${round + 1}`, story: `The suspect's maneuver comes off the NPC Chase Maneuvers table: ${nmText}. Obstacle (D${ob.obstacleDie}=${ob.obstacleRoll}). Driving: ${me} ${fmt(mine)} (${ms}) against the cycle's ${theirs.join(" / ")} (${ts}) — ${closer ? "closing" : "losing ground"}; distance now ${["Engaged", "Short", "Medium", "Long", "Extreme"][n(s2.dist)] || (n(s2.dist) < 0 ? "Engaged" : "gone")}.${shot}`, rule: "The obstacle is a D12 on the environment's table. Distance moves one category a round; Engaged is caught, past Extreme the prey is away (§3.12).", ids, dice: fmt(mine) });
    if (caught || away || wrecked) {
      if (caught && (await hasBtn(ctx, /^Free attack/))) {
        await press(ctx, /^Free attack/); await wait(ctx, 250);
        const w = (await ctx.screen.all("weapon-pick"))[0];
        if (w) { await ctx.screen.tap("weapon-pick", { where: { key: w.key } }); await wait(ctx, 200); await press(ctx, "Roll", { optional: true }); await wait(ctx, 200); }
        await ctx.screen.tap("roll-done").catch(() => {}); await closeAll(ctx);
      }
      await step(ctx, { title: caught ? "Caught" : wrecked ? "Wrecked" : "Gone", story: caught ? `Engaged: the pursuer gets a free Hand-to-Hand attack, no defence roll.` : wrecked ? "The Spinner Cycle spins down onto a rooftop, smoking. The chase is over." : "Past Extreme range: the cycle is lost in the traffic lanes.", rule: "Caught: the pursuer's free close-combat attack (§3.12). A vehicle at Hull 0 is wrecked.", ids: ["chase-end"] });
      break;
    }
    await ctx.screen.tap("chase-next"); await wait(ctx, 200);
  }
  await ctx.screen.tap("chase-end"); await wait(ctx, 150);
  return true;
}
module.exports.more.push(["chase", chase]);

// ---- 8. The Kit: every Solo tab and table ---------------------------------------------------------
// Press each listed tool; every result must land in its own card and every die face fit its die.
async function pressAll(ctx, bot, labels, tab) {
  let rolled = 0;
  for (const l of labels) {
    const before = (await ctx.screen.all("result")).length;
    if (!(await press(ctx, l, { optional: true }))) { await ctx.find("stall", `Kit ▸ ${tab}: no "${l}" to press`, "", bot); continue; }
    await wait(ctx, 150);
    if (await ctx.screen.has("dialog")) {
      if (await ctx.screen.has("prompt-input")) await ctx.screen.tap("dialog-ok"); else await closeAll(ctx);
    }
    const all = await ctx.screen.all("result");
    if (all.length <= before && !(await ctx.screen.has("result"))) { await ctx.find("stall", `Kit ▸ ${tab}: "${l}" showed no result`, "", bot); continue; }
    rolled++;
  }
  for (const r of await T.results(ctx)) { for (const part of [r.title, r.body]) { const { out } = oracleDice(part, `${tab} ▸ ${r.title}`); await rep(ctx, bot, out); } }
  return rolled;
}
async function kit(ctx, bot) {
  chapter(ctx, "The Kit — every Solo tool", "Guided play hides the machinery. The Kit button opens it: eight tabs that follow the book's Investigation Procedure, each tool rolling the official Solo Mode (or Core Case File) table it names.");
  const me = bot.mem.heroName;
  await kitTab(ctx, bot, "case");
  // Open the second case from the Case tab this time.
  if (await press(ctx, "Open a case — roll the briefing", { optional: true })) {
    await wait(ctx, 200);
    if (await ctx.screen.has("prompt-input")) { await ctx.screen.type("prompt-input", "Paper Lanterns"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 300); }
    await kitTab(ctx, bot, "case");
  }
  const caseTools = ["Origin Seed (D12)", "Generate full briefing", "Assignment", "Relevance", "Complication", "Personal Hook", "Theme (D10)", "Core Assignment", "Sector (D8)", "Twist (D12)", "Main NPC", "Full cast", "Someone involved", "Where it starts", /Cipher oracle/, "Clue (D8)", "Sector location (D6×D6)", "Final Confrontation (D10)", "Mood (D8×3)"];
  await ctx.page.evaluate(() => document.querySelectorAll("details").forEach((d) => { if (!d.classList.contains("how")) d.open = true; }));
  const nc = await pressAll(ctx, bot, caseTools, "Case");
  await step(ctx, { title: "Case tab", story: `With "Paper Lanterns" open, every case-building table rolls in place — ${nc} of them: the Solo briefing (assignment D6×D10, relevance, complication, hook), the Core Case File Generator (theme, assignment, sector, twist, Case Table 3's main cast of D3+3), and the "seek inspiration" tools. Each result lands in its own card with Reroll, Pin and dismiss.`, rule: "Solo Mode gives four official ways to open a case: trust your gut, follow a thread, the Core Case File Generator, or seek inspiration (§3.15).", ids: ["kit-case"] });
  // Shift: Location, the Countdown timer and its ladder.
  await kitTab(ctx, bot, "shift");
  await pressAll(ctx, bot, ["Location", "Roll the timer"], "Shift");
  await press(ctx, "Upgrade", { optional: true }); await press(ctx, "Downgrade", { optional: true });
  await step(ctx, { title: "Shift tab", story: "Step 1 and 2 of the Investigation Procedure: a Location (Environment and Place, each a D6 block then a D12 within it) and the once-per-Shift Countdown Event Check, with the escalation ladder drawn under the timer.", rule: "Two-tier rolls: the D6 picks the block, the D12 the entry in it (Solo Mode).", ids: ["kit-shift", "countdown"] });
  // Scene: every oracle.
  await kitTab(ctx, bot, "scene");
  await ctx.page.evaluate(() => { const s = document.querySelector('select[aria-label^="Question odds"]'); if (s) { s.value = "high"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
  const sceneTools = ["Scene Check (D8)", "Scene Category (D12)", "Question Check", /Cipher oracle/, "Crit Success (D8)", "Meaning (D8)", "Evidence Descriptor", "Evidence Type", "Full clue", "Sphere", "Trait", "Human or Replicant (D10)", "NPC Skill (D8)", "Full NPC", "NPC Tactics (D8)", "NPC is the pursuer (D8)", "NPC is the prey (D8)"];
  const ns = await pressAll(ctx, bot, sceneTools, "Scene");
  const q = (await T.results(ctx)).find((r) => /^Question/.test(r.title));
  await step(ctx, { title: "Scene tab", story: `Framing and playing the scene: Scene Check (how hard), Scene Category, the yes/no Question Check (odds set to "likely")${q ? ` — "${q.body.slice(0, 80)}"` : ""}, Imagining Clues, the character generator with the D10 human-or-Replicant check, NPC skill and tactics, and the NPC chase table: ${ns} oracles.`, rule: "Character generator: D10 — 1 Replicant, 2–9 human, 10 ambiguous. NPC rolls are never pushed (Solo Mode).", ids: ["kit-scene", "kit-question"] });
  // A roll from the Scene tab, in place (no trip to the sheet).
  await ctx.page.evaluate(() => { const s = document.querySelector('select[aria-label^="Skill to roll"]'); if (s) { s.value = "observation"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
  if (await press(ctx, "Roll", { optional: true })) {
    await wait(ctx, 200);
    if (!(await ctx.screen.has("roll-outcome"))) await press(ctx, "Roll", { optional: true });
    await wait(ctx, 200);
    const ds = await dice(ctx);
    await step(ctx, { title: "Rolling in place", story: `${me} rolls Observation without leaving the Scene tab: ${fmt(ds)}. The roll goes to the roll log and, with Solo on, into the case notes.`, ids: ["kit-roll-in-place"], dice: fmt(ds) });
    await ctx.screen.tap("roll-done").catch(() => {}); await closeAll(ctx);
  }
  // Meaning tables (house aid).
  const meanings = ["Actions", "Descriptors", "Characters", "Locations", "Objects", "Events"];
  await pressAll(ctx, bot, meanings, "Scene");
  await step(ctx, { title: "Meaning Tables", story: "A house aid beside the official Cipher: six two-column D100 tables of original words — Actions, Descriptors, Characters, Locations, Objects, Events. Read the pair as a prompt.", rule: "House aid, not canon (§3.19). It awards nothing.", ids: ["meaning"] });
  // Leads: a hypothesis, rated up, checked.
  await kitTab(ctx, bot, "leads");
  await press(ctx, "＋ Add Hypothesis");
  await ctx.screen.type("prompt-input", "The lantern maker sold the forged papers"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 250);
  await press(ctx, "Upgrade The lantern maker sold the forged papers"); await press(ctx, "Upgrade The lantern maker sold the forged papers");
  const lead = (await ctx.screen.all("lead")).find((l) => /lantern/.test(l.theory));
  const v0 = await F.status(ctx) || {};
  await ctx.page.$$eval('[data-bot="lead"]', (els) => { const e = els.find((x) => /lantern/.test(x.dataset.botTheory)); e && e.querySelector('[data-bot-label="Check"]').click(); });
  await wait(ctx, 300);
  const conf = await ctx.screen.read("dialog");
  const res = (await T.results(ctx)).find((r) => /Hypothesis|lantern/i.test(r.title + r.body));
  if (conf) await ctx.screen.tap("dialog-cancel");   // "did that end the case?" — not yet
  await wait(ctx, 200);
  await step(ctx, { title: "Leads", story: `A theory of ${me}'s own, rated D6 and upgraded twice to ${lead ? lead.die : "D10"} as the evidence came in, then checked: ${res ? res.body.slice(0, 140) : "—"}. The check pays only when it ends the case, so the app asks first — not yet.`, rule: "Hypothesis tracker: ratings climb D6→D8→D10→D12→D12/D6…; the Hypothesis Check rolls the rating as Base Dice, no push (Solo Mode).", ids: ["kit-leads"] });
  // Wrap: tick the awards, apply them; a Downtime event; end the Shift.
  await kitTab(ctx, bot, "wrap");
  const before = await toSheet(ctx, bot);
  await kitTab(ctx, bot, "wrap");
  await ctx.page.evaluate(() => document.querySelectorAll("details.rules__group").forEach((d) => (d.open = true)));
  await ctx.page.evaluate(() => {
    const tick = (title, i) => { const d = [...document.querySelectorAll("details.rules__group")].find((x) => x.querySelector("summary").textContent.startsWith(title)); const c = d && d.querySelectorAll("input[type=checkbox]")[i]; if (c && !c.checked) c.click(); };
    tick("Humanity Gain", 2); tick("Humanity Gain", 4); tick("Promotion Gain", 0);
  });
  await wait(ctx, 250);
  await press(ctx, /^Apply to /, { optional: true }); await wait(ctx, 250);
  if (await ctx.screen.has("dialog-ok")) { await ctx.screen.tap("dialog-ok"); await wait(ctx, 300); }
  const after = await toSheet(ctx, bot);
  await ctx.verify(bot, "advance.awards", (after.humanity !== before.humanity + 2) ? [{ message: `Two Humanity ticks: ${before.humanity} → ${before.humanity + 2}, the sheet shows ${after.humanity}` }] : []);
  await ctx.verify(bot, "advance.awards", (after.pp !== before.pp + 1) ? [{ message: `One Promotion tick: ${before.pp} → ${before.pp + 1}, the sheet shows ${after.pp}` }] : []);
  await kitTab(ctx, bot, "wrap");
  await pressAll(ctx, bot, ["Downtime Event (D12)"], "Wrap");
  await step(ctx, { title: "Wrap", story: `The award checklists: ${me} learned something significant about someone's life and something that changed how they see the world (+1 Humanity each), and found a clue that led to real progress (+1 Promotion). Applied straight to the sheet: Humanity ${before.humanity} → ${after.humanity}, Promotion ${before.pp} → ${after.pp}.`, rule: "Session awards (Core Ch09 / Solo Mode): +1 Promotion per gain, −1 per loss; +1 Humanity per item. Five or more Promotion in one session is a distinction.", ids: ["kit-wrap"] });
  // Notes: add a line, open the editor, read every roll.
  await kitTab(ctx, bot, "notes");
  const qa = ctx.page.locator('input[placeholder], textarea').filter({ hasNot: ctx.page.locator("[hidden]") }).last();
  await ctx.page.evaluate(() => { const i = [...document.querySelectorAll(".notes-quick input, .notes__quick input, input.notes-add, input")].find((x) => x.closest(".card") && /notes/i.test(x.closest(".card").textContent)); if (i) { i.value = "The lanterns were all lit at once. Someone signalled."; i.dispatchEvent(new Event("input", { bubbles: true })); } });
  await press(ctx, "Add the line", { optional: true });
  await press(ctx, "All rolls", { optional: true }); await wait(ctx, 200);
  await step(ctx, { title: "Case notes", story: "Everything lands in the notes as it happens — briefings, finds, the lines written on the cards, pinned rolls — read as a timeline, with a quick-add line and an editor. The roll log beside it can show the oracle's rolls or every roll on the device.", ids: ["kit-notes"] });
  await press(ctx, "Edit notes", { optional: true }); await wait(ctx, 150);
  return true;
}
module.exports.more.push(["kit", kit]);

// ---- 9. The Case Board (house aid) ---------------------------------------------------------------
async function earnChecks(ctx, bot, want) {
  let got = 0;
  await toSheet(ctx, bot); await press(ctx, "Skills", { optional: true });
  for (let t = 0; t < want * 4 && got < want; t++) {
    const key = ctx.rng.pick(["observation", "insight", "connections", "tech"]);
    await ctx.screen.tap("skill", { where: { key } }); await wait(ctx, 250);
    if (await press(ctx, /Earn a Discovery Check/, { optional: true })) got++;
    await ctx.screen.tap("roll-done").catch(() => {}); await closeAll(ctx);
  }
  return got;
}
async function board(ctx, bot) {
  chapter(ctx, "The Case Board — a house aid", "Not canon: a clue-and-suspect board after the Mystery Matrix procedure (Mythic Magazine), filled from the official Solo Mode tables. It awards nothing; its answer goes back to the book as a hypothesis.");
  const me = bot.mem.heroName;
  await kitTab(ctx, bot, "board");
  for (const l of ["＋ Clue — rolled from the tables", "＋ Clue — rolled from the tables", "＋ Suspect — rolled from the tables", "＋ Suspect — rolled from the tables"]) { await press(ctx, l); await wait(ctx, 150); }
  if (await press(ctx, "＋ Suspect — written by you", { optional: true })) { await ctx.screen.type("prompt-input", "The lantern maker"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 200); if (await ctx.screen.has("prompt-input")) await ctx.screen.tap("dialog-ok"); }
  await press(ctx, "Prompt (Cipher)", { optional: true });
  // Connect the first clue to a suspect by hand.
  if (await press(ctx, "Connect C1", { optional: true })) {
    await wait(ctx, 200);
    await ctx.page.$$eval('[data-bot="dialog"] button', (els) => { const b = els.find((x) => /^S\d/.test((x.textContent || "").trim()) || /S\d/.test(x.dataset.botLabel || "")); b && b.click(); });
    await wait(ctx, 200); await closeAll(ctx);
  }
  const boxes = await ctx.screen.all("board-box");
  await step(ctx, { title: "Pinning it up", story: `${boxes.length} boxes on the cork: clues rolled from Imagining Clues, suspects named off Case Table 3, one suspect written in by hand, a Cipher prompt for what ties them. C1 gets a string to a suspect — connections run clue to suspect only, never twice.`, rule: "House aid (§3.17): up to 20 boxes; a connection runs clue↔suspect only.", ids: ["board-box", "board-connect"] });
  // Discovery Checks are earned with investigative successes on the sheet, then spent on the board.
  let spent = 0, clinched = false;
  for (let round = 0; round < 4 && !clinched; round++) {
    const got = await earnChecks(ctx, bot, 4);
    if (round === 0) await step(ctx, { title: "Earning checks", story: `Back on the sheet, every successful Observation, Insight, Connections or Tech roll offers to bank a Discovery Check — ${got} banked.`, ids: ["discovery-bank"], shot: false });
    await kitTab(ctx, bot, "board");
    for (let i = 0; i < got && !clinched; i++) {
      const nb = (await ctx.screen.all("board-box")).length;
      await press(ctx, "Discovery Check"); await wait(ctx, 250);
      if (await ctx.screen.has("dialog-ok")) { await ctx.screen.tap("dialog-cancel"); break; }
      spent++;
      const r = (await T.results(ctx)).filter((x) => /^Discovery Check/.test(x.title)).pop();
      const m = r && r.title.match(/(\d+) \+ boxes = (\d+)/);
      if (m) {
        const face = +m[1], total = +m[2];
        await ctx.verify(bot, "house.discovery", (!(face >= 1 && face <= 100)) ? [{ message: `Discovery Check: a D100 showed ${face}` }] : []);
        await ctx.verify(bot, "house.discovery", (total !== face + nb) ? [{ message: `Discovery Check: D100 ${face} + ${nb} boxes = ${face + nb}, the app says ${total}` }] : []);
        clinched = /clincher/i.test(r.body);
        const hasSuspect = (await ctx.screen.all("board-box")).some((b) => b.kind === "suspect");
        await ctx.verify(bot, "house.discovery", (total >= 101 && hasSuspect && !clinched) ? [{ message: `Discovery Check total ${total} (101+) is the clincher, the board says: ${r.body.slice(0, 80)}` }] : []);
        if (spent === 1 || clinched) await step(ctx, { title: clinched ? "The clincher" : "A Discovery Check", story: `D100 ${face} + ${nb} boxes = ${total}: ${r.body.slice(0, 220)}`, rule: "Discovery Check: D100 + the boxes on the board; 101+ is the clincher, and an outcome the board cannot honour becomes nothing (§3.17).", ids: clinched ? ["board-discovery", "board-clincher"] : ["board-discovery"] });
      }
    }
  }
  if (clinched && (await press(ctx, /Promote to a hypothesis/, { optional: true }))) {
    await wait(ctx, 200);
    if (await ctx.screen.has("prompt-input")) { await ctx.screen.tap("dialog-ok"); await wait(ctx, 300); }
    const leads = await ctx.screen.all("lead");
    await step(ctx, { title: "Back to the book", story: `The board names an answer, but the board awards nothing: ${me} promotes it to a hypothesis on Leads (${leads.length} lead${leads.length === 1 ? "" : "s"} now), where the official Hypothesis Check will settle it.`, ids: ["board-promote"] });
  }
  return true;
}
module.exports.more.push(["board", board]);

// ---- 10. Rest and recovery ----------------------------------------------------------------------
async function recovery(ctx, bot) {
  chapter(ctx, "Rest and recovery", "Shifts are the clock. Three investigation Shifts in a row and the job starts to cost stress; Downtime heals.");
  const me = bot.mem.heroName;
  let v = await toSheet(ctx, bot);
  if (v.health > 0) {
    await T.adjust(ctx, true);
    while (v.health > 0) { await press(ctx, "decrease Health"); v = await sheet(ctx); }
    await T.adjust(ctx, false);
    await step(ctx, { title: "Broken", story: `${me} is left in an alley with Health 0 — Broken: no actions, no skill rolls, can't defend; any further damage forces a critical injury.`, rule: "Broken by damage at 0 Health (§3.6).", ids: ["adjust"] });
  }
  // Someone gives first aid.
  if (await press(ctx, /^First Aid/, { optional: true })) {
    await wait(ctx, 250);
    await ctx.screen.tap("aid-npc"); await wait(ctx, 250);
    await press(ctx, "Roll", { optional: true }); await wait(ctx, 200);
    const ds = await dice(ctx); const sc = succ(ds);
    await rep(ctx, bot, ref.roll({ dice: ds, succ: null, ok: null, expectSizes: [8, 8], label: "First Aid by a Competent NPC" }));
    await press(ctx, "Apply result", { optional: true }); await wait(ctx, 250);
    const a = await sheet(ctx);
    await rep(ctx, bot, ref.firstAid({ succ: sc, before: v.health, after: a.health, hmax: a.hmax, label: "First Aid" }));
    await step(ctx, { title: "First aid", story: `A medic from the corner clinic kneels over ${me}: Medical Aid ${fmt(ds)} — ${sc >= 1 ? `${sc} Health back (${v.health} → ${a.health})` : "not enough; still Broken"}.`, rule: "A Broken character cannot roll, so First Aid is someone else's MEDICAL AID: 1 Health per success; Glue gives advantage (§3.6, §3.8). Here an NPC at the Solo Mode skill level Competent (d8 + d8), never pushed.", ids: ["first-aid"], dice: fmt(ds) });
    v = a;
  }
  // Investigation Shifts up to and past the limit (Broken and alone heals +1 a Shift).
  for (let i = 0; i < 5; i++) {
    const b = await sheet(ctx);
    await ctx.screen.tap("investigation-shift"); await wait(ctx, 250);
    while (await ctx.screen.has("roll-done")) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); }
    await closeAll(ctx);
    const a = await sheet(ctx);
    await rep(ctx, bot, ref.investigation({ before: { ...b, specialties: (b.specialties || "").split(",") }, after: a, married: (b.specialties || "").includes("married_to_the_job"), label: `${me}: Investigation Shift` }));
    if (a.shifts > a.limit) {
      await step(ctx, { title: "Past the limit", story: `Shift ${a.shifts} without a break against a limit of ${a.limit}: Resolve ${b.resolve} → ${a.resolve}.${b.health === 0 ? " Broken and alone, the Shift also brought back a point of Health." : ""}`, rule: "After three investigation Shifts (four with Married to the Job) you need a Downtime Shift or take 1 stress per extra Shift (§3.8). Broken and alone heals 1 Health per Shift.", ids: ["investigation", "over-limit"] });
      break;
    }
    if (i === 0) cover(ctx, "investigation");
  }
  // Downtime, with and without medical care.
  for (const tag of ["downtime-shift", "downtime-care"]) {
    const b = await sheet(ctx);
    await ctx.screen.tap(tag); await wait(ctx, 250);
    while (await ctx.screen.has("roll-done")) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); }
    await closeAll(ctx);
    const a = await sheet(ctx);
    await rep(ctx, bot, ref.downtime({ before: b, after: a, nature: b.nature, care: tag === "downtime-care", hmax: a.hmax, rmax: a.rmax, label: me }));
    await step(ctx, { title: tag === "downtime-care" ? "Downtime with care" : "Downtime", story: `${tag === "downtime-care" ? "A doctor's visit on top of the rest" : "A Shift off: sleep, noodles, rain on the window"}. Health ${b.health} → ${a.health}, Resolve ${b.resolve} → ${a.resolve}; the Shift count back to 0.`, rule: "Downtime: humans heal 1 Health per Shift, Replicants 2, +1 with medical care; Resolve heals 1 the same Shift (§3.8).", ids: [tag === "downtime-care" ? "downtime-care" : "downtime"] });
  }
  return true;
}

// ---- 11. The GM screen ---------------------------------------------------------------------------
async function gmScreen(ctx, bot) {
  chapter(ctx, "The GM screen", "For a table with a Game Runner — but a solo player can use it as a reference screen too. Turned on in Settings, it gets its own Menu entry.");
  const me = bot.mem.heroName;
  await T.setToggle(ctx, bot, "gm", true);
  await F.goMenu(ctx, bot, "gm");
  const tab = async (key) => { await ctx.screen.tap("tab", { where: { key } }); await wait(ctx, 250); };
  await tab("prep");
  await pressAll(ctx, bot, ["Theme (D10)", "Assignment", "Sector (D8)", "Twist (D12)", "Full Case Briefing", "How to stat an NPC", "Main NPC", "Full cast", "Clue (D8)", "Final Confrontation (D10)"], "GM Prep");
  await closeAll(ctx);
  await step(ctx, { title: "Prep", story: "The Game Runner's case builder: the Core Case File Generator table by table, a main cast of D3+3 off Case Table 3, a clue, the final confrontation, and how to stat an NPC on the fly.", rule: "Core Ch09 Case File Generator; NPC build: an average human is C in everything (§3.13, §3.16).", ids: ["gm-screen"] });
  await tab("play");
  const before = (await ctx.screen.all("gm-party")).find((r) => r.name === me);
  await ctx.screen.tap("gm-adjust", { where: { name: me, act: "res-down" } }); await wait(ctx, 200);
  const after = (await ctx.screen.all("gm-party")).find((r) => r.name === me);
  await ctx.verify(bot, "vitals.floor", (before && after && n(after.resolve) !== Math.max(0, n(before.resolve) - 1)) ? [{ message: `GM −1 Resolve on ${me}: ${before.resolve} → ${Math.max(0, n(before.resolve) - 1)}, the panel shows ${after.resolve}` }] : []);
  await press(ctx, /^Conditions/, { optional: true }); await wait(ctx, 200);
  if (await ctx.page.locator('[data-bot="dialog"] input[type="checkbox"]').first().check().then(() => true).catch(() => false)) cover(ctx, "gm-conditions");
  await closeAll(ctx);
  await ctx.screen.tap("gm-adjust", { where: { name: me, act: "rewards" } }); await wait(ctx, 200);
  for (let i = 0; i < 5; i++) { await ctx.screen.tap("reward", { where: { key: "promotionPoints", dir: "up" } }); await ctx.screen.tap("reward", { where: { key: "humanityPoints", dir: "up" } }); }
  await ctx.screen.tap("roll-done"); await wait(ctx, 200);
  const rew = (await ctx.screen.all("gm-party")).find((r) => r.name === me);
  await pressAll(ctx, bot, ["Location (D6×D6)", "Mood (D8×3)"], "GM Play");
  await step(ctx, { title: "The party panel", story: `Every detective on the device with live Health and Resolve. The Game Runner takes a point of Resolve off ${me} (${before ? before.resolve : "?"} → ${after ? after.resolve : "?"}), marks them Prone, and hands out the session's rewards: +5 Promotion, +5 Humanity (Promotion now ${rew ? rew.pp : "?"}). Scene dressing: a sector location and a mood piece.`, ids: ["gm-adjust", "gm-rewards"] });
  await tab("fight");
  await ctx.page.evaluate(() => { const s = [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "street_thug")); if (s) { s.value = "corporate_killer"; s.dispatchEvent(new Event("change", { bubbles: true })); } });
  await press(ctx, "Drop into Combat", { optional: true }); await wait(ctx, 250);
  await F.goMenu(ctx, bot, "combat");
  const cs = await ctx.screen.all("combatant");
  if (!cs.some((c) => c.name === "Corporate Killer")) await ctx.find("consistency", "The GM dropped a Corporate Killer into the fight, the tracker does not have one", "", bot);
  await step(ctx, { title: "Drop-in combatant", story: "From the GM's Fight tab, a Corporate Killer is dropped straight into the combat tracker, stats and all.", ids: ["gm-drop"] });
  if (await ctx.screen.has("combat-end")) { await ctx.screen.tap("combat-end"); await ctx.screen.tap("dialog-ok"); await wait(ctx, 200); }
  await F.goMenu(ctx, bot, "gm");
  await tab("wrap");
  await pressAll(ctx, bot, ["Disciplinary (D6)", "Downtime Event (D8)"], "GM Wrap");
  await step(ctx, { title: "Wrap", story: "After the session: a disciplinary action for misconduct (D6) and the Core book's own D8 Downtime event table — different from Solo Mode's D12.", ids: ["gm-screen"] });
  // Prone came from the GM; clear it on the sheet.
  await toSheet(ctx, bot); await press(ctx, "Prone", { optional: true });
  return true;
}

// ---- 12. Advancement ----------------------------------------------------------------------------
async function advancement(ctx, bot) {
  chapter(ctx, "Advancement", "Two currencies: Promotion Points buy specialties (and LAPD gear); Humanity Points raise skills, one step, in Downtime.");
  const me = bot.mem.heroName;
  let v = await toSheet(ctx, bot);
  await press(ctx, "Record", { optional: true });
  if (v.pp >= 5) {
    await ctx.screen.tap("learn-specialty"); await wait(ctx, 250);
    const picks = await ctx.screen.all("specialty-pick");
    const pick = picks.find((p) => p.key === "hardened") || picks.find((p) => p.key === "tough") || picks[0];
    if (pick) {
      await ctx.screen.tap("specialty-pick", { where: { key: pick.key } }); await wait(ctx, 250);
      const a = await sheet(ctx);
      await rep(ctx, bot, ref.specialty({ before: v.pp, after: a.pp, label: `${me} learns ${pick.key}` }));
      await F.readSheet(ctx, bot);
      await step(ctx, { title: `Training: ${pick.key.replace(/_/g, " ")}`, story: `A Shift at the Training Grounds: ${me} learns ${pick.key.replace(/_/g, " ")} for 5 Promotion Points (${v.pp} → ${a.pp}).${["hardened", "tough"].includes(pick.key) ? ` It raises max ${pick.key === "tough" ? "Health" : "Resolve"} by one — ${pick.key === "tough" ? `${v.hmax} → ${a.hmax}` : `${v.rmax} → ${a.rmax}`}.` : ""}`, rule: "A specialty costs 5 Promotion Points and a Shift at the Training Grounds (§3.10).", ids: ["specialty"] });
      v = a;
    } else await closeAll(ctx);
  }
  if (v.humanity >= 5) {
    await ctx.screen.tap("raise-skill"); await wait(ctx, 250);
    const rows = (await ctx.screen.all("skill-raise")).filter((r) => !r.disabled);
    const pick = rows.find((r) => r.level === "D") || rows[0];
    if (pick) {
      await ctx.screen.tap("skill-raise", { where: { key: pick.key } }); await wait(ctx, 250);
      const a = await sheet(ctx);
      const to = Object.fromEntries(a.skills.split(",").map((x) => x.split("=")))[pick.key];
      await rep(ctx, bot, ref.skillStep({ from: pick.level, to, cost: n(pick.cost), before: v.humanity, after: a.humanity, label: `${me} raises ${pick.key}` }));
      await step(ctx, { title: `${pick.key.replace(/_/g, " ")} ${pick.level} → ${to}`, story: `Humanity spent on a skill: ${pick.key.replace(/_/g, " ")} from ${pick.level} to ${to} for ${pick.cost} (${v.humanity} → ${a.humanity}).`, rule: "Raising a skill one step costs Humanity: D→C 5, C→B 10, B→A 15; attributes never rise (§3.10).", ids: ["skill-step"] });
    } else await closeAll(ctx);
  }
  return true;
}

// ---- 13. Closing the case, cold ------------------------------------------------------------------
async function closing(ctx, bot) {
  chapter(ctx, "Case files", "Not every case ends in an arrest. Closing one files it — solved or cold — and the file survives a fresh start.");
  const me = bot.mem.heroName;
  await kitTab(ctx, bot, "case");
  if (await press(ctx, /Close the case/, { optional: true })) {
    await wait(ctx, 250);
    // Who did it: left blank. How it ended: cold.
    for (let i = 0; i < 3 && (await ctx.screen.has("prompt-input")); i++) {
      const d = await ctx.screen.read("dialog");
      await ctx.screen.type("prompt-input", /how/i.test(d ? d.title + d.text : "") ? "The lanterns went dark and so did every witness. Cold." : "");
      await ctx.screen.tap("dialog-ok"); await wait(ctx, 250);
    }
    await closeAll(ctx);
    await step(ctx, { title: "Filed cold", story: `${me} closes "Paper Lanterns" with no culprit named. It is filed with the Shifts it took and what it paid, stamped COLD.`, ids: ["case-cold"] });
  }
  await F.nav(ctx, bot, "files");
  await press(ctx, /^Case files/, { optional: true }); await wait(ctx, 250);
  await step(ctx, { title: "Files", story: "The Files destination: the detectives on this device, and every closed case as a folder stamped SOLVED or COLD.", ids: ["files"] });
  // Follow a thread from the filed case.
  await kitTab(ctx, bot, "case");
  await ctx.page.evaluate(() => document.querySelectorAll("details").forEach((d) => { if (!d.classList.contains("how") && !d.classList.contains("rowmenu")) d.open = true; }));
  if (await press(ctx, /Seed from an old case/, { optional: true })) {
    await wait(ctx, 250);
    await ctx.page.$$eval('[data-bot="dialog"] button.list__row', (els) => els[0] && els[0].click());
    await wait(ctx, 250); await closeAll(ctx);
    await step(ctx, { title: "Follow a thread", story: "One of the book's four ways in: a loose end from a filed case. The picker lists the case files and seeds a new case note from the one chosen.", ids: ["thread"] });
  }
  await kitTab(ctx, bot, "notes");
  if (await press(ctx, "Start a fresh case", { optional: true })) {
    await wait(ctx, 200); if (await ctx.screen.has("dialog-ok")) await ctx.screen.tap("dialog-ok"); await wait(ctx, 300);
    await step(ctx, { title: "A fresh start", story: "Start a fresh case wipes every solo tab, both roll logs, the Case Board and any fight or chase — but never the detective, and never the case files.", ids: ["fresh-case"] });
  }
  return true;
}

// ---- 14. The last bullet ------------------------------------------------------------------------
async function lastBullet(ctx, bot) {
  chapter(ctx, "The last bullet", "Every Blade Runner's file ends somewhere: a beating in a back room. The sheet's own critical-injury tool rolls the book's Crushing table; the death procedure does the rest.");
  const me = bot.mem.heroName;
  let v = await toSheet(ctx, bot);
  for (let t = 0; t < 14 && v.dead !== "1"; t++) {
    const c0 = v.crits;
    await press(ctx, "＋ Take a critical injury"); await wait(ctx, 200);
    await press(ctx, "Crushing"); await press(ctx, "d12");
    await press(ctx, "Roll injury"); await wait(ctx, 300);
    v = await sheet(ctx);
    const inj = (await ctx.screen.all("injury")).pop();
    if (!inj) continue;
    await rep(ctx, bot, ref.critEntry({ type: inj.type, roll: n(inj.roll), instant: inj.instant === "1", dead: v.dead === "1", label: `${me}: ${inj.name}` }));
    if (t === 0 || inj.lethal === "1") await step(ctx, { title: inj.name, story: `A ${inj.type} Crit Die — d12 = ${inj.roll}: ${inj.name}${inj.instant === "1" ? ". Killed outright." : inj.lethal === "1" ? `, lethal: a death save every ${inj.interval}.` : ". Painful, not lethal."}`, rule: "Critical injuries (§3.7): roll the Crit Die on the Crushing or Piercing D12 table. Crushing 12 and Piercing 8, 10, 12 kill outright.", ids: ["crit-table", ...(inj.instant === "1" ? ["instant-kill", "death"] : [])] });
    if (inj.instant === "1") break;
    if (inj.lethal === "1") {
      // A lethal wound: one attempt to stabilize, then death saves until it ends.
      if (!S(ctx).stabTried) {
        S(ctx).stabTried = true;
        const broken = (await sheet(ctx)).health <= 0;
        await press(ctx, "Stabilize (MEDICAL AID)"); await wait(ctx, 200);
        if (broken) { await ctx.screen.tap("aid-npc"); await wait(ctx, 200); }
        await press(ctx, "Roll"); await wait(ctx, 200);
        const ds = await dice(ctx); await press(ctx, "Apply result"); await wait(ctx, 250);
        await step(ctx, { title: "Stabilize", story: `${broken ? `${me} is Broken and can't treat the wound; a stranger in the back room does (an NPC, Competent)` : `${me} packs the wound alone, at disadvantage`}: Medical Aid ${fmt(ds)}. ${succ(ds) >= 1 ? "It holds; the interval steps up." : "Blood keeps coming."}`, rule: "Stabilizing yourself while not Broken is at disadvantage; a success steps the interval up a category, and a treated Shift-crit ends the saves (§3.7).", ids: ["stabilize"], dice: fmt(ds) });
      }
      for (let s = 0; s < 6; s++) {
        v = await sheet(ctx);
        if (v.dead === "1" || v.dying !== "1") break;
        if (!(await press(ctx, "Death save (STAMINA)", { optional: true }))) break;
        await press(ctx, "Roll"); await wait(ctx, 200);
        const ds = await dice(ctx);
        await press(ctx, "Apply result"); await wait(ctx, 250);
        const a = await sheet(ctx);
        await rep(ctx, bot, ref.deathSave({ succ: succ(ds), dead: a.dead === "1", label: `${me}'s death save` }));
        await step(ctx, { title: "Death save", story: `Stamina ${fmt(ds)} — ${a.dead === "1" ? `${me} dies.` : "still breathing. Another save next interval."}`, rule: "A failed death save is death. While Broken the save cannot be pushed (§3.7).", ids: ["death-save", ...(a.dead === "1" ? ["death"] : [])], dice: fmt(ds) });
        v = a;
        if (a.dead === "1") break;
      }
    }
  }
  v = await sheet(ctx);
  if (v.dead === "1") {
    await step(ctx, { title: "DECEASED", story: `${me}'s sheet is stamped DECEASED. Every roll is refused now; guided play will not hand the dead a case. The banner offers a new Blade Runner — or, for a misclick, Undo.`, ids: ["death"] });
    if (await press(ctx, /^Undo — that was a misclick|^↺ Undo/, { optional: true })) {
      if (await ctx.screen.has("dialog-ok")) await ctx.screen.tap("dialog-ok"); await wait(ctx, 300);
      const a = await sheet(ctx);
      if (a.dead === "1") await ctx.find("stall", "Undo did not bring the detective back", "", bot);
      await step(ctx, { title: "Undo", story: "Undo — that was a misclick: the walkthrough brings them back to show it exists. In a real game, the file stays closed.", ids: ["undo-death"] });
    }
  }
  return true;
}
module.exports.more.push(["recovery", recovery], ["gm", gmScreen], ["advancement", advancement], ["closing", closing], ["last", lastBullet]);
