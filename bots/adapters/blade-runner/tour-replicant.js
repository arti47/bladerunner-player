/* The Replicant campaign of the tour (see tour.js): a Secret Replicant built by hand through all
   ten wizard steps, a case, the reveal, Replicant pushes and Downtime, a breakdown, and Baseline
   Tests until the LAPD retires them. */
const F = require("./flows");
const ref = require("./referee");
const T = require("./tour");
const H = require("./tour-human");
const n = ref.num;
const { press, hasBtn, dice, outcome, sheet, toSheet, fmt, succ, closeAll, step, chapter, cover, wait } = T;
const rep = (ctx, bot, list) => F.report(ctx, bot, list);
const S = (ctx) => (ctx.mem.tour ||= {});
const meter = (ctx) => ctx.page.$eval('[role="meter"]', (m) => ({ used: +m.getAttribute("aria-valuenow"), budget: +m.getAttribute("aria-valuemax") })).catch(() => null);
// The wizard's steppers: name (from the "increase …" button's spoken name), key or not, level.
const levels = (ctx) => ctx.page.$$eval(".wiz__body .stepper", (rows) => rows.map((r) => {
  const up = [...r.querySelectorAll("button")].find((b) => /^increase /.test(b.getAttribute("aria-label") || ""));
  const aria = up ? up.getAttribute("aria-label") : "";
  return { name: aria.replace(/^increase /, "").replace(/\s*\(key\)$/, ""), key: /\(key\)$/.test(aria), level: (r.querySelector(".stepper__val").textContent.trim().match(/^[ABCD]/) || [""])[0] };
}));
const rx = (s) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( \\(key\\))?$`);
const next = async (ctx) => { await press(ctx, "Next ›"); await wait(ctx, 250); };
const toastText = (ctx) => ctx.page.$$eval(".toast", (els) => els.map((e) => e.textContent.trim()).pop() || "").catch(() => "");
const UP = { D: "C", C: "B", B: "A" };

// ---- 1. Built by hand ----------------------------------------------------------------------------
async function byHand(ctx, bot) {
  chapter(ctx, "Built by hand", "The other way through the wizard: every step taken in turn, every table rolled by its own button.");
  await wait(ctx, 300);
  await ctx.need(bot, "just-play", null, "Cold open:"); await wait(ctx, 400);
  // ① Nature: the book's secret D6, then the Secret Replicant build regardless.
  await press(ctx, /^Secret check/); await wait(ctx, 150);
  const secret = await toastText(ctx);
  await press(ctx, /^Secret Replicant/);
  await step(ctx, { title: "Step 1 — nature", story: `The book's own secret roll first: a human rolls a D6 in private, and a 6 means they are a Replicant who doesn't know it. ${/Replicant and doesn't/.test(secret) ? "It came up 6." : "Not this time."} The campaign wants one anyway, so: Secret Replicant — built and played as a human until the reveal.`, rule: "Nature: D6, 1–3 Human, 4–6 Replicant; the secret D6 (a 6) makes an apparently human character a Replicant (§3.5).", ids: ["wizard-secret", "wizard-hand"] });
  await next(ctx);
  // ② Archetype ③ Years: rolled.
  await press(ctx, "Roll (D12)"); const arch = await toastText(ctx);
  await step(ctx, { title: "Step 2 — archetype", story: `Rolled on the human archetype table: ${arch.replace(/^.*→\s*/, "")}. The archetype sets the key attribute (must end B+), key skills (must end C+), specialty options and the Chinyen die.`, rule: "Archetype: D12 on the table for your nature; Cityspeaker and Skimmer are human-only, Doxie Replicant-only (§3.5).", ids: ["wizard-rolls"] });
  await next(ctx);
  await press(ctx, "Roll (D12)"); const yrs = await toastText(ctx);
  await step(ctx, { title: "Step 3 — years on the force", story: `${yrs.replace(/^.*→\s*/, "")}. Experience trades attribute increases for skill increases, specialties and points.`, rule: "Years on the Force (D12): Rookie 1–2, Seasoned 3–6, Veteran 7–10, Old-Timer 11–12 (§3.5).", ids: ["wizard-rolls"] });
  await next(ctx);
  // ④ Attributes: the key one to B first, drop a non-key one to D for the extra step, spread the rest.
  let rows = await levels(ctx);
  const key = rows.find((r) => r.key) || rows[0];
  const keyName = key.name;
  const other = rows.find((r) => !r.key && r.name !== keyName);
  const otherName = other.name;
  await press(ctx, rx(`increase ${keyName}`));
  await press(ctx, rx(`decrease ${otherName}`));
  for (let i = 0; i < 12; i++) {
    const m = await meter(ctx); if (!m || m.used >= m.budget) break;
    rows = await levels(ctx);
    const r = rows.find((x) => x.name !== otherName && x.level === "C") || rows.find((x) => x.name !== otherName && x.level !== "A");
    if (!r) break;
    await press(ctx, rx(`increase ${r.name}`));
  }
  const am = await meter(ctx);
  await step(ctx, { title: "Step 4 — attributes", story: `Everything starts at C. ${keyName}, the key attribute, goes to B; ${otherName} is dropped to D for one more increase; the rest are spent until the meter reads ${am ? `${am.used} / ${am.budget}` : "full"}. Next only unlocks when the budget is spent exactly.`, rule: "Attributes start at C; spend exactly the Years' increases; one attribute may drop to D for an extra increase; the key attribute must end B+ (§3.2).", ids: ["wizard-hand", "creation-budget"] });
  await next(ctx);
  // ⑤ Skills: key skills to C first, then the rest.
  for (let i = 0; i < 20; i++) {
    const m = await meter(ctx); if (!m || m.used >= m.budget) break;
    rows = await levels(ctx);
    const r = rows.find((x) => x.key && x.level === "D") || rows.find((x) => x.key && x.level === "C") || rows.find((x) => x.level === "D") || rows.find((x) => x.level !== "A");
    if (!r) break;
    await press(ctx, rx(`increase ${r.name}`));
  }
  await step(ctx, { title: "Step 5 — skills", story: "Skills start at D; each key skill (★) is raised to C first, then the remaining increases go where this detective lives.", rule: "Skills start at D; spend exactly the Years' increases; key skills must end C+ (§3.4).", ids: ["wizard-hand"] });
  await next(ctx);
  // ⑥ Specialties: roll the archetype's D3 until the count is met (or pick from the list).
  for (let i = 0; i < 8 && (await hasBtn(ctx, /^Roll archetype specialty/)); i++) {
    const before = await ctx.page.$$eval(".chips .chip--on", (e) => e.length).catch(() => 0);
    await press(ctx, /^Roll archetype specialty/);
    if ((await hasBtn(ctx, "Next ›")) && !(await ctx.page.$eval('.wiz__nav .btn--primary', (b) => b.disabled).catch(() => true))) break;
    if (i > 4) { await ctx.page.$$eval('.picker__row input[type=checkbox]:not(:checked):not(:disabled)', (els) => els[0] && els[0].click()); }
  }
  await step(ctx, { title: "Step 6 — specialties", story: "As many specialties as the years give, rolled on the archetype's D3 (or picked from the whole list). A Rookie has none yet.", rule: "Specialties by Years: Rookie 0, Seasoned 1, Veteran 2, Old-Timer 3 (§3.5).", ids: ["wizard-hand", "wizard-rolls"] });
  await next(ctx);
  await press(ctx, "Roll all");
  await step(ctx, { title: "Step 7 — key memory", story: "Five tables — when, where, who, what, how it felt — rolled into one sentence the detective will lean on once a session.", rule: "Key memory: advantage once per session; Humanity for interacting with it (§3.5, §3.10).", ids: ["wizard-rolls"] });
  await next(ctx);
  for (const l of ["Who is it", "What it's like", "What's going on"]) await press(ctx, new RegExp(`^${l.replace("'", ".")}`), { optional: true });
  await step(ctx, { title: "Step 8 — key relationship", story: "Three D12 tables — who it is, what it's like, what's going on — make the one person outside the job.", ids: ["wizard-rolls"] });
  await next(ctx);
  // ⑨ Identity: the four ⚄ buttons in order: name, appearance, signature item, home.
  await ctx.page.$$eval(".field .field__head button", (els) => els.forEach((b) => b.click()));
  await wait(ctx, 250);
  if (await ctx.page.$eval(".wiz__nav .btn--primary", (b) => b.disabled).catch(() => false)) {
    await ctx.page.fill(".wiz__body .field input", "Ash Morrow").catch(() => {}); await wait(ctx, 200);
  }
  await step(ctx, { title: "Step 9 — identity", story: "Name, appearance, signature item and home, each with its own roll. Only the name is required — Next stays locked until there is one.", rule: "Home: D12 (1–4 the LAPD apartment in Sector 5). Signature item: D12, heals 1 stress once a session.", ids: ["wizard-rolls"] });
  await next(ctx);
  await step(ctx, { title: "Step 10 — review", story: "The review is the ID card about to be issued, and the hand: any card can still be re-dealt or edited.", ids: ["wizard-hand"] });
  await ctx.need(bot, "wizard-create", null, "Wizard:"); await wait(ctx, 500);
  if (!(await sheet(ctx))) { await ctx.screen.tap("nav", { where: { to: "detective" } }); await wait(ctx, 400); }   // from the cold open it lands on the case
  const v = await sheet(ctx);
  if (!v) { await ctx.find("stall", "Creating the detective opened neither the sheet nor the case", "", bot); return false; }
  bot.mem.heroName = v.name;
  await F.readSheet(ctx, bot);
  const attrs = Object.fromEntries(v.attrs.split(",").map((x) => x.split("=")));
  const skills = Object.fromEntries(v.skills.split(",").map((x) => x.split("=")));
  S(ctx).attrs = attrs; S(ctx).skills = skills;
  await rep(ctx, bot, ref.creation({ years: v.years, nature: v.nature, attrs, skills, specialties: (v.specialties || "").split(",").filter(Boolean), pp: v.pp, label: v.name }));
  await ctx.verify(bot, "replicant.reveal", (v.secret !== "1") ? [{ message: "A Secret Replicant build should be marked secret on the sheet" }] : []);
  await step(ctx, { title: v.name, story: `${v.name}, ${v.years} ${v.archetype.replace(/_/g, " ")}, to all appearances human: Health ${v.hmax}, Resolve ${v.rmax}. The sheet carries a button nobody else can see the point of yet: Reveal Replicant identity.`, rule: "Derived Health and Resolve re-checked from the attributes on the sheet (§3.3).", ids: ["creation-budget", "start-points", "derived"] });
  return true;
}

// ---- 3. The reveal, and what changes ---------------------------------------------------------------
async function reveal(ctx, bot) {
  chapter(ctx, "The reveal", "Halfway down a case file, the truth: the detective is a Replicant. The sheet applies the Replicant rules from that moment.");
  const me = bot.mem.heroName;
  const b = await toSheet(ctx, bot);
  await press(ctx, "Reveal Replicant identity");
  if (await ctx.screen.has("dialog-ok")) await ctx.screen.tap("dialog-ok");
  await wait(ctx, 300);
  const a = await sheet(ctx);
  await rep(ctx, bot, ref.reveal({ before: b, after: a, label: `${me}'s reveal` }));
  await F.readSheet(ctx, bot);
  await step(ctx, { title: "Revealed", story: `${me} is a Replicant. Max Health ${b.hmax} → ${a.hmax}, max Resolve ${b.rmax} → ${a.rmax}, and from now on every push costs stress, never damage.`, rule: "Replicant: +2 Health, −2 Resolve; Replicants take stress on all pushes (§3.1, §3.3).", ids: ["reveal"] });
  // A Strength push now costs Resolve.
  for (let t = 0; t < 12; t++) {
    const v = await sheet(ctx);
    if (v.resolve <= 1) break;
    await ctx.screen.tap("skill", { where: { key: "force" } }); await wait(ctx, 300);
    const o = await outcome(ctx);
    if (!o) { await closeAll(ctx); break; }
    if (n(o.succ) >= 1 || !(await ctx.screen.has("roll-push"))) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); continue; }
    const d0 = await dice(ctx);
    await ctx.screen.tap("roll-push"); await wait(ctx, 250);
    const d1 = await dice(ctx);
    await ctx.screen.tap("roll-done"); await wait(ctx, 200);
    const a2 = await sheet(ctx);
    await rep(ctx, bot, ref.push({ before: { health: v.health, resolve: v.resolve }, after: { health: a2.health, resolve: a2.resolve }, beforeFaces: d0.map((d) => d.face), afterFaces: d1.map((d) => d.face), attr: "STR", nature: "replicant", label: "Replicant Force push" }));
    const ones = d1.filter((d) => d.face === 1).length;
    if (!ones && t < 11) continue;   // look for a push that actually costs something
    await step(ctx, { title: "A Replicant push", story: `${me} rips a door off its track: ${fmt(d0)}, pushed to ${fmt(d1)}. ${ones} one${ones === 1 ? "" : "s"} — and for a Replicant even a Strength push costs stress: Resolve ${v.resolve} → ${a2.resolve}, Health untouched.`, rule: "Replicants suffer stress instead of damage on all pushes (§3.1).", ids: ["rep-push", "sheet-push"], dice: fmt(d1) });
    break;
  }
  // Replicant Downtime heals 2 Health.
  let v = await sheet(ctx);
  await T.adjust(ctx, true);
  for (let i = 0; i < 3 && v.health > 1; i++) { await press(ctx, "decrease Health"); v = await sheet(ctx); }
  await T.adjust(ctx, false);
  const b2 = await sheet(ctx);
  await ctx.screen.tap("downtime-shift"); await wait(ctx, 250);
  while (await ctx.screen.has("roll-done")) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); }
  await closeAll(ctx);
  const a2 = await sheet(ctx);
  await rep(ctx, bot, ref.downtime({ before: b2, after: a2, nature: "replicant", care: false, hmax: a2.hmax, rmax: a2.rmax, label: me }));
  await step(ctx, { title: "Replicant Downtime", story: `Battered (Health ${b2.health}), ${me} takes a Shift off. A Replicant body knits faster: Health ${b2.health} → ${a2.health}, Resolve ${b2.resolve} → ${a2.resolve}.`, rule: "Downtime: humans +1 Health per Shift, Replicants +2 (§3.8).", ids: ["rep-downtime", "downtime"] });
  return true;
}

// ---- 4. Breakdown ------------------------------------------------------------------------------
async function breakdown(ctx, bot) {
  chapter(ctx, "Breakdown", "Stress is Resolve running out. At zero the mind breaks — the Critical Stress table decides how.");
  const me = bot.mem.heroName;
  // Push Intelligence and Empathy rolls until Resolve runs out (each 1 is stress).
  for (let t = 0; t < 30; t++) {
    const v = await toSheet(ctx, bot);
    if (v.resolve <= 0 || v.stresscrit) break;
    await ctx.screen.tap("skill", { where: { key: ctx.rng.pick(["tech", "observation", "insight", "manipulation"]) } }); await wait(ctx, 300);
    if (!(await outcome(ctx))) { await closeAll(ctx); break; }
    if (await ctx.screen.has("roll-push")) { await ctx.screen.tap("roll-push"); await wait(ctx, 200); }
    await ctx.screen.tap("roll-done"); await wait(ctx, 150);
  }
  let v = await sheet(ctx);
  if (v.resolve > 0) {
    await T.adjust(ctx, true);
    while (v.resolve > 0) { await press(ctx, "decrease Resolve"); v = await sheet(ctx); }
    await T.adjust(ctx, false);
  }
  await step(ctx, { title: "Resolve 0", story: `Push after push — every 1 a little more stress — until ${me}'s Resolve hits 0. Broken by stress: the sheet raises a Broken by Stress card.`, rule: "Stress at or past Resolve is Broken by stress: roll one Empathy die on the critical stress table (§3.6, §3.8).", ids: [] });
  if (await press(ctx, "Roll critical stress effect", { optional: true })) {
    await wait(ctx, 250);
    const a = await sheet(ctx);
    const msg = await toastText(ctx);
    const m = msg.match(/EMP d(\d+)=(\d+)/);
    if (m) await rep(ctx, bot, ref.critStress({ face: +m[2], size: +m[1], before: v, after: a, label: `${me}'s breakdown` }));
    await step(ctx, { title: a.stresscrit || "Critical stress", story: `${m ? `Empathy d${m[1]} = ${m[2]}` : "The Empathy die"}: ${a.stresscrit}.${m && +m[2] === 1 ? " A 1 also costs a point of max Resolve for good." : ""} It stays until Resolve recovers.`, rule: "Critical stress (Replicant table): one Empathy die; faces 6+ read entry 6; a 1 permanently lowers max Resolve (§3.8).", ids: ["breakdown"] });
  }
  // Downtime clears it.
  await ctx.screen.tap("downtime-shift"); await wait(ctx, 250);
  while (await ctx.screen.has("roll-done")) { await ctx.screen.tap("roll-done"); await wait(ctx, 150); }
  await closeAll(ctx);
  const c = await sheet(ctx);
  await ctx.verify(bot, "stress.critical", (c.stresscrit && c.resolve >= 1) ? [{ message: `Critical stress should clear once Resolve recovers (Resolve ${c.resolve}), the sheet still shows ${c.stresscrit}` }] : []);
  return true;
}

// ---- 5. Baseline Tests --------------------------------------------------------------------------
async function baseline(ctx, bot) {
  chapter(ctx, "Baseline", "A Replicant on the force sits the Baseline Test whenever their Promotion runs dry. Fail enough and the LAPD retires them.");
  const me = bot.mem.heroName;
  let v = await toSheet(ctx, bot);
  await press(ctx, "Record", { optional: true });
  if (v.pp > 0 && (await press(ctx, "− Lose Promotion Points", { optional: true }))) {
    for (let i = 1; i < v.pp; i++) await press(ctx, "increase loss");
    await press(ctx, /^Lose \d+$/, { optional: true });
    if (!(await ctx.screen.has("dialog"))) cover(ctx, "lose-pp");
    else { await press(ctx, "Roll Connections", { optional: true }); await press(ctx, "Roll", { optional: true }); await press(ctx, "Apply result", { optional: true }); }
    await closeAll(ctx);
    v = await sheet(ctx);
    await step(ctx, { title: "Misconduct", story: `${me} ignored an order once too often: Promotion down to ${v.pp}. At 0 Promotion a Replicant is due a Baseline Test.`, rule: "Promotion is lost for misconduct (min 0); a Replicant at 0 Promotion sits the Baseline Test (§3.10).", ids: ["lose-pp"] });
  }
  for (let t = 0; t < 14; t++) {
    v = await sheet(ctx);
    if (v.dead === "1") break;
    if (!(await press(ctx, "Baseline Test (INSIGHT)", { optional: true }))) break;
    await press(ctx, "Roll"); await wait(ctx, 200);
    const ds = await dice(ctx); const sc = succ(ds);
    await press(ctx, "Apply result"); await wait(ctx, 300);
    const a = await sheet(ctx);
    await rep(ctx, bot, ref.baseline({ succ: sc, before: v, after: a, label: `Baseline Test #${t + 1}` }));
    const fails = a.baselinefails;
    const ids = ["baseline", ...(sc < 1 ? ["baseline-fail"] : []), ...(a.dead === "1" ? ["retired"] : [])];
    const firstPass = sc >= 1 && !S(ctx).passShown; if (firstPass) S(ctx).passShown = true;
    if (sc >= 1 && !firstPass) { cover(ctx, "baseline"); } else await step(ctx, { title: sc >= 1 ? "Baseline: passed" : `Baseline: failed (#${fails})`, story: `${me} sits across from the examiner and answers the questions — Insight ${fmt(ds)}. ${sc >= 1 ? `Within baseline: +1 Promotion (${v.pp} → ${a.pp}), the failures wiped.` : fails === 1 ? "Off baseline: a verbal warning. +1 Humanity, −1 Promotion." : fails === 2 ? `Off baseline again: recalibration — all stress healed, but max Resolve drops for good (${v.rmax} → ${a.rmax}).` : "Off baseline a third time: immediate retirement."}`, rule: "Baseline Test (§3.10): INSIGHT, advantage at full Resolve, disadvantage below half. Pass: +1 Promotion. Fail: +1 Humanity, −1 Promotion, then warning → recalibration (−1 max Resolve) → retirement.", ids, dice: fmt(ds) });
    if (a.dead === "1") {
      await step(ctx, { title: "Retired", story: `${me}'s file is closed by the department. The sheet reads DECEASED — retired — and refuses every roll from here on.`, ids: ["retired", "death"] });
      break;
    }
    if (sc >= 1 && a.pp > 0) {
      // Back to 0 for the next sitting.
      await press(ctx, "− Lose Promotion Points", { optional: true }); await press(ctx, /^Lose \d+$/, { optional: true }); await closeAll(ctx);
    }
  }
  return true;
}

const CHAPTERS = [
  ["hand", byHand],
  ["guided", (ctx, b) => H.guidedCase(ctx, b, { maxBeats: 45, title: "A case, played straight" })],
  ["reveal", reveal],
  ["breakdown", breakdown],
  ["baseline", baseline],
];
module.exports = { CHAPTERS };
