/* blade-runner ui block (adapter.ui, play-bots 1.6+): every main screen, each opened through the
   screen as a person would, photographed in dark and light on a phone and a desktop, and checked
   for layout problems (sideways scroll, cut text, things sticking out, overlaps, bars covering the
   screen) on odd screens and with 40% longer words. setup() deals one detective once; its stored
   data is loaded before every screen.                                                           */
const rb = require("./rulebook");

const click = async (u, css) => {
  const ok = await u.eval((c) => { const e = document.querySelector(c); if (!e) return false; e.click(); return true; }, css);
  if (!ok) throw new Error(`Needed "${css}" — not on screen`);
  await u.wait(250);
};
const byLabel = async (u, label, scope = "") => {
  const ok = await u.eval(([t, s]) => { const e = [...document.querySelectorAll(`${s} button`)].find((b) => (b.dataset.botLabel || b.textContent.trim()) === t); if (!e) return false; e.click(); return true; }, [label, scope]);
  if (!ok) throw new Error(`Needed the "${label}" button`);
  await u.wait(300);
};
const nav = async (u, to) => { await u.tap("nav", { where: { to } }); await u.wait(400); };
const menu = async (u, to) => { await nav(u, "menu"); await u.tap("menu-item", { where: { to } }); await u.wait(400); };
const sheetPage = (label) => async (u) => { await nav(u, "detective"); await byLabel(u, label, ".sheet-tabs"); await u.wait(400); };
// Theme: the app keeps its own choice (dark by default); "system" lets the picture's colour scheme decide.
const theme = (t) => `(() => { try { const k = "brp:settings"; const s = JSON.parse(localStorage.getItem(k) || "{}"); s.theme = "${t}"; localStorage.setItem(k, JSON.stringify(s)); } catch (e) {} })();`;

module.exports = {
  mode: "solo",
  format: "jpeg",               // the dark theme draws a textured glow, scanlines and grain
  themes: { dark: { colorScheme: "dark", init: theme("dark") }, light: { colorScheme: "light", init: theme("light") } },
  // Things that change every run: clock readings on log rows and result slots, the one-line ticker.
  // …and the ID card's badge number and barcode, drawn from the character's random id.
  mask: [".rolllog__time", ".result-slot__time", "#toast-region", ".notes__time", "time", ".idcard__no", ".idcard__barcode"],
  // Text at 200% is not supported (owner, 2026-12-12): the app's own Text size goes to 130%, and the
  // viewport is zoom-locked on purpose (CLAUDE.md §5). Layout findings at the large-text size only.
  accept: ["overflow", "offscreen", "poke", "cut", "overlap", "bars"].map((kind) => ({ kind, screen: "large text", why: "text above 130% is unsupported by owner decision (CLAUDE.md §5, 2026-12-12)" })).concat([
    // A phone on its side is 390px tall: the sheet's page tabs start just below the fold and scroll up
    // from under the bottom nav like any other content (both are sticky, so the check sees one layer).
    { kind: "overlap", screen: "sheet-.*landscape", why: "the page tabs sit below the fold on a 390px-tall screen and scroll out from under the nav" },
  ]),
  async setup(u) { await rb.setup(u); },
  screens: [
    { name: "first-run", storage: false, open: async (u) => { await u.wait(600); } },
    { name: "home", open: async (u) => { await nav(u, "menu"); await u.tap("menu-item", { where: { to: "home" } }); await u.wait(500); } },
    { name: "sheet-status", open: sheetPage("Status") },
    { name: "sheet-skills", open: sheetPage("Skills") },
    { name: "sheet-gear", open: sheetPage("Gear") },
    { name: "sheet-record", open: sheetPage("Record") },
    { name: "roll-before", open: async (u) => { await sheetPage("Skills")(u); await click(u, '.skill-row:has([data-bot=skill][data-bot-key="observation"]) .skill__opts'); } },
    { name: "roll-after", open: async (u) => { await sheetPage("Skills")(u); await u.dice([[8, 6], [6, 2], [10, 10], [12, 1]]); await u.tap("skill", { where: { key: "observation" } }); await u.waitFor("roll-outcome", null, 3000); await u.wait(1500); } },
    { name: "play-dispatch", open: async (u) => { await nav(u, "case"); await u.wait(500); } },
    { name: "play-briefing", open: async (u) => { await nav(u, "case"); await byLabel(u, "Got it").catch(() => {}); await u.tap("play-choice"); await u.wait(600); } },
    { name: "fight", open: async (u) => {
      await menu(u, "combat");
      await u.tap("combat-add-pc"); await u.wait(200);
      await u.tap("combat-add-npc"); await u.wait(300);
      await u.tap("npc-pick", { where: { key: "street_thug" } }); await u.wait(300);
      await u.closeDialogs();
      await u.tap("combat-draw"); await u.wait(600);
    } },
    { name: "rules", open: async (u) => { await menu(u, "rules"); } },
    { name: "rules-search", open: async (u) => { await menu(u, "rules"); await u.eval(() => { const i = document.querySelector("input[type=search]"); i.value = "push"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await u.wait(400); } },
    { name: "how-to-play", open: async (u) => { await menu(u, "tutorial"); } },
    { name: "files", open: async (u) => { await nav(u, "files"); } },
    { name: "settings", open: async (u) => { await menu(u, "settings"); } },
    { name: "wizard-hand", open: async (u) => { await nav(u, "files"); await u.tap("new-detective"); await u.waitFor("wizard-deal", null, 4000); await u.tap("wizard-deal"); await u.wait(600); } },
    { name: "solo-tools", open: async (u) => { await nav(u, "case"); await byLabel(u, "Got it").catch(() => {}); await click(u, ".vn__kit:not(.vn__book)"); await u.wait(500); } },
  ],
};
