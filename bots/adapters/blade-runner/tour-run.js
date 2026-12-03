/* Runs a tour campaign chapter by chapter (tour.js). TOUR_ONLY="1,3" runs only those chapters
   (after the opening) — for working on one chapter. */
const T = require("./tour");
const F = require("./flows");
const H = require("./tour-human");
let Rp = null; try { Rp = require("./tour-replicant"); } catch (_) {}

const HUMAN = [
  ["opening", (ctx, b) => H.opening(ctx, b)],
  ["reference", (ctx, b) => H.reference(ctx, b)],
  ["guided", (ctx, b) => H.guidedCase(ctx, b, { maxBeats: 110 })],
  ...(H.ORDER || []).map((k) => (H.more || []).find(([name]) => name === k)).filter(Boolean),
];
async function run(ctx) {
  const bot = ctx.bots[0];
  const list = ctx.mode === "tour-replicant" && Rp ? Rp.CHAPTERS : HUMAN;
  const only = (process.env.TOUR_ONLY || "").split(",").filter(Boolean);
  for (let i = 0; i < list.length; i++) {
    const [name, fn] = list[i];
    if (i > 0 && only.length && !only.includes(name)) continue;
    // A detective who died along the way ends the campaign: nothing after it can be played.
    if (i > 0 && bot.mem.heroName && name !== "last") {
      await F.nav(ctx, bot, "detective"); const v = await ctx.screen.read("sheet-vitals");
      if (v && v.dead === "1") { T.chapter(ctx, "The end of the file", `${bot.mem.heroName} died before "${name}" — the campaign ends here.`); break; }
    }
    const ok = await ctx.act(bot, `tour: ${name}`, (c) => fn(c, bot));
    if (i === 0 && ok === false) break;
  }
}
async function finish(ctx) {
  const w = T.W(ctx);
  const missing = Object.keys(T.COVER).filter((k) => !w.cover[k]);
  (ctx.mem.stats ||= {}).covered = Object.keys(w.cover).length;
  ctx.mem.stats.missing = missing.length;
  T.save(ctx);
}
module.exports = { run, finish };
