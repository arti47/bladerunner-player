/* blade-runner adapter for play-bots — Blade Runner Player (CLAUDE.md is the spec).
   Modes (owner choice, 2026-11-28):
     solo      — one Blade Runner, guided ▶ Play: cold start → dealt detective → a case → travel
                 (Countdown) → skill rolls and pushes → clues and named people → accusation
                 (Hypothesis Check) → case filed.
     p2-table  — two Blade Runners on one device, GM-less: each seat makes their own detective,
                 then the phone passes round — the seat makes their detective active in Files,
                 rolls on their own sheet, and takes the next beat of the shared solo case.
   A phone each is not built yet (play-bots 1.1.0 can stand in for the modular SDK this app uses),
   so every run here is one device with Firebase blocked.                                      */
const F = require("./flows");
const ref = require("./referee");
const n = ref.num;

const MODES = ["solo", "p2-table"];
// The tour: one long playthrough per campaign that uses every function at least once (tour.js).
const TOURS = ["tour-human", "tour-replicant"];
const Tour = require("./tour-run");
const INVESTIGATE = ["observation", "tech", "manipulation", "connections", "insight", "medical_aid"];

// A fight in the combat tracker: every seat's detective against one or two adversaries, a few
// Rounds of attacks (both sides — in solo the bot plays the opposition too), then the sheets must
// carry what the tracker did to them.
async function fight(ctx, players) {
  const lead = players[0];
  const pcNames = players.map((p) => p.mem.heroName);
  if (!(await ctx.act(lead, "starts a fight", () => F.startFight(ctx, lead, players)))) return;
  for (let k = 0; k < ctx.opts.fightRounds * 4; k++) {
    const r = await ctx.act(lead, "takes a turn in the fight", () => F.fightTurn(ctx, lead, pcNames));
    if (r === "over" || r === "stop" || r === false) break;
  }
  const last = Object.fromEntries((await ctx.screen.all("combatant")).filter((c) => c.kind === "pc").map((c) => [c.name, n(c.health)]));
  await ctx.act(lead, "ends the fight", () => F.endFight(ctx, lead));
  for (const p of players) await ctx.act(p, "checks their wounds on the sheet", async () => {
    if (players.length > 1) await F.becomeActive(ctx, p);
    const v = await F.vitals(ctx, p);
    if (v && last[v.name] !== undefined && v.health !== last[v.name]) await ctx.find("consistency", `${v.name} ended the fight on ${last[v.name]} Health, the sheet shows ${v.health}`, "", p);
  });
  (ctx.mem.stats ||= {}).fights = (ctx.mem.stats.fights || 0) + 1;
}
// Between scenes: a Shift on the sheet, maybe a purchase, and advancement if it can be afforded.
async function between(ctx, p) {
  await ctx.act(p, "works an Investigation Shift", () => F.rest(ctx, p, "investigation"));
  await ctx.act(p, "takes Downtime", () => F.rest(ctx, p, "downtime"));
  await ctx.act(p, "goes shopping", () => F.buy(ctx, p));
  await ctx.act(p, "spends points if they can", () => F.advance(ctx, p));
}

module.exports = {
  name: "blade-runner-player",
  appRoot: ".",
  entry: "/index.html",
  viewport: { width: 390, height: 844 },
  // The app ships a live Firebase config (CLAUDE.md §5): keep bot runs local-only, as npm test does.
  blockRoutes: ["**/www.gstatic.com/firebasejs/**", "**/*.googleapis.com/**", "**/*.firebaseio.com/**", "**/*.firebasedatabase.app/**"],
  modes: [...MODES, ...TOURS],
  quickModes: MODES,
  quick: { sessions: 1, beats: 18, tableRounds: 2, fightRounds: 3 },
  full: { sessions: 3, beats: 40, tableRounds: 4, fightRounds: 5 },
  modeLabel: (m) => ({ solo: "Solo (1 Blade Runner)", "p2-table": "Table · 2 players, one device, no GM", "tour-human": "Tour · a human campaign, every function", "tour-replicant": "Tour · a Secret Replicant, every function" }[m] || m),
  seats: (m) => (m === "p2-table" ? [{ role: "player", seat: 1 }, { role: "player", seat: 2 }] : [{ role: "player", seat: 1 }]),
  network: () => null,

  // A fresh install, as a new player would have it. Nothing pre-set: the cold open turns Solo on.
  initScript() { return "(() => {})();"; },

  // "dialog-close": a dismissable dialog closes on a press outside it (its overlay).
  screenMap: { "dialog-close": { css: ".modal-overlay" } },
  styleHints: { fighter: {}, caster: {}, cautious: {}, chaos: {} },

  async setup(ctx) {
    if (TOURS.includes(ctx.mode)) return;
    const players = ctx.bots.filter((b) => b.role === "player");
    const first = players[0];
    // The cold start a first-timer takes: ▶ Just start playing → deal → create.
    await ctx.act(first, "starts from the cold open", async () => {
      await F.wait(ctx, 300);
      if (!(await ctx.need(first, "just-play", null, "Cold open:"))) return;
      await F.wait(ctx, 300);
      await F.dealDetective(ctx, first);
    });
    // Every other seat makes their own detective from Files.
    for (const p of players.slice(1)) await ctx.act(p, "makes their own Blade Runner", async () => {
      await F.nav(ctx, p, "files");
      if (!(await ctx.need(p, "new-detective", null, "Files:"))) return;
      await F.wait(ctx, 300);
      await F.dealDetective(ctx, p);
    });
    if (players.length > 1) {
      const names = players.map((p) => p.mem.heroName);
      if (new Set(names).size < names.length) await ctx.find("note", `Two seats were dealt the same name (${names.join(", ")})`);
    }
  },

  async playSession(ctx, si) {
    if (TOURS.includes(ctx.mode)) { if (si === 0) await Tour.run(ctx); return; }
    const players = ctx.bots.filter((b) => b.role === "player");
    if (players.length === 1) {
      const p = players[0];
      if (await ctx.act(p, "opens the case", () => F.openPlay(ctx, p)))
        for (let k = 0; k < ctx.opts.beats; k++) await ctx.act(p, "plays a beat", () => F.playBeat(ctx, p));
      await ctx.act(p, "checks the Kit tabs against the case", () => F.kitCheck(ctx, p));
      await fight(ctx, players);
      await ctx.act(p, "gives chase", () => F.chase(ctx, p));
      await between(ctx, p);
      return;
    }
    // The table: the phone goes round. Each turn the seat makes their detective active, rolls a
    // skill on their own sheet, then takes a few beats of the shared case in ▶ Play.
    const beatsPerTurn = Math.max(2, Math.floor(ctx.opts.beats / (ctx.opts.tableRounds * players.length)));
    for (let round = 0; round < ctx.opts.tableRounds; round++) {
      for (const p of players) {
        await ctx.act(p, "takes the phone", () => F.becomeActive(ctx, p));
        await ctx.act(p, "rolls on their own sheet", () => F.sheetRoll(ctx, p, ctx.rng.pick(INVESTIGATE)));
        await ctx.act(p, "checks the sheet", () => F.readSheet(ctx, p));
        if (!(await ctx.act(p, "opens the case", () => F.openPlay(ctx, p)))) continue;
        await ctx.act(p, "checks who is playing", async () => {
          const s = await F.status(ctx);
          if (s && s.name !== p.mem.heroName) await ctx.find("consistency", `${p.mem.heroName} has the phone but guided play shows ${s.name}`, "", p);
        });
        for (let k = 0; k < beatsPerTurn; k++) await ctx.act(p, "plays a beat", () => F.playBeat(ctx, p));
      }
    }
    // The table fights together, then each detective sees to their own sheet, and someone opens
    // the GM screen (no GM seat: it is a shared view of the party here).
    await fight(ctx, players);
    for (const p of players) { await ctx.act(p, "takes the phone", () => F.becomeActive(ctx, p)); await between(ctx, p); }
    await ctx.act(players[0], "checks the GM screen against the sheets", () => F.gmCheck(ctx, players[0], players.map((x) => x.mem.heroName)));
    // Session awards from the GM screen, then the rewarded detective spends them.
    const rewarded = ctx.rng.pick(players);
    if (await ctx.act(players[0], `awards ${rewarded.mem.heroName} for the session`, () => F.gmReward(ctx, players[0], rewarded.mem.heroName))) {
      await ctx.act(rewarded, "takes the phone", () => F.becomeActive(ctx, rewarded));
      await ctx.act(rewarded, "spends the award", () => F.advance(ctx, rewarded));
    }
    await ctx.act(players[0], "checks the Kit tabs against the case", () => F.kitCheck(ctx, players[0]));
    if (ctx.mem.gmTouched) await ctx.act(players[0], "checks the GM's change reached the sheet", async () => {
      const t = ctx.mem.gmTouched, who = players.find((x) => x.mem.heroName === t.name);
      if (!who) return;
      await F.becomeActive(ctx, who);
      const v = await F.vitals(ctx, who);
      for (const k of ["health", "resolve"]) if (t[k] !== undefined && v[k] !== t[k]) await ctx.find("consistency", `The GM screen set ${t.name}'s ${k} to ${t[k]}, the sheet shows ${v[k]}`, "", who);
      ctx.mem.gmTouched = null;
    });
  },

  async finish(ctx) {
    if (TOURS.includes(ctx.mode)) return Tour.finish(ctx);
    // The record: the sheet and the play bar must agree about the active detective.
    const p = ctx.bots[0];
    await ctx.act(p, "compares the sheet with the play bar", async () => {
      const s = await F.status(ctx);
      await F.nav(ctx, p, "detective");
      const v = await ctx.screen.read("sheet-vitals");
      if (s && v && (s.name !== v.name || s.health !== n(v.health) || s.resolve !== n(v.resolve) || s.pp !== n(v.pp)))
        await ctx.find("consistency", `Play bar ${s.name} ♥${s.health} ◈${s.resolve} PP ${s.pp} vs sheet ${v.name} ♥${v.health} ◈${v.resolve} PP ${v.pp}`, "", p);
    });
  },

  async story(ctx) { return (ctx.mem.story || []).slice(0, 200); },

  // After every action: vitals within their tracks wherever they show, and no sideways scroll.
  async invariants(ctx) {
    const out = [];
    const wide = await ctx.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0);
    if (wide > 2) out.push({ message: `The page scrolls sideways (${wide}px)` });
    for (const name of ["play-status", "sheet-vitals"]) {
      const v = await ctx.screen.read(name);
      if (!v || v.health === undefined) continue;
      const h = n(v.health), hm = n(v.hmax), r = n(v.resolve), rm = n(v.rmax);
      if (h < 0 || h > hm) out.push({ message: `${name}: Health ${h} outside 0–${hm}` });
      if (r < 0 || r > rm) out.push({ message: `${name}: Resolve ${r} outside 0–${rm}` });
      if (n(v.pp) < 0) out.push({ message: `${name}: Promotion Points ${v.pp} below 0` });
    }
    for (const d of await ctx.screen.all("die")) {
      const s = n(d.size), f = n(d.face);
      if (!(f >= 1 && f <= s)) out.push({ message: `A d${s} shows ${f}` });
    }
    return out;
  },

  // The rules table (what the rulebook defines, and which of it the referee checks) and the
  // rulebook checks (npx play-bots rules): dice, worked examples, random detectives, planted numbers.
  rules: require("./rules-table"),
  rulebook: require("./rulebook"),
  // Planted bugs (npx play-bots mutate): each must be caught by the rule it breaks.
  mutants: [
    { id: "push-costs-nothing", rule: "push.cost", file: "src/roller.js", find: "bane: isBane(face) }; }", replace: "bane: false }; }" },
    { id: "ten-is-one-success", rule: "dice.success", file: "src/core.js", find: "face >= DICE_RULES.double ? 2", replace: "face >= DICE_RULES.double ? 1" },
    { id: "downtime-heals-two", rule: "recovery.downtime", file: "data.js", find: "downtimeHealthPerShift: { human: 1,", replace: "downtimeHealthPerShift: { human: 2," },
    { id: "specialty-costs-four", rule: "advance.specialty", file: "data.js", find: "export const SPECIALTY_LEARN_COST_PP = 5;", replace: "export const SPECIALTY_LEARN_COST_PP = 4;" },
    { id: "armor-rolls-one-die", rule: "combat.armor", file: "data.js", find: "export const ARMOR_DICE = 2;", replace: "export const ARMOR_DICE = 1;" },
  ],
  // The UI checks (npx play-bots ui): every main screen, opened through the screen.
  ui: require("./ui-screens"),
  // The UX bots (npx play-bots ux): newcomer tasks by visible label, jargon, screen selectors.
  ux: require("./ux"),
  // Understanding (npx play-bots understand): does a beginner know what to do on every screen and moment?
  understand: require("./understand"),
  // The AI player's driver (npx play-bots drive …).
  drive: {
    route: "() => location.hash.slice(1) || 'home'",
    stateLines: `() => {
      const s = document.querySelector('[data-bot=play-status]'), c = document.querySelector('[data-bot=play-card]');
      const v = document.querySelector('[data-bot=sheet-vitals]');
      const out = [];
      if (s) out.push('  ' + s.dataset.botName + ' — Health ' + s.dataset.botHealth + '/' + s.dataset.botHmax + ', Resolve ' + s.dataset.botResolve + '/' + s.dataset.botRmax + ', PP ' + s.dataset.botPp + (s.dataset.botCase ? ', case #' + s.dataset.botCase + ', Shift ' + s.dataset.botShift + ', timer ' + s.dataset.botTimer : ''));
      else if (v) out.push('  ' + v.dataset.botName + ' — Health ' + v.dataset.botHealth + '/' + v.dataset.botHmax + ', Resolve ' + v.dataset.botResolve + '/' + v.dataset.botRmax + ', PP ' + v.dataset.botPp);
      if (c) out.push('  card: ' + c.dataset.botStage);
      return out;
    }`,
  },
};
