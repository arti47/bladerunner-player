/* blade-runner adapter for play-bots — Blade Runner Player (CLAUDE.md is the spec).
   Modes (owner choice, 2026-11-28):
     solo      — one Blade Runner, guided ▶ Play: cold start → dealt detective → a case → travel
                 (Countdown) → skill rolls and pushes → clues and named people → accusation
                 (Hypothesis Check) → case filed.
     p2-table  — two Blade Runners on one device, GM-less: each seat makes their own detective,
                 then the phone passes round — the seat makes their detective active in Files,
                 rolls on their own sheet, and takes the next beat of the shared solo case.
   A phone each is not offered: play-bots' stand-in Firebase speaks the v8/compat SDK and this app
   uses the modular v10 SDK, so every run here is one device with Firebase blocked.            */
const F = require("./flows");
const ref = require("./referee");
const n = ref.num;

const MODES = ["solo", "p2-table"];
const INVESTIGATE = ["observation", "tech", "manipulation", "connections", "insight", "medical_aid"];

module.exports = {
  name: "blade-runner-player",
  appRoot: ".",
  entry: "/index.html",
  viewport: { width: 390, height: 844 },
  // The app ships a live Firebase config (CLAUDE.md §5): keep bot runs local-only, as npm test does.
  blockRoutes: ["**/www.gstatic.com/firebasejs/**", "**/*.googleapis.com/**", "**/*.firebaseio.com/**", "**/*.firebasedatabase.app/**"],
  modes: MODES,
  quickModes: MODES,
  quick: { sessions: 1, beats: 18, tableRounds: 2 },
  full: { sessions: 3, beats: 40, tableRounds: 4 },
  modeLabel: (m) => ({ solo: "Solo (1 Blade Runner)", "p2-table": "Table · 2 players, one device, no GM" }[m] || m),
  seats: (m) => (m === "p2-table" ? [{ role: "player", seat: 1 }, { role: "player", seat: 2 }] : [{ role: "player", seat: 1 }]),
  network: () => null,

  // A fresh install, as a new player would have it. Nothing pre-set: the cold open turns Solo on.
  initScript() { return "(() => {})();"; },

  // "dialog-close": a dismissable dialog closes on a press outside it (its overlay).
  screenMap: { "dialog-close": { css: ".modal-overlay" } },
  styleHints: { fighter: {}, caster: {}, cautious: {}, chaos: {} },

  async setup(ctx) {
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
    const players = ctx.bots.filter((b) => b.role === "player");
    if (players.length === 1) {
      const p = players[0];
      if (!(await ctx.act(p, "opens the case", () => F.openPlay(ctx, p)))) return;
      for (let k = 0; k < ctx.opts.beats; k++) await ctx.act(p, "plays a beat", () => F.playBeat(ctx, p));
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
  },

  async finish(ctx) {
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
