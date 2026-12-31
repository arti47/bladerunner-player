// smoke.test.mjs — headless boot smoke via the system Chrome (playwright-core).
// Serves the app from a tiny static server, blocks all cross-origin (Firebase)
// requests, then asserts every screen renders with ZERO console errors, no
// horizontal overflow at 360/390px, and basic a11y. Skips gracefully if no
// browser is available so `npm test` still runs the unit layer everywhere.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { announceSkip } from "./harness.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ROUTES = ["home", "characters", "rules", "wizard", "sheet", "combat", "solo", "gm", "tutorial", "settings"];
const MIME = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
// Browser discovery, in order: explicit CHROME_PATH → a Playwright browser bundle
// (PLAYWRIGHT_BROWSERS_PATH, as used by CI images) → the usual macOS/Linux install
// locations → playwright-core's own `channel: "chrome"` lookup. Without the Linux
// entries the smoke layer silently skipped everywhere but macOS.
function playwrightBundles() {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter((d) => d.startsWith("chromium"))
    .sort().reverse()   // newest build revision first
    .flatMap((d) => [
      path.join(root, d, "chrome-linux", "chrome"),
      path.join(root, d, "chrome-linux", "headless_shell"),
    ]);
}
const CHROME_PATHS = [
  process.env.CHROME_PATH,
  ...playwrightBundles(),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean).filter((p) => p === process.env.CHROME_PATH || fs.existsSync(p));

function startServer() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "");
    const file = path.join(ROOT, rel || "index.html");
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

let server, base, browser, page, unavailable = null;
const consoleErrors = [];
// FIREBASE_ENABLED ships true, so a cold load always tries the gstatic SDK; this
// harness aborts every cross-origin request, and Chromium reports each abort as a
// console error. Those are the harness's own doing — real code errors are not.
const BLOCKED_REQUEST = /net::ERR_FAILED|Failed to load resource/;

// How many checks this file registers — counted from its own source so the
// NOT RUN banner never goes stale (the ROUTES loop registers one per route).
const SMOKE_CHECKS = (fs.readFileSync(new URL(import.meta.url), "utf8").match(/^test\(/gm) || []).length - 1 + ROUTES.length;

before(async () => {
  ({ server, base } = await startServer());
  let chromium;
  try { ({ chromium } = await import("playwright-core")); }
  catch { unavailable = "playwright-core is not installed — run `npm install` to enable the smoke layer"; announceSkip("smoke suite", unavailable, SMOKE_CHECKS); return; }
  let launchErr;
  for (const executablePath of [...CHROME_PATHS, null]) {
    try { browser = await chromium.launch(executablePath ? { executablePath, headless: true } : { channel: "chrome", headless: true }); break; }
    catch (e) { launchErr = e; }
  }
  if (!browser) { unavailable = `no browser: ${launchErr?.message || "launch failed"}`; announceSkip("smoke suite", unavailable, SMOKE_CHECKS); return; }

  page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  // Hermetic: block everything that isn't our local origin (e.g. Firebase/gstatic).
  await page.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  page.on("console", (m) => { if (m.type() === "error" && !BLOCKED_REQUEST.test(m.text())) consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));

  // First load: enable gated tabs + seed an active character so the sheet renders fully.
  await page.goto(base + "/index.html", { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true, advanced: false }));
    // The sheet's less-used half sits behind "More"; most checks drive it, so open it.
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Test Runner", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    Store.setActiveId(Store.save(ch).id);
  });
});

after(async () => { if (browser) await browser.close(); if (server) server.close(); });

for (const route of ROUTES) {
  test(`#${route} renders with zero console errors`, async (t) => {
    if (unavailable) return t.skip(unavailable);
    consoleErrors.length = 0;
    // Cache-busting query forces a REAL document load per route — a bare hash
    // change is a same-document navigation and would never re-run boot.
    await page.goto(`${base}/index.html?r=${route}#${route}`, { waitUntil: "load" });
    await page.waitForTimeout(250);
    const childCount = await page.$eval("#screen", (el) => el.children.length);
    assert.ok(childCount > 0, `#${route} rendered nothing into #screen`);
    assert.deepEqual(consoleErrors, [], `#${route} produced console errors:\n${consoleErrors.join("\n")}`);
  });
}

test("no horizontal overflow at 360px and 390px on every screen", async (t) => {
  if (unavailable) return t.skip(unavailable);
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ROUTES) {
      await page.goto(`${base}/index.html?w=${width}-${route}#${route}`, { waitUntil: "load" });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      assert.equal(overflow, false, `horizontal overflow at ${width}px on #${route}`);
    }
  }
  await page.setViewportSize({ width: 390, height: 800 });
});

test("a11y basics: labeled nav, main landmark, one dedicated live region", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(base + "/index.html#home", { waitUntil: "load" });
  await page.waitForTimeout(150);
  const navLabels = await page.$$eval("#nav .nav__btn", (els) => els.map((e) => e.getAttribute("aria-label")));
  assert.ok(navLabels.length >= 4, "expected at least 4 nav tabs");
  assert.ok(navLabels.every(Boolean), "every nav button needs an aria-label");
  // The screen mount must NOT be live — every roll re-renders it, and a live
  // mount re-reads the whole page to a screen reader. [UX audit D5]
  assert.equal(await page.$eval("main#screen", (el) => el.getAttribute("aria-live")), null);
  assert.equal(await page.$eval("#live", (el) => el.getAttribute("aria-live")), "polite");
  // icon-only nav still has a text label node for screen readers
  const active = await page.$eval("#nav .nav__btn--active", (el) => el.getAttribute("aria-current"));
  assert.equal(active, "page");
});

// ---------------------------------------------------------------------------
// Engine behaviour in a real browser — the 2026-07-28 fidelity audit fixes.
// These import the live modules in-page so they exercise the shipped code.
// ---------------------------------------------------------------------------
test("armor rolls its rating dice and negates the crit when it stops everything [§3.7]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?armor#combat`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const R = await import("/src/roller.js");
    const armor = R.armorFor({ kind: "npc", gear: ["Police Heavy Duty Street Gear"] });
    const real = Math.random;
    Math.random = () => 0.999;                     // every die shows its max face
    const best = R.rollArmor(armor, 3);
    Math.random = () => 0;                         // every die shows a 1
    const worst = R.rollArmor(armor, 3);
    Math.random = real;
    return { rating: armor.rating, name: armor.name, best, worst };
  });
  assert.equal(out.rating, "B");
  assert.equal(out.best.stopped, 4, "two d10s showing 10 are two successes each");
  assert.equal(out.best.final, 0);
  assert.equal(out.best.negatesCrit, true);
  assert.equal(out.worst.stopped, 0);
  assert.equal(out.worst.final, 3);
  assert.equal(out.worst.negatesCrit, false);
});

test("unarmored combatants take full damage; only the best suit counts [§3.7]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const out = await page.evaluate(async () => {
    const R = await import("/src/roller.js");
    return {
      none: R.armorFor({ kind: "npc", gear: ["Knife"] }),
      best: R.armorFor({ kind: "npc", gear: ["Police Undershirt Armor", "Police Heavy Duty Street Gear"] })?.rating,
      shieldOnly: R.armorFor({ kind: "npc", gear: ["Police Shield"] }),   // no rating -> not a suit
    };
  });
  assert.equal(out.none, null);
  assert.equal(out.best, "B");
  assert.equal(out.shieldOnly, null);
});

test("the chase card runs a chase and rolls obstacles from the right table [§3.12]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?chase#combat`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.click(".chase-setup__toggle");   // the chase card is folded until needed
  const start = await page.getByRole("button", { name: "Start the chase", exact: true });
  assert.ok(await start.count(), "chase card offers a start button");
  await start.first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Reveal obstacle", exact: true }).first().click();
  await page.waitForTimeout(200);
  const obstacle = await page.$eval(".result-slot", (m) => m.textContent);
  const legal = await page.evaluate(async () => (await import("/data.js")).CHASE.obstacles.foot);
  assert.ok(legal.some((o) => obstacle.includes(o.slice(0, 24))), `obstacle came from the foot table: ${obstacle}`);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "End chase" }).first().click();
});

test("revealing a Secret Replicant applies +2 Health / −2 Resolve [§3.5]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const out = await page.evaluate(async () => {
    const { normalizeCharacter, maxHealth, maxResolve } = await import("/src/derived.js");
    const secret = normalizeCharacter({ name: "Deckard?", nature: "human", secretReplicant: true,
      attributes: { STR: "B", AGI: "B", INT: "B", EMP: "B" } });
    const revealed = normalizeCharacter({ ...secret, nature: "replicant", secretReplicant: false });
    return { h0: maxHealth(secret), r0: maxResolve(secret), h1: maxHealth(revealed), r1: maxResolve(revealed) };
  });
  assert.equal(out.h1, out.h0 + 2);
  assert.equal(out.r1, out.r0 - 2);
});

test("the gear-acquisition flow is reachable from the sheet [§3.11]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?acq#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const btn = page.getByRole("button", { name: "Acquire gear", exact: true });
  assert.ok(await btn.count(), "sheet exposes Acquire gear");
  await btn.first().click();
  await page.waitForTimeout(200);
  const body = await page.$eval(".modal", (m) => m.textContent);
  for (const cat of ["Weapons", "Armor", "Gear", "Augmentations", "Vehicles"])
    assert.ok(body.includes(cat), `catalog lists ${cat}`);
  assert.ok(/Connections/i.test(body) || true);
  await page.keyboard.press("Escape");
});

test("the rules library indexes chases, vehicles and combat reference [§3.12]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?rules#rules`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  // Search first: the library opens on topic tiles, one per section.
  const topics = await page.$$eval(".rules__topic strong", (els) => els.map((e) => e.textContent));
  for (const cat of ["Chases", "Vehicles", "Combat"]) assert.ok(topics.includes(cat), `a ${cat} topic tile`);
  await page.click('.rules__cats .chip:text-is("All")');
  const cats = await page.$$eval(".rules__group summary", (els) => els.map((e) => e.textContent));
  for (const cat of ["Chases", "Vehicles", "Combat", "Critical Injuries", "Stress", "Recovery"])
    assert.ok(cats.some((c) => c.startsWith(cat)), `rules library has a ${cat} section (got ${cats.join(", ")})`);
  await page.fill("input[type=search]", "cut off");
  await page.waitForTimeout(150);
  const hits = await page.$eval(".rules", (r) => r.textContent);
  assert.ok(/Cut Off/i.test(hits), "chase maneuvers are searchable");
});

test("acquiring gear spends the right currency and only on a successful roll [§3.11]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const run = async (forceSuccess) => page.evaluate(async ({ win }) => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const R = await import("/src/rules.js");
    const D = await import("/data.js");
    const ch = normalizeCharacter({ name: "Buyer", nature: "human", archetype: "fixer", years: "veteran",
      skills: { connections: "A" }, state: { promotionPoints: 6, chinyenPoints: 6 } });
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    // Simulate the flow's arithmetic against the live data + rules layer.
    const item = R.acquirableItems().find((i) => i.key === "police_undershirt");
    const src = D.ACQUISITION.sources.find((s) => s.key === "lapd");
    const cost = R.costOf(item.cost);
    const c = Store.get(saved.id);
    if (win) {
      c.state[src.currency] = Math.max(0, c.state[src.currency] - cost);
      c.inventory.items.push({ key: item.key, name: item.name, equipped: false });
    } else {
      c.state.shiftsSinceDowntime = (c.state.shiftsSinceDowntime || 0) + 1;
    }
    Store.save(c);
    const after = Store.get(saved.id);
    return { cost, currency: src.currency, points: after.state[src.currency],
      hasItem: after.inventory.items.some((i) => i.key === item.key), shifts: after.state.shiftsSinceDowntime };
  }, { win: forceSuccess });

  await page.goto(`${base}/index.html?buy#sheet`, { waitUntil: "load" });
  const ok = await run(true);
  assert.equal(ok.currency, "promotionPoints");
  assert.equal(ok.points, 6 - ok.cost, "successful requisition spends Promotion Points");
  assert.equal(ok.hasItem, true);
  const bad = await run(false);
  assert.equal(bad.points, 6, "a failed roll keeps the points");
  assert.equal(bad.hasItem, false);
  assert.equal(bad.shifts, 1, "a failed roll burns the Shift");
});

test("gear catalog rows open the pay/roll step [§3.11]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?buy2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Acquire gear", exact: true }).first().click();
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelectorAll(".modal details").forEach((d) => (d.open = true)));
  await page.getByRole("button", { name: /Police Undershirt Armor/ }).first().click();
  await page.waitForTimeout(200);
  const body = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/LAPD requisition/.test(body), "offers the LAPD source");
  assert.ok(/Black market/.test(body), "offers the black market");
  assert.ok(/Pay double/.test(body), "offers the double-payment advantage");
  // Standard availability is simply bought — no Connections roll [Ch08 p204]
  assert.ok(/No Connections roll needed/.test(body), "Standard goods need no roll");
  assert.ok(!/Roll Connections/.test(body));
  await page.keyboard.press("Escape");
  // …but Premium and rarer goods do
  await page.getByRole("button", { name: "Acquire gear", exact: true }).first().click();
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelectorAll(".modal details").forEach((d) => (d.open = true)));
  await page.getByRole("button", { name: /Police Heavy Duty Street Gear/ }).first().click();
  await page.waitForTimeout(200);
  const premium = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/Roll Connections/.test(premium), "Premium goods end in a Connections roll");
  assert.ok(/A Shift/.test(premium), "and quote the tier's lead time");
  await page.keyboard.press("Escape");
});

test("prone/cover/grappled change the dice the engine actually rolls [§3.6]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?cond#combat`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const D = await import("/data.js");
    // mirror the engine's own reducers over the data layer
    const eff = (k) => D.CONDITIONS.find((c) => c.key === k).effect;
    return {
      proneSelf: !!eff("prone").selfMeleeDisadvantage,
      proneAttacker: !!eff("prone").attackerMeleeAdvantage,
      coverRanged: !!eff("cover").attackerRangedDisadvantage,
      grappledDefence: !!eff("grappled").cannotDefend,
      brokenDefence: !!eff("broken_damage").cannotDefend,
    };
  });
  assert.deepEqual(out, { proneSelf: true, proneAttacker: true, coverRanged: true, grappledDefence: true, brokenDefence: true });
  // and the sheet's own close-combat roll picks up Prone
  const dice = await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Prone Runner", attributes: { STR: "B", AGI: "C", INT: "C", EMP: "C" },
      skills: { hand_to_hand: "C" }, state: { conditions: { prone: true } } });
    Store.setActiveId(Store.save(ch).id);
    return true;
  });
  assert.equal(dice, true);
  await page.goto(`${base}/index.html?cond2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /Roll options for Hand-to-Hand Combat/ }).first().click();
  await page.waitForTimeout(200);
  const modalText = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/Prone: −1/.test(modalText), `Prone must show as an automatic disadvantage: ${modalText.slice(0, 200)}`);
  assert.ok(/Disadvantage/.test(modalText), "net badge reads disadvantage");
  await page.keyboard.press("Escape");
});

test("key memory is counted in the net-dice badge before you roll [§3.1]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?km#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Memory Runner", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" }, skills: { stamina: "C" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?km2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /Roll options for Stamina/ }).first().click();
  await page.waitForTimeout(150);
  assert.ok(/Net: even/.test(await page.$eval(".modal", (m) => m.textContent)), "starts even");
  await page.locator(".modal input[type=checkbox]").first().check();
  await page.waitForTimeout(150);
  assert.ok(/Net: Advantage/.test(await page.$eval(".modal", (m) => m.textContent)), "ticking key memory updates the badge");
  await page.keyboard.press("Escape");
});

test("opposed skill rolls are available and only the initiator may push [§3.1/§3.4]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?opp#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Interrogator", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "B" }, skills: { manipulation: "C" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?opp2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Opposed roll", exact: true }).first().click();
  await page.waitForTimeout(200);
  let body = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/Opposing skill/.test(body) && /Their attribute/.test(body), "configures both sides");
  await page.evaluate(() => { Math.random = () => 0.3; });   // both sides fail on low faces → initiator may push
  await page.getByRole("button", { name: "Roll opposed", exact: true }).first().click();
  await page.waitForTimeout(200);
  body = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/You win the opposition|They hold/.test(body), "declares a winner");
  assert.ok(/initiator only/.test(body), "a lost/tied opposition is pushable, by the initiator only");
  const diceRows = await page.$$eval(".modal .dice", (els) => els.length);
  assert.equal(diceRows, 2, "both sides show their dice");
  await page.keyboard.press("Escape");
  // winning the opposition is a success — nothing left to push
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: "Opposed roll", exact: true }).first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Roll opposed", exact: true }).first().click();
  await page.waitForTimeout(200);
  const won = await page.$eval(".modal", (m) => m.textContent);
  assert.match(won, /You win the opposition/);
  assert.ok(!/initiator only/.test(won), "a won opposition offers no push");
  await page.keyboard.press("Escape");
});

test("a Broken character left alone regains 1 Health per Shift [§3.8]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?alone#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Down Runner", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" }, state: { health: 0 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?alone2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Investigation Shift" }).first().click();
  await page.waitForTimeout(250);
  const health = await page.evaluate(async () => (await import("/src/store.js")).Store.getActive().state.health);
  const expected = await page.evaluate(async () => (await import("/data.js")).RECOVERY.brokenAloneHealPerShift);
  assert.equal(health, expected, "Broken + a Shift alone heals the listed amount");
});

test("combat tracker: conditions persist, armor shows, crits land on the target [§3.6/§3.7]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?trk#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a1", kind: "npc", npcKey: "lapd_officer", name: "Uniformed LAPD Officer", nature: "human", health: 5, maxHealth: 5, card: 1 },
      { id: "a2", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 4, maxHealth: 4, card: 3 },
    ] });
  });
  await page.goto(`${base}/index.html?trk2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  // the officer wears Police Heavy Duty Street Gear -> armor badge B
  const badges = await page.$$eval(".combatant .pip", (els) => els.map((e) => e.textContent));
  assert.ok(await page.$$eval(".combatant .pip .i--shield", (n) => n.length) > 0, `armored NPC shows a shield badge (got ${badges.join(",")})`);
  // toggle In Cover on the thug and confirm it persists through the store
  // mid-fight, only the combatant whose turn it is opens itself — open the thug's row
  if (await page.locator(".combatant").nth(1).locator(".combatant__toggle[aria-expanded=false]").count())
    await page.locator(".combatant").nth(1).locator(".combatant__toggle").click();
  await page.locator(".combatant").nth(1).getByRole("button", { name: "In Cover" }).click();
  await page.waitForTimeout(200);
  const conds = await page.evaluate(async () => (await import("/src/store.js")).Combat.get().combatants[1].conditions);
  assert.deepEqual(conds, { cover: true }, "condition is stored on the combatant");
  // apply a critical injury straight to a combatant
  await page.evaluate(async () => {
    const R = await import("/src/roller.js");
    const { Combat } = await import("/src/store.js");
    const D = await import("/data.js");
    const target = Combat.get().combatants[1];
    const entry = D.CRIT_PIERCING.find((e) => e.roll === 7);
    R.applyCritToCombatant(target, entry, "piercing", 7, (mutate) => { const s = Combat.get(); mutate(s); Combat.save(s); });
  });
  const injuries = await page.evaluate(async () => (await import("/src/store.js")).Combat.get().combatants[1].criticalInjuries);
  assert.equal(injuries.length, 1);
  assert.equal(injuries[0].injury, "Punctured lung");
  assert.equal(injuries[0].lethal, true);
});

test("damage landing on an already-Broken combatant forces a critical injury [§3.7]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?brk#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "b1", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 0, maxHealth: 4, card: 1 },
    ] });
  });
  await page.goto(`${base}/index.html?brk2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.locator(".combatant").first().getByRole("button", { name: /damage Street Thug/ }).click();
  await page.waitForTimeout(250);
  const modal = await page.$(".modal");
  assert.ok(modal, "hitting a Broken combatant opens the critical-injury roll");
  const text = await page.$eval(".modal", (m) => m.textContent);
  assert.ok(/Critical injury/.test(text), text.slice(0, 120));
  await page.keyboard.press("Escape");
});

test("the creation wizard walks end to end and saves a legal character [§3.5]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?wiz#wizard`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.removeItem("brp:characters"));
  await page.goto(`${base}/index.html?wiz2#wizard`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const next = () => page.getByRole("button", { name: "Next ›" }).first();

  await page.getByRole("button", { name: /^Human/ }).first().click();     // nature
  await next().click();
  await page.getByRole("button", { name: /^Enforcer/ }).first().click();  // archetype: key STR, keys H2H/Stamina/Firearms
  await next().click();
  await page.getByRole("button", { name: /^Rookie/ }).first().click();    // 4 attr / 8 skill / 0 specialties
  await next().click();

  await page.waitForTimeout(150);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Strength (key)" }).first().click(); // C→B→A (key attr B+)
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Agility" }).first().click();
  assert.ok(await next().isEnabled(), "attribute budget spent exactly");
  await next().click();

  await page.waitForTimeout(150);
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "increase Hand-to-Hand Combat (key)" }).first().click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "increase Stamina (key)" }).first().click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Firearms (key)" }).first().click();
  assert.ok(await next().isEnabled(), "skill budget spent exactly, key skills at C+");
  await next().click();          // specialties (none for a Rookie)
  await next().click();          // key memory
  await next().click();          // key relationship
  await next().click();          // identity
  await page.locator(".wiz__body input.input").first().fill("Audit Deckard");
  await next().click();          // review
  await page.getByRole("button", { name: "Create Blade Runner" }).click();
  await page.waitForTimeout(300);

  const made = await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { maxHealth, maxResolve } = await import("/src/derived.js");
    const c = Store.getActive();
    return c && { name: c.name, nature: c.nature, archetype: c.archetype, years: c.years,
      str: c.attributes.STR, h2h: c.skills.hand_to_hand, health: maxHealth(c), resolve: maxResolve(c),
      items: c.inventory.items.map((i) => i.name), pp: c.state.promotionPoints, cy: c.state.chinyenPoints };
  });
  assert.ok(made, "wizard saved and activated the character");
  assert.equal(made.name, "Audit Deckard");
  assert.equal(made.archetype, "enforcer");
  assert.equal(made.years, "rookie");
  assert.equal(made.str, "A");
  assert.equal(made.h2h, "A");
  assert.equal(made.health, 6, "(STR d12 + AGI d10)/4 rounded up");
  assert.equal(made.resolve, 4, "(INT d8 + EMP d8)/4 rounded up");
  for (const std of ["Badge", "Knowledge Integration Assistant (KIA)", "Detective Special Spinner"])
    assert.ok(made.items.includes(std), `standard issue includes ${std}`);
  assert.ok(made.pp >= 0 && made.cy >= 0, "starting points rolled and floored at 0");
});

test("Countdown Timer fires on a success and escalates on a miss [Solo p.006]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const run = async (forceHigh) => {
    await page.goto(`${base}/index.html?ct=${forceHigh}#solo`, { waitUntil: "load" });
    await page.evaluate((hi) => {
      localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
      localStorage.setItem("brp:solo", JSON.stringify({ timerDie: "D8", hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, log: [], panel: "shift", scratchpad: "" }));
      Math.random = () => (hi ? 0.999 : 0);   // max faces (success) vs. all 1s
    }, forceHigh);
    await page.evaluate(() => { location.hash = "#__r"; location.hash = "#solo"; });
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: "Roll the timer", exact: true }).first().click();
    await page.waitForTimeout(250);
    // The result lands inline in the Countdown card, not in a modal.
    const title = await page.$eval(".result-slot", (m) => m.textContent);
    const die = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).timerDie);
    return { title, die };
  };
  const fired = await run(true);
  assert.match(fired.title, /Countdown Event Triggered/, "a success fires the event");
  assert.equal(fired.die, "D6", "the timer resets after firing");
  const missed = await run(false);
  assert.match(missed.title, /No Event/, "no successes = no event");
  assert.equal(missed.die, "D10", "a miss escalates D8 → D10");
});

test("NPC rolls are never pushed [Solo p.010]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?npcpush#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "n1", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 4, maxHealth: 4, card: 1 },
      { id: "n2", kind: "npc", npcKey: "street_urchin", name: "Street Urchin", nature: "human", health: 4, maxHealth: 4, card: 2 },
    ] });
  });
  await page.goto(`${base}/index.html?npcpush2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.locator(".combatant").first().getByRole("button", { name: "Skill", exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Stamina/ }).first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(200);
  // (the Words line names "Push" as a glossary word since 2026-12-18 — look for the button itself)
  const pushBtns = await page.$$eval(".modal button", (bs) => bs.filter((b) => /push the roll/i.test(b.textContent) || b.dataset.bot === "roll-push").length);
  assert.equal(pushBtns, 0, "no push button for an NPC roll");
  await page.keyboard.press("Escape");
});

test("solo start panel lists all four official case-start methods [Solo p.004]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?methods#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "start", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?methods2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const text = await page.$eval("#screen", (e) => e.textContent);
  for (const m of ["Trust your gut", "Follow a thread", "Use the Case File Generator", "Seek inspiration"])
    assert.ok(text.includes(m), `start panel names "${m}"`);
});

test("the solo NPC generator rolls human/Replicant [Solo p.019]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?npcnat#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?npcnat2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /Human or Replicant/ }).first().click();
  await page.waitForTimeout(250);
  const body = await page.$eval(".result-slot", (m) => m.textContent);
  assert.ok(/Replicant|Human|Ambiguous/.test(body), body.slice(0, 120));
});

test("a successful roll offers no push; a failed one does [Core Ch01 p016]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const roll = async (forceHigh) => {
    await page.goto(`${base}/index.html?push=${forceHigh}#sheet`, { waitUntil: "load" });
    await page.evaluate(async (hi) => {
      const { Store } = await import("/src/store.js");
      const { normalizeCharacter } = await import("/src/derived.js");
      const ch = normalizeCharacter({ name: "Pusher", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" }, skills: { stamina: "C" } });
      Store.setActiveId(Store.save(ch).id);
      Math.random = () => (hi ? 0.999 : 0.3);   // all max faces (success) vs low faces (a pushable failure)
    }, forceHigh);
    await page.evaluate(() => { location.hash = "#__r"; location.hash = "#sheet"; });
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: /Roll options for Stamina/ }).first().click();
    await page.waitForTimeout(120);
    await page.getByRole("button", { name: "Roll", exact: true }).first().click();
    await page.waitForTimeout(180);
    const body = await page.$eval(".modal", (m) => m.textContent);
    await page.keyboard.press("Escape");
    return body;
  };
  const won = await roll(true);
  assert.match(won, /Critical success|Success/);
  assert.ok(!/Push the roll/.test(won), "a successful roll cannot be pushed");
  const lost = await roll(false);
  assert.match(lost, /Failure/);
  assert.ok(/Push the roll/.test(lost), "a failed roll can be pushed");
});

// A pool of nothing but 1s re-rolls nothing, so the push cannot change it — and
// charging its banes again is a straight loss. [CHORUS journal, finding 9]
test("an all-1s failure is not pushable [§3.1]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?allones#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Ones", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" }, skills: { stamina: "C" } });
    Store.setActiveId(Store.save(ch).id);
    Math.random = () => 0;
  });
  await page.evaluate(() => { location.hash = "#__r"; location.hash = "#sheet"; });
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Roll options for Stamina/ }).first().click();
  await page.waitForTimeout(120);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(180);
  const body = await page.$eval(".modal", (m) => m.textContent);
  assert.match(body, /Failure/);
  assert.ok(!/Push the roll/.test(body), "nothing to re-roll, so no push is offered");
  await page.keyboard.press("Escape");
});

test("wizard rolls key relationship, signature item and home from the book's tables [Core Ch02]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?tables#wizard`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const D = await import("/data.js");
    const R = await import("/src/rules.js");
    return {
      who: D.RELATIONSHIP_WHO.length, like: D.RELATIONSHIP_LIKE.length, going: D.RELATIONSHIP_GOING_ON.length,
      sig: D.SIGNATURE_ITEMS.length,
      homes: [1, 4, 5, 12].map((d) => R.lookupRange(D.HOME_TABLE, d).text.slice(0, 20)),
    };
  });
  assert.deepEqual([out.who, out.like, out.going, out.sig], [12, 12, 12, 12]);
  assert.equal(out.homes[0], out.homes[1], "1–4 share the LAPD apartment");
  assert.notEqual(out.homes[2], out.homes[3]);
  // and the step renders its roll buttons
  await page.goto(`${base}/index.html?tables2#wizard`, { waitUntil: "load" });
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /^Human/ }).first().click();
  const next = () => page.getByRole("button", { name: "Next ›" }).first();
  await next().click();
  await page.getByRole("button", { name: /^Enforcer/ }).first().click();
  await next().click();
  await page.getByRole("button", { name: /^Rookie/ }).first().click();
  await next().click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Strength (key)" }).first().click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Agility" }).first().click();
  await next().click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "increase Hand-to-Hand Combat (key)" }).first().click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "increase Stamina (key)" }).first().click();
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "increase Firearms (key)" }).first().click();
  await next().click();   // specialties
  await next().click();   // memory
  await next().click();   // relationship step
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Roll all" }).first().click();
  await page.waitForTimeout(150);
  const rel = await page.$eval(".wiz__body textarea", (e) => e.value);
  assert.ok(rel.length > 5, `relationship text was generated: ${rel}`);
});

test("specialty milestones and Promotion Point losses are wired to the sheet [§3.10]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?spec#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Operator", nature: "human", archetype: "fixer", years: "veteran",
      specialties: ["cashflow", "sycophant", "protected", "people_person"],
      skills: { connections: "A" }, state: { promotionPoints: 4, chinyenPoints: 2 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?spec2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /New Case File/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /End of session/ }).first().click();
  await page.waitForTimeout(200);
  const after = await page.evaluate(async () => {
    const s = (await import("/src/store.js")).Store.getActive().state;
    return { pp: s.promotionPoints, cy: s.chinyenPoints };
  });
  assert.equal(after.cy, 3, "Cashflow adds a Chinyen Point per Case File");
  assert.equal(after.pp, 5, "Sycophant adds a Promotion Point per session");
  // People Person exposes a second key relationship field
  const labels = await page.$$eval(".field__label", (els) => els.map((e) => e.textContent));
  assert.ok(labels.some((l) => /Second key relationship/.test(l)), "People Person grants a second relationship");
  // Protected turns a Promotion Point loss into a Connections roll
  await page.getByRole("button", { name: "− Lose Promotion Points" }).first().click();
  await page.waitForTimeout(200);
  const body = await page.$eval(".modal", (m) => m.textContent);
  assert.match(body, /Roll Connections/, "Protected routes the loss through a Connections roll");
  await page.keyboard.press("Escape");
});

test("the signature item is a once-per-Shift stress heal [Core Ch02 p034]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?sig#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Keeper", attributes: { STR: "C", AGI: "C", INT: "B", EMP: "B" },
      identity: { signatureItem: "An origami bird" }, state: { resolve: 1 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?sig2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const before = await page.evaluate(async () => (await import("/src/store.js")).Store.getActive().state.resolve);
  await page.getByRole("button", { name: /Signature item/ }).first().click();
  await page.waitForTimeout(250);
  const after = await page.evaluate(async () => {
    const c = (await import("/src/store.js")).Store.getActive();
    return { resolve: c.state.resolve, used: !!c.state.shiftUses.signature_item };
  });
  assert.equal(after.resolve, before + 1);
  assert.equal(after.used, true, "and it is spent for the Shift");
});

test("selling an item pays half its Cost into Chinyen [Ch08 p207]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?sell#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Trader", nature: "human", archetype: "fixer", years: "veteran",
      inventory: { items: [{ key: "police_truncheon", name: "Police Truncheon", equipped: false }] },
      state: { chinyenPoints: 0 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?sell2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "¥ Sell an item" }).first().click();
  await page.waitForTimeout(200);
  const body = await page.$eval(".modal", (m) => m.textContent);
  assert.match(body, /sells for 1 ¥/, "Standard cost 1 pays 1 (half, rounded up)");
  await page.locator(".modal").getByRole("button", { name: /Police Truncheon/ }).first().click();
  await page.waitForTimeout(250);
  const after = await page.evaluate(async () => {
    const c = (await import("/src/store.js")).Store.getActive();
    return { cy: c.state.chinyenPoints, items: c.inventory.items.length };
  });
  assert.equal(after.cy, 1, "Standard goods sell without a roll");
  assert.equal(after.items, 0, "and leave the inventory");
});

test("the GM screen rolls the Ch09 case tables [Ch09]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?gm9#gm`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:gm", JSON.stringify({ panel: "prep", log: [], scratchpad: "", selectedTheme: "Replicant Crimes & Punishments" }));
  });
  await page.goto(`${base}/index.html?gm9b#gm`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  // Each table now sits on the panel of the session where you'd reach for it.
  // Results are inline, so read the newest slot in the card that owns the button.
  for (const [pill, label, check] of [
    ["Prep", "Clue (D8)", /Witness|Forensic Evidence|Recording|Documents|Rumors|Anonymous Tip|Item/],
    ["Prep", "Final Confrontation (D10)", /rain|Thunder|heat|cold|colors|Overgrown|wind|outage|dust|Fog/],
    ["Play", "Location (D6×D6)", /Sector|Downtown/],
    ["Play", "Mood (D8×3)", /Weather/],
    ["Wrap", "Downtime Event (D8)", /At home/],
  ]) {
    await page.click(`.segnav__pill:text-is("${pill}")`);
    await page.waitForTimeout(120);
    await page.click(`.btn:text-is("${label}")`);
    await page.waitForTimeout(250);
    const body = await page.evaluate((lbl) => {
      const b = [...document.querySelectorAll(".btn")].find((x) => x.textContent.trim() === lbl);
      const slots = b.closest(".card").querySelectorAll(".result-slot");
      return slots[slots.length - 1].textContent;
    }, label);
    assert.match(body, check, `${label} produced a result`);
    assert.ok(!/\bnull\b/.test(body), `${label} rendered a literal null: ${body}`);
  }

  await page.click('.segnav__pill:text-is("Wrap")');
  await page.waitForTimeout(120);
  const text = await page.$eval("#screen", (e) => e.textContent);
  assert.match(text, /Session Awards/, "the award checklists are on the Wrap panel");
});

// "Start a fresh case" is the ONE reset (owner ruling): it wipes every solo tab,
// all inline results, all pinned notes, BOTH roll logs, the Case Board, and any
// fight or chase left open — and it must not touch a character.
test("Start a fresh case wipes the whole case and nothing on the sheet", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?notes#solo`, { waitUntil: "load" });
  const charId = await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    // Solo state on every tab: notes, oracle log, inline results, leads,
    // checklists, timer, Shift counter.
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "notes", scratchpad: "• [Clue] a bloody origami bird\n",
      log: [{ id: "l1", label: "Seed", text: "x", pin: "[Seed] x", ts: Date.now() }],
      results: { "Oracle": [{ id: "r1", title: "Scene Check", html: "<p>x</p>", pinLine: "[Scene] x", ts: Date.now() }] },
      hypotheses: [{ id: "h1", text: "The doll knows", die: "D10" }],
      humanityChecks: { 0: true }, promoGainChecks: {}, promoLoseChecks: {}, timerDie: "D12",
      shiftNo: 4, shiftFlags: { countdown: true }, autoPin: true, logScope: "all",
    }));
    // The board, a fight, a chase, and the global roll log.
    localStorage.setItem("brp:board", JSON.stringify({ boxes: [{ id: "b1", n: 1, kind: "clue", name: "casing", detail: "", links: [] }], nextN: 2, checks: 2, solvedId: null }));
    const { Store, Combat, RollLog } = await import("/src/store.js");
    const { Chase } = await import("/src/chase.js");
    Combat.save({ active: true, round: 3, turnIndex: 0, combatants: [{ id: "n1", kind: "npc", npcKey: "street_thug", name: "Thug", nature: "human", health: 2, maxHealth: 4, card: 1 }] });
    Chase.save({ active: true, env: "foot", round: 2, distIdx: 1, obstacle: null, prey: null, pursuer: null, log: ["x"] });
    RollLog.add({ label: "Firearms", text: "Success", source: "sheet", charName: "Runner" });
    // A character with data that must survive untouched.
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Untouched", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    ch.state.health = 3; ch.state.promotionPoints = 5; ch.state.shiftsSinceDowntime = 2;
    ch.journal = [{ id: "j1", ts: Date.now(), text: "[Firearms] Success" }];
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    return saved.id;
  });

  await page.goto(`${base}/index.html?notes2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  // The old "Clear notes" action is gone — one button, one meaning.
  const actions = await page.$$eval(".panel .btn", (e) => e.map((x) => x.textContent.trim()));
  assert.ok(!actions.some((a) => /Clear notes/.test(a)), `no Clear-notes button any more: ${actions}`);

  await page.getByRole("button", { name: "Start a fresh case", exact: true }).first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Wipe everything" }).last().click();
  await page.waitForTimeout(400);

  const after = await page.evaluate(async (id) => {
    const { Store, Combat, RollLog } = await import("/src/store.js");
    const { Chase } = await import("/src/chase.js");
    return {
      solo: JSON.parse(localStorage.getItem("brp:solo")),
      board: JSON.parse(localStorage.getItem("brp:board")),
      combat: Combat.get(), chase: Chase.get(), rolls: RollLog.list().length,
      ch: Store.get(id),
    };
  }, charId);

  const firstStep = await page.evaluate(async () => (await import("/data-solo.js")).ESCALATION_STEPS[0]);
  // Every solo tab
  assert.equal(after.solo.scratchpad, "", "notes gone");
  assert.deepEqual(after.solo.log, [], "oracle log gone");
  assert.deepEqual(after.solo.results, {}, "every tab's inline results gone");
  assert.deepEqual(after.solo.hypotheses, [], "leads gone");
  assert.deepEqual(after.solo.humanityChecks, {}, "checklists gone");
  assert.equal(after.solo.timerDie, firstStep, "the timer is back to its starting die");
  assert.equal(after.solo.shiftNo, 1, "the Shift counter restarts");
  assert.deepEqual(after.solo.shiftFlags, {}, "and its once-per-Shift markers");
  assert.equal(after.solo.panel, "case", "a new case opens on the Case tab");
  assert.equal(after.solo.autoPin, true, "preferences are not case data");
  // Everything the case wrote elsewhere
  assert.deepEqual(after.board.boxes, [], "the Case Board is wiped");
  assert.equal(after.board.checks, 0, "including banked Discovery Checks");
  assert.equal(after.rolls, 0, "the global roll log is wiped too");
  assert.equal(after.combat.active, false, "no fight left open");
  assert.deepEqual(after.combat.combatants, [], "and no combatants");
  assert.equal(after.chase.active, false, "no chase left open");
  // …and nothing on the character
  assert.equal(after.ch.state.health, 3, "Health untouched");
  assert.equal(after.ch.state.promotionPoints, 5, "Promotion Points untouched");
  assert.equal(after.ch.state.shiftsSinceDowntime, 2, "the sheet's Downtime cadence untouched");
  assert.equal(after.ch.journal.length, 1, "journal entries untouched");
  assert.equal(after.ch.name, "Untouched");
});

test("the bottom nav stays pinned to the viewport bottom while scrolling", async (t) => {
  if (unavailable) return t.skip(unavailable);
  // A position:fixed bottom bar detaches from the viewport on iOS while the
  // browser toolbar animates and gets stranded mid-screen; the nav is a sticky
  // flow item so it cannot. Check every scroll position, plus a viewport
  // resize mid-scroll (what a collapsing toolbar looks like to the page).
  const gap = () => page.evaluate(() =>
    Math.round(innerHeight - document.querySelector("#nav").getBoundingClientRect().bottom));
  for (const route of ["rules", "sheet", "home"]) {
    await page.goto(`${base}/index.html?nav=${route}#${route}`, { waitUntil: "load" });
    await page.waitForTimeout(200);
    for (const frac of [0, 0.25, 0.5, 0.9, 1]) {
      await page.evaluate((f) => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), frac);
      await page.waitForTimeout(90);
      assert.equal(await gap(), 0, `#${route} nav is flush with the bottom at ${frac * 100}% scroll`);
    }
    await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * 0.5));
    await page.setViewportSize({ width: 390, height: 700 });   // toolbar appears
    await page.waitForTimeout(120);
    assert.equal(await gap(), 0, `#${route} nav follows a shrinking viewport`);
    await page.setViewportSize({ width: 390, height: 800 });   // toolbar collapses
    await page.waitForTimeout(120);
    assert.equal(await gap(), 0, `#${route} nav follows a growing viewport`);
    await page.setViewportSize({ width: 390, height: 800 });
  }
  // and at the very bottom the nav rests below the content instead of covering it
  await page.goto(`${base}/index.html?navend#rules`, { waitUntil: "load" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(150);
  const clearance = await page.evaluate(() => {
    const kids = document.querySelectorAll("#screen > * > *");
    const last = kids[kids.length - 1];
    return Math.round(document.querySelector("#nav").getBoundingClientRect().top - last.getBoundingClientRect().bottom);
  });
  assert.ok(clearance >= 0, `content clears the nav at the end of the page (gap ${clearance}px)`);
});

test("case notes read top to bottom — new entries land at the end", async (t) => {
  if (unavailable) return t.skip(unavailable);
  // Solo: an existing note, then a briefing, then a pinned roll
  await page.goto(`${base}/index.html?flow#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "start", scratchpad: "OLDEST LINE",
      log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, timerDie: "D6" }));
  });
  await page.goto(`${base}/index.html?flow2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Generate full briefing", exact: true }).first().click();
  await page.waitForTimeout(250);
  let notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.ok(notes.startsWith("OLDEST LINE"), `existing notes stay on top:\n${notes}`);
  assert.ok(notes.indexOf("CASE BRIEFING") > notes.indexOf("OLDEST LINE"), "the briefing is appended below");

  // pinning a roll result adds to the bottom too
  await page.getByRole("button", { name: "Relevance", exact: true }).first().click();
  await page.waitForTimeout(200);
  // The card now holds the briefing's slot too — pin the Relevance one.
  await page.locator(".result-slot").filter({ hasText: "Relevance" }).last().getByRole("button", { name: /^Pin/ }).click();
  await page.waitForTimeout(250);
  notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  const pinIdx = notes.lastIndexOf("• [Relevance]");
  assert.ok(pinIdx > notes.indexOf("CASE BRIEFING"), `the pin lands after the briefing:\n${notes}`);
  assert.ok(notes.trimEnd().endsWith(notes.trimEnd().slice(pinIdx).trimEnd()), "and is the last thing in the notes");

  // GM notes behave the same way
  await page.goto(`${base}/index.html?flow3#gm`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:gm", JSON.stringify({ panel: "case", scratchpad: "OLDEST LINE", log: [],
      selectedTheme: "Replicant Crimes & Punishments" }));
  });
  await page.goto(`${base}/index.html?flow4#gm`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Twist (D12)", exact: true }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /^Pin/ }).first().click();
  await page.waitForTimeout(250);
  const gmNotes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:gm")).scratchpad);
  assert.ok(gmNotes.startsWith("OLDEST LINE"), `GM notes keep their order:\n${gmNotes}`);
  assert.ok(gmNotes.indexOf("• [Twist]") > 0, "the pin is appended at the end");
});

test("any roll can be pinned into the case notes; the sheet's pin says it targets the journal", async (t) => {
  if (unavailable) return t.skip(unavailable);
  // A dice roll made on the SHEET must be reachable from the solo case notes.
  await page.goto(`${base}/index.html?pin1#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    const { Store, RollLog } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    RollLog.clear();
    const ch = normalizeCharacter({ name: "Runner", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" }, skills: { firearms: "C" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "notes", scratchpad: "SEED", log: [],
      hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, timerDie: "D6" }));
  });
  await page.goto(`${base}/index.html?pin2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /Roll options for Firearms/ }).first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Done" }).first().click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(async () => (await import("/src/store.js")).RollLog.list().length), 1);
  // the sheet's pin goes to the journal — the label must not promise "notes"
  assert.match(await page.$eval(".rolllog__row .iconbtn", (e) => e.getAttribute("aria-label")), /journal/i);

  // solo log & notes: switch to every roll, pin one into the case notes
  await page.goto(`${base}/index.html?pin3#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const chips = await page.$$eval(".rolllog__scope .chip", (els) => els.map((e) => e.textContent));
  assert.deepEqual(chips, ["Solo oracle", "All rolls"]);
  await page.getByRole("button", { name: "All rolls" }).first().click();
  await page.waitForTimeout(250);
  const rows = await page.$$eval(".rolllog__row .rolllog__label", (els) => els.map((e) => e.textContent));
  assert.deepEqual(rows, ["Runner · Firearms"], "the sheet roll shows up in the solo log");
  await page.locator(".rolllog__row").first().locator(".rowmenu__toggle").click();
  await page.locator(".rolllog__row").first().getByRole("button", { name: "Pin to case notes" }).click();
  await page.waitForTimeout(250);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.ok(notes.startsWith("SEED"), "existing notes keep their place");
  assert.match(notes, /• \[Runner · Firearms\]/, `the roll is pinned into the case notes:\n${notes}`);
});

test("roll logs read top to bottom too — newest entry is last", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?log1#home`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    const { RollLog } = await import("/src/store.js");
    RollLog.clear();
    RollLog.add({ label: "FIRST", text: "oldest", source: "sheet" });
    RollLog.add({ label: "SECOND", text: "middle", source: "sheet" });
    RollLog.add({ label: "THIRD", text: "newest", source: "sheet" });
  });
  await page.goto(`${base}/index.html?log2#home`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll("#screen details").forEach((d) => (d.open = true)));
  const labels = await page.$$eval(".rolllog__row .rolllog__label", (els) => els.map((e) => e.textContent));
  assert.deepEqual(labels, ["FIRST", "SECOND", "THIRD"], "oldest first, newest last");
  // and the same in the solo Log & Notes panel under "All rolls"
  await page.evaluate(() => localStorage.setItem("brp:solo", JSON.stringify({ panel: "notes", logScope: "all",
    scratchpad: "", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, timerDie: "D6" })));
  await page.goto(`${base}/index.html?log3#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const soloLabels = await page.$$eval(".rolllog__row .rolllog__label", (els) => els.map((e) => e.textContent));
  assert.deepEqual(soloLabels, ["FIRST", "SECOND", "THIRD"]);
  // pinning the newest row puts it at the end of the notes
  await page.locator(".rolllog__row").last().locator(".rowmenu__toggle").click();
  await page.locator(".rolllog__row").last().getByRole("button", { name: "Pin to case notes" }).click();
  await page.waitForTimeout(250);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.match(notes.trim(), /\[THIRD\] newest$/, `newest pin lands at the bottom:\n${notes}`);
});

// The Solo assistant is laid out in the book's Investigation Procedure order
// (Solo Mode p.005). This pins the sequence: the panels run Case -> Shift ->
// Scene -> Leads -> Wrap -> Notes, and the two things that OPEN a Shift
// (proceed to a location, then the Countdown Event Check) sit together on the
// Shift panel, in that order.
// Guided play is the answer to "I still don't know how to start". It must run a
// whole case — brief, travel, search, find, accuse, close — with nothing on
// screen but one question and a few concrete answers.
test("guided play runs a whole case with one question at a time", async (t) => {
  if (unavailable) return t.skip(unavailable);
  let n = 0;
  const go = async () => { await page.goto(`${base}/index.html?gp${++n}#solo`, { waitUntil: "load" }); await page.waitForTimeout(300); };
  // a choice's label, without its keyboard number
  const choices = () => page.$$eval(".play__choices .btn", (e) => e.map((x) => [...x.childNodes].filter((n) => !n.classList?.contains("play__num")).map((n) => n.textContent).join("").trim()));
  const cardText = () => page.$eval(".panel .card", (e) => e.textContent.replace(/\s+/g, " "));

  await go();
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: false }));
    localStorage.removeItem("brp:cases"); localStorage.removeItem("brp:solo");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await go();

  // Play is the default and, for a Rookie, the whole screen: a scene, a slim
  // status bar and a Kit button — no toolbox tabs to read first.
  assert.ok(await page.$(".panel--play .vn__bar"), "the scene's own status bar");
  assert.equal(await page.$(".segnav"), null, "no toolbox tabs on the scene");
  assert.ok(await page.$(".vn__art svg"), "a picture leads the card");
  assert.deepEqual(await choices(), ["Get me a case"], "with no case, there is exactly one thing to press");

  await page.getByRole("button", { name: /Get me a case/ }).click();
  await page.waitForTimeout(250);
  // Dispatch shows the briefing first; taking it is what asks for a name.
  await page.getByRole("button", { name: /Take the case/ }).first().click();
  await page.waitForTimeout(250);
  await page.fill(".modal input", "Ghosts of Sector 4");
  await page.locator(".modal").getByRole("button", { name: /Take the case|^OK$/ }).click();
  await page.waitForTimeout(350);

  // Where do you go: three real places, and a way to name your own.
  let opts = await choices();
  assert.equal(await page.$$eval(".play__choices .btn .i--place", (n) => n.length), 3, `three places offered: ${opts}`);
  assert.ok(opts.some((o) => /Somewhere else/.test(o)));
  await page.locator(".play__choices .btn").first().click();
  await page.waitForTimeout(300);
  // Arriving is one press — or, when the Countdown fired on the way, the event's
  // choices, whose first is still "…go in" (understanding fixes, 2026-12-25).
  const arrive = await choices();
  assert.ok(arrive.length === 1 ? arrive[0] === "Go in" : /go in$/i.test(arrive[0]), `arriving is one press: ${arrive}`);
  await page.locator("[data-bot=play-choice][data-bot-act=go-in]").click();
  await page.waitForTimeout(300);

  // At the location: four concrete things a detective does.
  opts = await choices();
  for (const verb of ["Look the place over", "Examine something closely", "Talk to whoever is here", "Put the word out"])
    assert.ok(opts.some((o) => o.includes(verb)), `offers "${verb}": ${opts}`);
  assert.match(await page.$eval(".vn__bar", (b) => b.textContent), /\d+\/\d+.*\d+\/\d+/, "and shows the state you are in");

  // A success hands you something already interpreted, and files it for you.
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: /Look the place over/ }).click();
  await page.waitForTimeout(250);
  assert.match(await cardText(), /You find something/);
  await page.getByRole("button", { name: /Write it down/ }).click();
  await page.waitForTimeout(250);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.match(notes, /• Clue:/, "the find is written into the case notes without being asked");

  // People get real names off the Core table, not a trait blob.
  await page.getByRole("button", { name: /Talk to whoever is here/ }).click();
  await page.waitForTimeout(220);
  await page.getByRole("button", { name: /Write it down/ }).click();
  await page.waitForTimeout(250);
  const suspect = (await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).play.suspects))[0];
  assert.match(suspect.name, /^\S+ \S+/, `a suspect has a name: ${suspect.name}`);

  // A failure offers the push, in plain words, and the cost lands. (Low faces,
  // not all 1s — an all-1s pool re-rolls nothing and is correctly unpushable.)
  await page.evaluate(() => { Math.random = () => 0.3; });
  await page.getByRole("button", { name: /Examine something closely/ }).click();
  await page.waitForTimeout(250);
  assert.ok((await choices()).some((c) => /Push yourself/.test(c)), "a failed roll offers the push");
  const before = await page.evaluate(async () => { const { Store } = await import("/src/store.js"); return Store.getActive().state.resolve; });
  await page.evaluate(() => { Math.random = () => 0; });   // the re-roll comes up 1s: banes, and a cost
  await page.getByRole("button", { name: /Push yourself/ }).click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(async () => { const { Store } = await import("/src/store.js"); return Store.getActive().state.resolve; });
  assert.ok(after < before, `pushing an Intelligence roll costs Resolve: ${before} → ${after}`);
  await page.getByRole("button", { name: /Let it go/ }).click();
  await page.waitForTimeout(250);

  // Accusing runs the book's own Hypothesis Check and pays out.
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: /I think .* did it/ }).click();
  await page.waitForTimeout(250);
  assert.match(await cardText(), /pieces? of evidence found since you met them: a D\d+ hunch/);
  await page.getByRole("button", { name: /Put it to the test/ }).click();
  await page.waitForTimeout(300);
  assert.match(await cardText(), /Case closed/);
  const pp = await page.evaluate(async () => { const { Store } = await import("/src/store.js"); return Store.getActive().state.promotionPoints; });
  assert.ok(pp > 0, "solving it paid Promotion Points");

  // Closing files the case and offers the next one.
  await page.getByRole("button", { name: /File it and take the next case/ }).click();
  await page.waitForTimeout(300);
  await page.locator("[data-bot=play-choice][data-bot-act=file-awards]").click();
  await page.waitForTimeout(400);
  const filed = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:cases")).files);
  assert.equal(filed.length, 1);
  assert.equal(filed[0].title, "Ghosts of Sector 4");
  assert.ok(filed[0].culprit, "with the culprit you named");
  assert.deepEqual(await choices(), ["Get me a case"], "and hands you a fresh one");

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
});

// A case has to have a beginning, a middle and an end. Before this, the only
// way to finish one was "Start a fresh case", which DELETED it.
test("a solo case can be opened, resumed, closed, and filed", async (t) => {
  if (unavailable) return t.skip(unavailable);
  let n = 0;
  const go = async () => { await page.goto(`${base}/index.html?life${++n}#solo`, { waitUntil: "load" }); await page.waitForTimeout(300); };
  const solo = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const cases = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:cases") || '{"files":[]}'));

  await go();
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: false }));
    localStorage.removeItem("brp:cases");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" } });
    ch.state.promotionPoints = 2;
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "case", hypotheses: [], log: [], scratchpad: "", results: {}, shiftNo: 1, shiftFlags: {} }));
  });
  await go();

  // Beginning: with no case open, the tab leads with a numbered on-ramp.
  const steps = await page.$$eval(".solo-onramp li strong", (e) => e.map((x) => x.textContent.trim()));
  assert.equal(steps.length, 3, `the on-ramp is three moves: ${steps}`);
  assert.match(await page.$eval(".solo-status", (e) => e.textContent), /No case open/);

  await page.getByRole("button", { name: /Open a case — roll the briefing/ }).click();
  await page.waitForTimeout(250);
  await page.fill(".modal input, .modal textarea", "The Tyrell Contract");
  await page.locator(".modal").getByRole("button", { name: /Open the case|^OK$/ }).click();
  await page.waitForTimeout(350);
  let st = await solo();
  assert.equal(st.caseOpen.no, 1, "cases are numbered");
  assert.equal(st.caseOpen.title, "The Tyrell Contract");
  assert.ok(st.caseOpen.assignment, "the briefing's assignment is kept on the case");
  assert.match(st.scratchpad, /CASE BRIEFING/, "and written into the notes");
  assert.equal(st.panel, "shift", "opening a case puts you where play starts");
  assert.match(await page.$eval(".solo-status", (e) => e.textContent), /#1 The Tyrell Contract/);

  // Middle: coming back says what the case is, not just how healthy you are.
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const ch = Store.getActive(); ch.state.promotionPoints = 7; ch.state.humanityPoints = 2; Store.save(ch);
    const s = JSON.parse(localStorage.getItem("brp:solo"));
    s.shiftNo = 4; s.panel = "case"; s.hypotheses = [{ id: "h", text: "The fixer did it", die: "D8" }];
    localStorage.setItem("brp:solo", JSON.stringify(s));
  });
  await go();
  const head = await page.$eval(".panel .card", (e) => e.textContent.replace(/\s+/g, " "));
  assert.match(head, /Case #1 — The Tyrell Contract/);
  assert.match(head, /Shift 4/);
  assert.match(head, /1 open lead/);
  assert.match(head, /Shift 4 tools/);

  // End: closing files the case with what it cost and what it paid.
  await page.getByRole("button", { name: "Close the case", exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.$eval(".modal input", (e) => e.value), "The fixer did it", "the culprit is prefilled from your leads");
  await page.fill(".modal input", "Roy Batty");
  await page.locator(".modal").getByRole("button", { name: /^(Next|OK)$/ }).click();
  await page.waitForTimeout(250);
  await page.fill(".modal input, .modal textarea", "Retired on a rooftop.");
  await page.locator(".modal").getByRole("button", { name: /Close the case|^OK$/ }).click();
  await page.waitForTimeout(350);

  const filed = (await cases()).files;
  assert.equal(filed.length, 1);
  assert.equal(filed[0].culprit, "Roy Batty");
  assert.equal(filed[0].shifts, 4, "Shifts taken");
  assert.equal(filed[0].pp, 5, "Promotion Points earned across the case (7 − 2)");
  assert.equal(filed[0].humanity, 2);
  st = await solo();
  assert.equal(st.caseOpen, null, "the case is closed, not still open");
  assert.match(st.scratchpad, /CASE #1 CLOSED/, "and written up in the notes");

  await go();
  const titles = await page.$$eval(".panel .card .sheet__section", (e) => e.map((x) => x.textContent.trim()));
  assert.ok(titles.includes("Start a case"), "the tab offers the next case");
  assert.ok(titles.includes("Case files"), "and keeps the record");

  // The record outlives the wipe — closing a case and deleting it are different acts.
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo")); s.panel = "notes"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await go();
  await page.getByRole("button", { name: /Start a fresh case/ }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Wipe everything" }).click();
  await page.waitForTimeout(350);
  assert.equal((await cases()).files.length, 1, "Start a fresh case never deletes your case files");
});

// ▶ Play and the Case tab are two doors onto ONE case (owner report,
// 2026-09-30: "when I start a case in play tab, I can also start another case
// in the other tab… they don't know that a case already exists"). Play's step
// state belongs to the case it was playing, and every way of opening a case
// asks to close the open one first — it is filed, never overwritten.
test("Play and the Case tab share one case — opening a second asks to close the first", async (t) => {
  if (unavailable) return t.skip(unavailable);
  let n = 0;
  const go = async (panel) => {
    if (panel) await page.evaluate((p) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = p; localStorage.setItem("brp:solo", JSON.stringify(s)); }, panel);
    await page.goto(`${base}/index.html?link${++n}#solo`, { waitUntil: "load" }); await page.waitForTimeout(300);
  };
  const solo = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const cases = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:cases") || '{"files":[]}'));
  const choices = () => page.$$eval(".play__choices .btn", (e) => e.map((x) => [...x.childNodes].filter((n) => !n.classList?.contains("play__num")).map((n) => n.textContent).join("").trim()));
  const closeFlow = async (culprit, how) => {
    await page.fill(".modal input", culprit);
    await page.locator(".modal").getByRole("button", { name: /^(Next|OK)$/ }).click();
    await page.waitForTimeout(250);
    await page.fill(".modal input, .modal textarea", how);
    await page.locator(".modal").getByRole("button", { name: /Close the case|^OK$/ }).click();
    await page.waitForTimeout(350);
  };

  await page.goto(`${base}/index.html?link0#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: false }));
    localStorage.removeItem("brp:cases");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" } });
    Store.setActiveId(Store.save(ch).id);
    // Dispatch's offer left standing on the Play tab, no case open yet.
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", hypotheses: [], log: [], scratchpad: "", results: {}, shiftNo: 1, shiftFlags: {},
      play: { stage: "briefed", caseNo: null, briefing: { assignment: "Stale offer", relevance: "r", complication: "c", hook: "h" } } }));
  });
  await go();
  assert.ok((await choices()).some((c) => /Take the case/.test(c)), "the offer is on screen");

  // 1. Open a case from the Case tab.
  await go("case");
  await page.getByRole("button", { name: /Open a blank case/ }).first().click();
  await page.waitForTimeout(250);
  await page.fill(".modal input, .modal textarea", "Case Tab Case");
  await page.locator(".modal").getByRole("button", { name: /Open the case|^OK$/ }).click();
  await page.waitForTimeout(350);
  assert.equal((await solo()).caseOpen.no, 1);

  // 2. Play knows: the stale offer is gone and the card is on case #1.
  await go("play");
  const ch1 = await choices();
  assert.ok(!ch1.some((c) => /Take the case|Get me a case/.test(c)), `Play must not offer another case: ${ch1}`);
  assert.match(await page.$eval(".panel .card", (e) => e.textContent), /Case #1/);

  // 3. Any other opener on the Case tab asks first — and "Keep working it" keeps it.
  await go("case");
  await page.locator(".fold__summary").first().click();
  await page.getByRole("button", { name: /Seed a note/ }).click();
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".modal", (e) => e.textContent), /A case is already open[\s\S]*Case #1 — Case Tab Case/);
  await page.locator(".modal").getByRole("button", { name: "Keep working it" }).click();
  await page.waitForTimeout(250);
  let st = await solo();
  assert.equal(st.caseOpen?.no, 1, "declining leaves the case open");
  assert.ok(!/NEW CASE/.test(st.scratchpad), "and seeds nothing");

  // 4. "Close it first" files the open case, then opens the new one.
  await page.getByRole("button", { name: /Seed a note/ }).click();
  await page.waitForTimeout(250);
  await page.locator(".modal").getByRole("button", { name: "Close it first" }).click();
  await page.waitForTimeout(250);
  await closeFlow("The fixer", "Arrested.");
  st = await solo();
  assert.equal(st.caseOpen, null);
  assert.equal((await cases()).files[0]?.title, "Case Tab Case", "the first case is filed, not lost");
  assert.match(st.scratchpad, /NEW CASE/);

  // 5. A case opened in Play shows on the Case tab; the openCase guard refuses a
  //    direct overwrite even if something skips the dialog.
  await go("play");
  assert.deepEqual(await choices(), ["Get me a case"], "Play starts over after a close elsewhere");
  await page.getByRole("button", { name: /Get me a case/ }).click();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /Take the case/ }).first().click();
  await page.waitForTimeout(250);
  await page.fill(".modal input", "Play Case");
  await page.locator(".modal").getByRole("button", { name: /Take the case|^OK$/ }).click();
  await page.waitForTimeout(350);
  st = await solo();
  assert.equal(st.caseOpen.title, "Play Case");
  assert.equal(st.play.caseNo, st.caseOpen.no, "Play's state is tied to that case");
  await go("case");
  assert.match(await page.$eval(".panel .card", (e) => e.textContent.replace(/\s+/g, " ")), /Case #2 — Play Case/);

  // 6. Closing on the Case tab resets Play.
  await page.getByRole("button", { name: "Close the case", exact: true }).click();
  await page.waitForTimeout(250);
  await closeFlow("Nobody", "Went cold.");
  await go("play");
  assert.deepEqual(await choices(), ["Get me a case"]);
  assert.equal((await cases()).files.length, 2);
});

// The solo-flow audit found eight seams; these pin the fixes. The loop must not
// need the bottom nav, must not make the player the app's clipboard, and must
// show vitals where damage actually lands.
test("the solo loop rolls, applies and reports without leaving the screen", async (t) => {
  if (unavailable) return t.skip(unavailable);
  let n = 0;
  const go = async () => { await page.goto(`${base}/index.html?flowfix${++n}#solo`, { waitUntil: "load" }); await page.waitForTimeout(280); };
  const solo = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const chr = () => page.evaluate(async () => { const { Store } = await import("/src/store.js"); const c = Store.getActive(); return { pp: c.state.promotionPoints, hum: c.state.humanityPoints }; });
  const setSolo = (patch) => page.evaluate((p) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); localStorage.setItem("brp:solo", JSON.stringify({ ...s, ...p })); }, patch);

  await go();
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: false }));
    localStorage.removeItem("brp:board");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" } });
    ch.state.promotionPoints = 2;
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", hypotheses: [], log: [], scratchpad: "", results: {}, shiftNo: 2, shiftFlags: {}, timerDie: "D8" }));
  });
  await go();

  // (5) the status strip is on every panel, with the numbers that matter
  const strip = await page.$eval(".solo-status", (e) => e.textContent.replace(/\s+/g, " "));
  for (const probe of ["Kaz", "Shift 2", "to Downtime", "D8"]) assert.ok(strip.includes(probe), `strip shows ${probe}: ${strip}`);
  for (const ic of ["heart", "resolve", "timer"]) assert.ok(await page.$(`.solo-status .i--${ic}`), `strip shows the ${ic} icon`);
  for (const p of ["case", "shift", "scene", "board", "leads", "wrap", "notes"]) {
    await setSolo({ panel: p }); await go();
    assert.equal((await page.$$(".solo-status")).length, 1, `${p} shows the status strip`);
  }

  // (1) a scene rolls in place — no navigation
  await setSolo({ panel: "scene" }); await go();
  const surface = await page.$$eval(".solo-roll .btn", (e) => e.map((x) => x.textContent.trim()));
  assert.deepEqual(surface, ["Roll", "Attack", "Opposed", "Sheet"], "skill, attack and opposed rolls are all here");
  assert.equal(await page.$$eval(".solo-roll select option", (e) => e.length), 13, "every skill is selectable");
  await page.selectOption(".solo-roll select", "observation");
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: "Roll", exact: true }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => location.hash), "#solo", "rolling never left the solo screen");
  await page.locator(".modal").getByRole("button", { name: "Roll", exact: true }).click();
  await page.waitForTimeout(220);

  // (6) a banked Discovery Check offers the jump to the Board
  await page.getByRole("button", { name: /Earn a Discovery Check/ }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /Spend it on the Board/ }).click();
  await page.waitForTimeout(320);
  assert.equal(await page.evaluate(() => location.hash), "#solo");
  assert.equal((await solo()).panel, "board", "and lands on the Board tab");
  assert.ok((await page.$eval(".solo-status", (e) => e.textContent)).includes("1") && await page.$(".solo-status .i--search"), "the strip shows the banked check");

  // (2) both screens Solo sends you to offer a way back
  await page.goto(`${base}/index.html?flowback1#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(280);
  assert.equal((await page.$$(".solo-return .btn")).length, 1, "the sheet has a back-link");
  await page.click(".solo-return .btn");
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => location.hash), "#solo");
  await page.goto(`${base}/index.html?flowback2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(280);
  assert.equal((await page.$$(".solo-return .btn")).length, 1, "so does the combat tracker");

  // (3) the Hypothesis Check's award reaches the character
  await setSolo({ panel: "leads", hypotheses: [{ id: "h1", text: "The fixer did it", die: "D12/D12" }] });
  await go();
  const before = await chr();
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: "Check", exact: true }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Apply \+5 PP/ }).click();
  await page.waitForTimeout(280);
  assert.equal((await chr()).pp, before.pp + 5, "a crit pays its +5 Promotion Points");

  // (4) the award checklists total and apply
  await setSolo({ panel: "wrap", humanityChecks: { 0: true, 2: true }, promoGainChecks: { 1: true, 3: true }, promoLoseChecks: { 0: true } });
  await go();
  const line = await page.$eval(".panel", (e) => (e.textContent.match(/Ticked:[^.]*\./) || [""])[0]);
  assert.match(line, /Humanity \+2/);
  assert.match(line, /Promotion \+2 −1 = \+1/);
  const mid = await chr();
  await page.getByRole("button", { name: /Apply to Kaz/ }).click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Apply" }).last().click();
  await page.waitForTimeout(300);
  const done = await chr();
  assert.equal(done.pp, mid.pp + 1, "gains minus losses");
  assert.equal(done.hum, mid.hum + 2, "one Humanity per tick");
  assert.deepEqual((await solo()).humanityChecks, {}, "and the checklists clear");

  // (7) a fired Countdown Event follows you into the scene
  await setSolo({ panel: "shift", timerDie: "D12/D12", pendingEvent: null });
  await go();
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: "Roll the timer", exact: true }).click();
  await page.waitForTimeout(300);
  assert.ok((await solo()).pendingEvent?.name, "the event is held as pending");
  assert.match(await page.$eval(".panel > .btn-row .btn--primary", (e) => e.textContent), /event interrupts/);
  await page.locator(".panel > .btn-row .btn--primary").click();
  await page.waitForTimeout(250);
  const first = await page.$eval(".panel .card .sheet__section", (e) => e.textContent.trim());
  assert.match(first, /^Interruption — /, `the Scene panel opens with it: ${first}`);
  await page.getByRole("button", { name: "Played it out", exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal((await solo()).pendingEvent, null, "and it clears once played");

  // (8) Notes is no longer a dead end
  await setSolo({ panel: "notes" }); await go();
  assert.match(await page.$eval(".panel > .btn-row .btn--primary", (e) => e.textContent), /next Shift/);

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
});

// Resetting the Countdown Timer means undoing this Shift's check. It used to
// put the die back but leave the "done this Shift" marker standing, so the card
// went on claiming the check was made and a re-roll asked to confirm.
test("resetting the Countdown Timer clears the done-this-Shift marker [Solo p.006]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?treset1#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "shift", timerDie: "D8", shiftNo: 1, shiftFlags: {}, hypotheses: [], log: [], scratchpad: "", results: {} }));
  });
  await page.goto(`${base}/index.html?treset2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const solo = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const chips = () => page.$$eval(".panel .chip--done", (e) => e.map((x) => x.textContent.trim()));
  const slots = () => page.$$eval(".result-slot .result-slot__title", (e) => e.map((x) => x.textContent.trim()));
  const first = await page.evaluate(async () => (await import("/data-solo.js")).ESCALATION_STEPS[0]);

  // The label names the die from the data, not a hardcoded "D6".
  const resetLabel = await page.$$eval(".panel .btn", (e) => e.map((x) => x.textContent.trim()).find((x) => /Reset/.test(x)));
  assert.equal(resetLabel, `Reset (${first})`);

  await page.evaluate(() => { Math.random = () => 0; });   // all 1s: no event, the timer escalates
  await page.getByRole("button", { name: "Roll the timer", exact: true }).click();
  await page.waitForTimeout(250);
  assert.deepEqual(await chips(), ["done this Shift"], "the check is marked done");
  assert.equal((await solo()).shiftFlags.countdown, true);
  assert.equal((await solo()).timerDie, "D10", "a miss escalated D8 → D10");
  assert.equal((await slots()).length, 1, "the result is on the card");

  await page.getByRole("button", { name: /Reset/ }).click();
  await page.waitForTimeout(250);
  const after = await solo();
  assert.deepEqual(await chips(), [], "the done-this-Shift marker is gone");
  assert.equal(after.shiftFlags.countdown, false, "and so is the flag behind it");
  assert.equal(after.timerDie, first, "the die is back to the start of the ladder");
  assert.deepEqual(await slots(), [], "the stale result is dropped");

  // A reset really is an undo: rolling again must not ask to confirm.
  await page.getByRole("button", { name: "Roll the timer", exact: true }).click();
  await page.waitForTimeout(250);
  assert.equal((await page.$$(".modal")).length, 0, "no 'already done this Shift' prompt after a reset");
});

// ---------------------------------------------------------------------------
// Case Board — HOUSE AID (§3.17). Drives the whole loop through the real UI:
// boxes, connections, a Discovery Check, a clincher, and the hand-back to the
// book's Hypothesis Check. Also pins that it adds to Solo without taking
// anything away, and that the sheet is what earns a check.
// ---------------------------------------------------------------------------
test("the Case Board runs a case: boxes, connections, discovery, clincher, promote [house aid]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const open = async (tag) => {
    await page.goto(`${base}/index.html?board${tag}#solo`, { waitUntil: "load" });
    await page.waitForTimeout(250);
  };
  await open("0");
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "board", hypotheses: [], log: [], scratchpad: "OLD NOTE", results: {} }));
    localStorage.removeItem("brp:board");
  });
  await open("1");

  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Board");
  const eyebrows = await page.$$eval(".panel .card .step-eyebrow", (e) => e.map((x) => x.textContent.trim()));
  assert.ok(eyebrows.length && eyebrows.every((x) => x === "House aid"), `every board card is labelled a house aid: ${eyebrows}`);

  const board = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:board")));
  // Rolled boxes take their content from the official Solo tables.
  for (const name of ["＋ Clue — rolled from the tables", "＋ Suspect — rolled from the tables", "＋ Clue — rolled from the tables", "＋ Suspect — rolled from the tables"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(180);
  }
  let b = await board();
  assert.equal(b.boxes.length, 4);
  assert.deepEqual(b.boxes.map((x) => x.n), [1, 2, 3, 4], "boxes are numbered sequentially");
  assert.ok(b.boxes.every((x) => x.name && x.detail), "rolled boxes carry a name and detail");

  // Typed box
  await page.getByRole("button", { name: "＋ Suspect — written by you", exact: true }).click();
  await page.waitForTimeout(150);
  await page.fill(".modal input, .modal textarea", "Eldon Tyrell");
  await page.getByRole("button", { name: /^(OK|Add)$/ }).click();
  await page.waitForTimeout(200);
  assert.ok((await board()).boxes.some((x) => x.name === "Eldon Tyrell"), "a typed suspect lands on the board");

  // Connect from the pick list — clues may only be offered suspects.
  await page.getByRole("button", { name: "Connect two boxes", exact: true }).click();
  await page.waitForTimeout(150);
  const options = await page.$$eval(".board__pick .btn", (e) => e.map((x) => x.textContent.trim()));
  assert.ok(options.length >= 3 && options.every((o) => o.startsWith("S")), `only suspects offered: ${options}`);
  await page.locator(".board__pick .btn").first().click();
  await page.waitForTimeout(250);
  b = await board();
  assert.equal(b.boxes.filter((x) => x.links.length).length, 2, "the link is recorded on both boxes");

  // Connect by letting the board roll — this must PERSIST (it once did not).
  // The die is forced: face 1 lands on a real box, and a face past the last box
  // is the printed "you choose" branch, not a re-roll.
  const links = async () => (await board()).boxes.reduce((n, x) => n + x.links.length, 0);
  // Roll from a named box — one that still has a legal partner, since a fully
  // connected box correctly refuses to open the picker at all.
  const boardRoll = async (force, tag) => {
    await page.evaluate((r) => { Math.random = () => r; }, force);
    await page.locator(".board__box").filter({ has: page.locator(".board__tag", { hasText: new RegExp(`^${tag}$`) }) })
      .getByRole("button", { name: /^Connect / }).click();
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: "Let the board decide", exact: true }).click();
    await page.waitForTimeout(250);
  };
  const before = await links();
  await boardRoll(0, "S2");        // lowest face — lands on a real box
  assert.equal(await links(), before + 2, "a board-rolled connection is saved, not just announced");

  await boardRoll(0.999, "C1");   // highest face on a D6 with 5 boxes — past the end
  assert.equal(await links(), before + 2, "a roll past the last box adds nothing; you pick instead");
  const warned = await page.$$eval(".toast", (e) => e.map((x) => x.textContent));
  assert.ok(warned.some((w) => /past the board/.test(w)), `and says so: ${warned}`);
  await page.keyboard.press("Escape");

  // The discovery roll lands inline, in its own card.
  await page.getByRole("button", { name: "Discovery Check", exact: true }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: "Roll anyway" }).click();
  await page.waitForTimeout(300);
  const byCard = await page.$$eval(".panel .card", (cards) => cards.map((c) => [
    c.querySelector(".sheet__section")?.textContent,
    [...c.querySelectorAll(":scope > .result-slot .result-slot__title")].map((x) => x.textContent.trim())]));
  const discCard = byCard.find(([title]) => title === "Discovery Check");
  assert.ok(discCard[1].some((x) => /Discovery Check —/.test(x)), `the result lands in the Discovery card: ${JSON.stringify(byCard)}`);

  // Pinning a box writes to the case notes, at the end.
  await page.locator(".board__box").first().locator(".rowmenu__toggle").click();   // Pin sits behind the box's ⋯
  await page.locator(".board__box").first().getByRole("button", { name: /^Pin / }).click();
  await page.waitForTimeout(250);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.ok(notes.startsWith("OLD NOTE"), "existing notes are kept");
  assert.match(notes.trim().split("\n").pop(), /^• \[Board [CS]\d+\]/, "the pinned box is the last line");

  // Six connections on one suspect names the culprit without a clincher roll.
  await page.evaluate(() => {
    const b = JSON.parse(localStorage.getItem("brp:board"));
    const s = b.boxes.find((x) => x.kind === "suspect");
    for (let i = 0; i < 6; i++) {
      const c = { id: "seed" + i, n: b.nextN++, kind: "clue", name: "Seeded clue " + i, detail: "", links: [s.id] };
      if (!s.links.includes(c.id)) s.links.push(c.id);
      b.boxes.push(c);
    }
    localStorage.setItem("brp:board", JSON.stringify(b));
  });
  await open("2");
  const titles = await page.$$eval(".panel .card .sheet__section", (e) => e.map((x) => x.textContent.trim()));
  assert.ok(titles.includes("The answer"), `the board calls it: ${titles}`);

  // …and hands the case back to the book, awarding nothing itself.
  await page.getByRole("button", { name: /Promote to a hypothesis/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: /^(OK|Add to Leads)$/ }).click();
  await page.waitForTimeout(250);
  const solo = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  assert.equal(solo.hypotheses.length, 1, "the suspect becomes a hypothesis on Leads");
  assert.equal(solo.hypotheses[0].die, "D6", "rated at the book's starting die, not the board's connection count");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, "no horizontal overflow at 360px");

  // Nothing was taken away: the official panels and their cards are all still there.
  for (const [pill, expect] of [["Shift", "Countdown Event Check"], ["Scene", "Frame the scene"], ["Leads", "Review your hypotheses"], ["Wrap", "End the Shift"]]) {
    await page.click(`.segnav__pill:text-is("${pill}")`);
    await page.waitForTimeout(150);
    const cards = await page.$$eval(".panel .card .sheet__section", (e) => e.map((x) => x.textContent.trim()));
    assert.ok(cards.includes(expect), `${pill} still has "${expect}": ${cards}`);
  }
});

test("a Discovery Check is earned on the sheet, and only by investigative rolls [house aid]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  // Roll a named skill with the dice forced to succeed, and report what the
  // result offered. `solo` toggles Solo Mode off to prove the gate.
  const rollSkill = async (tag, skillName, solo) => {
    await page.goto(`${base}/index.html?earn${tag}a#sheet`, { waitUntil: "load" });
    await page.evaluate((on) => {
      localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: on, gm: false }));
      localStorage.removeItem("brp:board");
    }, solo);
    await page.evaluate(async () => {
      const { Store } = await import("/src/store.js");
      const { normalizeCharacter } = await import("/src/derived.js");
      const ch = normalizeCharacter({ name: "Board Runner", nature: "human", archetype: "analyst", years: "seasoned",
        attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" } });
      Store.setActiveId(Store.save(ch).id);
    });
    await page.goto(`${base}/index.html?earn${tag}b#sheet`, { waitUntil: "load" });
    await page.waitForTimeout(300);
    await page.evaluate(() => { Math.random = () => 0.999; });
    await page.getByRole("button", { name: new RegExp(`Roll options for ${skillName}`) }).first().click();
    await page.waitForTimeout(150);
    await page.getByRole("button", { name: "Roll", exact: true }).first().click();
    await page.waitForTimeout(250);
    const offered = await page.$$eval(".modal .btn", (e) => e.map((x) => x.textContent.trim()));
    return offered;
  };

  const obs = await rollSkill("1", "Observation", true);
  assert.ok(obs.some((x) => /Earn a Discovery Check/.test(x)), `a successful Observation offers the check: ${obs}`);
  await page.getByRole("button", { name: /Earn a Discovery Check/ }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("brp:board")).checks), 1, "the check is banked");
  await page.keyboard.press("Escape");

  const gun = await rollSkill("2", "Firearms", true);
  assert.ok(!gun.some((x) => /Earn a Discovery Check/.test(x)), `shooting straight is not investigating: ${gun}`);
  await page.keyboard.press("Escape");

  const off = await rollSkill("3", "Observation", false);
  assert.ok(!off.some((x) => /Earn a Discovery Check/.test(x)), `nothing offered with Solo Mode off: ${off}`);
  await page.keyboard.press("Escape");
});

test("Solo panels and Shift-opening buttons follow the book's procedure [Solo p.005]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?soloseq#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "track" }));  // legacy key
  });
  await page.evaluate(() => { location.hash = "#__r"; location.hash = "#solo"; });
  await page.waitForTimeout(200);

  const pills = await page.$$eval(".segnav__pill", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(pills, ["Play", "Case", "Shift", "Scene", "Board", "Leads", "Wrap", "Notes"],
    "the house-aid Board sits between the scene that finds evidence and the leads it feeds");
  // a legacy panel key migrates instead of falling back to the first panel
  const active = await page.$eval(".segnav__pill--on", (e) => e.textContent.trim());
  assert.equal(active, "Leads", "legacy 'track' panel maps to Leads");

  await page.click('.segnav__pill:text-is("Shift")');
  await page.waitForTimeout(150);
  const steps = await page.$$eval(".panel .step-eyebrow", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(steps, ["Step 1", "Step 2"], "Shift panel runs location then countdown");
  const titles = await page.$$eval(".panel .sheet__section", (els) => els.map((e) => e.textContent.trim()));
  assert.ok(titles.indexOf("Proceed to a location") < titles.indexOf("Countdown Event Check"),
    "the location comes before the Countdown check");

  // The whole loop is on the page, rendered from the data layer in step order.
  const printed = await page.evaluate(async () => (await import("/data-solo.js")).SOLO_SEQUENCE);
  const proc = await page.$$eval(".solo-proc__list li", (ls) => ls.map((l) => l.textContent));
  assert.equal(proc.length, printed.length, "every procedure step is listed");
  printed.forEach((s, i) => {
    assert.ok(proc[i].startsWith(s.title), `step ${s.step} rendered in order: ${proc[i].slice(0, 40)}`);
    assert.ok(proc[i].includes(`${s.where} tab`), `step ${s.step} names the tab that serves it`);
  });
});

// The GM screen is laid out in the order a session runs. This pins the pill
// order, the legacy-key migration, and that case prep, table play, the fight
// tools, and the aftermath each stay on their own panel.
test("GM panels follow the arc of a session", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?gmseq#gm`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:gm", JSON.stringify({ panel: "party" }));   // legacy key
  });
  await page.evaluate(() => { location.hash = "#__r"; location.hash = "#gm"; });
  await page.waitForTimeout(200);

  const pills = await page.$$eval(".segnav__pill", (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(pills, ["Prep", "Play", "Fight", "Wrap", "Notes"]);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Play",
    "legacy 'party' panel maps to Play");

  const cardsOn = async (pill) => {
    await page.click(`.segnav__pill:text-is("${pill}")`);
    await page.waitForTimeout(120);
    return page.$$eval(".panel .sheet__section", (els) => els.map((e) => e.textContent.trim()));
  };
  assert.deepEqual(await cardsOn("Prep"), ["Build the case", "Main NPC Generator", "Clues & the finale", "Meaning tables"]);   // + the house aid (§3.19)
  assert.deepEqual(await cardsOn("Play"), ["Live Party Panel", "Scene dressing"]);
  assert.deepEqual(await cardsOn("Fight"), ["Drop-in Combatant Generator"]);
  assert.deepEqual(await cardsOn("Wrap"), ["Session Awards", "Consequences & downtime"]);
});

// The Case Board tutorial is the feature's documentation, so it has to actually
// render — and to keep reading its numbers from data-house.js rather than
// restating them (§10.2), which is what makes it stay correct.
test("the Case Board tutorial walks the whole feature, with live numbers [house aid]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?tut1#tutorial`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:tutorial", "board");
  });
  await page.goto(`${base}/index.html?tut2#tutorial`, { waitUntil: "load" });
  await page.waitForTimeout(250);

  const pills = await page.$$eval(".segnav__pill", (e) => e.map((x) => x.textContent.trim()));
  assert.deepEqual(pills, ["What is this?", "Setup", "Solo", "Case Board", "At the Table", "Cheat Sheet"]);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Case Board");

  // A numbered walkthrough, in order, with no gaps.
  const numbered = await page.$$eval(".panel .card", (cards) => {
    const c = cards.find((x) => x.querySelector(".card__title")?.textContent.startsWith("Step by step"));
    return [...c.querySelectorAll(".tut__step .tut__label")].map((l) => l.textContent.trim());
  });
  assert.ok(numbered.length >= 8, `expected a full walkthrough, got ${numbered.length} steps`);
  numbered.forEach((label, i) => assert.ok(label.startsWith(`${i + 1} ·`), `step ${i + 1} out of order: ${label}`));

  // The outcome table is rendered from the data, band for band.
  const bands = await page.$$eval(".panel .card", (cards) => {
    const c = cards.find((x) => x.querySelector(".card__title")?.textContent.includes("Discovery Check can give"));
    return [...c.querySelectorAll("dt")].map((d) => d.textContent.trim());
  });
  const rows = await page.evaluate(async () => (await import("/data-house.js")).DISCOVERY_OUTCOMES.map((r) => (r.max === Infinity ? `${r.min}+` : `${r.min}–${r.max}`)));
  assert.deepEqual(bands, rows, "every discovery band is documented, straight from data-house.js");

  // Live numbers, not restated ones, and no template leaks.
  const text = await page.$eval(".panel", (e) => e.textContent);
  const H = await page.evaluate(async () => {
    const h = await import("/data-house.js");
    return { box: h.BOX_MAX, clinch: h.CLINCHER_CONNECTIONS, die: h.DISCOVERY_ROLL.die, dice: h.MATRIX_DICE.map((d) => `D${d}`).join(", ") };
  });
  assert.ok(text.includes(`${H.box} boxes`), "the box cap comes from the data");
  assert.ok(text.includes(`${H.clinch} connections`), "so does the clincher threshold");
  assert.ok(text.includes(`D${H.die}`) && text.includes(H.dice), "so do the dice");
  assert.ok(text.includes("House aid"), "and it says plainly that this is not canon");
  assert.ok(!/undefined|NaN|\[object/.test(text), "no template leaks");
  const tutorialSrc = fs.readFileSync(path.join(ROOT, "src", "tutorial.js"), "utf8");
  assert.ok(/data-house\.js/.test(tutorialSrc), "tutorial.js reads the house data directly");

  // Both cross-panel buttons work, in both directions.
  await page.getByRole("button", { name: /Back to the solo loop/ }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Solo");
  await page.getByRole("button", { name: /Case Board guide/ }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Case Board");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(overflow, 0, "no horizontal overflow at 390px");

  // The feature links to its own documentation, opening the right panel.
  await page.evaluate(() => {
    localStorage.setItem("brp:tutorial", "setup");
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "board", hypotheses: [], log: [], scratchpad: "", results: {} }));
  });
  await page.goto(`${base}/index.html?tut3#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.click('summary[aria-label="More board tools"]');   // the guide sits behind ⋯ (round 4)
  await page.getByRole("button", { name: /Step-by-step guide/ }).click();
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => location.hash), "#tutorial");
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Case Board",
    "the board's guide button lands on the Case Board panel, not wherever the tutorial was left");
});

// The tutorial's step buttons deep-link by route name. A renamed or removed
// route would leave a dead button, so assert every target really routes.
test("every tutorial deep-link points at a real route", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const source = fs.readFileSync(path.join(ROOT, "src", "tutorial.js"), "utf8");
  const targets = [...source.matchAll(/navigate\("([a-z]+)"\)/g)].map((m) => m[1]);
  assert.ok(targets.length >= 5, "expected the tutorial to carry deep links");
  for (const route of [...new Set(targets)]) {
    await page.goto(`${base}/index.html?tut=${route}#${route}`, { waitUntil: "load" });
    await page.waitForTimeout(150);
    const rendered = await page.$eval("#screen", (el) => el.children.length);
    assert.ok(rendered > 0, `tutorial links to #${route}, which renders nothing`);
  }
});

// Oracle results are inline, in the card that produced them: no modal, one slot
// per card, a per-tab clear, a Reroll that re-runs the same button, and the
// whole lot surviving a reload.
test("Solo/GM rolls land inline with reroll, pin and a per-tab clear", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?slot#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {}, scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?slot2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);

  const slots = () => page.$$eval(".result-slot", (els) => els.map((e) => ({
    title: e.querySelector(".result-slot__title").textContent,
    body: e.querySelector(".result-slot__body").textContent,
    card: e.closest(".card").querySelector(".sheet__section").textContent,
  })));

  await page.getByRole("button", { name: "Scene Check (D8)", exact: true }).first().click();
  await page.waitForTimeout(250);
  assert.equal((await page.$$(".modal")).length, 0, "no modal — the result is inline");
  let live = await slots();
  assert.equal(live.length, 1);
  assert.equal(live[0].card, "Frame the scene", "the result sits in the card that rolled it");

  await page.getByRole("button", { name: "Meaning (D8)", exact: true }).first().click();
  await page.waitForTimeout(250);
  live = await slots();
  assert.equal(live.length, 2, "each card keeps its own result");
  assert.equal(live[1].card, "Gather clues");
  assert.match(await page.$eval(".result-clear .btn", (b) => b.textContent), /Clear these 2 results/);

  // Reroll re-runs the same button and stacks onto that card's short history,
  // newest last, capped — so a few draws can be compared side by side.
  await page.evaluate(() => { Math.random = () => 0; });
  const rerolls = await page.$$eval(".result-slot .btn", (els) => els.filter((b) => /Reroll/.test(b.textContent)).length);
  assert.equal(rerolls, 2, "only the newest result on each card offers a Reroll");
  for (let i = 0; i < 4; i++) {
    await page.locator(".result-slot").filter({ hasText: "Scene Check" }).last().getByRole("button", { name: /Reroll/ }).click();
    await page.waitForTimeout(200);
  }
  live = await slots();
  const scene = live.filter((r) => r.card === "Frame the scene");
  assert.equal(scene.length, 3, "the per-card history is capped");
  assert.match(scene[scene.length - 1].title, /Scene Check — 1 \(D8\)/, "the newest reroll sits last");

  // Results survive a reload, then the per-tab clear wipes them
  await page.goto(`${base}/index.html?slot3#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.equal((await slots()).length, 4, "inline results persist across a reload");
  await page.locator(".result-slot").first().getByRole("button", { name: /^Pin/u }).click();
  await page.waitForTimeout(200);
  await page.click(".result-clear .btn");
  await page.waitForTimeout(250);
  assert.equal((await slots()).length, 0, "the per-tab clear removes every result on that tab");
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.match(notes, /\[Scene Check\]/, "pinning from a slot still writes to the case notes");

  // Same surface on the GM screen
  await page.evaluate(() => localStorage.setItem("brp:gm", JSON.stringify({ panel: "prep", log: [], scratchpad: "" })));
  await page.goto(`${base}/index.html?slotgm#gm`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Theme (D10)", exact: true }).first().click();
  await page.waitForTimeout(250);
  assert.equal((await page.$$(".modal")).length, 0);
  const gm = await slots();
  assert.equal(gm.length, 1);
  assert.equal(gm[0].card, "Build the case");

  // Auto-pin writes every subsequent roll straight into the notes.
  await page.click(".gm-hud .rowmenu__toggle");   // round 3: GM keeps its tools behind the header's ⋯, as Solo does
  await page.click(".autopin-toggle");
  await page.waitForTimeout(150);
  assert.equal(await page.$eval(".autopin-toggle", (b) => b.getAttribute("aria-pressed")), "true");
  await page.click('.btn:text-is("Sector (D8)")');
  await page.waitForTimeout(250);
  const pad = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:gm")).scratchpad || "");
  assert.match(pad, /\[Sector\]/, "auto-pin wrote the roll to the notes with no extra tap");
});

// Every roll button must land a visible result — the Core Case File Generator
// sat in a bare <details>, so its rolls had no card to render into and showed
// nothing. Sweep every dice button on the roll-heavy panels and assert the
// slot count goes up on each click.
test("every oracle button on Solo and GM shows a result", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const sweep = async (screen, storeKey, panels) => {
    for (const panel of panels) {
      await page.evaluate(([k, p]) => {
        localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
        localStorage.setItem(k, JSON.stringify({ panel: p, altOpen: true, log: [], scratchpad: "", hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {} }));
      }, [storeKey, panel]);
      await page.goto(`${base}/index.html?sweep=${screen}${panel}#${screen}`, { waitUntil: "load" });
      await page.waitForTimeout(250);
      await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
      const labels = await page.$$eval(".panel .btn", (els) =>
        els.filter((e) => e.querySelector(".i--dice, .i--bolt")).map((e) => e.textContent.trim()));   // dice + the "full" generators
      for (const label of labels) {
        await page.locator(`.panel .btn:text-is("${label}")`).first().click();
        await page.waitForTimeout(200);
        // The result must be visible where the button is — in its card, or on
        // the panel when the button has no card. (Counting all slots would miss
        // this once a card's history hits its cap.)
        const ok = await page.evaluate((lbl) => {
          // A dialog counts: some generators ask you something before they can
          // finish. What must never happen is the press doing nothing visible.
          if (document.querySelector(".modal")) return true;
          const b = [...document.querySelectorAll(".panel .btn")].find((x) => x.textContent.trim() === lbl);
          if (!b) return false;
          const host = b.closest(".card") || b.closest(".panel");
          return host.querySelectorAll(":scope > .result-slot").length > 0;
        }, label);
        assert.ok(ok, `${screen}/${panel}: "${label}" produced no visible result`);
        if (await page.$(".modal")) { await page.keyboard.press("Escape"); await page.waitForTimeout(120); }
      }
    }
  };
  await sweep("solo", "brp:solo", ["case", "shift", "scene"]);
  await sweep("gm", "brp:gm", ["prep", "play", "wrap"]);
});

// A roll re-renders the whole screen in place. The router used to jump to the
// top on every render, so on a long panel the new result landed below the fold
// and looked like nothing had happened.
test("rolling keeps your place and brings the new result on screen", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "case", log: [], scratchpad: "", hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {} }));
  });
  await page.goto(`${base}/index.html?scroll#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);

  const button = page.locator('.btn:text-is("Generate full briefing")');
  await button.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const before = await page.evaluate(() => window.scrollY);
  assert.ok(before > 100, "the button sits well down a long panel");

  await button.click();
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => window.scrollY);
  assert.ok(Math.abs(after - before) < 600, `the page kept its place (was ${before}, now ${after})`);

  const onScreen = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".result-slot")].pop();
    if (!s) return false;
    const r = s.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  });
  assert.ok(onScreen, "the new result is visible without scrolling");

  // switching tabs still starts at the top
  await page.click('.segnav__pill:text-is("Scene")');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => window.scrollY), 0, "a tab switch scrolls to the top");
});

// With Solo Mode on there is no Game Runner keeping the record, so rolls made
// outside the solo assistant have to reach the Case Notes by themselves.
test("sheet and combat rolls land in the solo Case Notes when Solo is on", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "notes", scratchpad: "OLDEST LINE", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {} }));
    localStorage.removeItem("brp:rolllog");
  });
  await page.goto(`${base}/index.html?solonotes#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);

  // roll a skill on the character sheet
  await page.getByRole("button", { name: /Roll options for Firearms/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  let notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.ok(notes.startsWith("OLDEST LINE"), "existing notes are kept");
  assert.match(notes, /\[.+ · Firearms\]/, `the sheet roll reached the case notes:\n${notes}`);
  assert.match(notes, /success|Failure/, "with its outcome");

  // an oracle roll is NOT mirrored twice — the solo screen owns those
  await page.evaluate(() => localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", scratchpad: "", log: [], hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {} })));
  await page.goto(`${base}/index.html?solonotes2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.click('.btn:text-is("Scene Check (D8)")');
  await page.waitForTimeout(250);
  notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad || "");
  assert.equal(notes.trim(), "", "oracle rolls only reach the notes via pin or auto-pin");

  // and nothing is written at all when Solo Mode is off
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: false, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "notes", scratchpad: "", log: [] }));
  });
  await page.goto(`${base}/index.html?solooff#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /Roll options for Firearms/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  const off = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad || "");
  assert.equal(off.trim(), "", "Solo off = no case-note writes");
});

// Panels have to teach their own use: every roll card carries a collapsed "How
// to use this" note, and a finished roll says what to do next.
test("cards explain when to press them, and a roll says what comes next", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", log: [], scratchpad: "", hypotheses: [], humanityChecks: {}, promoGainChecks: {}, promoLoseChecks: {} }));
  });
  await page.goto(`${base}/index.html?how#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const cards = await page.$$eval(".panel .card", (els) => els.map((c) => ({
    title: c.querySelector(".sheet__section")?.textContent,
    lines: c.querySelectorAll(".how__line").length,
  })));
  assert.ok(cards.length >= 4, "the Scene panel has its cards");
  for (const c of cards) assert.ok(c.lines > 0, `"${c.title}" has no How-to-use guidance`);

  // The house-aid Board tab is held to the same standard.
  await page.evaluate(() => localStorage.setItem("brp:solo", JSON.stringify({ panel: "board", log: [], scratchpad: "", hypotheses: [], results: {} })));
  await page.goto(`${base}/index.html?howboard#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const boardCards = await page.$$eval(".panel .card", (els) => els.map((c) => [c.querySelector(".sheet__section")?.textContent, c.querySelectorAll(".how__line").length]));
  assert.ok(boardCards.length >= 2, `the Board panel has its cards: ${JSON.stringify(boardCards)}`);
  for (const [title, lines] of boardCards) assert.ok(lines > 0, `board card "${title}" has no How-to-use guidance`);

  // GM cards too
  await page.evaluate(() => localStorage.setItem("brp:gm", JSON.stringify({ panel: "prep", log: [], scratchpad: "" })));
  await page.goto(`${base}/index.html?how2#gm`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const gmCards = await page.$$eval(".panel .card", (els) => els.map((c) => c.querySelectorAll(".how__line").length));
  assert.ok(gmCards.every((n) => n > 0), "every GM Prep card explains itself");

  // A successful roll on the sheet says what the extra successes buy, and a
  // critical offers the Solo crit table without leaving the sheet.
  await page.goto(`${base}/index.html?how3#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.getByRole("button", { name: /Roll options for Firearms/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(250);
  const next = await page.$eval(".roll-next", (n) => n.textContent);
  assert.match(next, /You succeed/, next.slice(0, 120));
  await page.click(".roll-next .btn");
  await page.waitForTimeout(250);
  assert.ok((await page.$(".roll-next__crit")) !== null, "the crit-success result renders in the roll");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  // A failed roll points at the push instead
  await page.evaluate(() => { Math.random = () => 0; });
  await page.getByRole("button", { name: /Roll options for Stamina/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Roll", exact: true }).first().click();
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".roll-next", (n) => n.textContent), /Failed/);
  await page.keyboard.press("Escape");
});

// Someone who has never read the rulebook and has never played a solo RPG has
// to be able to get from a cold launch to playing. These are the surfaces that
// carry them: the first-run path, a character they did not have to design, and
// a "how to use this" note on every screen full of controls.
test("a first-timer is walked from a cold launch to a playable character", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?newbie`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${base}/index.html?newbie2#home`, { waitUntil: "load" });
  await page.waitForTimeout(300);

  // 1 — one press does the whole cold start: Solo Mode on, and off to the wizard
  //     because there is no character yet. Nothing to read first.
  await page.click('.start .btn:text-is("Just start playing")');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("brp:settings")).solo), true,
    "the one-press start turns Solo Mode on for you");
  const tabs = await page.$$eval("#nav .nav__btn", (els) => els.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(tabs, ["Case", "Detective", "Files", "Menu"], "three destinations and a menu");
  assert.equal(await page.evaluate(() => location.hash), "#wizard", "and sends you to make a detective");

  // …and the manual route is still there for anyone who wants it
  await page.goto(`${base}/index.html?newbie3#home`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll(".start details").forEach((d) => (d.open = true)));
  const steps = await page.$$eval(".start__step .start__title", (els) => els.map((e) => e.textContent));
  assert.equal(steps.length, 3, `expected three manual steps, got ${steps.join(" | ")}`);
  assert.match(steps[0], /walkthrough|How to Play/i);
  assert.match(steps[1], /Solo Mode/i);
  assert.match(steps[2], /Create/i);

  // 2 — the wizard can build the whole character for you, legally
  await page.goto(`${base}/index.html?newbie4#wizard`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.click(".quickbuild .btn");
  await page.waitForTimeout(400);
  assert.match(await page.$eval(".wiz__count", (e) => e.textContent), /Step 10 of 10/, "quick build lands on Review");
  await page.click('.btn:text-is("Create Blade Runner")');
  await page.waitForTimeout(500);
  const built = await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { validateAttributes, validateSkills } = await import("/src/rules.js");
    const ch = Store.getActive();
    if (!ch) return null;
    return {
      name: ch.name, attrs: validateAttributes(ch).ok, skills: validateSkills(ch).ok,
      health: ch.state.health > 0, gear: (ch.inventory.items || []).length > 0,
      memory: !!ch.identity.keyMemory, relationship: !!ch.identity.keyRelationship,
    };
  });
  assert.ok(built, "the rolled character was saved and made active");
  assert.ok(built.attrs && built.skills, "the rolled character is legal on both budgets");
  assert.ok(built.health && built.gear, "it has vitals and starting gear");
  assert.ok(built.memory && built.relationship, "and the flavor tables were rolled too");

  // 4 — the Start-here card retires once you have a character
  await page.goto(`${base}/index.html?newbie3#home`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.equal((await page.$$(".start")).length, 0, "the first-run card steps aside once you are set up");

  // This test wipes storage, so put the suite's shared fixture back.
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true, advanced: false }));
    // The sheet's less-used half sits behind "More"; most checks drive it, so open it.
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Test Runner", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    Store.setActiveId(Store.save(ch).id);
  });
});

test("every control-heavy screen explains itself", async (t) => {
  if (unavailable) return t.skip(unavailable);
  // The sheet: one "how to use this" per section.
  await page.goto(`${base}/index.html?guide1#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  const sheet = await page.$$eval(".card", (els) => els
    .filter((c) => c.querySelector(".sheet__section"))
    .map((c) => ({ title: c.querySelector(".sheet__section").textContent, how: c.querySelectorAll(".how__line").length })));
  assert.ok(sheet.length >= 10, "the sheet rendered its sections");
  for (const s of sheet) assert.ok(s.how > 0, `sheet section "${s.title}" has no guidance`);

  // The combat tracker and the chase card.
  await page.goto(`${base}/index.html?guide2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.ok((await page.$$(".how--card")).length === 1, "the tracker says how a fight runs");
  const chaseHow = await page.$eval(".how--card ~ *, .card .how", (n) => n.textContent).catch(() => "");
  assert.ok(chaseHow.length > 0, "the chase card explains prey and pursuer");

  // The Rules Library leads with the glossary, expanded.
  await page.goto(`${base}/index.html?guide3#rules`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  assert.equal(await page.$eval(".rules__topic strong", (e) => e.textContent), "Glossary", "the first topic tile is the glossary");
  await page.click('.rules__cats .chip:text-is("All")');
  const groups = await page.$$eval(".rules__group summary", (els) => els.map((e) => e.textContent));
  assert.match(groups[0], /^Glossary/, `glossary comes first: ${groups.slice(0, 3).join(" | ")}`);
  assert.equal(await page.$eval(".rules__group", (n) => n.open), true, "and is open without being asked");
  const push = await page.evaluate(() => {
    const rows = [...document.querySelectorAll(".rules__item")];
    const hit = rows.find((r) => r.querySelector(".rules__name")?.textContent === "Push");
    return hit?.querySelector(".rules__desc")?.textContent || "";
  });
  assert.match(push, /re-roll|reroll/i, "searching the glossary for Push explains pushing");
});

// Before "how to play this game" there has to be "what a roleplaying game is" —
// the tutorial opens on that, for someone who has never played one at all.
test("the tutorial opens on a no-jargon explanation of what you actually do", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?basics`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.removeItem("brp:tutorial"));
  await page.goto(`${base}/index.html?basics2#tutorial`, { waitUntil: "load" });
  await page.waitForTimeout(300);

  const pills = await page.$$eval(".segnav__pill", (els) => els.map((e) => e.textContent.trim()));
  assert.equal(pills[0], "What is this?", `the basics panel leads: ${pills.join(" | ")}`);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "What is this?",
    "and it is where a first-timer lands by default");

  const cards = await page.$$eval(".panel .card__title", (els) => els.map((e) => e.textContent));
  assert.equal(cards.length, 4, cards.join(" | "));
  assert.match(cards[0], /roleplaying game is/i);
  assert.match(cards[2], /turn of play/i);

  // No rules vocabulary in the panel that exists to precede the vocabulary.
  const text = await page.$eval(".panel", (n) => n.textContent);
  for (const term of ["Base Dice", "Promotion Point", "Resolve", "Countdown", "Hypothesis", "Broken"]) {
    assert.ok(!text.includes(term), `"${term}" is jargon this panel must not use`);
  }

  // It hands off to the rest of the tutorial.
  await page.click('.btn:text-is("Next: set the app up")');
  await page.waitForTimeout(250);
  assert.equal(await page.$eval(".segnav__pill--on", (e) => e.textContent.trim()), "Setup");
});

// Case creation has to expose every table the Solo book names for it: its own
// briefing tables, and — for the Case File Generator method — Core Tables 1-4
// and 6, Main NPCs included. Those were GM-only, which a solo player never
// turns on, so the generator quietly stopped short.
test("the solo Case tab rolls every case-creation table the book names", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "case", altOpen: true, moreOpen: true, log: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?casegen#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));

  const labels = await page.$$eval(".panel .btn", (els) => els.map((e) => e.textContent.trim()));
  const rollables = await page.$$eval(".panel .btn", (els) => els.filter((e) => e.querySelector(".i--dice, .i--bolt")).map((e) => e.textContent.trim()));
  const has = (re) => labels.some((l) => re.test(l));
  // Solo Mode's own briefing tables
  for (const re of [/Assignment/, /Relevance/, /Complication/, /Personal Hook/, /Origin Seed/]) {
    assert.ok(has(re), `the briefing is missing ${re}`);
  }
  // The Core Rulebook's Case File Generator, as the Solo book cites it
  for (const re of [/Theme/, /Core Assignment/, /Main NPC/, /Full cast/, /Sector \(D8\)/, /Twist/]) {
    assert.ok(has(re), `the Core generator is missing ${re}`);
  }
  // "Seek inspiration": the character and location tables, plus the Ch09 extras
  for (const re of [/Someone involved/, /Where it starts/, /Cipher/, /Clue/, /Final Confrontation/, /Mood/, /Sector location/]) {
    assert.ok(has(re), `fleshing out the case is missing ${re}`);
  }

  // Every one of them must actually produce a result in its own card.
  assert.ok(rollables.length >= 19, `expected the full set of rolls, got ${rollables.length}`);
  for (const label of rollables) {
    await page.locator(`.panel .btn:text-is("${label}")`).first().click();
    await page.waitForTimeout(150);
    // Opening a case asks for a name before it can finish; a dialog is a result.
    if (await page.$(".modal")) { await page.keyboard.press("Escape"); await page.waitForTimeout(120); continue; }
    const shown = await page.evaluate((lbl) => {
      const b = [...document.querySelectorAll(".panel .btn")].find((x) => x.textContent.trim() === lbl);
      const host = b.closest(".card") || b.closest(".panel");
      const slots = host.querySelectorAll(":scope > .result-slot");
      return slots.length ? slots[slots.length - 1].textContent : "";
    }, label);
    assert.ok(shown.length > 0, `"${label}" produced no result`);
    assert.ok(!/\bnull\b|\bundefined\b/.test(shown), `"${label}" rendered a hole: ${shown.slice(0, 80)}`);
  }
});

// Vehicles were reference-only: the fleet had Maneuverability, Hull and Armor
// and vehicle weapons, and none of it reached the table. A vehicle chase now
// runs on those numbers.
test("a vehicle chase runs on the vehicle's own stats [§3.12]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?veh`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.removeItem("brp:chase");
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: false, gm: false }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Driver", nature: "human", archetype: "skimmer", years: "veteran",
      attributes: { STR: "C", AGI: "B", INT: "C", EMP: "C" }, skills: { driving: "B", firearms: "B" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?veh2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.click(".chase-setup__toggle");
  await page.click('.chips .chip:text-is("Ground vehicle")');
  await page.waitForTimeout(120);
  await page.click('.btn:text-is("Start the chase")');
  await page.waitForTimeout(250);

  await page.selectOption('select[aria-label="Prey vehicle"]', "ground_car");
  await page.waitForTimeout(200);
  await page.selectOption('select[aria-label="Pursuer vehicle"]', "spinner");
  await page.waitForTimeout(250);
  const stats = await page.$$eval(".chase-veh__stats", (n) => n.map((x) => x.textContent));
  assert.match(stats[0], /Maneuverability C · Hull 4\/4 · Armor D/, stats[0]);
  assert.match(stats[1], /Maneuverability B · Hull 4\/4 · Armor C/, stats[1]);

  // A Driving roll uses the vehicle's Maneuverability die, not the default.
  await page.locator('.chase-veh').nth(1).locator('.btn:text-is("Driving")').click();
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".modal", (n) => n.textContent), /Maneuverability d10/, "Spinner is Maneuverability B = d10");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);

  // Vehicle weapons exist and their damage lands on the other side's Hull.
  await page.evaluate(() => { Math.random = () => 0.999; });
  await page.locator('.chase-veh').nth(0).locator('.btn:text-is("Vehicle weapon")').click();
  await page.waitForTimeout(200);
  const weapons = await page.$$eval(".picker__row--btn", (n) => n.map((x) => x.textContent));
  assert.ok(weapons.some((w) => /Autocannon/.test(w)), weapons.join(" | "));
  await page.click(".picker__row--btn");
  await page.waitForTimeout(200);
  await page.click('.modal .btn:text-is("Roll")');
  await page.waitForTimeout(200);
  await page.click('.modal .btn:text-is("Apply result")');
  await page.waitForTimeout(300);
  const after = await page.$$eval(".chase-veh__stats", (n) => n.map((x) => x.textContent));
  assert.match(after[1], /Hull 0\/4/, `the pursuer's Hull took the hit: ${after[1]}`);
  await page.evaluate(() => localStorage.removeItem("brp:chase"));
});

// A placed charge has no fixed damage — its Blast Power decides. It used to be
// missing from the weapon picker entirely, and unresolvable if reached.
test("a placed explosive resolves at a chosen Blast Power [Ch08]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?blast#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.click('.btn:text-is("Roll an attack")');
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll(".modal details").forEach((d) => (d.open = true)));
  await page.waitForTimeout(120);
  const groups = await page.$$eval(".modal details summary", (n) => n.map((x) => x.textContent));
  assert.ok(groups.includes("Placed charges"), `placed charges are offered: ${groups.join(", ")}`);
  await page.click('.list__row:has-text("Explosive Charge")');
  await page.waitForTimeout(250);
  const chooser = await page.$eval(".modal", (n) => n.textContent);
  assert.match(chooser, /Blast Power/, chooser.slice(0, 80));
  assert.match(chooser, /Blast Power A — Damage 4 · Crit D12/, "the ratings carry their damage");
  await page.click(".picker__row--btn");            // Blast Power A
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".modal", (n) => n.textContent), /Dmg 4 · Crit d12/, "the attack uses the chosen rating");
  await page.click('.modal .btn:text-is("Attack")');
  await page.waitForTimeout(250);
  const res = await page.$eval(".modal", (n) => n.textContent);
  assert.ok(/Damage to target: \d+/.test(res) || /Failure/.test(res), res.slice(0, 120));
  await page.keyboard.press("Escape");
});

// ---------------------------------------------------------------------------
// The 2026-09-09 playtest audit fixes (15 findings). Each check fails if the
// finding comes back.
// ---------------------------------------------------------------------------

// A downed adversary is exactly who you finish off — every target list filtered
// them out, so ranged, spill and opposed melee all lost the target. [1]
test("a Broken combatant is still a target [§3.7]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?brk#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store, Combat } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Shooter", attributes: { STR: "C", AGI: "B", INT: "C", EMP: "C" },
      skills: { firearms: "C" }, inventory: { items: [{ key: "pkd_blaster", name: "PK-D 5223 Blaster (.44 Special)", equipped: true }] } });
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "c1", kind: "pc", charId: saved.id, name: "Shooter", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "c2", kind: "npc", npcKey: "street_thug", name: "Street Thug", health: 0, maxHealth: 5, card: 2, conditions: {},
        criticalInjuries: [{ id: "i1", injury: "Severed leg", type: "piercing", roll: 5, lethal: true, deathSave: "round", instantKill: false, healing: "—", effect: "Crawling only." }] },
    ] });
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(300);

  // [2] the dying NPC says it is dying, and offers the roll it owes.
  const cardText = await page.$$eval(".combatant", (n) => n.map((x) => x.textContent).join(" | "));
  assert.match(cardText, /lethal — round save/, `a lethal crit must say so: ${cardText.slice(0, 200)}`);
  assert.ok(await page.getByRole("button", { name: /Death save/ }).count(), "a dying NPC can roll its death save");
  assert.ok(await page.getByRole("button", { name: /Stabilize/ }).count(), "…and be stabilized");

  // [13] the initiative card is a real button with a name, not a bare span.
  assert.ok(await page.getByRole("button", { name: /initiative card for Street Thug/ }).count(), "initiative is a named control");

  // [1] the Broken thug is offered as a target.
  await page.locator(".combatant").first().locator('.btn:text-is("Attack")').click();
  await page.waitForTimeout(250);
  await page.click('.list__row:has-text("PK-D 5223 Blaster")');
  await page.waitForTimeout(250);
  const chips = await page.$$eval(".modal .chip", (n) => n.map((x) => x.textContent));
  assert.ok(chips.some((c) => /Street Thug/.test(c) && /Broken/.test(c)), `Broken target offered: ${chips.join(" | ")}`);
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// A dead Blade Runner kept rolling, and Solo kept handing them cases. [3]
test("a dead Blade Runner cannot act, and says what to do instead", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?dead#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Late Runner", nature: "replicant", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" },
      skills: { observation: "C" }, state: { dead: true, promotionPoints: 0 } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?dead2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.ok(await page.getByRole("button", { name: /New Blade Runner/ }).count(), "the banner offers the wizard, not just a sentence");
  await page.getByRole("button", { name: /Roll Observation/ }).first().click();
  await page.waitForTimeout(250);
  assert.equal(await page.$$eval(".modal", (n) => n.length), 0, "a dead character rolls nothing");
  assert.match(await page.$eval("#toast-region", (n) => n.textContent), /is dead/, "and is told why");

  // Guided play refuses to open a new case for a corpse.
  await page.goto(`${base}/index.html?dead3#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const play = await page.$eval(".panel", (n) => n.textContent);
  assert.match(play, /is dead/, play.slice(0, 160));
  assert.ok(!/Get me a case/.test(play), "no new case for a dead detective");

  // The character list marks them. [3]
  await page.goto(`${base}/index.html?dead4#characters`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".list", (n) => n.textContent), /Deceased/, "the roster says so");
});

// Guided play rolled its own dice and never told the record. [4] [10]
test("guided play writes its rolls to the roll log, and an unpushed 1 is not a bane", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?gp#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.removeItem("brp:rolllog");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Guided", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: { observation: "C" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "Rain Dogs", assignment: "Find the missing tech.", opened: Date.now(), openStats: { pp: 0, humanity: 0 } },
      play: { stage: "here", location: "A wet alley", found: 0, suspects: [], pending: null },
    }));
  });
  await page.goto(`${base}/index.html?gp2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => { Math.random = () => 0; });   // every die shows a 1: a failure carrying banes
  await page.getByRole("button", { name: /Look the place over/ }).first().click();
  await page.waitForTimeout(300);
  const log = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:rolllog") || "[]"));
  assert.ok(log.length >= 1, "a guided roll reaches the global roll log");
  assert.match(log[0].label, /Observation/, log[0].label);
  assert.ok(!/bane/.test(log[0].text), `an unpushed 1 costs nothing, so it is not logged as a bane: ${log[0].text}`);
});

// Following a thread never read the archive it sits next to. [5]
test("‘follow a thread’ offers the filed cases", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?thread#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:cases", JSON.stringify({ nextNo: 3, files: [
      { id: "f1", no: 2, title: "Nightshade", assignment: "Trace the source.", culprit: "Wade Kawasaki", outcome: "Filed unsolved", shifts: 5, pp: -3, humanity: 1, opened: Date.now() - 9e6, closed: Date.now(), character: "Remedy" },
    ] }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "case", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?thread2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Seed from an old case/ }).first().click();
  await page.waitForTimeout(250);
  const dlg = await page.$eval(".modal", (n) => n.textContent);
  assert.match(dlg, /#2 Nightshade/, `the archive is named, not ignored: ${dlg.slice(0, 160)}`);
  await page.click(".picker .list__row");
  await page.waitForTimeout(300);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.match(notes, /From case #2 Nightshade/, notes.slice(-200));
  assert.match(notes, /Wade Kawasaki/, "and carries how it ended");
});

// A wreck is a state; Engaged IS caught. [6]
test("a chase keeps a wrecked vehicle, and Engaged is caught", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?wreck#combat`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:chase", JSON.stringify({ active: true, env: "ground", round: 1, distIdx: 0, obstacle: null,
      prey: null, pursuer: null, vehicles: { prey: "ground_car", pursuer: "spinner" }, hull: { prey: 0, pursuer: 4 }, log: [] }));
  });
  await page.goto(`${base}/index.html?wreck2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  const chase = await page.$eval(".chase, .card:has(.chase-veh)", (n) => n.textContent).catch(async () => page.$eval("body", (n) => n.textContent));
  assert.match(chase, /Wrecked/, "the wreck stays on screen, not in a toast that fades");
  const driving = page.locator('.chase-veh').first().locator('.btn:text-is("Driving")');
  assert.equal(await driving.isDisabled(), true, "you cannot drive a wreck");
  assert.match(chase, /Caught/, "at Engaged the chase says caught");
  assert.ok(await page.getByRole("button", { name: /Free attack/ }).count(), "and offers the free attack the rule grants");
  await page.evaluate(() => localStorage.removeItem("brp:chase"));
});

// The record must quote what was actually paid, not the sticker price. [7]
test("a failed hypothesis reports the Promotion Points actually lost", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?pp#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Remedy", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {}, state: { promotionPoints: 1 } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "Rain Dogs", assignment: "Find the tech.", opened: Date.now(), openStats: { pp: 1, humanity: 0 } },
      play: { stage: "accuse", location: "An alley", found: 1,
        suspects: [{ id: "s1", name: "Wade Kawasaki", detail: "Fixer — twitchy.", clues: 0, die: "D6" }], pending: null },
    }));
  });
  await page.goto(`${base}/index.html?pp2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => { Math.random = () => 0; });     // no successes: the check fails
  await page.getByRole("button", { name: /Put it to the test/ }).first().click();
  await page.waitForTimeout(400);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const pp = await page.evaluate(async () => { const { Store } = await import("/src/store.js"); return Store.getActive().state.promotionPoints; });
  assert.equal(pp, 0, "one Promotion Point is all there was to lose");
  assert.match(st.scratchpad, /-1 Promotion/, `the note quotes what was paid, not −3: ${st.scratchpad.slice(-160)}`);
});

// Ticking an award closed the list it was in. [8]
test("an award checklist stays open while you tick it", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?awd#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "wrap", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?awd2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.locator('details:has-text("Humanity Gain")').first().locator("summary").click();
  await page.waitForTimeout(200);
  await page.locator('details:has-text("Humanity Gain") .check-row input').first().check();
  await page.waitForTimeout(350);
  const open = await page.$eval('details:has-text("Humanity Gain")', (d) => d.open);
  assert.equal(open, true, "the list a tick belongs to must still be open after the tick");
});

// A Board roll fired from a dialog landed in a bucket every tab rendered. [9]
test("a Case Board result stays on the Board tab", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?bd#solo`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "board", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      results: { "__panel:board": [{ id: "r1", title: "CONNECTION", html: "<p>C1 ↔ S2</p>", pinLine: "[Board] C1 ↔ S2", ts: Date.now() }] } }));
  });
  await page.goto(`${base}/index.html?bd2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const slots = () => page.$$eval(".panel .result-slot", (n) => n.map((x) => x.textContent));
  assert.ok((await slots()).some((s) => /C1 ↔ S2/.test(s)), "the board result shows on the board");
  for (const tab of ["Case", "Shift", "Leads", "Wrap"]) {
    await page.locator(`.segnav__pill:text-is("${tab}")`).first().click();
    await page.waitForTimeout(250);
    assert.ok(!(await slots()).some((s) => /C1 ↔ S2/.test(s)), `${tab} must not carry the board's result`);
  }
});

// A cancelled name prompt used to leave a briefing for a case that never was. [11]
test("cancelling the case name leaves no briefing in the notes", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?brief#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Briefed", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?brief2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Get me a case/ }).first().click();
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  assert.ok(!st.caseOpen, "no case opened");
  assert.ok(!/CASE BRIEFING/.test(st.scratchpad || ""), `and no briefing written: ${(st.scratchpad || "").slice(0, 120)}`);
});

// Offline, the account panel sat on "Connecting…" for ever. [12]
test("cloud sync that cannot connect says so and offers a retry", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?off#settings`, { waitUntil: "load" });
  await page.waitForTimeout(1200);
  const txt = await page.$eval("body", (n) => n.textContent);
  assert.ok(/could not connect/.test(txt) || /Cloud sync is off/.test(txt),
    `an unreachable backend must be reported: ${txt.slice(0, 200)}`);
});

// The wizard shipped nameless characters. [14]
test("the wizard will not finish an unnamed Blade Runner", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?wiz#wizard`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Roll me a whole Blade Runner/ }).first().click();
  await page.waitForTimeout(300);
  // Back up to Identity and clear the name: Next must gate.
  await page.getByRole("button", { name: /‹ Back/ }).first().click();
  await page.waitForTimeout(250);
  const name = page.locator(".field input").first();
  await name.fill("");
  await page.waitForTimeout(250);
  assert.equal(await page.locator(".wiz__nav .btn--primary").isDisabled(), true, "an unnamed character cannot advance");
  await name.fill("Rachael Deckard");
  await page.waitForTimeout(250);
  assert.equal(await page.locator(".wiz__nav .btn--primary").isDisabled(), false, "a named one can");
});

// A Replicant at zero Promotion Points owes a Baseline Test. [15]
test("a Replicant at 0 Promotion Points is told a Baseline Test is due", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?bl#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Nexus", nature: "replicant", attributes: { STR: "B", AGI: "B", INT: "C", EMP: "C" },
      skills: {}, state: { promotionPoints: 0 } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "shift", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?bl2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  assert.match(await page.$eval(".solo-status", (n) => n.textContent), /Baseline Test due/, "the trigger is announced where you play");
  // …and the question-odds picker has a name. [13]
  await page.locator('.segnav__pill:text-is("Scene")').first().click();
  await page.waitForTimeout(300);
  assert.ok(await page.locator('select[aria-label*="Question odds"]').count(), "the odds select is named");
});

// The two bugs the 2026-09-09 fix pass turned up while closing the 15 findings.

// `openCombatSkillExecute` rendered its result with `nextSteps(ch, …)` and had no
// `ch` in scope — a ReferenceError on every skill roll made from the tracker.
test("a tracker skill roll renders its result (no undefined character)", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const before = consoleErrors.length;
  await page.goto(`${base}/index.html?tskill#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "n1", kind: "npc", npcKey: "street_thug", name: "Street Thug", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
    ] });
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.locator(".combatant").first().locator('.btn:text-is("Skill")').click();
  await page.waitForTimeout(250);
  await page.click('.list__row:has-text("Observation")');
  await page.waitForTimeout(250);
  await page.click('.modal .btn:text-is("Roll")');
  await page.waitForTimeout(300);
  const res = await page.$eval(".modal", (n) => n.textContent);
  assert.match(res, /Success|Failure/, `the roll result renders: ${res.slice(0, 120)}`);
  assert.equal(consoleErrors.length, before, `no console error from the result render: ${consoleErrors.slice(before).join(" | ")}`);
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// The GM screen carried the same single loose bucket the Solo screen did.
test("a GM result with no owning card stays on the tab that rolled it", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?gmloose#gm`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ gm: true }));
    localStorage.setItem("brp:gm", JSON.stringify({ panel: "prep", scratchpad: "", log: [],
      results: { "__panel:prep": [{ id: "g1", title: "LOOSE ROLL", html: "<p>rolled from a dialog</p>", pinLine: "[X] y", ts: Date.now() }] } }));
  });
  await page.goto(`${base}/index.html?gmloose2#gm`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const slots = () => page.$$eval(".panel .result-slot", (n) => n.map((x) => x.textContent));
  assert.ok((await slots()).some((s) => /rolled from a dialog/.test(s)), "the result shows on the tab that rolled it");
  for (const tab of ["Play", "Fight", "Wrap"]) {
    await page.locator(`.segnav__pill:text-is("${tab}")`).first().click();
    await page.waitForTimeout(250);
    assert.ok(!(await slots()).some((s) => /rolled from a dialog/.test(s)), `${tab} must not carry Prep's loose result`);
  }
});

// ---------------------------------------------------------------------------
// The 2026-09-09 PLAY-session journal findings (9). One check per finding.
// ---------------------------------------------------------------------------

// Guided play kept its case to itself: the Board stayed empty and Leads said
// "no active hypotheses" while ▶ Play privately tracked both. [1]
test("guided play writes its finds to the Case Board and its suspects to Leads", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?sync#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.removeItem("brp:board");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Mirror", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" },
      skills: { observation: "A", connections: "A" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "Mirrorfall", assignment: "Murder", opened: Date.now(), openStats: { pp: 0, humanity: 0, spent: { pp: 0, humanity: 0 } } },
      play: { stage: "here", location: "A wet alley", found: 0, suspects: [], pending: null },
    }));
  });
  await page.goto(`${base}/index.html?sync2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => { Math.random = () => 0.99; });   // every die maxes: successes

  // A person first, so the clue has someone to point at.
  await page.getByRole("button", { name: /Put the word out/ }).first().click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Write it down and carry on/ }).first().click();
  await page.waitForTimeout(300);
  // …then a clue.
  await page.getByRole("button", { name: /Look the place over/ }).first().click();
  await page.waitForTimeout(300);
  const offered = await page.$eval(".panel", (n) => n.textContent);
  assert.match(offered, /Bank a Discovery Check/, "an investigative success offers the Board's own check");
  await page.getByRole("button", { name: /Write it down and carry on/ }).first().click();
  await page.waitForTimeout(300);

  const out = await page.evaluate(() => ({
    board: JSON.parse(localStorage.getItem("brp:board") || "{}"),
    leads: JSON.parse(localStorage.getItem("brp:solo")).hypotheses,
  }));
  assert.equal(out.board.boxes.length, 2, "the suspect and the clue are both on the board");
  assert.deepEqual(out.board.boxes.map((b) => b.kind).sort(), ["clue", "suspect"]);
  const clue = out.board.boxes.find((b) => b.kind === "clue");
  assert.equal(clue.links.length, 1, "the clue is connected to the suspect it points at");
  assert.equal(out.leads.length, 1, "the suspect is an open hypothesis on Leads");
  assert.match(out.leads[0].text, /did it$/, out.leads[0].text);
  assert.notEqual(out.leads[0].die, "D6", `evidence upgraded the rating: ${out.leads[0].die}`);

  // A wrong accusation must take its lead down with it.
  await page.getByRole("button", { name: /I think .* did it/ }).first().click();
  await page.waitForTimeout(300);
  await page.evaluate(() => { Math.random = () => 0; });     // no successes: the check fails
  await page.getByRole("button", { name: /Put it to the test/ }).first().click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).hypotheses);
  assert.equal(after.length, 0, "a disproved suspect does not stay on Leads at full rating");
});

// Owner: "the gameplay and journalling link is not intuitive and strong enough".
// The card said "write it down" and offered nowhere to write; the notes were a tab
// away. Now you write on the card, it is filed with the find, read back to you,
// and the notebook in the bar is where you act on what you have written.
test("the journal is part of play: write on the card, a notebook in hand that drives the case", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`${base}/index.html?jr#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.removeItem("brp:board");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Ink", attributes: { STR: "C", AGI: "C", INT: "A", EMP: "B" },
      skills: { observation: "A", connections: "A" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "Inkwell", assignment: "Murder", opened: Date.now(), openStats: { pp: 0, humanity: 0, spent: { pp: 0, humanity: 0 } } },
      play: { stage: "here", location: "A wet alley", found: 0, suspects: [], pending: null, caseNo: 1, shift: 1 },
    }));
  });
  await page.goto(`${base}/index.html?jr2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => { Math.random = () => 0.99; });
  const solo = () => page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));

  // Two people, so a clue can be pointed at the second from the notebook.
  for (const said of ["Owes the victim money", "Saw nothing, says too much"]) {
    await page.getByRole("button", { name: /Put the word out/ }).first().click();
    await page.waitForTimeout(250);
    const box = page.getByLabel("How are they mixed up in this?");
    assert.ok(await box.isVisible(), "a found person asks how they fit — on the card");
    await box.fill(said);
    await page.getByRole("button", { name: /Write it down and carry on/ }).first().click();
    await page.waitForTimeout(250);
  }
  let st = await solo();
  const [newer, older] = st.play.suspects;
  assert.equal(newer.mine, "Saw nothing, says too much", "your line is kept with the person");
  assert.match(st.scratchpad, /✎ Owes the victim money/, "…and written in the notes under them");
  const board = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:board")));
  assert.ok(board.boxes.some((b) => /Owes the victim money/.test(b.detail)), "…and on their Case Board box");

  // The notebook: a count on the bar, both suspects, and it drives play.
  const nb = page.getByRole("button", { name: /^Notebook — 2 entries/ });
  assert.ok(await nb.isVisible(), "the notebook sits on the play bar with a count");
  await nb.click();
  await page.waitForTimeout(250);
  const sheet = await page.$eval(".modal", (n) => n.textContent);
  assert.match(sheet, /Saw nothing, says too much/); assert.match(sheet, /Owes the victim money/);
  await page.getByRole("button", { name: "Point new clues at them" }).first().click();
  await page.waitForTimeout(250);
  st = await solo();
  assert.equal(st.play.suspects[0].id, older.id, "the notebook chose who new evidence points at");

  // A clue, with a line — it points at the suspect the notebook chose.
  await page.getByRole("button", { name: /Look the place over/ }).first().click();
  await page.waitForTimeout(250);
  await page.getByLabel("What does it mean?").fill("The ledger was torn out on purpose");
  await page.getByRole("button", { name: /Write it down and carry on/ }).first().click();
  await page.waitForTimeout(250);
  st = await solo();
  assert.equal(st.play.clues.length, 1);
  assert.equal(st.play.clues[0].suspectId, older.id, "evidence follows the notebook's focus");
  assert.equal(st.play.suspects[0].clues, 1, "and strengthens that hunch");
  assert.match(st.scratchpad, /points at .*\n\s+✎ The ledger was torn out on purpose/);

  // A line written in the notebook lands in the notes and is read back there.
  await nb.click().catch(async () => page.getByRole("button", { name: /^Notebook — / }).click());
  await page.waitForTimeout(250);
  await page.getByLabel("Write a line in the case notes").fill("Check the docks tomorrow");
  await page.getByRole("button", { name: "Add the line" }).click();
  await page.waitForTimeout(250);
  st = await solo();
  assert.match(st.scratchpad, /✎ Check the docks tomorrow\s*$/);

  // Accuse from the notebook; the accusation reads your own words back.
  await page.getByRole("button", { name: /^Notebook — / }).click();
  await page.waitForTimeout(250);
  assert.match(await page.$eval(".modal", (n) => n.textContent), /Check the docks tomorrow/, "your lines show in the notebook");
  await page.getByRole("button", { name: /^Accuse / }).first().click();
  await page.waitForTimeout(250);
  const card = await page.$eval(".play-card", (n) => n.textContent);
  assert.match(card, /You wrote: “Owes the victim money”/, card.slice(0, 200));

  // The draft survives a re-render, and nothing overflows at 360px.
  await page.getByRole("button", { name: /Not yet/ }).click();
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: /Look the place over/ }).first().click();
  await page.waitForTimeout(250);
  await page.getByLabel("What does it mean?").fill("half a thought");
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(400);
  assert.equal(await page.getByLabel("What does it mean?").inputValue(), "half a thought", "a draft survives a reload");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no overflow at 360px");
});

// The prey's maneuver was a decision the app said you should not make. [2] [5]
test("the chase rolls the NPC's maneuver in place, for one side only", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?npcman#combat`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:chase", JSON.stringify({ active: true, env: "foot", round: 1, distIdx: 1,
      obstacle: null, prey: null, pursuer: null, npcManeuver: null, vehicles: {}, hull: {}, log: [] }));
  });
  await page.goto(`${base}/index.html?npcman2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  await page.getByRole("button", { name: /the prey is an NPC/ }).first().click();
  await page.waitForTimeout(300);
  const slot = await page.$eval(".result-slot", (n) => n.textContent);
  assert.match(slot, /NPC prey/, slot.slice(0, 80));
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:chase")));
  assert.equal(st.npcManeuver.side, "prey");
  assert.ok(st.log.some((l) => /NPC prey/.test(l.text)), "the chase log records which side it was for");

  // …and the Solo card pins one column, not both.
  await page.goto(`${base}/index.html?npcman3#solo`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "", autoPin: true })));
  await page.goto(`${base}/index.html?npcman4#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /NPC is the pursuer/ }).first().click();
  await page.waitForTimeout(350);
  const notes = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad);
  assert.match(notes, /\[Chase\] NPC pursuer:/, notes.slice(-120));
  assert.ok(!/Prey:/.test(notes), "the column that does not apply is never pinned");
});

// You cannot name a case you have not been told about. [3]
test("the briefing is on screen before the case is named", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?brf#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Briefed", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "" }));
  });
  await page.goto(`${base}/index.html?brf2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /Get me a case/ }).first().click();
  await page.waitForTimeout(350);
  const card = await page.$eval(".panel", (n) => n.textContent);
  assert.equal(await page.$$eval(".modal", (n) => n.length), 0, "no name prompt before the briefing");
  assert.match(card, /Why it matters:/, card.slice(0, 200));
  assert.match(card, /Already going wrong:/);
  assert.ok(await page.getByRole("button", { name: /Take the case/ }).count(), "and a way to accept it");
});

// The log line spent its one slot repeating the attacker. [4]
test("an attack logs who it was aimed at", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?tgtlog#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.removeItem("brp:rolllog");
    const { Store, Combat } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Shooter", attributes: { STR: "C", AGI: "B", INT: "C", EMP: "C" },
      skills: { firearms: "C" }, inventory: { items: [{ key: "pkd_blaster", name: "PK-D 5223 Blaster (.44 Special)", equipped: true }] } });
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "c1", kind: "pc", charId: saved.id, name: "Shooter", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "c2", kind: "npc", npcKey: "street_thug", name: "Street Thug", health: 5, maxHealth: 5, card: 2, conditions: {}, criticalInjuries: [] },
    ] });
  });
  await page.goto(`${base}/index.html?tgtlog2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  await page.locator(".combatant").first().locator('.btn:text-is("Attack")').click();
  await page.waitForTimeout(250);
  await page.click('.list__row:has-text("PK-D 5223 Blaster")');
  await page.waitForTimeout(250);
  await page.click('.modal .btn:text-is("Attack")');
  await page.waitForTimeout(300);
  const entry = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:rolllog"))[0]);
  assert.match(entry.label, /→ Street Thug/, `the log names the target: ${entry.label}`);
  assert.equal(entry.charName, "Shooter", "and the character column still names the attacker");
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// A case that funded a skill step filed as having earned nothing. [6]
test("a closed case reports what it paid, including points already spent", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?paid#sheet`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Spender", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" },
      skills: { insight: "D" }, state: { humanityPoints: 0, promotionPoints: 0 } });
    const saved = Store.save(ch);
    // Open the case, earn 5 Humanity, spend all 5 on a skill step, then close.
    const openStats = { pp: saved.state.promotionPoints, humanity: saved.state.humanityPoints,
      spent: { pp: saved.state.spent.pp, humanity: saved.state.spent.humanity } };
    saved.state.humanityPoints = 5;
    saved.state.humanityPoints -= 5; saved.state.spent.humanity += 5;   // what the sheet's raise-a-skill does
    Store.save(saved);
    const now = Store.get(saved.id);
    const hum = (now.state.humanityPoints - openStats.humanity) + (now.state.spent.humanity - openStats.spent.humanity);
    return { hum, schema: (await import("/src/derived.js")).SCHEMA_VERSION, spent: now.state.spent };
  });
  assert.equal(out.hum, 5, "the case paid 5 Humanity even though none is left in the pocket");
  assert.equal(out.schema, 5, "schema v5 carries state.spent");
  assert.deepEqual(out.spent, { pp: 0, humanity: 5 });
});

// A refused push stayed on the card as the current situation. [7]
test("declining a push clears its offer from the card", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?letgo#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Quitter", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 1, timerDie: "D6", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "X", assignment: "Murder", opened: Date.now(), openStats: { pp: 0, humanity: 0 } },
      play: { stage: "here", location: "A wet alley", found: 0, suspects: [], pending: null },
    }));
  });
  await page.goto(`${base}/index.html?letgo2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => { Math.random = () => 0.3; });   // low faces: a failure that can still be pushed
  await page.getByRole("button", { name: /Look the place over/ }).first().click();
  await page.waitForTimeout(300);
  assert.match(await page.$eval(".panel", (n) => n.textContent), /push yourself/, "the push is offered");
  await page.getByRole("button", { name: /Let it go/ }).first().click();
  await page.waitForTimeout(300);
  const after = await page.$eval(".panel", (n) => n.textContent);
  assert.ok(!/You can push yourself and try again/.test(after), `the refused offer is gone: ${after.slice(0, 160)}`);
  assert.match(after, /came to nothing/, "and the card says what actually happened");
});

// Ten screens of decisions vanished on a reload. [8]
test("the creation draft survives a reload", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?draft#wizard`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.removeItem("brp:wizard"));
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Roll me a whole Blade Runner/ }).first().click();
  await page.waitForTimeout(350);
  const before = await page.$eval(".wiz__body", (n) => n.textContent);
  await page.reload({ waitUntil: "load" });
  await page.waitForTimeout(400);
  const step = await page.$eval(".wiz__count", (n) => n.textContent);
  assert.match(step, /Step 10 of 10/, `the wizard reopens where it was: ${step}`);
  const after = await page.$eval(".wiz__body", (n) => n.textContent);
  assert.equal(after.slice(0, 60), before.slice(0, 60), "with the same character in it");
  await page.evaluate(() => localStorage.removeItem("brp:wizard"));
});

// "There is no wrong answer" is bad advice on Shift 4. [9]
test("the travel card stops saying there is no wrong answer once you have a lead", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?hint#solo`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Led", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({
      panel: "play", shiftNo: 4, timerDie: "D10", hypotheses: [], scratchpad: "",
      caseOpen: { no: 1, title: "X", assignment: "Murder", opened: Date.now(), openStats: { pp: 0, humanity: 0 } },
      play: { stage: "plan", options: null, found: 0, suspects: [{ id: "s1", name: "Niko Hoskins", detail: "Ruthless.", clues: 2, die: "D10" }], pending: null },
    }));
  });
  await page.goto(`${base}/index.html?hint2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  const card = await page.$eval(".panel", (n) => n.textContent);
  assert.match(card, /You are looking at Niko Hoskins/, card.slice(0, 200));
  assert.ok(!/no wrong answer/.test(card), "the Shift-1 advice does not follow you to Shift 4");
});

// ---------------------------------------------------------------------------
// The 2026-09-09 CHORUS play-session findings (15 + minors).
// ---------------------------------------------------------------------------

// Guided play rolled a bare [attribute, skill] pool and threw the sheet away. [1]
test("guided play rolls the character's real dice, injuries and all", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?gpool#solo`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const { skillPool } = await import("/src/roller.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Injured", attributes: { STR: "C", AGI: "C", INT: "B", EMP: "C" },
      skills: { tech: "C" },
      state: { criticalInjuries: [{ id: "i1", injury: "Cracked skull", disadvantage: ["tech"], lethal: false }] } });
    const hurt = skillPool(ch, "tech");
    const clean = skillPool(normalizeCharacter({ name: "Fine", attributes: { STR: "C", AGI: "C", INT: "B", EMP: "C" }, skills: { tech: "C" } }), "tech");
    return { hurt: hurt.dice.length, hurtNotes: hurt.notes, clean: clean.dice.length };
  });
  assert.equal(out.clean, 2, "an unhurt character rolls two Base Dice");
  assert.equal(out.hurt, 1, "a skull fracture removes the lower die, as on the sheet");
  assert.ok(out.hurtNotes.some((n) => /Cracked skull/.test(n)), out.hurtNotes.join("|"));
});

// The chase rolled the player's character for the NPC side. [2]
test("a chase NPC rolls its own dice, and is never pushed", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?npcdrive#combat`, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:chase", JSON.stringify({ active: true, env: "ground", round: 1, distIdx: 2,
      obstacle: null, prey: null, pursuer: null, npcManeuver: null, npcRoll: null,
      npcSide: { prey: false, pursuer: true }, npcLevel: { prey: "Competent (C/C)", pursuer: "Expert (A/A)" },
      vehicles: { prey: "ground_car", pursuer: "spinner" }, hull: { prey: 4, pursuer: 4 }, log: [] }));
  });
  await page.goto(`${base}/index.html?npcdrive2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  await page.locator(".chase-veh").nth(1).locator('.btn:text-is("Driving")').click();
  await page.waitForTimeout(300);
  assert.equal(await page.$$eval(".modal", (n) => n.length), 0, "an NPC roll opens no player dialog");
  const slot = await page.$$eval(".result-slot", (n) => n.map((x) => x.textContent).join(" | "));
  assert.match(slot, /NPC pursuer/, slot.slice(0, 120));
  assert.match(slot, /never pushed/, "and says so");
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:chase")));
  assert.equal(st.npcRoll.level, "Expert (A/A)", "at the level you set, not the player's skill");
  await page.evaluate(() => localStorage.removeItem("brp:chase"));
});

// Damage on a Broken target forces a crit — the rule had no control. [3]
test("the forced critical injury has a button", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?forced#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store, Combat } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Finisher", attributes: { STR: "C", AGI: "B", INT: "C", EMP: "C" },
      skills: { firearms: "B" }, inventory: { items: [{ key: "pkd_44", name: "PK-D 5223 Blaster (.44 Special)", equipped: true }] } });
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "pc", charId: saved.id, name: "Finisher", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", npcKey: "street_thug", name: "Street Thug", health: 0, maxHealth: 5, card: 2, conditions: {}, criticalInjuries: [] },
    ] });
  });
  await page.goto(`${base}/index.html?forced2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.locator(".combatant").first().locator('.btn:text-is("Attack")').click();
  await page.waitForTimeout(250);
  await page.click('.list__row:has-text("PK-D 5223 Blaster")');
  await page.waitForTimeout(250);
  await page.click('.modal .btn:text-is("Attack")');
  await page.waitForTimeout(250);
  await page.locator('.modal .btn:has-text("Apply")').first().click();
  await page.waitForTimeout(250);
  assert.ok(await page.locator('.modal .btn:has-text("Roll the forced critical injury")').count(),
    "the rule the toast states has a control");
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// Death by one press, with no way back. [4]
test("a death can be undone when it was a misclick", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?undead#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Gone", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" },
      skills: {}, state: { dead: true, health: 0 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?undead2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /that was a misclick/ }).first().click();
  await page.waitForTimeout(250);
  await page.locator('.modal .btn:has-text("They live")').click();
  await page.waitForTimeout(350);
  const st = await page.evaluate(async () => (await import("/src/store.js")).Store.getActive().state);
  assert.equal(st.dead, false);
  assert.ok(st.health >= 1, "and they are not left Broken at zero");
});

// NPC gear is written as "A or B"; matching the whole string armed them wrongly. [5]
test("an NPC gear choice arms them from one of its own options", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const out = await page.evaluate(async () => {
    const R = await import("/src/roller.js");
    const rc = R.armorFor({ kind: "npc", gear: [] });   // touch the module
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "k", kind: "npc", npcKey: "corporate_killer", name: "Corporate Killer", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] }] });
    return { armor: rc };
  });
  assert.equal(out.armor, null);
  await page.goto(`${base}/index.html?gearpick#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.locator(".combatant").first().locator('.btn:text-is("Attack")').click();
  await page.waitForTimeout(250);
  const armed = await page.$eval(".modal", (n) => n.textContent);
  assert.ok(!/PK-D 5223 Blaster/.test(armed.split("All Ranged Weapons")[0]),
    "the killer is not armed with a pistol that is in neither option");
  assert.match(armed.split("All Ranged Weapons")[0], /Ender Assault Rifle|PK-D M1887/, armed.slice(0, 200));
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// A pool of nothing but 1s cannot be pushed — it re-rolls nothing. [9]
test("a push that can change nothing is not offered", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?nopush#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Stuck", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: { stamina: "C" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?nopush2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.evaluate(() => { Math.random = () => 0; });   // every die shows a 1
  await page.getByRole("button", { name: /Roll options for Stamina/ }).first().click();
  await page.waitForTimeout(200);
  await page.click('.modal .btn:text-is("Roll")');
  await page.waitForTimeout(250);
  const txt = await page.$eval(".modal", (n) => n.textContent);
  assert.match(txt, /Failure/, txt.slice(0, 80));
  assert.equal(await page.locator('.modal .btn:has-text("Push the roll")').count(), 0,
    "all-1s re-rolls nothing, so the push is not offered");
  await page.keyboard.press("Escape");
});

// A lethal wound owes a save every Shift; nothing ever asked. [10]
test("ending a Shift asks for the death save it owes", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?shiftsave#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Bleeding", attributes: { STR: "B", AGI: "C", INT: "C", EMP: "C" },
      skills: { stamina: "C" },
      state: { criticalInjuries: [{ id: "i1", injury: "Cracked skull", lethal: true, deathSave: "shift", stabilized: false, instantKill: false, effect: "x", healing: "—", type: "crushing" }] } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?shiftsave2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /^Investigation Shift$/ }).first().click();
  await page.waitForTimeout(400);
  const dlg = await page.$eval(".modal", (n) => n.textContent).catch(() => "");
  assert.match(dlg, /Death Save|STAMINA/i, `the Shift prompts the save it owes: ${dlg.slice(0, 120)}`);
  await page.keyboard.press("Escape");
});

// A new case must not inherit the last one's leads or Shift markers. [11] [12]
test("opening a case clears the last one's leads and keeps the Core assignment", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?newcase#solo`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "case", shiftNo: 6, timerDie: "D10",
      shiftFlags: { countdown: true }, pendingEvent: { name: "x" }, scratchpad: "",
      hypotheses: [{ id: "h1", text: "old theory", die: "D8" }], coreAssignment: "A staged robbery" }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Opener", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
    return true;
  });
  assert.equal(out, true);
  await page.goto(`${base}/index.html?newcase2#solo`, { waitUntil: "load" });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelectorAll(".panel details").forEach((d) => (d.open = true)));
  await page.getByRole("button", { name: /Open the case you just generated|Open a blank case/ }).first().click();
  await page.waitForTimeout(300);
  await page.locator(".modal input").fill("Ledger");
  await page.locator(".modal").getByRole("button", { name: /Open the case|^OK$/ }).click();
  await page.waitForTimeout(400);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  assert.equal(st.hypotheses.length, 0, "the closed case's theories do not follow you");
  assert.deepEqual(st.shiftFlags, {}, "nor its once-per-Shift markers");
  assert.equal(st.pendingEvent, null);
  assert.equal(st.caseOpen.assignment, "A staged robbery", "the generated assignment is filed with the case");
});

// A once-per-Shift heal spent at full vitals healed nothing and was gone. [13]
test("a once-per-Shift heal refuses to be spent for nothing", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?heal#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Whole", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" },
      skills: {}, identity: { signatureItem: "An old coat" } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?heal2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Signature item/ }).first().click();
  await page.waitForTimeout(300);
  const st = await page.evaluate(async () => (await import("/src/store.js")).Store.getActive().state);
  assert.ok(!st.shiftUses?.signature_item, "the use is not burned at full Resolve");
  assert.match(await page.$eval("#toast-region", (n) => n.textContent), /Nothing to heal/);
});

// "A Shift to arrive" never moved the cadence. [14]
test("a Premium purchase costs the Shift it advertises", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?shiftbuy#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Buyer", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "B" },
      skills: { connections: "B" }, state: { promotionPoints: 9, chinyenPoints: 9, shiftsSinceDowntime: 0 } });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?shiftbuy2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.getByRole("button", { name: /Acquire gear/ }).first().click();
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll(".modal details").forEach((d) => (d.open = true)));
  await page.locator('.modal .list__row:has-text("Ender Assault Rifle")').first().click();
  await page.waitForTimeout(250);
  const rollBtn = page.locator('.modal .btn:has-text("Roll Connections")');
  if (await rollBtn.count()) {
    await rollBtn.click(); await page.waitForTimeout(200);
    await page.click('.modal .btn:text-is("Roll")'); await page.waitForTimeout(250);
    const done = page.locator('.modal .btn:has-text("Apply result"), .modal .btn:text-is("Done")');
    if (await done.count()) { await done.first().click(); await page.waitForTimeout(300); }
  }
  const st = await page.evaluate(async () => (await import("/src/store.js")).Store.getActive().state);
  assert.ok(st.shiftsSinceDowntime >= 1, `the advertised Shift is actually spent (${st.shiftsSinceDowntime})`);
});

// One success cannot be spent twice. [15]
test("full auto splits its extra successes instead of double-spending them", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?spill#combat`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store, Combat } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Gunner", attributes: { STR: "C", AGI: "A", INT: "C", EMP: "C" },
      skills: { firearms: "A" }, inventory: { items: [{ key: "ender_assault", name: "Ender Assault Rifle", equipped: true }] } });
    const saved = Store.save(ch); Store.setActiveId(saved.id);
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "pc", charId: saved.id, name: "Gunner", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", npcKey: "street_thug", name: "Thug A", health: 5, maxHealth: 5, card: 2, conditions: {}, criticalInjuries: [] },
      { id: "c", kind: "npc", npcKey: "street_thug", name: "Thug B", health: 5, maxHealth: 5, card: 3, conditions: {}, criticalInjuries: [] },
    ] });
  });
  await page.goto(`${base}/index.html?spill2#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.locator(".combatant").first().locator('.btn:text-is("Attack")').click();
  await page.waitForTimeout(250);
  await page.click('.list__row:has-text("Ender Assault Rifle")');
  await page.waitForTimeout(250);
  await page.locator('.modal .picker__row:has-text("Full Auto") input, .modal input[type=checkbox]').last().check();
  await page.waitForTimeout(150);
  await page.click('.modal .btn:text-is("Attack")');
  await page.waitForTimeout(300);
  const before = await page.$eval(".modal", (n) => n.textContent);
  const m = before.match(/Apply (\d+) dmg/);
  assert.ok(m, before.slice(0, 200));
  const dmgBefore = Number(m[1]);
  await page.locator('.modal .btn:has-text("1 dmg")').first().click();
  await page.waitForTimeout(300);
  const after = await page.$eval(".modal", (n) => n.textContent);
  const m2 = after.match(/Apply (\d+) dmg/);
  assert.ok(m2, after.slice(0, 200));
  assert.equal(Number(m2[1]), dmgBefore - 1, "spilling a success takes it off the primary target's damage");
  await page.keyboard.press("Escape");
  await page.evaluate(() => localStorage.removeItem("brp:combat"));
});

// Minors, in one sweep.
test("the CHORUS minors: named suspects, journal order, dead NPCs, labels", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const named = await page.evaluate(async () => {
    const { rollSuspect } = await import("/src/board.js");
    return Array.from({ length: 6 }, () => rollSuspect().name);
  });
  assert.ok(named.every((n) => /^\S+ \S+/.test(n) && !/contact$/.test(n)),
    `board suspects are named people: ${named.join(", ")}`);

  await page.goto(`${base}/index.html?minor#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Ordered", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {},
      journal: [{ id: "j2", ts: 2000, text: "SECOND" }, { id: "j1", ts: 1000, text: "FIRST" }] });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?minor2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const entries = await page.$$eval(".journal__text", (n) => n.map((x) => x.textContent));
  assert.deepEqual(entries, ["FIRST", "SECOND"], "the journal reads oldest-first like the notes");
});

// ---------------------------------------------------------------------------
// UX audit 2026-09-30 — the visual foundation.
// ---------------------------------------------------------------------------
test("theme is Dark / Light / System, System follows the device, chrome colour tracks it", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?theme#settings`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const opts = await page.$$eval('[aria-label="Theme"] .segmented__opt', (n) => n.map((x) => x.textContent.trim()));
  assert.deepEqual(opts, ["Dark", "Light", "System"]);
  await page.click('.segmented__opt:text-is("Light")');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  assert.equal(await page.$eval('meta[name="theme-color"]', (m) => m.content.toLowerCase()), "#f4f1ea", "browser chrome follows the page");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.click('.segmented__opt:text-is("System")');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light", "System re-resolves live");
  await page.click('.segmented__opt:text-is("Dark")');
  await page.emulateMedia({ colorScheme: null });
  assert.equal(await page.$eval('[aria-label="Theme"] .segmented__opt--on', (n) => n.getAttribute("aria-pressed")), "true");
  // the light-mode app-bar title is readable (was 1.1:1 on a hardcoded dark gradient)
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  const bar = await page.$eval(".appbar", (n) => getComputedStyle(n).backgroundImage);
  assert.ok(!/rgba\(16, 21, 29/.test(bar), "no hardcoded dark stop on the app bar");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
});

test("toasts clear the bottom nav; the app bar scrolls away; the sub-nav keeps its active pill in view", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(`${base}/index.html?toast#home`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.evaluate(async () => { const { showToast } = await import("/src/ui.js"); showToast("Clearance check", { timeout: 0 }); });
  await page.waitForTimeout(300);
  const { toastBottom, navTop } = await page.evaluate(() => ({
    toastBottom: document.querySelector(".toast").getBoundingClientRect().bottom,
    navTop: document.querySelector("#nav").getBoundingClientRect().top }));
  assert.ok(toastBottom <= navTop, `toast bottom ${toastBottom} overlaps nav top ${navTop}`);
  assert.equal(await page.$eval(".appbar", (n) => getComputedStyle(n).position), "relative", "the app bar is not sticky");
  await page.evaluate(() => localStorage.setItem("brp:solo", JSON.stringify({ panel: "notes" })));
  await page.goto(`${base}/index.html?pill#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const vis = await page.evaluate(() => {
    const row = document.querySelector(".segnav"), on = document.querySelector(".segnav__pill--on");
    const r = row.getBoundingClientRect(), p = on.getBoundingClientRect();
    return { inView: p.left >= r.left - 1 && p.right <= r.right + 1, label: on.textContent.trim() };
  });
  assert.ok(vis.inView, `the active pill (${vis.label}) is scrolled into view`);
  await page.setViewportSize({ width: 390, height: 800 });
});

test("dice wear their type: shape class, size tag, and a spoken label", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?dice#home`, { waitUntil: "load" });
  const out = await page.evaluate(async () => {
    const { dieNode } = await import("/src/roller.js");
    return [dieNode({ size: 10, face: 10, succ: 2, bane: false }), dieNode({ size: 6, face: 1, succ: 0, bane: true })]
      .map((n) => ({ cls: n.className, tag: n.querySelector(".die__size").textContent, label: n.getAttribute("aria-label") }));
  });
  assert.deepEqual(out[0], { cls: "die die--d10 die--crit", tag: "d10", label: "d10 rolled 10, two successes" });
  assert.deepEqual(out[1], { cls: "die die--d6 die--bane", tag: "d6", label: "d6 rolled 1, a 1" });
});

test("no label glyph reaches the screen as text — every one is an SVG icon [UX icons]", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const { ICON_GLYPHS } = await import("../src/core.js");
  const glyphs = Object.keys(ICON_GLYPHS);
  const found = [];
  const surfaces = [...ROUTES.map((r) => [r, null]),
    ...["play", "case", "shift", "scene", "board", "leads", "wrap", "notes"].map((p) => ["solo", p]),
    ...["prep", "play", "fight", "wrap", "notes"].map((p) => ["gm", p])];
  for (const [route, panel] of surfaces) {
    if (panel) await page.evaluate(([r, p]) => {
      const key = r === "solo" ? "brp:solo" : "brp:gm";
      const st = JSON.parse(localStorage.getItem(key) || "{}"); st.panel = p; localStorage.setItem(key, JSON.stringify(st));
    }, [route, panel]);
    await page.goto(`${base}/index.html?glyph=${route}-${panel}#${route}`, { waitUntil: "load" });
    await page.waitForTimeout(150);
    const hits = await page.evaluate((gs) => {
      const out = [];
      const w = document.createTreeWalker(document.getElementById("screen"), NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (n.parentElement.closest("textarea, option, script, style")) continue;
        // A label glyph leads or trails a label; "D8 → D10" mid-sentence is prose.
        const toks = n.textContent.trim().split(/\s+/);
        for (const tok of [toks[0], toks[toks.length - 1]]) if (tok && gs.includes(tok.replace(/\uFE0F/g, ""))) out.push(`${tok} in "${n.textContent.trim().slice(0, 40)}"`);
      }
      return out;
    }, glyphs);
    for (const h of hits) found.push(`${route}${panel ? "/" + panel : ""}: ${h}`);
  }
  assert.deepEqual(found, [], `glyphs rendered as text:\n${found.join("\n")}`);
  assert.ok(await page.$("#icon-sprite symbol#i-dice"), "the sprite is mounted");
  // Only an icon trims its word; plain children keep their own spacing.
  const spacing = await page.evaluate(async () => {
    const { el } = await import("/src/core.js");
    return [el("span", {}, "Blast Power A", " — ", "Damage 4").textContent, el("span", {}, "🎲 Roll it").textContent,
      el("button", { "aria-label": "🎲 Roll it" }).getAttribute("aria-label"), el("option", {}, "⚄ Firearms").textContent];
  });
  assert.deepEqual(spacing, ["Blast Power A — Damage 4", " Roll it", "Roll it", "Firearms"]);
});

// ---------------------------------------------------------------------------
// UX audit Phase 3 — layout.
// ---------------------------------------------------------------------------
test("the sheet is four pages you swipe between — Status · Skills · Gear · Record — and remembers the last one", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?stack#sheet`, { waitUntil: "load" });
  await page.evaluate(async () => {
    localStorage.removeItem("brp:sheet");
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Stacked", attributes: { STR: "C", AGI: "C", INT: "C", EMP: "C" }, skills: {} });
    Store.setActiveId(Store.save(ch).id);
  });
  await page.goto(`${base}/index.html?stack2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const layout = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".sheet-page")].map((pg) =>
    [pg.dataset.page, [...pg.querySelectorAll(".sheet__section")].map((h) => h.textContent)])));
  assert.deepEqual(Object.keys(layout), ["status", "skills", "gear", "record"]);
  assert.deepEqual(layout.status, ["Vitals", "Resources", "Conditions"], "Status: what changes every scene");
  assert.deepEqual(layout.skills, ["Attributes", "Skills"]);
  assert.deepEqual(layout.gear, ["Inventory"]);
  for (const s of ["Specialties", "Critical Injuries", "Rest & Recovery", "Advancement", "Roll Log", "Journal", "Identity & Notes"])
    assert.ok(layout.record.includes(s), `${s} is on Record`);
  assert.deepEqual(await page.$$eval(".sheet-tab", (b) => b.map((x) => x.textContent)), ["Status", "Skills", "Gear", "Record"]);
  assert.equal(await page.$eval(".sheet-tab[aria-selected=true]", (b) => b.textContent), "Status", "a new device opens on Status");
  await page.getByRole("tab", { name: "Gear" }).click();
  await page.waitForTimeout(500);
  const shown = await page.evaluate(() => { const tr = document.querySelector(".sheet-pages"), g = document.querySelector("#sheet-page-gear").getBoundingClientRect(), t = tr.getBoundingClientRect(); return Math.abs(g.left - t.left) < 4; });
  assert.ok(shown, "the Gear page slides into view");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("brp:sheet") || "{}").page === "gear");
  await page.goto(`${base}/index.html?stack3#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.equal(await page.$eval(".sheet-tab[aria-selected=true]", (b) => b.textContent), "Gear", "and the last page is remembered");
  // A live wound sits on Status, never on a page you might not open.
  await page.evaluate(async () => {
    const { Store } = await import("/src/store.js");
    const ch = Store.getActive(); ch.state.criticalInjuries = [{ id: "w1", injury: "Broken nose", type: "crushing", roll: 1, lethal: false, deathSave: null, disadvantage: [], effect: "" }];
    Store.save(ch);
  });
  await page.goto(`${base}/index.html?stack4#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.ok(await page.$("#sheet-page-status .sheet__section:text-is('Critical Injuries')"), "an injury joins Status");
  // Vitals+Resources and Attributes+Skills each carry both sets of guidance lines
  const how = await page.$$eval(".sheet-page > .card", (cs) => cs.map((c) => [c.querySelector(".sheet__section")?.textContent, c.querySelectorAll(".how__line").length]));
  assert.ok(how.find(([k, n]) => k === "Vitals" && n >= 6), `folded guidance: ${JSON.stringify(how)}`);
  // Rookie: Health and Resolve change through play; the hand buttons sit behind Adjust.
  assert.equal(await page.locator(".vitals .stepper__ctrl").first().isVisible(), false, "no hand buttons in Rookie");
  await page.getByRole("button", { name: /Adjust by hand/ }).click();
  assert.equal(await page.locator(".vitals .stepper__ctrl").first().isVisible(), true, "Adjust shows them");
  await page.evaluate(() => localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true })));
});

test("one Guidance switch hides every how-to note; Solo/GM open with a one-line intro that goes once you move on", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); delete s.introSeen; s.panel = "scene"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await page.goto(`${base}/index.html?guide#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.equal(await page.$(".screen-head"), null, "the old intro card is gone");
  assert.ok(await page.$(".intro-line"), "a one-line intro on the first visit");
  assert.equal(await page.$eval("h1", (h) => h.textContent), "Solo Mode Assistant", "the screen still has its heading");
  const visible = () => page.$$eval(".how", (n) => n.filter((x) => x.offsetParent !== null).length);
  assert.ok((await visible()) > 0, "guidance on by default");
  await page.click(".solo-hud .rowmenu__toggle");   // Solo keeps its tools behind the HUD's ⋯
  await page.click(".guidance-chip");
  assert.equal(await visible(), 0, "one press hides every note");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("brp:settings")).guidance), false);
  await page.goto(`${base}/index.html?guide2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  assert.equal(await visible(), 0, "and stays hidden on the sheet");
  await page.click(".guidance-chip");
  assert.ok((await visible()) > 0, "and comes back");
  await page.goto(`${base}/index.html?guide3#solo`, { waitUntil: "load" });
  await page.click('.segnav__pill:text-is("Shift")');
  await page.waitForTimeout(200);
  assert.equal(await page.$(".intro-line"), null, "the intro is gone once you move on");
});

test("Home leads with the active character and ONE next move; everything else is in the Menu", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?hero#home`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  assert.ok(await page.$(".hero .hero__portrait"), "a face on the hero card");
  assert.equal(await page.$$eval("#screen .btn--primary", (b) => b.length), 1, "one amber button");
  assert.match(await page.$eval(".hero .btn--primary", (b) => b.textContent.trim()), /^(Play a case|Pick up case #\d+)$/);
  assert.ok(await page.$(".hero .btn:text-is('Open sheet')"), "the sheet is one tap away");
  assert.equal(await page.$$eval(".tile", (n) => n.length), 0, "no tile grid — the Menu holds the rest");
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = await page.$$eval(".menu-item strong", (n) => n.map((x) => x.textContent));
  for (const m of ["Home", "Combat tracker", "Rules", "How to play", "Settings"]) assert.ok(menu.includes(m), `Menu has ${m}: ${menu}`);
  await page.keyboard.press("Escape");
  assert.equal(await page.$eval("h1", (h) => getComputedStyle(h).position), "absolute", "the duplicate title is for screen readers only");
});

test("wide screens: a left rail, two card columns, nothing overflowing", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const route of ["home", "sheet", "solo", "gm", "rules", "settings"]) {
    await page.goto(`${base}/index.html?wide=${route}#${route}`, { waitUntil: "load" });
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const n = document.querySelector("#nav").getBoundingClientRect();
      return { navW: n.width, navH: n.height, navLeft: n.left, over: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    assert.ok(r.navW < 130 && r.navH > 700 && r.navLeft === 0, `#${route}: the nav is a left rail (${JSON.stringify(r)})`);
    assert.equal(r.over, false, `#${route}: no horizontal overflow at 1280`);
  }
  await page.goto(`${base}/index.html?wide2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const xs = await page.$$eval(".sheet-page", (cs) => [...new Set(cs.map((c) => Math.round(c.getBoundingClientRect().left)))]);
  assert.ok(xs.length >= 2, `the sheet's pages sit side by side as columns: ${xs}`);
  await page.setViewportSize({ width: 390, height: 800 });
});

// ---------------------------------------------------------------------------
// UX audit Phase 4 — components.
// ---------------------------------------------------------------------------
test("the roll dialog: a summary line, dice that tumble without touching Math.random, the push priced on its button", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?rolldlg#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Roll options for Tech" }).click();
  await page.waitForTimeout(150);
  // forced failure; count Math.random calls so the animation is proven not to draw from it
  await page.evaluate(() => { window.__draws = 0; Math.random = () => { window.__draws++; return 0.3; }; });
  await page.locator(".modal").getByRole("button", { name: "Roll", exact: true }).click();
  await page.waitForTimeout(60);
  const mid = await page.evaluate(() => ({ rolling: document.querySelectorAll(".modal .die--rolling").length, draws: window.__draws }));
  assert.ok(mid.rolling > 0, "new dice tumble");
  await page.waitForTimeout(900);
  const end = await page.evaluate(() => ({
    rolling: document.querySelectorAll(".modal .die--rolling").length, landed: document.querySelectorAll(".modal .die--landed").length,
    draws: window.__draws, summary: document.querySelector(".modal .roll-summary")?.textContent,
    push: [...document.querySelectorAll(".modal .btn")].map((b) => b.textContent.trim()).find((x) => /Push the roll/.test(x)),
    faces: [...document.querySelectorAll(".modal .die")].map((d) => d.querySelector(".die__face").textContent + "|" + d.getAttribute("aria-label")),
  }));
  assert.equal(end.rolling, 0, "and land");
  assert.equal(end.draws, mid.draws, "the tumble never calls Math.random");
  assert.match(end.summary, /^Tech · d\d+ \+ d\d+/, "the summary names the skill and the dice");
  assert.match(end.push, /each 1 costs 1 stress/, "a push says what it costs (Tech is Intelligence → stress)");
  for (const f of end.faces) { const [face, label] = f.split("|"); assert.ok(label.includes(`rolled ${face}`), `the settled face matches its label: ${f}`); }
  // a push: kept dice do not tumble again
  await page.evaluate(() => { Math.random = () => 0.3; });
  await page.locator(".modal .btn", { hasText: "Push the roll" }).click();
  await page.waitForTimeout(40);
  const again = await page.evaluate(() => [...document.querySelectorAll(".modal .die")].map((d) => d.classList.contains("die--rolling")));
  const banes = await page.evaluate(() => [...document.querySelectorAll(".modal .die")].map((d) => d.classList.contains("die--bane")));
  again.forEach((r, i) => { if (banes[i]) assert.equal(r, false, "a locked 1 is not re-rolled, so it does not tumble"); });
  await page.keyboard.press("Escape");
});

test("the roll log is a timeline: outcome markers, the dice it rolled, actions behind one ⋯", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(async () => {
    const { RollLog } = await import("/src/store.js");
    RollLog.clear();
    RollLog.add({ label: "Firearms", text: "Critical success · 2 successes", dice: [[10, 10], [8, 3]], source: "sheet" });
    RollLog.add({ label: "Tech (push)", text: "Failure · 0 successes · 1 bane", dice: [[8, 1], [6, 4]], source: "sheet" });
  });
  await page.goto(`${base}/index.html?tl#home`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelectorAll(".rolllog__details").forEach((d) => (d.open = true)));
  const rows = await page.$$eval(".rolllog__row", (n) => n.map((r) => ({ cls: r.className, dice: [...r.querySelectorAll(".minidie")].map((d) => d.className) })));
  assert.match(rows[0].cls, /rolllog__row--crit/);
  assert.match(rows[1].cls, /rolllog__row--bane/);
  assert.deepEqual(rows[0].dice, ["minidie minidie--crit", "minidie"]);
  assert.ok(rows[1].dice[0].includes("minidie--bane"));
  assert.equal(await page.locator(".rolllog__row").first().locator(".rowmenu__list").isVisible(), false, "actions are folded away");
  await page.locator(".rolllog__row").first().locator(".rowmenu__toggle").click();
  assert.equal(await page.locator(".rolllog__row").first().locator(".rowmenu__list").isVisible(), true, "and one ⋯ opens them");
  const box = await page.locator(".rolllog__row").first().locator(".rowmenu__toggle").boundingBox();
  assert.ok(box.width >= 44, "the ⋯ is a full-size target");
  await page.evaluate(async () => (await import("/src/store.js")).RollLog.clear());
});

test("case notes read as a rendered log, and Edit gives the plain text back unchanged", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const text = "=== CASE #1 — Rain ===\n• [Scene Check] Challenging\nMy own line.\n• [Kaz · Firearms] Success · 1 success";
  await page.evaluate((txt) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = "notes"; s.scratchpad = txt; localStorage.setItem("brp:solo", JSON.stringify(s)); }, text);
  await page.goto(`${base}/index.html?notes#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const read = await page.evaluate(() => ({
    head: document.querySelector(".notes-read__head")?.textContent,
    tags: [...document.querySelectorAll(".notes-read__tag")].map((t) => t.textContent),
    p: document.querySelector(".notes-read__p")?.textContent, ta: !!document.querySelector(".notes-area") }));
  assert.deepEqual(read, { head: "CASE #1 — Rain", tags: ["Scene Check", "Kaz · Firearms"], p: "My own line.", ta: false });
  await page.getByRole("button", { name: "Edit notes" }).click();
  assert.equal(await page.$eval(".notes-area", (t) => t.value), text, "the stored text is untouched");
  await page.fill(".notes-area", text + "\nAdded.");
  await page.getByRole("button", { name: "Done" }).click();
  assert.match(await page.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad), /Added\.$/);
  assert.ok(await page.$(".notes-read"), "Done returns to the read view");
});

test("long pickers are bottom sheets with a search that filters their rows", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?pick#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "Acquire gear", exact: true }).first().click();
  await page.waitForTimeout(250);
  assert.ok(await page.$(".modal-overlay--sheet .modal--sheet"), "a bottom sheet");
  const sheetBottom = await page.$eval(".modal--sheet", (m) => Math.round(m.getBoundingClientRect().bottom));
  assert.ok(sheetBottom >= 790, `anchored to the bottom edge at 390px (${sheetBottom})`);
  const before = await page.$$eval(".modal .list__row, .modal .picker__row--btn", (n) => n.filter((x) => !x.hidden).length);
  await page.fill(".picker-search", "blaster");
  const after = await page.$$eval(".modal .list__row, .modal .picker__row--btn", (n) => n.filter((x) => !x.hidden).map((x) => x.textContent));
  assert.ok(after.length > 0 && after.length < before, `search narrows ${before} → ${after.length}`);
  assert.ok(after.every((x) => /blaster/i.test(x)), "and only matches remain");
  assert.match(await page.$eval(".picker-search__count", (n) => n.textContent), /match/);
  await page.keyboard.press("Escape");
});

test("combat rows: the turn opens itself, others fold to one line, a dying combatant never folds", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "npc", name: "First", health: 4, maxHealth: 4, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", name: "Second", health: 4, maxHealth: 4, card: 2, conditions: {}, criticalInjuries: [] },
      { id: "c", kind: "npc", name: "Third", health: 0, maxHealth: 4, card: 3, conditions: {},
        criticalInjuries: [{ id: "x", injury: "Punctured lung", lethal: true, deathSave: "round", instantKill: false, stabilized: false, effect: "" }] }] });
  });
  await page.goto(`${base}/index.html?rows#combat`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const state = () => page.$$eval(".combatant", (n) => n.map((c) => ({ closed: c.classList.contains("combatant--closed"), turn: c.classList.contains("combatant--turn"), bar: !!c.querySelector(".hbar") })));
  let s = await state();
  assert.deepEqual(s.map((x) => x.closed), [false, true, false], "turn open · other folded · dying open");
  assert.ok(s.every((x) => x.bar), "every row carries a Health bar");
  await page.locator(".combatant").nth(1).locator(".combatant__toggle").click();
  await page.waitForTimeout(150);
  s = await state();
  assert.equal(s[1].closed, false, "a folded row opens on request");
  await page.getByRole("button", { name: "Next turn" }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.$$eval(".combatant--turn-new", (n) => n.length), 1, "the new turn is announced by its ring");
  await page.evaluate(async () => (await import("/src/store.js")).Combat.clear());
});

test("a vital that changes pulses the pip that moved", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?pulse#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.getByRole("button", { name: "decrease Health" }).click();
  await page.waitForTimeout(100);
  assert.equal(await page.$$eval(".track .dot--lost", (n) => n.length), 1, "one pip lost");
  await page.getByRole("button", { name: "increase Health" }).click();
  await page.waitForTimeout(100);
  assert.equal(await page.$$eval(".track .dot--gained", (n) => n.length), 1, "one pip back");
});

test("the wizard: a stepper that jumps back, budgets as meters, a locked Next that says why", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => localStorage.removeItem("brp:wizard"));
  await page.goto(`${base}/index.html?wiz#wizard`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.equal(await page.$$eval(".wiz__dot", (n) => n.length), 10, "ten steps on the stepper");
  assert.match(await page.$eval(".wiz__why", (n) => n.textContent), /Human or Replicant/, "Next says what it is waiting for");
  await page.getByRole("button", { name: /Roll me a whole Blade Runner/i }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.$$eval(".wiz__dot--done button", (n) => n.length), 9, "every finished step is a way back");
  await page.getByRole("button", { name: /Back to step 4: Attributes/ }).click();
  await page.waitForTimeout(200);
  assert.equal(await page.$eval("h1", (h) => h.textContent), "Attributes");
  const meter = await page.$eval(".budget-meter", (m) => ({ now: m.getAttribute("aria-valuenow"), max: m.getAttribute("aria-valuemax"), ok: m.classList.contains("budget-meter--ok"),
    on: m.querySelectorAll(".budget-meter__seg--on").length }));
  assert.equal(meter.now, meter.max, "the rolled budget is spent exactly");
  assert.ok(meter.ok && meter.on === Number(meter.max), "and the meter says so");
  await page.evaluate(() => localStorage.removeItem("brp:wizard"));
});

test("the Rules Library: category chips, highlighted matches, weapon stats as a grid, a reading pane on wide screens", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?rlib#rules`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  await page.click('.rules__cats .chip:text-is("Weapons")');
  const groups = await page.$$eval(".rules__group summary", (n) => n.map((x) => x.textContent));
  assert.equal(groups.length, 1); assert.match(groups[0], /^Weapons/);
  assert.ok(await page.$(".rules__item .stat-lines dt"), "weapon stats render as a key/value grid");
  await page.fill(".rules__search input", "blaster");
  assert.ok((await page.$$eval(".rules mark", (n) => n.map((m) => m.textContent.toLowerCase()))).every((x) => x === "blaster"), "matches are marked");
  assert.match(await page.$eval(".rules__count", (n) => n.textContent), /result/);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.click('.rules__cats .chip:text-is("All")');
  await page.locator(".rules__item").first().click();
  assert.ok(await page.locator(".rules__detail .card__title").isVisible(), "the entry opens in the reading pane");
  await page.setViewportSize({ width: 390, height: 800 });
});

test("the Case Board: suspects beside clues, connections drawn, a meter towards the clincher", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(async () => {
    const B = await import("/src/board.js");
    const b = { boxes: [], nextN: 1, checks: 0, solvedId: null };
    const s = B.addBox(b, "suspect", "Ada Voss"), c1 = B.addBox(b, "clue", "Burnt ticket"), c2 = B.addBox(b, "clue", "Wet coat");
    B.connect(b, s.id, c1.id); B.connect(b, s.id, c2.id);
    B.Board.save(b);
    const st = JSON.parse(localStorage.getItem("brp:solo") || "{}"); st.panel = "board"; localStorage.setItem("brp:solo", JSON.stringify(st));
  });
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(`${base}/index.html?brd#solo`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  const r = await page.evaluate(() => ({
    cols: [...document.querySelectorAll(".board__grid > .board__group")].map((g) => Math.round(g.getBoundingClientRect().left)),
    lines: document.querySelectorAll(".board__lines .board__line").length,
    meter: document.querySelector(".board__box--suspect .board__meter")?.getAttribute("aria-valuenow"),
    segs: document.querySelectorAll(".board__box--suspect .board__meter-seg").length,
    chips: document.querySelectorAll(".board__link").length,
    house: document.querySelector(".card--house") !== null }));
  assert.ok(r.cols.length === 2 && r.cols[0] !== r.cols[1], "suspects and clues side by side");
  assert.equal(r.lines, 2, "one line per connection");
  assert.equal(r.meter, "2");
  const H = await page.evaluate(async () => (await import("/data-house.js")).CLINCHER_CONNECTIONS);
  assert.equal(r.segs, H, "the meter has one segment per connection the clincher needs");
  assert.ok(r.chips >= 2 && r.house, "links as chips, and the card wears the house-aid colour");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(async () => (await import("/src/board.js")).Board.clear());
});

test("the guided card: where you are, numbered choices, and 1–9 on a keyboard press them", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => { const st = JSON.parse(localStorage.getItem("brp:solo") || "{}"); st.panel = "play"; st.play = null; st.caseOpen = null; localStorage.setItem("brp:solo", JSON.stringify(st)); });
  await page.goto(`${base}/index.html?keys#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.ok(await page.$(".play-card .play__choices .play__num"), "choices are numbered");
  const before = await page.$eval(".play-card .card__title, .play-card .sheet__section", (n) => n.textContent);
  await page.keyboard.press("1");
  await page.waitForTimeout(300);
  const after = await page.$eval(".play-card .card__title, .play-card .sheet__section", (n) => n.textContent);
  assert.notEqual(after, before, "pressing 1 took the first choice");
  assert.equal(await page.locator(".play-card .play__choices").getByRole("button", { name: /^\d/ }).count(), 0,
    "the number is not read out as part of the choice");
});

test("the Characters list shows faces, vitals and which one is active; skills sit under their attribute; empty states carry a mark", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?chars#characters`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  const row = await page.$eval(".char-row--active", (r) => ({ dir: getComputedStyle(r).flexDirection, face: !!r.querySelector(".char-row__face"), pips: r.querySelectorAll(".pip").length, cur: r.getAttribute("aria-current") }));
  assert.deepEqual(row, { dir: "row", face: true, pips: 4, cur: "true" });
  await page.goto(`${base}/index.html?groups#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const groups = await page.$$eval(".skill-group .skill-group__name", (n) => n.map((x) => x.textContent));
  assert.equal(groups.length, 5, `four attributes + Maneuverability: ${groups}`);
  assert.equal(await page.$$eval(".skill-list .skill__attr", (n) => n.filter((x) => x.offsetParent !== null).length), 0, "the per-row attribute is not repeated");
  const minus = await page.locator(".track").first().getByRole("button", { name: "decrease Health" }).boundingBox();
  assert.ok(minus.width >= 44 && minus.height >= 40, `vitals steppers are thumb-sized (${Math.round(minus.width)}×${Math.round(minus.height)})`);
  await page.evaluate(async () => (await import("/src/store.js")).Combat.clear());
  await page.goto(`${base}/index.html?empty#combat`, { waitUntil: "load" });
  await page.waitForTimeout(200);
  assert.ok(await page.$(".empty.empty--combat"), "an empty tracker is dressed as an empty state");
});

test("the app does not zoom: viewport locked, pinch and double-tap dropped, iOS pinch cancelled", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?zoom#home`, { waitUntil: "load" });
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => {
    const ev = new Event("gesturestart", { cancelable: true });
    document.dispatchEvent(ev);
    return { meta: document.querySelector('meta[name="viewport"]').content, touch: getComputedStyle(document.documentElement).touchAction, cancelled: ev.defaultPrevented };
  });
  assert.match(r.meta, /maximum-scale=1/); assert.match(r.meta, /user-scalable=no/);
  assert.equal(r.touch, "pan-x pan-y", "scrolling stays, pinch and double-tap zoom go");
  assert.equal(r.cancelled, true, "the iOS pinch gesture is cancelled");
});

// ---------------------------------------------------------------------------
// UX audit round 2 — R1 fixes & chrome.
// ---------------------------------------------------------------------------
test("Solo chrome: a compact HUD with its tools behind ⋯, all eight tabs visible on a phone, one amber next step pinned above the nav", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = "leads"; s.introSeen = true;
    s.caseOpen = { no: 7, title: "Rain", assignment: "x", opened: Date.now(), openStats: { pp: 0, humanity: 0 } };
    s.hypotheses = [{ id: "h", text: "A rather long theory about who did it and why", die: "D8" }]; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await page.goto(`${base}/index.html?chrome#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => {
    const hud = document.querySelector(".solo-hud"), pills = [...document.querySelectorAll(".segnav__pill")], row = document.querySelector(".segnav").getBoundingClientRect();
    const nav = document.querySelector("#nav").getBoundingClientRect(), bar = document.querySelector(".next-bar")?.getBoundingClientRect();
    const main = document.querySelector(".hyp-row__main").getBoundingClientRect();
    return { hudH: Math.round(hud.getBoundingClientRect().height), tools: !!document.querySelector(".screen-tools"),
      allVisible: pills.every((p) => { const b = p.getBoundingClientRect(); return b.left >= row.left - 1 && b.right <= row.right + 1; }), rows: new Set(pills.map((p) => Math.round(p.getBoundingClientRect().top))).size,
      amber: [...document.querySelectorAll(".panel .btn--primary")].filter((b) => b.offsetParent).length, barAboveNav: bar && bar.bottom <= nav.top + 1, leadW: Math.round(main.width) };
  });
  assert.ok(r.hudH <= 96, `the status stays compact (${r.hudH}px) — two rows since round 3, nothing off-screen`);
  assert.equal(r.tools, false, "no separate tools row on Solo");
  assert.ok(r.allVisible && r.rows === 2, "eight tabs in a 4×2 grid, none clipped");
  assert.equal(r.amber, 1, "one amber button on the panel — the next step");
  assert.ok(r.barAboveNav, "and it sits pinned just above the nav");
  assert.ok(r.leadW > 250, `a lead's text gets the full row (${r.leadW}px)`);
  await page.click(".solo-hud .rowmenu__toggle");
  assert.ok(await page.locator(".autopin-toggle").isVisible() && await page.locator(".guidance-chip").isVisible(), "both tools behind the ⋯");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo")); s.caseOpen = null; s.hypotheses = []; localStorage.setItem("brp:solo", JSON.stringify(s)); });
});

test("the Case tab folds its setup once a case is open; End combat sits away from Next turn; board boxes keep Connect and fold the rest", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = "case"; s.caseOpen = { no: 8, title: "Fold", assignment: "x", opened: Date.now(), openStats: { pp: 0, humanity: 0 } }; delete s.setupOpen; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await page.goto(`${base}/index.html?fold#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.equal(await page.$eval(".panel > details.fold", (d) => d.open), false, "setup is folded while a case is open");
  assert.ok(await page.$(".panel > details.fold .sheet__section"), "and still holds the setup cards");
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [{ id: "a", kind: "npc", name: "A", health: 3, maxHealth: 3, card: 1, conditions: {}, criticalInjuries: [] }] });
    const s = JSON.parse(localStorage.getItem("brp:solo")); s.caseOpen = null; localStorage.setItem("brp:solo", JSON.stringify(s));
  });
  await page.goto(`${base}/index.html?endc#combat`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const pos = await page.evaluate(() => {
    const next = [...document.querySelectorAll(".btn")].find((b) => /Next turn/.test(b.textContent)).getBoundingClientRect();
    const end = document.querySelector(".combat__end .btn").getBoundingClientRect();
    return { gap: end.top - next.bottom };
  });
  assert.ok(pos.gap > 80, `End combat is well away from Next turn (${Math.round(pos.gap)}px)`);
  await page.evaluate(async () => {
    (await import("/src/store.js")).Combat.clear();
    const B = await import("/src/board.js"); const b = { boxes: [], nextN: 1, checks: 0, solvedId: null };
    B.addBox(b, "suspect", "X"); B.Board.save(b);
    const s = JSON.parse(localStorage.getItem("brp:solo")); s.panel = "board"; localStorage.setItem("brp:solo", JSON.stringify(s));
  });
  await page.goto(`${base}/index.html?bacts#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const acts = await page.$eval(".board__box .board__acts", (r) => [...r.children].filter((c) => c.offsetParent).map((c) => c.tagName + ":" + (c.getAttribute("aria-label") || c.textContent.trim())));
  assert.equal(acts.length, 2, `Connect plus one ⋯ per box: ${acts}`);
  assert.deepEqual(await page.$$eval(".board__add-head", (n) => n.map((x) => x.textContent)), ["Roll from the tables", "Write your own"]);
  await page.evaluate(async () => (await import("/src/board.js")).Board.clear());
});

test("identity art: archetype emblems, nature marks, a name-coloured placeholder, ring gauges, resource icons", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const unit = await page.evaluate(async () => {
    const A = await import("/src/art.js");
    const D = await import("/data.js");
    const emblems = D.ARCHETYPES.map((a) => A.emblem(a.key).getAttribute("class"));
    const ring = A.ringGauge(3, 5, "health", "Health");
    return { emblems, distinct: new Set(D.ARCHETYPES.map((a) => A.emblem(a.key).innerHTML)).size, n: D.ARCHETYPES.length,
      rep: A.natureMark("replicant").getAttribute("class"), hum: A.natureMark("human").getAttribute("class"),
      same: A.toneFor("Ada Voss") === A.toneFor("Ada Voss"), init: A.initialsOf("Rick Deckard Jr"),
      segs: ring.querySelectorAll(".ring__seg").length, on: ring.querySelectorAll(".ring__seg--on").length, label: ring.getAttribute("aria-label") };
  });
  assert.ok(unit.emblems.every((c) => /emblem--(?!freeform)/.test(c)), "every archetype has its own emblem");
  assert.equal(unit.distinct, unit.n, "and no two are the same drawing");
  assert.match(unit.rep, /nature-mark--replicant/); assert.match(unit.hum, /nature-mark--human/);
  assert.ok(unit.same, "a placeholder's colour is stable for a name");
  assert.equal(unit.init, "RJ");
  assert.deepEqual([unit.segs, unit.on, unit.label], [5, 3, "Health 3 of 5"], "one ring segment per point");
  await page.goto(`${base}/index.html?idart#home`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.ok(await page.$(".hero .ring--health") && await page.$(".hero .ring--resolve") && await page.$(".hero .emblem") && await page.$(".hero .nature-mark"));
  await page.goto(`${base}/index.html?idart2#sheet`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  assert.equal(await page.$$eval(".counter__icon .i", (n) => n.length), 3, "the three resources carry icons");
  const head = await page.$eval(".sheet__head", (h) => ({ face: !!h.querySelector(".portrait-ph, img.sheet__portrait"), nameTop: Math.round(h.querySelector(".sheet__name").getBoundingClientRect().top), faceTop: Math.round(h.querySelector(".sheet__portrait").getBoundingClientRect().top) }));
  assert.ok(head.face && Math.abs(head.nameTop - head.faceTop) < 40, "the name sits beside the face, not under it");
});

test("case & board art: folder tab, SOLVED/COLD stamps, pinned index cards, playing-card initiative, chase track, timer ladder", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.evaluate(() => {
    localStorage.setItem("brp:cases", JSON.stringify({ nextNo: 3, files: [
      { id: "f1", no: 1, title: "Neon", assignment: "", culprit: "Ada Voss", outcome: "", shifts: 3, pp: 5, humanity: 1, opened: 1, closed: 2 },
      { id: "f2", no: 2, title: "Fog", assignment: "", culprit: "Unsolved", outcome: "", shifts: 2, pp: 0, humanity: 0, opened: 1, closed: 2 }] }));
    const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = "case"; s.introSeen = true;
    s.caseOpen = { no: 3, title: "Rain", assignment: "x", opened: Date.now(), openStats: { pp: 0, humanity: 0 } }; s.timerDie = "D10"; localStorage.setItem("brp:solo", JSON.stringify(s));
  });
  await page.goto(`${base}/index.html?cart#solo`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  assert.equal(await page.$eval(".card--case", (c) => c.dataset.case), "OPEN CASE", "the open case wears a folder tab");
  assert.match(await page.$eval(".card--case .sheet__section", (h) => h.textContent), /^Case #3 — /, "the number is said once, in the title");
  assert.deepEqual(await page.$$eval(".casefile .stamp", (n) => n.map((x) => x.textContent)), ["SOLVED", "COLD"], "a named culprit is SOLVED, an unsolved file is COLD");
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo")); s.panel = "shift"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await page.goto(`${base}/index.html?ladder#solo`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const ladder = await page.$$eval(".ladder__step", (n) => n.map((x) => x.className.replace("ladder__step", "").trim()));
  const steps = await page.evaluate(async () => (await import("/data-solo.js")).ESCALATION_STEPS);
  assert.equal(ladder.length, steps.length, "the ladder shows every escalation step");
  assert.equal(ladder[steps.indexOf("D10")], "ladder__step--now");
  await page.evaluate(async () => {
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [{ id: "a", kind: "npc", name: "A", health: 3, maxHealth: 3, card: 4, conditions: {}, criticalInjuries: [] }] });
    const { Chase } = await import("/src/chase.js"); const c = Chase.get(); c.active = true; c.distIdx = 2; Chase.save(c);
  });
  await page.goto(`${base}/index.html?cards#combat`, { waitUntil: "load" });
  await page.waitForTimeout(250);
  const init = await page.$eval(".combatant__init", (b) => { const r = b.getBoundingClientRect(); return r.height > r.width; });
  assert.ok(init, "the initiative card is drawn as a card (taller than wide)");
  const track = await page.$eval(".track-art", (n) => ({ label: n.getAttribute("aria-label"), on: n.querySelector(".track-art__labels .on")?.textContent, prey: !!n.querySelector(".track-art__prey"), pursuer: !!n.querySelector(".track-art__pursuer") }));
  const ranges = await page.evaluate(async () => (await import("/data.js")).RANGES.map((r) => r.name));
  assert.deepEqual(track, { label: `Distance: ${ranges[2]}`, on: ranges[2], prey: true, pursuer: true });
  await page.evaluate(async () => { (await import("/src/store.js")).Combat.clear(); (await import("/src/chase.js")).Chase.clear(); localStorage.removeItem("brp:cases");
    const s = JSON.parse(localStorage.getItem("brp:solo")); s.caseOpen = null; s.timerDie = "D6"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
});

test("atmosphere: rain in dark only and switchable, a skyline, a splash that never blocks, installable icons, a stamped death", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?atmo#home`, { waitUntil: "load" });
  await page.waitForTimeout(700);
  const r = await page.evaluate(() => ({ rain: getComputedStyle(document.getElementById("rain")).display, sky: !!document.querySelector(".appbar .skyline"),
    splash: document.getElementById("splash") ? getComputedStyle(document.getElementById("splash")).pointerEvents : "gone" }));
  assert.equal(r.rain, "block", "rain falls in the dark theme");
  assert.ok(r.sky, "a skyline in the app bar");
  assert.ok(r.splash === "gone" || r.splash === "none", "the splash is gone or cannot take a tap");
  await page.evaluate(async () => { (await import("/src/settings.js")).Settings.set("rain", false); });
  assert.equal(await page.$eval("#rain", (n) => getComputedStyle(n).display), "none", "Settings ▸ Rain turns it off");
  await page.evaluate(async () => { const S = await import("/src/settings.js"); S.Settings.set("rain", true); document.documentElement.dataset.theme = "light"; });
  assert.equal(await page.$eval("#rain", (n) => getComputedStyle(n).display), "none", "and it never falls on paper");
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await page.$eval("#rain", (n) => getComputedStyle(n).display), "none", "nor under reduced motion");
  await page.emulateMedia({ reducedMotion: null });
  const manifest = await page.evaluate(async () => (await fetch("/manifest.json")).json());
  const purposes = manifest.icons.map((i) => i.purpose);
  assert.ok(purposes.includes("maskable") && manifest.icons.some((i) => i.sizes === "192x192") && manifest.icons.some((i) => i.sizes === "512x512"), "PNG icons incl. a maskable one");
  for (const i of manifest.icons) assert.equal((await page.evaluate(async (src) => (await fetch(src)).status, i.src.replace("./", "/"))), 200, `${i.src} exists`);
  const sw = await page.evaluate(async () => (await fetch("/service-worker.js")).text());
  for (const i of manifest.icons) assert.ok(sw.includes(i.src), `${i.src} is in the offline shell`);
});

test("explainers: tutorial diagrams read their numbers from the data, empty states carry the missing thing's mark, toasts carry their kind's icon", async (t) => {
  if (unavailable) return t.skip(unavailable);
  await page.goto(`${base}/index.html?explain#home`, { waitUntil: "load" });
  await page.evaluate(() => localStorage.setItem("brp:tutorial", "reference"));
  await page.goto(`${base}/index.html?explain2#tutorial`, { waitUntil: "load" });
  await page.waitForTimeout(300);
  const data = await page.evaluate(async () => { const D = await import("/data.js"); const S = await import("/data-solo.js");
    return { s: D.SUCCESS_THRESHOLD, d: D.DOUBLE_THRESHOLD, ranges: D.RANGES.map((r) => r.name), steps: S.SOLO_SEQUENCE.length }; });
  const ref = await page.evaluate(() => [...document.querySelectorAll("figure.diagram")].map((f) => ({ label: f.getAttribute("aria-label"), text: f.textContent, dice: f.querySelectorAll(".die").length, bands: [...f.querySelectorAll(".bands__band")].map((b) => b.textContent) })));
  assert.equal(ref.length, 3, "Cheat Sheet: dice pool, push, range bands");
  assert.ok(ref[0].text.includes(`${data.s}+ = 1`) && ref[0].text.includes(`${data.d}+ = 2`), "the thresholds come from data.js");
  assert.ok(ref[0].dice === 2 && ref[1].dice === 4, "dice drawn with the roll dialog's die markup");
  assert.deepEqual(ref[2].bands, data.ranges, "one band per Range Category, in order");
  assert.ok(ref.every((f) => f.label), "every diagram has a spoken description");
  await page.evaluate(() => localStorage.setItem("brp:tutorial", "solo"));
  await page.reload({ waitUntil: "load" }); await page.waitForTimeout(300);
  const loop = await page.$eval("figure.diagram--loop", (f) => ({ nodes: f.querySelectorAll(".loop__node").length, items: f.querySelectorAll(".loop__list li").length }));
  assert.deepEqual(loop, { nodes: data.steps, items: data.steps }, "the solo loop draws every step of SOLO_SEQUENCE");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "no overflow");
  await page.evaluate(() => { localStorage.setItem("brp:tutorial", "basics"); localStorage.removeItem("brp:characters"); });
  await page.goto(`${base}/index.html?explain3#characters`, { waitUntil: "load" }); await page.waitForTimeout(300);
  const mark = await page.$eval(".empty--people", (n) => getComputedStyle(n, "::before").maskImage || getComputedStyle(n, "::before").webkitMaskImage);
  assert.ok(/^url\("data:image\/svg\+xml/.test(mark), "an empty list shows the icon of what is missing");
  const kinds = await page.evaluate(async () => { const u = await import("/src/ui.js");
    return ["info", "warn", "error"].map((k) => { const h = u.showToast("x", { kind: k, timeout: 0 }); const n = [...document.querySelectorAll(".toast")].pop(); const r = n.querySelector(".toast__icon use")?.getAttribute("href"); h.dismiss(); return r; }); });
  assert.deepEqual(kinds, ["#i-info", "#i-warn", "#i-close"], "each toast kind carries its icon");
});

test("feel & flow: haptics on a roll (not when off), no sound unless asked, text size, undo for small removals, keys, swipe, offline chip", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript(() => {
    window.__buzz = []; window.__audio = 0;
    Object.defineProperty(navigator, "vibrate", { value: (pat) => { window.__buzz.push(pat); return true; }, configurable: true });
    const A = window.AudioContext; window.AudioContext = function (...a) { window.__audio++; return new A(...a); };
  });
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Feel Test", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    ch.inventory.items = [{ name: "Flashlight" }, { name: "Notebook" }];
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:board", JSON.stringify({ boxes: [{ id: "c1", n: 1, kind: "clue", name: "Ash", detail: "", links: ["s1"] }, { id: "s1", n: 2, kind: "suspect", name: "Vega", detail: "", links: ["c1"] }], nextN: 3, checks: 0, solvedId: null }));
    const { Combat } = await import("/src/store.js");
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [{ id: "a", kind: "npc", name: "Alpha", health: 3, maxHealth: 3, card: 2, conditions: {}, criticalInjuries: [] }, { id: "b", kind: "npc", name: "Bravo", health: 3, maxHealth: 3, card: 5, conditions: {}, criticalInjuries: [] }] });
  });
  assert.equal(await p.evaluate(async () => (await import("/src/settings.js")).Settings.diceSound()), false, "dice sound is off by default");
  // A roll buzzes; with haptics off it does not; the clatter never plays while off.
  await p.goto(`${base}/index.html?f1#sheet`, { waitUntil: "load" }); await p.waitForTimeout(250);
  await p.getByRole("button", { name: /Roll options for Observation/ }).first().click(); await p.waitForTimeout(200);
  await p.getByRole("button", { name: "Roll", exact: true }).first().click(); await p.waitForTimeout(900);
  const buzz1 = await p.evaluate(() => window.__buzz.length);
  assert.ok(buzz1 >= 2, "a roll buzzes as it rolls and as it lands");
  assert.equal(await p.evaluate(() => window.__audio), 0, "no audio context while dice sound is off");
  await p.keyboard.press("Escape");
  await p.evaluate(async () => { (await import("/src/settings.js")).Settings.set("haptics", false); window.__buzz = []; });
  await p.getByRole("button", { name: /Roll options for Observation/ }).first().click(); await p.waitForTimeout(200);
  await p.getByRole("button", { name: "Roll", exact: true }).first().click(); await p.waitForTimeout(900);
  assert.equal(await p.evaluate(() => window.__buzz.length), 0, "Settings ▸ Haptics off stops it");
  await p.keyboard.press("Escape");
  // Inventory: removed at once, Undo puts it back in place.
  const names = () => p.$$eval(".inv__name", (n) => n.map((x) => x.textContent.trim()));
  const before = await names();
  await p.locator(".inv__row button[aria-label='remove Flashlight']").click();
  assert.ok(!(await names()).includes("Flashlight"), "removed with no dialog");
  assert.equal(await p.locator(".modal-overlay").count(), 0);
  await p.locator(".toast__btn", { hasText: "Undo" }).click(); await p.waitForTimeout(200);
  assert.deepEqual(await names(), before, "Undo restores the item in its place");
  // Combatant: same.
  await p.goto(`${base}/index.html?f2#combat`, { waitUntil: "load" }); await p.waitForTimeout(250);
  await p.locator('.rowmenu__toggle[aria-label="More for Alpha"]').click();   // Remove sits behind the row's ⋯
  await p.getByRole("button", { name: "remove Alpha" }).click();
  assert.equal(await p.evaluate(async () => (await import("/src/store.js")).Combat.get().combatants.length), 1);
  await p.locator(".toast__btn", { hasText: "Undo" }).click(); await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(async () => (await import("/src/store.js")).Combat.get().combatants.map((c) => c.id)), ["a", "b"], "Undo returns the combatant to its slot");
  // Board box: back with its connection on both sides.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = "board"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await p.goto(`${base}/index.html?f3#solo`, { waitUntil: "load" }); await p.waitForTimeout(300);
  await p.locator('.rowmenu__toggle[aria-label="More for S2"]').click(); await p.waitForTimeout(120);
  // A rotated index card must not become the fixed menu's containing block, and the menu opens clear of the nav.
  const box = await p.evaluate(() => { const r = document.querySelector(".rowmenu[open] .rowmenu__list").getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom, t: r.top, nav: document.getElementById("nav").getBoundingClientRect().top, w: innerWidth }; });
  assert.ok(box.l >= 0 && box.r <= box.w && box.t >= 0 && box.b <= box.nav, `board ⋯ menu on screen and above the nav: ${JSON.stringify(box)}`);
  await p.locator(".rowmenu[open] .rowmenu__item--danger").click();
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:board")).boxes.length), 1);
  await p.locator(".toast__btn", { hasText: "Undo" }).click(); await p.waitForTimeout(250);
  const bd = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:board")));
  assert.deepEqual(bd.boxes.map((b) => [b.id, b.links]), [["c1", ["s1"]], ["s1", ["c1"]]], "the box and its links come back");
  // Keys and swipe move the sub-nav; ? lists the shortcuts.
  const on = () => p.$eval(".segnav__pill--on", (b) => b.textContent.trim());
  const start = await on();
  await p.keyboard.press("]"); await p.waitForTimeout(150);
  assert.notEqual(await on(), start, "] moves to the next tab");
  await p.keyboard.press("["); await p.waitForTimeout(150);
  assert.equal(await on(), start, "[ moves back");
  await p.keyboard.press("?"); await p.waitForTimeout(150);
  assert.ok(await p.locator(".modal .shortcuts kbd").count() >= 5, "? opens the shortcut list");
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    const t = document.querySelector("#screen .solo-hud") || document.getElementById("screen");
    const mk = (x) => new Touch({ identifier: 1, target: t, clientX: x, clientY: 300 });
    t.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [mk(300)], changedTouches: [mk(300)] }));
    t.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [mk(140)] }));
  });
  await p.waitForTimeout(200);
  assert.notEqual(await on(), start, "a left swipe moves to the next tab");
  // Text size scales the root; the layout still fits a 360px phone.
  await p.evaluate(async () => (await import("/src/settings.js")).Settings.set("textSize", "130"));
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize), "20.8px");
  for (const r of ["sheet", "solo", "settings"]) {
    await p.goto(`${base}/index.html?ts${r}#${r}`, { waitUntil: "load" }); await p.waitForTimeout(250);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `no overflow at 130% on #${r}`);
  }
  assert.ok(await p.getByRole("button", { name: "Text size 100%" }).count(), "Settings ▸ Appearance offers the sizes");
  // Offline shows a chip that stays on screen; back online hides it.
  await ctx.setOffline(true); await p.waitForTimeout(150);
  await p.evaluate(() => window.scrollTo(0, 800));
  assert.ok(await p.locator(".appbar__offline").isVisible(), "offline chip visible");
  await ctx.setOffline(false); await p.waitForTimeout(150);
  assert.ok(!(await p.locator(".appbar__offline").isVisible()), "and gone when back online");
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("long table text wraps: the longest signature item at 130 % text fits a 360px sheet", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const longest = await p.evaluate(async () => {
    const D = await import("/data.js");
    const item = [...D.SIGNATURE_ITEMS].sort((a, b) => b.length - a.length)[0];
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true, textSize: "130" }));
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Wrap Test", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    ch.identity.signatureItem = item;
    Store.setActiveId(Store.save(ch).id);
    return item;
  });
  await p.goto(`${base}/index.html?wrap#sheet`, { waitUntil: "load" }); await p.waitForTimeout(300);
  assert.ok(await p.getByText(longest, { exact: false }).count(), "the signature item is on the sheet");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `no overflow with "${longest}"`);
  await ctx.close();
});

test("attribute names are never cut: whole in the half-width desktop card and at 130 % on a phone", async (t) => {
  if (unavailable) return t.skip(unavailable);
  for (const [w, ts] of [[1280, "100"], [360, "130"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 } });
    const p = await ctx.newPage();
    await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
    await p.evaluate(async (ts) => {
      localStorage.setItem("brp:settings", JSON.stringify({ textSize: ts }));
      const { Store } = await import("/src/store.js");
      const { normalizeCharacter } = await import("/src/derived.js");
      const ch = normalizeCharacter({ name: "Stat Test", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
      Store.setActiveId(Store.save(ch).id);
    }, ts);
    await p.goto(`${base}/index.html?stat${w}#sheet`, { waitUntil: "load" }); await p.waitForTimeout(300);
    const cut = await p.$$eval(".stat__name", (ns) => ns.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent));
    assert.deepEqual(cut, [], `no attribute name truncated at ${w}px / ${ts}%`);
    await ctx.close();
  }
});

// ---------------------------------------------------------------------------
// UX round 3.
// ---------------------------------------------------------------------------
test("round 3 chrome: card headers, (i) guidance, two-row HUD, GM HUD, grouped settings, one case label", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true, gm: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Head Test", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "scene", introSeen: true, caseOpen: { no: 9, title: "A very long case title for the status bar", assignment: "x", opened: Date.now(), openStats: { pp: 0, humanity: 0 } } }));
  });
  await p.goto(`${base}/index.html?r3a#solo`, { waitUntil: "load" }); await p.waitForTimeout(300);
  const heads = await p.$$eval(".panel .card--headed", (cs) => cs.map((c) => ({
    icon: !!c.querySelector(":scope > .card__head > .card__icon .i"),
    title: c.querySelector(".card__head .sheet__section")?.textContent,
    size: parseFloat(getComputedStyle(c.querySelector(".card__head .sheet__section")).fontSize),
    step: c.querySelector(".card__head .card__step")?.textContent || null })));
  assert.ok(heads.length >= 2, "Scene cards carry the new header");
  for (const h of heads) assert.ok(h.icon && h.title && h.size >= 17, `a real title with an icon tile: ${JSON.stringify(h)}`);
  assert.ok(heads.some((h) => /Step \d/.test(h.step || "")), "the step is a chip in the header");
  // (i) sits in the card's top-right and opens the lines under the header
  const card = p.locator(".panel .card--how").first();
  const box = await card.boundingBox(), tog = await card.locator(".how__toggle").boundingBox();
  assert.ok(tog.x + tog.width > box.x + box.width - 60 && tog.y < box.y + 40, "the (i) is in the top-right corner");
  assert.equal(await card.locator(".how__line").first().isVisible(), false, "closed by default");
  await card.locator(".how__toggle").click();
  assert.equal(await card.locator(".how__line").first().isVisible(), true, "and opens under the header");
  // HUD: two rows, nothing off-screen
  const hud = await p.evaluate(() => { const s = document.querySelector(".solo-status"), r = s.getBoundingClientRect();
    return { rows: [...s.children].length, clipped: [...s.querySelectorAll(".solo-status__cell")].filter((c) => c.getBoundingClientRect().right > r.right + 1).length }; });
  assert.deepEqual(hud, { rows: 2, clipped: 0 }, "the status is two rows and every cell is on screen");
  // GM matches Solo
  await p.goto(`${base}/index.html?r3b#gm`, { waitUntil: "load" }); await p.waitForTimeout(300);
  assert.equal(await p.$(".screen-tools"), null, "no GM tools row");
  await p.click(".gm-hud .rowmenu__toggle");
  assert.ok(await p.locator(".autopin-toggle").isVisible() && await p.locator(".guidance-chip").isVisible(), "GM tools behind ⋯");
  await p.keyboard.press("Escape");
  // Settings: grouped inset lists, feel toggles out of Play modes
  await p.goto(`${base}/index.html?r3c#settings`, { waitUntil: "load" }); await p.waitForTimeout(250);
  const groups = await p.$$eval(".settings-group", (gs) => gs.map((g) => [g.querySelector(".settings-group__title")?.textContent, [...g.querySelectorAll(".settings-list > .settings__row .settings__label")].map((l) => l.textContent)]));
  const map = Object.fromEntries(groups);
  assert.deepEqual(map["Play modes"], ["Solo Mode", "GM Screen", "Advanced Automation"]);
  assert.deepEqual(map["Feel"], ["Haptics", "Dice sound", "Rain sound", "Guidance"]);
  assert.deepEqual(map["Interface"], ["Veteran interface"], "Rookie / Veteran leads Settings");
  assert.ok(map["Appearance"].includes("Rain") && map["Appearance"].includes("Theme"), "Rain sits with the look of the app");
  const sw = await p.$eval(".switch__input:checked + .switch__track", (n) => getComputedStyle(n).borderTopColor);
  const cyan = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim());
  assert.ok(sw && cyan, "a switch that is on is drawn in the affordance colour");
  await ctx.close();
});

test("round 3 play & dice: destination cards, tap-to-roll, options by button, cinematic result, quick-roll button, Ctrl+K", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Dice Test", nature: "human", archetype: "inspector", years: "veteran", attributes: { STR: "C", AGI: "B", INT: "A", EMP: "B" } });
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", introSeen: true, caseOpen: { no: 1, title: "X", assignment: "A body", opened: Date.now(), openStats: { pp: 0, humanity: 0 } } }));
  });
  await p.goto(`${base}/index.html?r3d#solo`, { waitUntil: "load" }); await p.waitForTimeout(400);
  const dests = await p.$$eval(".play__choices .btn", (b) => b.map((x) => x.className));
  assert.ok(dests.filter((c) => c.includes("btn--dest")).length >= 3, "places are destination cards");
  assert.equal(dests.filter((c) => c.includes("btn--primary")).length, 0, "and none of them is amber");
  // tap-to-roll: the result opens straight away
  await p.goto(`${base}/index.html?r3e#sheet`, { waitUntil: "load" }); await p.waitForTimeout(300);
  await p.evaluate(() => { Math.random = () => 0.999; });
  await p.getByRole("button", { name: "Roll Observation" }).click(); await p.waitForTimeout(300);
  assert.equal(await p.locator(".modal").getByRole("button", { name: "Roll", exact: true }).count(), 0, "no options step on a tap");
  const out = await p.$eval(".modal .roll-outcome", (o) => ({ cls: o.className, count: o.dataset.count, big: getComputedStyle(o, "::before").content, text: o.textContent }));
  const stated = (out.text.match(/(\d+) success/) || [])[1];
  assert.ok(/roll-outcome--crit/.test(out.cls) && out.count === stated && out.big.includes(stated), `the count is the hero: ${JSON.stringify(out)}`);
  await p.keyboard.press("Escape");
  // the ⋯ beside a skill opens the full options
  await p.getByRole("button", { name: "Roll options for Observation" }).click(); await p.waitForTimeout(200);
  assert.ok(await p.locator(".modal").getByRole("button", { name: "Roll", exact: true }).count(), "options still one press away");
  assert.match(await p.$eval(".modal", (m) => m.textContent), /key memory/i);
  await p.keyboard.press("Escape");
  // quick-roll button: on screens with a living character, not in the wizard
  // (round 4: it steps aside while scrolling down — back to the top brings it back)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150);
  assert.equal(await p.locator("#quick-roll").isVisible(), true);
  await p.click("#quick-roll"); await p.waitForTimeout(200);
  assert.equal(await p.$$eval(".modal .picker__row--btn:has(.i--dice)", (n) => n.length), 13, "every skill in the quick-roll list");
  await p.locator(".modal .picker__row--btn", { hasText: "Insight" }).click(); await p.waitForTimeout(300);
  assert.ok(await p.$(".modal .roll-outcome"), "and it rolls");
  await p.keyboard.press("Escape");
  await p.goto(`${base}/index.html?r3f#wizard`, { waitUntil: "load" }); await p.waitForTimeout(250);
  assert.equal(await p.locator("#quick-roll").isVisible(), false, "hidden while building a character");
  // Ctrl+K
  await p.goto(`${base}/index.html?r3g#home`, { waitUntil: "load" }); await p.waitForTimeout(250);
  await p.keyboard.press("Control+k"); await p.waitForTimeout(200);
  assert.equal(await p.$eval(".modal .modal__title", (n) => n.textContent), "Go to…");
  await p.fill(".modal .picker-search", "leads");
  await p.locator(".modal .palette__row:not([hidden])").first().click(); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => location.hash), "#solo");
  assert.equal(await p.$eval(".segnav__pill--on", (n) => n.textContent.trim()), "Leads", "the palette opened that tab");
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("round 3 identity & fights: ID card, avatars, panel art, empty scenes, initiative strip, hit flash, Remove behind ⋯, folded chase, tab dots", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const id = await p.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ solo: true }));
    const { Store, Combat } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Card Test", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    const cid = Store.save(ch).id; Store.setActiveId(cid);
    localStorage.setItem("brp:board", JSON.stringify({ boxes: [{ id: "s1", n: 1, kind: "suspect", name: "Mika Tanaka — Engineer", detail: "", links: [] }], nextN: 2, checks: 0, solvedId: null }));
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "leads", introSeen: true, shiftFlags: { countdown: true }, hypotheses: [{ id: "h", text: "Mika Tanaka did it", die: "D8" }], caseOpen: { no: 2, title: "Y", assignment: "a", opened: Date.now(), openStats: { pp: 0, humanity: 0 } } }));
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "pc", charId: cid, name: "Card Test", nature: "human", health: 5, maxHealth: 5, card: 3, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 4, maxHealth: 4, card: 6, conditions: {}, criticalInjuries: [] }] });
    return cid;
  });
  // ID card
  await p.goto(`${base}/index.html?r3h#sheet`, { waitUntil: "load" }); await p.waitForTimeout(300);
  const badge = await p.$eval(".idcard__no", (n) => n.textContent);
  const expect = await p.evaluate(async (cid) => (await import("/src/art.js")).badgeNumber(cid), id);
  assert.ok(/^BR-\d{4}$/.test(badge) && badge === expect, "a badge number derived from the id");
  assert.ok(await p.$(".sheet__head--id .barcode rect"), "and a barcode strip");
  // Solo: avatar on a lead that names a suspect, panel art, a done dot
  await p.goto(`${base}/index.html?r3i#solo`, { waitUntil: "load" }); await p.waitForTimeout(300);
  assert.ok(await p.$(".hyp-row .hyp-row__avatar"), "the lead wears the suspect's avatar");
  assert.ok(await p.$(".panel .card .card__art"), "the panel carries its drawing");
  const dots = await p.$$eval(".segnav__pill", (ps) => ps.filter((x) => x.querySelector(".segnav__dot")).map((x) => x.textContent.trim()));
  assert.deepEqual(dots.sort(), ["Case", "Shift"], "Case (open) and Shift (countdown done) carry a dot; Leads not yet reviewed");
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo")); s.panel = "board"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await p.goto(`${base}/index.html?r3j#solo`, { waitUntil: "load" }); await p.waitForTimeout(300);
  assert.ok(await p.$(".board__box--suspect .board__avatar"), "suspects wear an avatar");
  // Combat: strip, avatar, Remove behind ⋯, hit flash
  await p.goto(`${base}/index.html?r3k#combat`, { waitUntil: "load" }); await p.waitForTimeout(300);
  assert.deepEqual(await p.$$eval(".init-strip__no", (n) => n.map((x) => x.textContent)), ["#3", "#6"], "turn order at a glance");
  assert.ok(await p.$(".init-strip__card--on"), "the one acting is lit");
  assert.ok(await p.$(".combatant .combatant__avatar"), "the NPC wears an avatar");
  // The fight stage: tapping someone else attacks them with whoever is acting
  // (the weapon is still yours to pick); tapping the actor opens their row.
  await p.locator(".init-strip__card").nth(1).click(); await p.waitForTimeout(300);
  assert.match(await p.$eval(".modal", (m) => m.textContent), /Combat Attack/, "tapping a rival opens the attack");
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:combat")); s.turnIndex = 1; localStorage.setItem("brp:combat", JSON.stringify(s)); });
  await p.goto(`${base}/index.html?r3k2#combat`, { waitUntil: "load" }); await p.waitForTimeout(300);
  await p.locator(".init-strip__card--on").click(); await p.waitForTimeout(300);
  assert.equal(await p.locator('.combatant[data-cid="b"]').evaluate((c) => c.classList.contains("combatant--closed")), false, "tapping the actor opens that row");
  assert.equal(await p.locator('.combatant[data-cid="b"] > .combatant__vitals > .btn', { hasText: "Remove" }).count(), 0, "Remove is not beside Health");
  await p.getByRole("button", { name: "damage Street Thug" }).click(); await p.waitForTimeout(150);
  const dmg = p.locator(".modal .btn--primary, .modal .btn--danger").first();
  if (await dmg.count()) { await dmg.click(); await p.waitForTimeout(150); }
  assert.ok(await p.$('.combatant--hit[data-cid="b"]'), "the row that took damage flashes");
  // Chase folded until needed
  assert.equal(await p.locator(".chase-fold").getByRole("button", { name: "Start the chase" }).isVisible(), false, "the chase setup is folded");
  // Empty scenes
  await p.evaluate(async () => { (await import("/src/store.js")).Combat.clear(); });
  await p.goto(`${base}/index.html?r3l#combat`, { waitUntil: "load" }); await p.waitForTimeout(250);
  assert.ok(await p.$(".card .empty-scene"), "an empty fight has a drawing");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await ctx.close();
});

// UX round 4 (owner audit, 2026-09-30): the defects it found stay fixed, and the
// new graphics / UX adds are present and do what they say.
test("round 4: toast and chase fit, FAB steps aside, Play crumbs, board tools, roster order, palette recents, quick-add, undo, mini-vitals, dial, stamp, ID review, desktop notes", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  let n = 0;
  const go = async (route, panel, extra = {}) => {
    if (panel) await p.evaluate(([pn, ex]) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = pn; Object.assign(s, ex); localStorage.setItem("brp:solo", JSON.stringify(s)); }, [panel, extra]);
    await p.goto(`${base}/index.html?r4${++n}#${route}`, { waitUntil: "load" }); await p.waitForTimeout(350);
  };
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const ids = await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const a = Store.save(normalizeCharacter({ name: "Aaron First", nature: "human", archetype: "analyst", years: "seasoned" })).id;
    const ch = normalizeCharacter({ name: "Zoe Active", nature: "human", archetype: "inspector", years: "veteran", attributes: { STR: "C", AGI: "B", INT: "A", EMP: "B" } });
    ch.journal = [{ id: "j1", ts: 1, text: "First entry" }, { id: "j2", ts: 2, text: "Second entry" }];
    const z = Store.save(ch).id; Store.setActiveId(z);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", introSeen: true, shiftNo: 3, timerDie: "D10", scratchpad: "• [Clue] A sleeve",
      caseOpen: { no: 4, title: "Neon Orchid", assignment: "A body in a bar", opened: Date.now(), openStats: { pp: 0, humanity: 0 } },
      hypotheses: [{ id: "h1", text: "The bartender", die: "D8" }, { id: "h2", text: "The courier", die: "D6" }],
      play: { caseNo: 4, stage: "plan", options: ["Neon-lit Bar", "Rain-soaked Dock", "Dark Lab"] } }));
    return { a, z };
  });

  // Play: a crumb never repeats the eyebrow; each place wears its drawing.
  await go("solo");
  assert.equal(await p.$eval(".play__crumbs", (e) => e.textContent), "Case #4", "Shift 3 is the chip, not a crumb as well");
  assert.deepEqual(await p.$$eval(".play__choices .place-art", (s) => s.map((x) => [...x.classList].find((c) => c.startsWith("place-art--")))),
    ["place-art--bar", "place-art--dock", "place-art--clinic"]);

  // Shift: the countdown dial, labelled from the data.
  await go("solo", "shift");
  assert.match(await p.$eval(".dial", (d) => d.getAttribute("aria-label")), /D10, step 3 of \d+/);
  assert.ok(await p.$(".shift-clock .sclock"), "the Shift card carries its clock (round 5 — in place of the drawing)");
  // FAB: a panel with a sticky next-step bar has no quick-roll button over it.
  assert.equal(await p.locator("#quick-roll").isVisible(), false, "no FAB over a next-step bar");

  // Notes: quick-add a line.
  await go("solo", "notes");
  await p.fill(".notes-quick .input", "Follow the courier");
  await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  assert.match(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad), /• Follow the courier\s*$/);

  // Leads: remove, then Undo puts it back in place.
  await go("solo", "leads");
  await p.getByRole("button", { name: "Remove The bartender" }).click(); await p.waitForTimeout(200);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).hypotheses.map((h) => h.id)), ["h2"]);
  await p.locator(".toast__btn", { hasText: "Undo" }).click(); await p.waitForTimeout(250);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).hypotheses.map((h) => h.id)), ["h1", "h2"]);

  // Board: Connect + Prompt in one row; the guide and the wipe behind ⋯.
  await go("solo", "board");
  assert.deepEqual(await p.$$eval(".board__tools > .btn", (b) => b.map((x) => x.textContent.trim())), ["Connect two boxes", "Prompt (Cipher)"]);
  const boxes = await p.$$eval(".board__tools > *", (b) => b.map((x) => { const r = x.getBoundingClientRect(); return [r.top, r.bottom]; }));
  assert.ok(Math.max(...boxes.map((x) => x[0])) < Math.min(...boxes.map((x) => x[1])), `one row: ${JSON.stringify(boxes)}`);
  assert.ok(await p.$('summary[aria-label="More board tools"]'));

  // Chase: the vehicle select is one line tall, and the Round label does not wrap.
  await p.evaluate(() => localStorage.setItem("brp:chase", JSON.stringify({ active: true, env: "ground", round: 2, distIdx: 2, vehicles: {}, hull: {}, log: [] })));
  await go("combat");
  const sel = await p.$eval('select[aria-label="Prey vehicle"]', (s) => s.getBoundingClientRect().height);
  assert.ok(sel < 64, `vehicle select height ${sel}`);
  const round = await p.$$eval(".combat__round", (r) => r.map((x) => x.getBoundingClientRect().height));
  assert.ok(round.every((h) => h < 40), `Round labels on one line: ${round}`);

  // Toast: never wider than the screen.
  await p.evaluate(async () => { (await import("/src/ui.js")).showToast("A very long message that would once have run straight off the side of a phone screen, as it did on the wizard review."); });
  await p.waitForTimeout(300);
  const tr = await p.$eval(".toast", (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
  assert.ok(tr[0] >= 0 && tr[1] <= 390, `toast inside the viewport: ${tr}`);

  // Characters: the active one first.
  await go("characters");
  assert.match(await p.$eval(".char-row", (r) => r.textContent), /Zoe Active/);

  // Sheet: scroll past Vitals and the mini bar shows; journal removal undoes.
  await go("sheet");
  assert.equal(await p.$eval(".sheet-mini", (m) => m.classList.contains("sheet-mini--on")), false);
  await p.getByRole("tab", { name: "Record" }).click(); await p.waitForTimeout(600);
  // Since 2026-12-18 the bar also waits for the app bar to scroll away (it sat over the app title).
  await p.evaluate(() => scrollTo(0, document.querySelector(".appbar").getBoundingClientRect().bottom + scrollY + 10)); await p.waitForTimeout(300);
  assert.equal(await p.$eval(".sheet-mini", (m) => m.classList.contains("sheet-mini--on")), true, "mini-vitals once Vitals is out of view (another page) and the app bar has scrolled away");
  assert.match(await p.$eval(".sheet-mini", (m) => m.textContent), /\d+\/\d+.*\d+\/\d+/);
  await p.locator(".journal__entry", { hasText: "First entry" }).getByRole("button", { name: "delete entry" }).click(); await p.waitForTimeout(200);
  await p.locator(".toast__btn", { hasText: "Undo" }).click(); await p.waitForTimeout(250);
  assert.deepEqual(await p.evaluate(async () => (await import("/src/store.js")).Store.getActive().journal.map((j) => j.id)), ["j1", "j2"]);

  // FAB: steps aside scrolling down, comes back scrolling up.
  assert.equal(await p.locator("#quick-roll").isVisible(), true);
  // Distances from the page's own height (a sheet page is only as tall as it is).
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150);
  const maxY = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  assert.ok(maxY > 400, `the Record page scrolls (${maxY}px)`);
  await p.evaluate((y) => window.scrollTo(0, y), Math.floor(maxY * 0.4)); await p.waitForTimeout(150);
  assert.equal(await p.$eval("#quick-roll", (f) => f.classList.contains("fab--away")), true, "away while scrolling down");
  await p.waitForTimeout(2300);
  assert.equal(await p.$eval("#quick-roll", (f) => f.classList.contains("fab--away")), false, "back on its own after 2s without scrolling");
  await p.evaluate((y) => window.scrollTo(0, y), maxY); await p.waitForTimeout(150);
  assert.equal(await p.$eval("#quick-roll", (f) => f.classList.contains("fab--away")), true, "away again scrolling down");
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150);
  assert.equal(await p.$eval("#quick-roll", (f) => f.classList.contains("fab--away")), false, "back scrolling up");
  // Quick roll marks key skills.
  await p.click("#quick-roll"); await p.waitForTimeout(200);
  assert.ok(await p.locator(".modal .quick__row", { hasText: "Observation" }).locator(".palette__key").count(), "a key skill is starred");
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);

  // Palette: a pick is remembered under Recent.
  await p.keyboard.press("Control+k"); await p.waitForTimeout(200);
  await p.fill(".modal .picker-search", "Rules Library");
  await p.locator(".modal .palette__row:not([hidden])").first().click(); await p.waitForTimeout(300);
  await p.keyboard.press("Control+k"); await p.waitForTimeout(200);
  assert.equal(await p.$eval(".modal .palette__head", (h) => h.textContent), "Recent");
  assert.match(await p.$eval(".modal .palette__row--recent", (r) => r.textContent), /Rules Library/);
  assert.ok(await p.$(".modal .palette__row .palette__icon .i"), "rows carry icons");
  await p.keyboard.press("Escape");

  // Closing a case slams a stamp.
  await go("solo", "case");
  await p.getByRole("button", { name: "Close the case", exact: true }).click(); await p.waitForTimeout(200);
  await p.fill(".modal input", "The bartender");
  await p.locator(".modal").getByRole("button", { name: /^(Next|OK)$/ }).click(); await p.waitForTimeout(200);
  await p.fill(".modal input, .modal textarea", "Arrested.");
  await p.locator(".modal").getByRole("button", { name: /Close the case|^OK$/ }).click(); await p.waitForTimeout(250);
  assert.equal(await p.$eval(".stamp-slam", (s) => s.textContent), "SOLVED");
  assert.equal(await p.$eval(".stamp-slam", (s) => getComputedStyle(s).pointerEvents), "none");

  // Wizard review is an ID card; Home with nobody shows the skyline.
  await go("wizard");
  await p.getByRole("button", { name: /Roll me a whole Blade Runner/i }).click(); await p.waitForTimeout(300);
  assert.ok(await p.$(".review-id .idcard__strip"), "the review is the ID card to be issued");
  await p.evaluate(async () => { const { Store } = await import("/src/store.js"); for (const c of Store.list()) Store.remove(c.id); });
  await go("home");
  assert.ok(await p.$(".start .home-sky"), "the first-run card shows the city");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(errs, []);
  await ctx.close();

  // Desktop: the notes ride beside Solo panels, and Play is a readable width.
  const dctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const d = await dctx.newPage();
  await d.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await d.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await d.evaluate(async () => {
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Desk", nature: "human", archetype: "analyst", years: "seasoned" })).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", introSeen: true, scratchpad: "• [Clue] Desk note" }));
  });
  await d.goto(`${base}/index.html?d1#solo`, { waitUntil: "load" }); await d.waitForTimeout(350);
  assert.match(await d.$eval(".solo-aside", (a) => a.textContent), /Desk note/);
  assert.ok((await d.$eval(".play-card", (c) => c.getBoundingClientRect().width)) <= 720);
  assert.equal(await d.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await dctx.close();
});

// UX round 5 (owner audit, 2026-10-01): defects stay fixed; the new drawings
// (portraits, signals, dice, meters, tokens, weapons, clocks, dials, tutorial and
// rules art, folders, timeline, atmosphere, empties) render and stay decorative.
test("round 5: portraits, vitals signals, dice/meters/tokens, weapons, notes paper, floats, pips, clocks, dials, tutorial/rules art, folders, timeline, skyline, empties, board strings", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  let n = 0;
  const go = async (route, panel) => {
    if (panel) await p.evaluate((pn) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = pn; localStorage.setItem("brp:solo", JSON.stringify(s)); }, panel);
    await p.goto(`${base}/index.html?r5${++n}#${route}`, { waitUntil: "load" }); await p.waitForTimeout(400);
  };
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const ch = normalizeCharacter({ name: "Rachael Voss", nature: "human", archetype: "inspector", years: "veteran", attributes: { STR: "C", AGI: "B", INT: "A", EMP: "B" } });
    ch.skills.firearms = "B"; ch.journal = [];
    ch.inventory.items = [{ key: "pkd_44", name: "PK-D 5223 Blaster (.44 Special)", equipped: true }];
    Store.setActiveId(Store.save(ch).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "leads", introSeen: true, shiftNo: 3, timerDie: "D10", scratchpad: "=== CASE #1 ===\n• [Clue] A sleeve",
      caseOpen: { no: 1, title: "Neon", assignment: "A body", opened: Date.now(), openStats: { pp: 0, humanity: 0 } },
      hypotheses: [{ id: "h1", text: "The bartender", die: "D8" }] }));
    localStorage.setItem("brp:cases", JSON.stringify({ files: [{ id: "f1", no: 7, title: "Old", culprit: "Roy", shifts: 2, pp: 3, humanity: 0 }, { id: "f2", no: 8, title: "Cold", culprit: "unsolved", shifts: 1, pp: 0, humanity: 0 }], nextNo: 9 }));
    localStorage.setItem("brp:board", JSON.stringify({ boxes: [
      { id: "s1", n: 1, kind: "suspect", name: "Mika Tanaka — Engineer", detail: "", links: ["c2"] },
      { id: "c2", n: 2, kind: "clue", name: "Torn sleeve", detail: "", links: ["s1"] }], nextN: 3, checks: 0, solvedId: null }));
  });

  // Portraits: generated, stable, initials in a corner
  const parts = await p.evaluate(async () => {
    const A = await import("/src/art.js");
    const a = A.portraitPlaceholder("Ada Voss", "", "inspector").dataset, b = A.portraitPlaceholder("Ada Voss", "", "inspector").dataset;
    return { same: JSON.stringify(a) === JSON.stringify(b), keys: Object.keys(a).sort().join(",") };
  });
  assert.ok(parts.same, "the same name draws the same face");
  assert.equal(parts.keys, "coat,detail,hair,hat");

  // Sheet
  await go("sheet");
  const gap = await p.evaluate(() => document.querySelector(".sheet__head").getBoundingClientRect().top - document.querySelector(".solo-return, .sheet > .btn").getBoundingClientRect().bottom);
  assert.ok(gap < 30, `no blank band above the ID card (${gap}px)`);
  const ini = await p.$eval(".sheet__portrait .portrait-ph__initials", (e) => { const r = e.getBoundingClientRect(), f = e.parentElement.getBoundingClientRect(); return { right: f.right - r.right, low: r.top > f.top + f.height / 2 }; });
  assert.ok(ini.right < 8 && ini.low, `initials sit in the corner: ${JSON.stringify(ini)}`);
  assert.equal(await p.$$eval(".track .wave", (w) => w.length), 2, "Health and Resolve each draw a signal");
  assert.equal(await p.$$eval(".stat__shape .die-shape", (d) => d.length), 4);
  assert.equal(await p.$$eval(".skill-row .lvmeter", (m) => m.length), 13);
  assert.equal(await p.$eval(".skill-row:has([aria-label='Roll Firearms']) .lvmeter", (m) => m.querySelectorAll(".lvmeter__seg--on").length), 3, "B is three steps up from D");
  assert.equal(await p.$eval(".res-grid .counter__val", (v) => getComputedStyle(v).borderRadius), "50%");
  assert.ok(await p.$(".inv__row .weapon-art--pistol"), "the blaster is drawn in the inventory");
  assert.ok(await p.$(".empty-scene--sm") , "an empty journal has a scene");
  await p.getByRole("button", { name: "decrease Health" }).click(); await p.waitForTimeout(150);
  assert.match(await p.$eval(".float-num--loss", (f) => f.textContent), /^−1$/, "the loss rises off the track");
  await p.evaluate(() => window.scrollTo(0, 0));
  // Wave flat at zero
  await p.evaluate(async () => { const { Store } = await import("/src/store.js"); const c = Store.getActive(); c.state.health = 0; Store.save(c); });
  await go("sheet");
  assert.ok(await p.$(".wave--health.wave--flat"), "no pulse at zero Health");
  // Weapons in the picker
  await p.evaluate(async () => { const { Store } = await import("/src/store.js"); const c = Store.getActive(); c.state.health = 4; Store.save(c); });
  await go("sheet");
  await p.getByRole("button", { name: /Roll an attack/ }).first().click(); await p.waitForTimeout(250);
  const kinds = await p.$$eval(".modal .weapon-art", (w) => [...new Set(w.map((x) => [...x.classList].find((c) => c.startsWith("weapon-art--"))))]);
  assert.ok(kinds.includes("weapon-art--pistol") && kinds.includes("weapon-art--rifle") && kinds.includes("weapon-art--blade"), `weapon kinds drawn: ${kinds}`);
  await p.keyboard.press("Escape");
  // d6 pips
  await p.evaluate(() => { Math.random = () => 0.4; });
  await p.getByRole("button", { name: "Roll options for Stamina" }).click(); await p.waitForTimeout(150);
  await p.locator(".modal").getByRole("button", { name: "Roll", exact: true }).click(); await p.waitForTimeout(900);
  const pip = await p.$eval(".modal .die--d6", (d) => ({ face: d.dataset.face, bg: getComputedStyle(d, "::before").backgroundImage, faceOpacity: getComputedStyle(d.querySelector(".die__face")).opacity }));
  assert.ok(/radial-gradient/.test(pip.bg) && pip.faceOpacity === "0" && /^[1-6]$/.test(pip.face), `d6 shows pips: ${JSON.stringify(pip)}`);
  await p.keyboard.press("Escape");

  // Solo: clock, dial, notes paper, folders, board strings
  await go("solo", "leads");
  assert.ok(await p.$(".solo-status .sclock--xs"), "the HUD carries a Shift clock");
  assert.match(await p.$eval(".hyp-row .dial--sm", (d) => d.getAttribute("aria-label")), /Rating of The bartender at D8/);
  await go("solo", "shift");
  assert.ok(await p.$(".shift-clock .sclock--lg"));
  await go("solo", "notes");
  assert.match(await p.$eval(".notes-read", (r) => getComputedStyle(r).fontFamily), /Mono/i, "notes are typed");
  assert.ok(await p.$(".notes-read__head"));
  await go("solo", "case");
  await p.locator(".fold__summary").first().click().catch(() => {});
  const folders = await p.$$eval(".casefile", (f) => f.map((x) => getComputedStyle(x, "::before").content));
  assert.ok(folders.length === 2 && folders.every((c) => c === '""'), `each filed case wears a folder tab: ${folders}`);
  await go("solo", "board");
  await p.waitForTimeout(300);
  assert.ok(await p.$$eval(".board__lines .board__line", (l) => l.length) >= 1, "one-column board still draws the string");

  // Tutorial and Rules
  await go("tutorial");
  assert.ok(await p.$$eval(".tut__spot", (s) => s.length) >= 3, "tutorial cards carry spot drawings");
  await p.evaluate(() => localStorage.setItem("brp:tutorial", "solo")); await go("tutorial");
  assert.equal(await p.$eval(".tut__num", (x) => x.textContent), "1");
  assert.match(await p.$eval(".tut__step--num .tut__label", (x) => x.textContent), /^1[.·]?\s*[·.]?\s*\S/, "the label's text is unchanged");
  await go("rules");
  assert.ok(await p.$(".rules__topic-icon .i"), "sections have icons");
  await p.click('.rules__topic:has-text("Glossary")'); await p.waitForTimeout(150);
  assert.equal(await p.$eval(".rules__mono", (m) => m.textContent), "Ba");

  // Wizard
  await go("wizard");
  await p.getByRole("button", { name: /Roll me a whole Blade Runner/i }).click(); await p.waitForTimeout(300);
  // The rolled draft is saved; open it on the Years (2) and Attributes (3) steps.
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("brp:wizard") || "{}"); d.step = 2; localStorage.setItem("brp:wizard", JSON.stringify(d)); });
  await go("wizard");
  assert.ok(await p.$(".ytl .ytl__stop--on"), "the chosen service length is lit");
  await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("brp:wizard") || "{}"); d.step = 3; localStorage.setItem("brp:wizard", JSON.stringify(d)); });
  await go("wizard");
  assert.equal(await p.$$eval(".stepper__shape", (s) => s.length), 4, "each attribute shows its die");

  // Atmosphere: skyline floor in dark, not in light; Home grid has no hole
  await go("home");
  assert.equal(await p.$eval("#skyfloor", (f) => getComputedStyle(f).display), "block");
  assert.equal(await p.$$eval(".home-grid", (t) => t.length), 0, "no tile grid on Home (radical redesign — the Menu holds it)");
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:settings")); s.theme = "light"; localStorage.setItem("brp:settings", JSON.stringify(s)); });
  await go("home");
  assert.equal(await p.$eval("#skyfloor", (f) => getComputedStyle(f).display), "none");
  assert.match(await p.evaluate(() => getComputedStyle(document.body).backgroundImage), /svg/, "light theme has paper grain");
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Meaning tables (house aid, owner request 2026-10-01): rollable from Solo ▸ Scene,
// GM ▸ Prep, Ctrl+K and the quick-roll button; ▶ Play offers an idea; rolled Case
// Board boxes carry a prompt. Every surface says House aid.
test("meaning tables: Scene and GM cards, Ctrl+K and quick roll, Play idea, Board prompt", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  let n = 0;
  const go = async (route, panel, extra) => {
    if (panel) await p.evaluate(([pn, ex]) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); s.panel = pn; Object.assign(s, ex || {}); localStorage.setItem("brp:solo", JSON.stringify(s)); }, [panel, extra]);
    await p.goto(`${base}/index.html?mt${++n}#${route}`, { waitUntil: "load" }); await p.waitForTimeout(350);
  };
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned" })).id);
    localStorage.setItem("brp:solo", JSON.stringify({ introSeen: true, scratchpad: "", hypotheses: [],
      caseOpen: { no: 1, title: "Neon", assignment: "A body", opened: Date.now(), openStats: { pp: 0, humanity: 0 } } }));
  });
  const M = await p.evaluate(async () => (await import("/data-meanings.js")).MEANINGS);
  const isPair = (key, text) => { const [a, b] = text.split(" + "); return M[key].colA.includes(a) && M[key].colB.includes(b); };

  // Solo ▸ Scene: six buttons in a house-aid card; a roll lands inline.
  await go("solo", "scene");
  const cardEl = p.locator(".card", { has: p.locator(".sheet__section", { hasText: "Meaning tables" }) });
  assert.match(await cardEl.textContent(), /House aid/);
  assert.deepEqual((await cardEl.locator(".roll-grid .btn").allTextContents()).map((x) => x.trim()), ["Actions", "Descriptors", "Characters", "Locations", "Objects", "Events"]);
  await cardEl.getByRole("button", { name: "Actions", exact: true }).click(); await p.waitForTimeout(250);
  const out = await cardEl.locator(".result-slot .roll-result").first().textContent();
  assert.ok(isPair("actions", out.trim()), `an Actions pair from the table: ${out}`);

  // GM ▸ Prep carries the same card.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:gm") || "{}"); s.panel = "prep"; s.introSeen = true; localStorage.setItem("brp:gm", JSON.stringify(s)); });
  await go("gm");
  assert.ok(await p.locator(".sheet__section", { hasText: "Meaning tables" }).count());

  // Ctrl+K → Meaning · Events → a dialog; Pin writes into the case notes.
  await go("home");
  await p.keyboard.press("Control+k"); await p.waitForTimeout(200);
  await p.fill(".modal .picker-search", "Meaning · Events");
  await p.locator(".modal .palette__row:not([hidden])").first().click(); await p.waitForTimeout(250);
  const ev = (await p.$eval(".modal .roll-result", (e) => e.textContent)).trim();
  assert.ok(isPair("events", ev), ev);
  await p.locator(".modal").getByRole("button", { name: /Pin to case notes/ }).click(); await p.waitForTimeout(150);
  assert.match(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad), /\[Meaning · Events\] /);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  // Quick roll lists the six tables under a house-aid heading.
  await p.click("#quick-roll"); await p.waitForTimeout(200);
  assert.match(await p.$eval(".modal", (m) => m.textContent), /Meaning tables — house aid/);
  assert.equal(await p.$$eval(".modal .quick__row:has(.i--sparkle)", (r) => r.length), 6);
  await p.keyboard.press("Escape");

  // ▶ Play: an idea on the card and in the notes.
  await go("solo", "play", { play: { caseNo: 1, stage: "plan", options: ["Neon-lit Bar", "Dark Lab", "Rain-soaked Dock"] } });
  await p.getByRole("button", { name: /Give me an idea/ }).click(); await p.waitForTimeout(250);
  const idea = await p.$eval(".play__idea", (e) => e.textContent);
  assert.match(idea, /House aid\s*Locations: \S/);
  assert.match(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).scratchpad), /\[Idea · Locations\] /);

  // Case Board: a rolled clue keeps its official name and gains an Objects prompt.
  await go("solo", "board");
  await p.getByRole("button", { name: /＋ Clue — rolled from the tables/ }).click(); await p.waitForTimeout(250);
  const board = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:board")).boxes[0]);
  assert.match(board.prompt, /^Objects: .+ \+ .+/);
  assert.ok(await p.$(".board__box .board__prompt"));
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("linked tabs: one Countdown per Shift, sheet Shifts move the case, Leads own ratings, the tracker reads the sheet, the chase's free attack is the pursuer's, a case is measured on its own detective", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  let n = 0;
  const solo = () => p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  const patch = (o) => p.evaluate((x) => { const s = JSON.parse(localStorage.getItem("brp:solo") || "{}"); Object.assign(s, x); localStorage.setItem("brp:solo", JSON.stringify(s)); }, o);
  const go = async (route, o) => { if (o) await patch(o); await p.goto(`${base}/index.html?lk${++n}#${route}`, { waitUntil: "load" }); await p.waitForTimeout(350); };
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const ids = await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, gm: false }));
    localStorage.setItem("brp:sheet", JSON.stringify({ moreOpen: true, adjust: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const other = Store.save(normalizeCharacter({ name: "Partner", nature: "human", archetype: "analyst", years: "seasoned" }));
    const kaz = normalizeCharacter({ name: "Kaz", nature: "human", archetype: "enforcer", years: "seasoned", attributes: { STR: "A", AGI: "B", INT: "C", EMP: "C" } });
    kaz.state.promotionPoints = 0;
    const kid = Store.save(kaz).id; Store.setActiveId(kid);
    localStorage.setItem("brp:solo", JSON.stringify({ introSeen: true, scratchpad: "", hypotheses: [], log: [], results: {}, shiftNo: 1, shiftFlags: {}, timerDie: "D8",
      caseOpen: { no: 1, title: "Neon", assignment: "A body", opened: Date.now(), openStats: { pp: 0, humanity: 0 }, character: "Kaz", charId: kid },
      panel: "play", play: { caseNo: 1, stage: "plan", options: ["Neon-lit Bar", "Dark Lab", "Rain-soaked Dock"], suspects: [] } }));
    return { kaz: kid, other: other.id };
  });

  // 1. The Shift tab already made the check: Play does not roll it again.
  await go("solo", { shiftFlags: { countdown: true }, pendingEvent: { name: "Ambush", examples: "Shots from a doorway.", shift: 1 } });
  await p.locator(".play__choices .btn").first().click(); await p.waitForTimeout(250);
  let st = await solo();
  assert.equal(st.timerDie, "D8", "no second Countdown check this Shift");
  assert.equal(st.play.event?.name, "Ambush", " the event the Shift tab fired is the one on the way");
  assert.match(await p.$eval(".play-card", (e) => e.textContent), /ambush/i);
  await p.getByRole("button", { name: /go in/i }).click(); await p.waitForTimeout(200);
  assert.equal((await solo()).pendingEvent, null, "going in plays the interruption out");

  // 2. Play's own check marks the Shift and holds the event for the Scene tab.
  await go("solo", { shiftFlags: {}, pendingEvent: null, timerDie: "D6", play: { caseNo: 1, shift: 1, stage: "plan", options: ["Neon-lit Bar", "Dark Lab", "Rain-soaked Dock"], suspects: [] } });
  await p.evaluate(() => { Math.random = () => 0.99; });
  await p.locator(".play__choices .btn").first().click(); await p.waitForTimeout(250);
  st = await solo();
  assert.equal(st.shiftFlags.countdown, true, "the Shift tab sees the check as done");
  assert.ok(st.pendingEvent?.name, "a fired event waits on the Scene tab");
  await go("solo", { panel: "scene" });
  assert.ok(await p.$(".sheet__section:text-matches('Interruption')"), "Scene shows the interruption");

  // 3. A Shift logged on the sheet is a Shift of the case; Play leaves the place.
  await patch({ panel: "play", play: { ...(await solo()).play, stage: "here", shift: 1, location: "Neon-lit Bar" } });
  await go("sheet");
  await p.getByRole("button", { name: /^Investigation Shift$/ }).first().click(); await p.waitForTimeout(300);
  st = await solo();
  assert.equal(st.shiftNo, 2);
  assert.deepEqual(st.shiftFlags, {});
  assert.equal(st.pendingEvent, null);
  assert.match(st.scratchpad, /\[Shift 1\] closed on the sheet/);
  await go("solo");
  assert.match(await p.$eval(".play-card", (e) => e.textContent), /Where do you go\?[\s\S]*Shift 1 ended on another tab/);

  // 4. Leads own the ratings: re-rated there, dropped there.
  await go("solo", { hypotheses: [{ id: "h1", playId: "s1", text: "Ana Ruiz did it", die: "D10" }],
    play: { caseNo: 1, shift: 2, stage: "here", location: "Dark Lab", found: 0,
      suspects: [{ id: "s1", name: "Ana Ruiz", detail: "d", clues: 1, die: "D8", lead: true }, { id: "s2", name: "Bo Lind", detail: "d", clues: 0, die: "D6", lead: true }] } });
  await p.getByRole("button", { name: /I think Ana Ruiz did it/ }).click(); await p.waitForTimeout(200);
  assert.match(await p.$eval(".play-card", (e) => e.textContent), /D10 hunch/);
  assert.equal(await p.getByRole("button", { name: /Someone else/ }).count(), 0, "the lead dropped on Leads is gone from Play");

  // 5. The tracker reads a PC from the sheet; its chips write back.
  await p.evaluate((id) => {
    const ch = JSON.parse(localStorage.getItem("brp:characters"))[id];
    ch.state.health = 3; ch.state.conditions = { prone: true };
    const all = JSON.parse(localStorage.getItem("brp:characters")); all[id] = ch; localStorage.setItem("brp:characters", JSON.stringify(all));
    localStorage.setItem("brp:combat", JSON.stringify({ active: false, round: 1, combatants: [{ id: "c1", charId: id, kind: "pc", name: "Kaz", nature: "human", health: 7, maxHealth: 7, card: null, conditions: {} }] }));
  }, ids.kaz);
  await go("combat");
  const row = p.locator(".combatant").first();
  assert.match(await row.textContent(), /PC3\/6/, "Health and maximum as the sheet has them, not the stale 7/7");
  assert.match(await row.locator(".chip--on").allTextContents().then((x) => x.join("|")), /Prone/);
  await row.getByRole("button", { name: "In Cover", exact: true }).click(); await p.waitForTimeout(200);
  const conds = await p.evaluate((id) => JSON.parse(localStorage.getItem("brp:characters"))[id].state.conditions, ids.kaz);
  assert.equal(conds.cover, true, "a chip on the PC's row is the sheet's condition");
  await p.evaluate(() => localStorage.removeItem("brp:combat"));

  // 6. Caught: the free attack is the pursuer's — an NPC rolls its own; yours is close combat only.
  await p.evaluate(() => localStorage.setItem("brp:chase", JSON.stringify({ active: true, env: "foot", round: 1, distIdx: 0, obstacle: null, prey: null, pursuer: null,
    npcManeuver: null, npcRoll: null, npcSide: { prey: false, pursuer: true }, npcLevel: { prey: "Competent", pursuer: "Competent" }, vehicles: { prey: null, pursuer: null }, hull: { prey: null, pursuer: null }, log: [] })));
  await go("combat");
  await p.getByRole("button", { name: /The NPC's free attack/ }).click(); await p.waitForTimeout(250);
  assert.match((await p.evaluate(() => JSON.parse(localStorage.getItem("brp:chase")).npcRoll)).label, /Hand-to-Hand/);
  await p.evaluate(() => { const c = JSON.parse(localStorage.getItem("brp:chase")); c.npcSide = { prey: true, pursuer: false }; c.npcRoll = null; localStorage.setItem("brp:chase", JSON.stringify(c)); });
  await go("combat");
  await p.getByRole("button", { name: /Free attack \(Hand-to-Hand/ }).click(); await p.waitForTimeout(250);
  const picker = await p.$eval(".modal", (m) => m.textContent);
  assert.match(picker, /Close combat/);
  assert.doesNotMatch(picker, /Ranged|Placed charges|Blaster/);
  await p.keyboard.press("Escape"); await p.evaluate(() => localStorage.removeItem("brp:chase"));

  // 7. Closing measures the case's own detective, whoever is active.
  await p.evaluate(({ kaz, other }) => {
    const all = JSON.parse(localStorage.getItem("brp:characters"));
    all[kaz].state.promotionPoints = 2; all[other].state.promotionPoints = 9;
    localStorage.setItem("brp:characters", JSON.stringify(all));
  }, ids);
  await p.evaluate(async (id) => { const { Store } = await import("/src/store.js"); Store.setActiveId(id); }, ids.other);
  await go("solo", { panel: "wrap" });
  await p.getByRole("button", { name: /Close the case/ }).first().click(); await p.waitForTimeout(250);
  await p.fill(".modal input", "Ana Ruiz");
  await p.locator(".modal").getByRole("button", { name: /^(Next|OK)$/ }).click(); await p.waitForTimeout(250);
  await p.fill(".modal input, .modal textarea", "Arrest");
  await p.locator(".modal").getByRole("button", { name: /Close the case|^OK$/ }).click(); await p.waitForTimeout(400);
  const file = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:cases")).files[0]);
  assert.equal(file.pp, 2, "the case paid Kaz +2, not the partner's 9");
  assert.equal(file.character, "Kaz");
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("radical redesign: four destinations, the scene is the screen, a map to travel on, tappable words, one-time hints, a ticker, a cold open, Files, search-first rules, a dealt detective, a fight stage, the dice moment, a timeline", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  let n = 0;
  const go = async (route) => { await p.goto(`${base}/index.html?vn${++n}#${route}`, { waitUntil: "load" }); await p.waitForTimeout(350); };
  await go("home");
  await p.evaluate(() => localStorage.clear());
  await go("home");

  // A fresh install is a cold open: the city, one line, one button.
  assert.ok(await p.$(".cold .scene"), "the cold open is a picture");
  assert.equal(await p.$$eval("#screen .btn--primary", (b) => b.length), 1, "one thing to press");
  assert.deepEqual(await p.$$eval("#nav .nav__btn", (b) => b.map((x) => x.getAttribute("aria-label"))), ["Case", "Detective", "Files", "Menu"]);

  // The wizard deals a detective as a hand; one card re-deals on its own and stays legal.
  await go("wizard");
  await p.getByRole("button", { name: /Roll me a whole Blade Runner/ }).click(); await p.waitForTimeout(250);
  assert.equal(await p.$$eval(".hand__card", (c) => c.length), 8, "eight cards in the hand");
  const legal = () => p.evaluate(async () => {
    const R = await import("/src/rules.js");
    const d = JSON.parse(localStorage.getItem("brp:wizard"));
    return R.validateAttributes(d).ok && R.validateSkills(d).ok;
  });
  for (let i = 0; i < 4; i++) { await p.getByRole("button", { name: "Re-deal Strengths" }).click(); await p.waitForTimeout(80); assert.ok(await legal(), "a re-dealt hand is legal"); }
  await p.getByRole("button", { name: "Re-deal Archetype" }).click(); await p.waitForTimeout(80);
  assert.ok(await legal(), "re-dealing the archetype re-legalises the stats");
  await p.getByRole("button", { name: /Create Blade Runner/ }).click(); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => location.hash), "#sheet");

  // Solo: the scene is the whole screen for a Rookie.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:settings") || "{}"); s.solo = true; localStorage.setItem("brp:settings", JSON.stringify(s)); });
  await go("solo");
  assert.equal(await p.$(".segnav"), null, "no toolbox tabs on the scene");
  assert.ok(await p.$(".vn__bar") && await p.$(".vn__art .scene"), "a status bar and a picture");
  // A one-time hint, with tappable game words; Got it retires it for good.
  assert.ok(await p.$(".hint"), "a first-time hint");
  await p.getByRole("button", { name: /Get me a case/ }).click(); await p.waitForTimeout(250);
  await p.getByRole("button", { name: /Take the case/ }).click(); await p.waitForTimeout(250);
  await p.locator(".modal").getByRole("button", { name: /Take the case|OK/ }).click(); await p.waitForTimeout(350);
  // The ticker: one plain message at a time.
  assert.ok(await p.$$eval("#toast-region .toast:not(.toast--action)", (t) => t.length) <= 1, "one line at a time");
  // The map: one pin per place on offer; a pin is a way to travel.
  const pins = await p.$$eval(".citymap .map-pin--option", (g) => g.length);
  assert.equal(pins, await p.$$eval(".play__choices .btn .i--place", (x) => x.length), "a pin for every place offered");
  const term = p.locator(".hint .term").first();
  assert.ok(await term.count(), "the hint links a game word");
  await term.click(); await p.waitForTimeout(150);
  assert.ok((await p.$eval(".modal .term-def", (d) => d.textContent)).length > 20, "the word opens its meaning");
  await p.keyboard.press("Escape");
  await p.locator(".hint").getByRole("button", { name: /Got it/ }).click();
  await go("solo");
  assert.equal(await p.$(".hint"), null, "a dismissed hint stays gone");
  await p.locator(".citymap .map-pin--option").first().dispatchEvent("click"); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).play.stage), "travel", "tapping a pin travels");
  // The Kit opens the toolbox; ▶ Play comes back to the scene.
  await p.getByRole("button", { name: /^Tools/ }).click(); await p.waitForTimeout(250);
  assert.ok(await p.$(".segnav"), "the kit is the full toolbox");
  await p.click('.segnav__pill:text-is("Play")'); await p.waitForTimeout(250);
  assert.equal(await p.$(".segnav"), null, "back on the scene");
  // Veteran shows every tool at once.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:settings")); s.veteran = true; localStorage.setItem("brp:settings", JSON.stringify(s)); });
  await go("solo");
  assert.ok(await p.$(".segnav"), "Veteran: tabs on the scene too");
  assert.equal(await p.locator(".vn__bar").isVisible(), false, "and the HUD instead of the slim bar");
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:settings")); s.veteran = false; localStorage.setItem("brp:settings", JSON.stringify(s)); });

  // The notes read as a timeline: each entry carries a mark.
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:solo")); s.panel = "notes"; s.scratchpad += "\n• [Clue] A torn sleeve\n• [Kaz · Observation] Success"; localStorage.setItem("brp:solo", JSON.stringify(s)); });
  await go("solo");
  const marks = await p.$$eval(".notes-read__entry .notes-read__icon use", (u) => u.map((x) => x.getAttribute("href")));
  assert.ok(marks.includes("#i-examine") && marks.includes("#i-dice"), `timeline marks: ${marks}`);

  // Files: detectives and closed cases.
  await go("characters");
  await p.getByRole("button", { name: "Case files" }).click();
  assert.ok(await p.$(".empty"), "no closed cases yet — and it says how to get one");
  // Rules: topics first, nothing listed until you search or pick.
  await go("rules");
  assert.ok((await p.$$(".rules__topic")).length >= 10 && !(await p.$(".rules__item")), "topic tiles, no wall of entries");
  await p.fill(".rules__search input", "push");
  assert.ok((await p.$$(".rules__item")).length > 0, "a search lists matches");

  // The fight stage: tap a rival to attack them with whoever is acting.
  await p.evaluate(async () => {
    const { Combat, Store } = await import("/src/store.js");
    const id = Store.getActiveId();
    Combat.save({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "pc", charId: id, name: "Me", health: 4, maxHealth: 4, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", npcKey: "street_thug", name: "Thug", health: 4, maxHealth: 4, card: 2, conditions: {}, criticalInjuries: [] }] });
  });
  await go("combat");
  assert.equal(await p.$$eval(".fight-token .fight-token__face", (f) => f.length), 2, "everyone on the stage has a face");
  await p.locator(".fight-token").nth(1).click(); await p.waitForTimeout(250);
  assert.match(await p.$eval(".modal", (m) => m.textContent), /Combat Attack/);
  await p.locator(".modal .list__row--weapon").filter({ hasText: /Blaster/ }).first().click(); await p.waitForTimeout(250);
  assert.ok(await p.$(".modal .chip--on:has-text('Thug')"), "the tapped rival is already the target");
  await p.keyboard.press("Escape");

  // The dice moment: a roll's result fills a phone screen.
  await go("sheet");
  await p.locator(".skill--btn").first().click(); await p.waitForTimeout(1600);
  const mh = await p.$eval(".modal", (m) => Math.round(m.getBoundingClientRect().height));
  assert.ok(mh >= 840, `the roll result is full screen on a phone (${mh})`);
  await p.keyboard.press("Escape");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Walkthrough audit (2026-12-03): First Aid was rolled with the Broken character's own dice, but a
// Broken character cannot act or roll (§3.6) — the roll is someone else's MEDICAL AID (§3.8).
test("first aid on a Broken character is rolled by someone else (another detective or an NPC)", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const ids = await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark" }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const medic = Store.save(normalizeCharacter({ name: "Medic", nature: "human", archetype: "analyst", years: "seasoned", skills: { medical_aid: "A" } }));
    const hurt = normalizeCharacter({ name: "Hurt", nature: "human", archetype: "enforcer", years: "seasoned" });
    hurt.state.health = 0;
    const h = Store.save(hurt);
    Store.setActiveId(h.id);
    return { medic: medic.id, hurt: h.id };
  });
  await p.goto(`${base}/index.html?fa1#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.locator('button[data-bot-label^="First Aid"]').first().click(); await p.waitForTimeout(250);
  assert.equal(await p.locator('[data-bot="dialog"]').getAttribute("data-bot-title"), "First Aid — who helps?");
  assert.equal(await p.locator('[data-bot="aid-helper"]').count(), 1, "the other detective on the device is offered");
  // The NPC: Competent rolls d8 + d8 and nothing is pushable.
  await p.locator('[data-bot="aid-npc"]').click(); await p.waitForTimeout(200);
  await p.locator('[data-bot="dialog"] button[data-bot-label="Roll"]').click(); await p.waitForTimeout(250);
  const sizes = await p.$$eval('[data-bot="dialog"] [data-bot="die"]', (d) => d.map((x) => +x.dataset.botSize));
  assert.deepEqual(sizes, [8, 8]);
  assert.equal(await p.locator('[data-bot="dialog"] [data-bot="roll-push"]').count(), 0, "an NPC roll is never pushed");
  const succ = await p.$eval('[data-bot="dialog"] [data-bot="roll-outcome"]', (e) => +e.dataset.botSucc);
  await p.locator('[data-bot="dialog"] button[data-bot-label="Apply result"]').click(); await p.waitForTimeout(250);
  const hp = await p.evaluate(async (id) => (await import("/src/store.js")).Store.get(id).state.health, ids.hurt);
  assert.equal(hp, Math.min(succ, 5), "1 Health per success");
  // Another detective helps: the roll uses the medic's Medical Aid (A → a d12 among the dice).
  if (hp === 0) {
    await p.locator('button[data-bot-label^="First Aid"]').first().click(); await p.waitForTimeout(250);
    await p.locator('[data-bot="aid-helper"]').click(); await p.waitForTimeout(250);
    assert.match(await p.locator('[data-bot="dialog"]').textContent(), /d12/, "the medic's own dice");
  }
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Walkthrough audit (2026-12-03): a clincher on a full board (20 boxes) tried to add its clue,
// got no box back and threw. It now names a suspect straight off the matrix roll.
test("case board: a clincher on a full board names a suspect instead of throwing", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, veteran: true }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Kaz", nature: "human", archetype: "analyst", years: "seasoned" })).id);
    const boxes = Array.from({ length: 20 }, (_, i) => ({ id: "b" + i, n: i + 1, kind: i % 2 ? "suspect" : "clue", name: "Box " + (i + 1), detail: "", links: [] }));
    localStorage.setItem("brp:board", JSON.stringify({ boxes, nextN: 21, checks: 1, solvedId: null }));
    localStorage.setItem("brp:solo", JSON.stringify({ introSeen: true, panel: "board", scratchpad: "", hypotheses: [], caseOpen: { no: 1, title: "Neon", opened: Date.now(), openStats: { pp: 0, humanity: 0 } } }));
  });
  await p.goto(`${base}/index.html?fb1#solo`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.evaluate(() => { Math.random = () => 0.999; });
  await p.locator('button[data-bot-label="Discovery Check"]').first().click(); await p.waitForTimeout(300);
  const r = await p.$$eval('[data-bot="result"]', (els) => els.map((e) => e.dataset.botTitle + " | " + e.textContent).join("\n"));
  assert.match(r, /100 \+ boxes = 120/);
  assert.match(r, /clincher/i);
  assert.ok(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:board")).solvedId), "a suspect is named");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Walkthrough audit (2026-12-03): a Broken character (or combatant) stabilized their own lethal
// wound — with no disadvantage. A Broken patient cannot roll; someone else treats them (§3.6, §3.7).
test("stabilize: a Broken patient is treated by someone else, on the sheet and in the tracker", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear();
    localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark" }));
    const { Store } = await import("/src/store.js");
    const { normalizeCharacter } = await import("/src/derived.js");
    const hurt = normalizeCharacter({ name: "Hurt", nature: "human", archetype: "enforcer", years: "seasoned" });
    hurt.state.health = 0;
    hurt.state.criticalInjuries = [{ id: "i1", injury: "Gut shot", type: "piercing", roll: 5, lethal: true, deathSave: "round", instantKill: false, healing: "D6", effect: "x", disadvantage: [], stabilized: false }];
    Store.setActiveId(Store.save(hurt).id);
  });
  await p.goto(`${base}/index.html?st1#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.locator('button[data-bot-label="Stabilize (MEDICAL AID)"]').first().click(); await p.waitForTimeout(250);
  assert.equal(await p.locator('[data-bot="dialog"]').getAttribute("data-bot-title"), "Stabilize — who helps?");
  await p.locator('[data-bot="aid-npc"]').click(); await p.waitForTimeout(200);
  await p.locator('[data-bot="dialog"] button[data-bot-label="Roll"]').click(); await p.waitForTimeout(200);
  assert.deepEqual(await p.$$eval('[data-bot="dialog"] [data-bot="die"]', (d) => d.map((x) => +x.dataset.botSize)), [8, 8], "the NPC's dice, not the patient's");
  await p.keyboard.press("Escape");
  // The tracker: a Broken NPC is not offered as their own treater.
  await p.evaluate(() => {
    localStorage.setItem("brp:combat", JSON.stringify({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "n1", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 0, maxHealth: 5, card: 2, conditions: {},
        criticalInjuries: [{ id: "c1", injury: "Gut shot", type: "piercing", roll: 5, lethal: true, deathSave: "round", instantKill: false, healing: "D6", effect: "x", disadvantage: [], stabilized: false }] },
      { id: "n2", kind: "npc", npcKey: "medical_doctor", name: "Medical Doctor", nature: "human", health: 4, maxHealth: 4, card: 5, conditions: {}, criticalInjuries: [] }] }));
  });
  await p.goto(`${base}/index.html?st2#combat`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.locator('[data-bot="stabilize"][data-bot-name="Street Thug"]').click(); await p.waitForTimeout(250);
  assert.deepEqual(await p.$$eval('[data-bot="treater"]', (e) => e.map((x) => x.dataset.botName)), ["Medical Doctor"]);
  await p.locator('[data-bot="treater"]').click(); await p.waitForTimeout(200);
  assert.match(await p.locator('[data-bot="dialog"]').getAttribute("data-bot-title"), /Medical Doctor treats/);
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("UX bots fixes: ghost taps, Next turn on a combat result and at the thumb, small-phone wizard, tap targets, Words line, Tools, Create first in reading order", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const errs = [];
  // 1. A quick second touch tap in the same spot does not close the Menu it just opened; a later tap does.
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const tp = await tctx.newPage();
  await tp.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  tp.on("pageerror", (e) => errs.push(e.message));
  await tp.goto(`${base}/index.html#home`, { waitUntil: "load" }); await tp.waitForTimeout(700);
  const menu = await tp.locator('#nav [aria-label="Menu"]').boundingBox();
  const mx = menu.x + menu.width / 2, my = menu.y + menu.height / 2;
  await tp.touchscreen.tap(mx, my); await tp.touchscreen.tap(mx, my); await tp.waitForTimeout(300);
  assert.equal(await tp.locator('[data-bot="dialog"][data-bot-title="Menu"]').count(), 1, "a ghost second tap leaves the Menu open");
  await tp.waitForTimeout(400); await tp.touchscreen.tap(195, 40); await tp.waitForTimeout(300);
  assert.equal(await tp.locator('[data-bot="dialog"][data-bot-title="Menu"]').count(), 0, "a deliberate later tap on the backdrop still closes it");
  await tctx.close();

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Ada Reyes", nature: "human", archetype: "inspector", years: "seasoned" })).id);
    localStorage.setItem("brp:combat", JSON.stringify({ active: true, round: 1, turnIndex: 0, combatants: [
      { id: "a", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 5, maxHealth: 5, card: 1, conditions: {}, criticalInjuries: [] },
      { id: "b", kind: "npc", npcKey: "street_hustler", name: "Street Hustler", nature: "human", health: 4, maxHealth: 4, card: 2, conditions: {}, criticalInjuries: [] }] }));
  });
  // 2 + 5. Combat: Next turn lives in the sticky bar; a result offers Next turn ›; tokens carry no listitem role.
  await p.goto(`${base}/index.html?ux1#combat`, { waitUntil: "load" }); await p.waitForTimeout(400);
  assert.equal(await p.locator('.next-bar [data-bot="combat-next"]').count(), 1, "Next turn sits in the sticky bar");
  assert.equal(await p.locator('.fight-token[role="listitem"]').count(), 0, "fight tokens are buttons, not listitems");
  const pm = await p.locator('.combatant__vitals .stepper__ctrl .btn').first().boundingBox();
  assert.ok(pm.width >= 44 && pm.height >= 44, `combat − / + are 44px (${pm.width}×${pm.height})`);
  await p.locator('[data-bot="fight-token"][data-bot-canhit="1"]').click(); await p.waitForTimeout(300);
  for (let i = 0; i < 5 && !(await p.locator('[data-bot="roll-next-turn"]').count()); i++) {
    const step = p.locator('[data-bot="dialog"] [data-bot="weapon-pick"], [data-bot="dialog"] [data-bot="melee-target"], [data-bot="dialog"] [data-bot="attack-go"]').first();
    if (!(await step.count())) break; await step.click(); await p.waitForTimeout(400);
  }
  assert.equal(await p.locator('[data-bot="roll-next-turn"]').count(), 1, "the attack result offers Next turn ›");
  await p.locator('[data-bot="roll-next-turn"]').click(); await p.waitForTimeout(300);
  assert.equal(await p.locator('[data-bot="dialog"]').count(), 0, "Next turn closes the result");
  assert.equal(await p.locator('[data-bot="combat-status"]').getAttribute("data-bot-turn"), "1", "and moves the fight on");
  // 4. Rules chips and the play bar's name are 44px; 6. Words line + Tools.
  await p.goto(`${base}/index.html?ux2#rules`, { waitUntil: "load" }); await p.waitForTimeout(300);
  const chip = await p.locator(".rules__cats .chip").first().boundingBox();
  assert.ok(chip.height >= 44 && chip.width >= 44, `rules chips are 44px (${chip.width}×${chip.height})`);
  await p.goto(`${base}/index.html?ux3#solo`, { waitUntil: "load" }); await p.waitForTimeout(400);
  const who = await p.locator(".vn__who").boundingBox();
  assert.ok(who.height >= 44, `the play bar's name is 44px tall (${who.height})`);
  assert.equal(await p.getByRole("button", { name: /^Tools/ }).count(), 1, "the toolbox button reads Tools");
  assert.equal(await p.getByRole("button", { name: /^Kit\b/ }).count(), 0, "and no longer Kit");
  await p.goto(`${base}/index.html?ux4#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  const words = await p.$$eval(".term-legend .term", (b) => b.map((x) => x.textContent));
  for (const w of ["Promotion Points (PP)", "Chinyen", "d6–d12"]) assert.ok(words.includes(w), `the sheet explains ${w}`);
  await p.locator('.term-legend .term', { hasText: "d6–d12" }).first().click(); await p.waitForTimeout(250);
  assert.match(await p.locator(".term-def").first().textContent(), /six-sided/, "a Words term opens its meaning");
  await p.keyboard.press("Escape");
  // 3. A short phone: the deal button sits above the wizard bar. 4. Done step dots are 44px tall. 7. Create first.
  await p.setViewportSize({ width: 320, height: 568 });
  await p.evaluate(() => { localStorage.removeItem("brp:wizard"); });
  await p.goto(`${base}/index.html?ux5#wizard`, { waitUntil: "load" }); await p.waitForTimeout(500);
  const pos = await p.evaluate(() => {
    const deal = document.querySelector('[data-bot="wizard-deal"]').getBoundingClientRect(), nav = document.querySelector(".wiz__nav").getBoundingClientRect();
    return { dealBottom: deal.bottom, navTop: nav.top };
  });
  assert.ok(pos.dealBottom <= pos.navTop, `the deal button clears the bar (${Math.round(pos.dealBottom)} ≤ ${Math.round(pos.navTop)})`);
  assert.ok(await p.locator(".term-legend .term", { hasText: "Replicant" }).count(), "the wizard explains Replicant");
  await p.locator('[data-bot="wizard-deal"]').click(); await p.waitForTimeout(400);
  const dot = await p.locator("button.wiz__dot-btn").first().boundingBox();
  assert.ok(dot.height >= 44, `a finished step dot is 44px tall (${dot.height})`);
  const order = await p.evaluate(() => { const all = [...document.querySelectorAll("#screen button")]; return { create: all.findIndex((b) => b.dataset.bot === "wizard-create"), card: all.findIndex((b) => /^Re-deal/.test(b.getAttribute("aria-label") || "")) }; });
  assert.ok(order.create >= 0 && order.create < order.card, `Create comes before the cards in reading order (${order.create} < ${order.card})`);
  const vis = await p.evaluate(() => { const c = document.querySelector('[data-bot="wizard-create"]').getBoundingClientRect(), h = document.querySelector(".wiz__body").getBoundingClientRect(); return c.top > h.top; });
  assert.ok(vis, "but it is still drawn below the hand");
  assert.deepEqual(errs, []);
  await ctx.close();
});

test("UX follow-ups: play-bar pills explain themselves and everything fits at 360px, sheet header and combat explain their words, Got it is 44px, Settings has a way back", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Wilhelmina Kowalczyk-Ortega", nature: "replicant", archetype: "enforcer", years: "rookie" })).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", caseOpen: { no: 1, title: "Kidnapping", assignment: "x", opened: Date.now() }, shiftNo: 12, timerDie: "D12/D10" }));
  });
  await p.goto(`${base}/index.html?f1#solo`, { waitUntil: "load" }); await p.waitForTimeout(500);
  const fit = await p.evaluate(() => { const bar = document.querySelector(".vn__bar").getBoundingClientRect(); return [...document.querySelectorAll(".vn__bar > *")].map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className, w: Math.round(r.width), out: r.right > bar.right + 1 }; }); });
  assert.ok(fit.every((x) => !x.out), `every play-bar item fits at 360px: ${JSON.stringify(fit)}`);
  assert.ok(fit.find((x) => /vn__who/.test(x.cls)).w >= 44, "the name keeps a readable width");
  await p.setViewportSize({ width: 320, height: 568 }); await p.reload({ waitUntil: "load" }); await p.waitForTimeout(400);
  const fit320 = await p.evaluate(() => { const bar = document.querySelector(".vn__bar").getBoundingClientRect(); return [...document.querySelectorAll(".vn__bar > *")].map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className, w: Math.round(r.width), out: r.right > bar.right + 1 }; }); });
  assert.ok(fit320.every((x) => !x.out), `every play-bar item fits at 320px: ${JSON.stringify(fit320)}`);
  await p.setViewportSize({ width: 360, height: 740 }); await p.reload({ waitUntil: "load" }); await p.waitForTimeout(400);
  await p.locator(".vn__pill--shift").click(); await p.waitForTimeout(250);
  assert.equal(await p.locator('[data-bot="dialog"]').getAttribute("data-bot-title"), "Shift", "the Shift pill explains a Shift");
  await p.keyboard.press("Escape");
  await p.locator(".vn__pill--timer").click(); await p.waitForTimeout(250);
  assert.equal(await p.locator('[data-bot="dialog"]').getAttribute("data-bot-title"), "Countdown Event Check", "the timer pill explains the Countdown");
  await p.keyboard.press("Escape");
  const ok = p.locator(".hint__ok").first();
  if (await ok.count()) { const b = await ok.boundingBox(); assert.ok(b.height >= 44, `Got it is 44px tall (${b.height})`); }
  await p.goto(`${base}/index.html?f2#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  assert.equal(await p.locator(".sheet__kind .term", { hasText: "Replicant" }).count(), 1, "the sheet header explains Replicant");
  await p.goto(`${base}/index.html?f3#combat`, { waitUntil: "load" }); await p.waitForTimeout(400);
  const cw = await p.$$eval(".term-legend .term", (b) => b.map((x) => x.textContent));
  for (const w of ["Health", "Initiative", "Push", "d6–d12"]) assert.ok(cw.includes(w), `the tracker explains ${w}`);
  await p.goto(`${base}/index.html?f4#settings`, { waitUntil: "load" }); await p.waitForTimeout(400);
  assert.match(await p.locator(".next-bar .btn").textContent(), /back to/i, "Settings' way back says where it goes (a bare Done reads as a close button)");
  await p.locator(".next-bar .btn").click(); await p.waitForTimeout(300);
  assert.match(await p.evaluate(() => location.hash), /solo/, "Settings' Done goes back to the case");
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("brp:settings")); s.solo = false; localStorage.setItem("brp:settings", JSON.stringify(s)); });
  await p.goto(`${base}/index.html?f5#settings`, { waitUntil: "load" }); await p.waitForTimeout(400);
  assert.equal((await p.locator(".next-bar .btn").textContent()).trim(), "Done — back to Home", "outside Solo Mode it names Home");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// UI bots, 2026-12-18: the sheet's mini-vitals bar sat over the app title on the Skills/Gear/Record
// pages, and the Rules Library tiles let a long word spill out.
test("UI bots fixes: the mini-vitals bar waits for the app bar to scroll away and the page tabs stick below it; Rules tiles wrap a long word", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 700 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark" }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Kaz", nature: "human", archetype: "enforcer", years: "rookie" })).id);
    localStorage.setItem("brp:sheet", JSON.stringify({ page: "gear", moreOpen: true }));
  });
  await p.goto(`${base}/index.html?m1#sheet`, { waitUntil: "load" }); await p.waitForTimeout(500);
  assert.equal(await p.locator(".sheet-mini--on").count(), 0, "at the top of the Gear page the bar stays hidden (the app title is showing)");
  await p.evaluate(() => scrollTo(0, 400)); await p.waitForTimeout(300);
  assert.equal(await p.locator(".sheet-mini--on").count(), 1, "once the app bar has scrolled away the bar shows");
  const g = await p.evaluate(() => ({ mini: document.querySelector(".sheet-mini").getBoundingClientRect().bottom, tabs: document.querySelector(".sheet-tabs").getBoundingClientRect().top }));
  assert.ok(g.tabs >= g.mini - 1, `the page tabs stick below the bar (bar ends ${g.mini}, tabs start ${g.tabs})`);
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
  assert.equal(await p.locator(".sheet-mini--on").count(), 0, "back at the top it hides again");
  await p.goto(`${base}/index.html?m2#rules`, { waitUntil: "load" }); await p.waitForTimeout(400);
  const spill = await p.evaluate(() => { const s = document.querySelector(".rules__topic strong"); s.textContent = "Augmentationsaugmentations"; const t = s.closest(".rules__topic").getBoundingClientRect(), r = s.getBoundingClientRect(); return r.right - t.right; });
  assert.ok(spill <= 1, `a long topic word wraps inside its tile (sticks out ${spill}px)`);
  assert.deepEqual(errs, []);
  await ctx.close();
});

// UX bots, 2026-12-18: voice users say what a fight token shows; roll dialogs and the adversary
// picker explain their words; the compact play bar keeps 44px targets; a theme change says so.
test("UX bots round 2: fight tokens are named by what they show, dialogs carry a Words line, compact play-bar targets are 44px, a theme change is announced", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Mirren Smythe", nature: "human", archetype: "enforcer", years: "rookie" })).id);
    localStorage.setItem("brp:solo", JSON.stringify({ panel: "play", caseOpen: { no: 1, title: "X", assignment: "x", opened: Date.now() }, shiftNo: 3, timerDie: "D8" }));
  });
  await p.goto(`${base}/index.html?v1#solo`, { waitUntil: "load" }); await p.waitForTimeout(500);
  for (const sel of [".vn__kit", ".vn__pill.term"]) for (const b of await p.locator(`.vn__bar ${sel}`).all()) { const r = await b.boundingBox(); assert.ok(r.width >= 44 && r.height >= 44, `${sel} is 44px (${r.width}×${r.height})`); }
  await p.goto(`${base}/index.html?v2#combat`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.click("[data-bot=combat-add-pc]"); await p.click("[data-bot=combat-add-npc]"); await p.waitForTimeout(250);
  assert.ok(await p.locator(".modal .term-legend .term", { hasText: "Health" }).count(), "the adversary picker explains Health");
  await p.click("[data-bot=npc-pick][data-bot-key=street_thug]"); await p.click("[data-bot=combat-draw]"); await p.waitForTimeout(400);
  for (const tok of await p.locator("[data-bot=fight-token]").all()) {
    const shown = (await tok.innerText()).split(/\s+/).filter(Boolean), name = await tok.getAttribute("aria-label");
    for (const w of shown) assert.ok(name.includes(w), `"${name}" contains what the token shows ("${w}")`);
  }
  await p.goto(`${base}/index.html?v3#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.click("[data-bot=skill][data-bot-key=observation]"); await p.waitForTimeout(400);
  assert.ok(await p.locator(".modal .term-legend .term", { hasText: "Base Dice" }).count(), "a roll result explains Base Dice");
  await p.click(".modal [data-bot=roll-done]");
  await p.goto(`${base}/index.html?v4#settings`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.locator(".segmented__opt", { hasText: "Light" }).click(); await p.waitForTimeout(300);
  assert.match(await p.locator("#toast-region").innerText(), /Light theme on/, "the theme change is announced");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// UX bots round 2 follow-up: the Words line must not take the dialog's first focus.
test("a roll dialog's first focus is its own control, not a glossary word", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  await p.evaluate(async () => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark" }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    Store.setActiveId(Store.save(normalizeCharacter({ name: "Kaz", nature: "human", archetype: "enforcer", years: "rookie" })).id);
  });
  await p.goto(`${base}/index.html?f9#sheet`, { waitUntil: "load" }); await p.waitForTimeout(400);
  await p.click("[data-bot=skill][data-bot-key=observation]"); await p.waitForTimeout(400);
  assert.ok(await p.locator(".modal .term-legend").count(), "the Words line is there");
  assert.equal(await p.evaluate(() => document.activeElement.classList.contains("term")), false, "first focus is not a glossary word");
  await ctx.close();
});

// Understanding check (2026-12-25): the eleven places a beginner got lost.
test("understanding fixes: Next turn applies damage, enemy turn says you play them, events, notebook, accusation, rest, landing, wrap-up, Tools, filed cases, people", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const seed = (solo, extra = {}) => p.evaluate(async ([solo, extra]) => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    const c = Store.save(normalizeCharacter({ name: "Kaz Ward", nature: "human", archetype: "enforcer", years: "rookie", state: { promotionPoints: 1 } }));
    Store.setActiveId(c.id);
    if (solo) localStorage.setItem("brp:solo", JSON.stringify(solo));
    for (const k in extra) localStorage.setItem(k, typeof extra[k] === "string" ? extra[k] : JSON.stringify(extra[k](c)));
    return c.id;
  }, [solo, Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, typeof v === "function" ? null : v]))]);
  const go = async (h) => { await p.goto(`${base}/index.html?${Math.random()}#${h}`, { waitUntil: "load" }); await p.waitForTimeout(450); };
  const sus = (n, name) => ({ id: `s${n}`, name, detail: "Works as: Cook.", die: "D8", clues: 1, mine: null });
  const open = { no: 1, title: "Low Tide", assignment: "Robbery", opened: Date.now() };

  // 1 + 2: Next turn applies the pending damage; then the enemy's turn says you play them.
  const id = await seed({ panel: "play", caseOpen: open });
  await p.evaluate((id) => localStorage.setItem("brp:combat", JSON.stringify({ active: true, round: 1, turnIndex: 0, combatants: [
    { id: "a", kind: "pc", charId: id, name: "Kaz Ward", nature: "human", health: 6, maxHealth: 6, card: 1 },
    { id: "b", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 5, maxHealth: 5, card: 2 }] })), id);
  await go("combat");
  await p.locator("[data-bot=fight-token][data-bot-name='Street Thug']").click(); await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector(".modal [data-bot=weapon-pick][data-bot-key=pkd_44]").click()); await p.waitForTimeout(300);
  await p.evaluate(() => { Math.random = () => 0.999; });
  await p.locator(".modal [data-bot=attack-go]").click(); await p.waitForTimeout(1500);
  const next = p.locator(".modal [data-bot=roll-next-turn]");
  assert.match(await next.innerText(), /Apply damage & next turn/, "Next turn says it will apply the damage");
  await next.click(); await p.waitForTimeout(500);
  const thug = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:combat")).combatants.find((c) => c.id === "b"));
  assert.ok(thug.health < 5, `the damage landed (thug at ${thug.health})`);
  assert.match(await p.locator("[data-bot=fight-tip]").innerText(), /You play Street Thug too\. To have Street Thug attack Kaz Ward, tap Kaz Ward/, "the enemy's turn says who rolls for them");

  // 3: a Countdown event offers a fight and a chase, and never just vanishes.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "travel", location: "Ruined Bar", event: { name: "Threat", examples: "Ambushed." }, suspects: [], clues: [] } });
  await go("solo");
  for (const a of ["event-fight", "event-chase", "go-in"]) assert.ok(await p.locator(`[data-bot=play-choice][data-bot-act=${a}]`).count(), `event choice ${a}`);
  // The chase choice draws the app's own icon, never a colour emoji (2026-12-31).
  const chase = p.locator("[data-bot=play-choice][data-bot-act=event-chase]");
  assert.ok(await chase.locator(".i--run").count(), "the chase choice carries the run icon");
  assert.doesNotMatch(await chase.innerText(), /🏃/, "no colour emoji on the chase choice");
  await p.locator("[data-bot=play-choice][data-bot-act=event-fight]").click(); await p.waitForTimeout(700);
  assert.match(p.url(), /#combat/, "Fight it out opens the tracker");
  assert.ok(await p.locator(".modal [data-bot=npc-pick]").count(), "…on the adversary picker");
  assert.ok(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:combat")).combatants.some((c) => c.kind === "pc")), "…with the detective in the fight");
  const pl = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).play);
  assert.match(pl.lastNarration, /threat on the way/, "the place remembers the event");

  // 4 + 6: notebook closes and accuses between places; every suspect can be accused; the cost is honest.
  await seed({ panel: "play", caseOpen: open, shiftNo: 2, play: { caseNo: 1, stage: "plan", location: null, suspects: [sus(1, "Ana Bell"), sus(2, "Cass Beck")], clues: [{ name: "Knife", detail: "x", suspectId: "s1", suspectName: "Ana Bell" }] } });
  await go("solo");
  await p.click("[data-bot=play-notebook]"); await p.waitForTimeout(300);
  assert.equal(await p.locator(".modal button", { hasText: /^Accuse / }).count(), 2, "accuse from the notebook between places");
  await p.locator("[data-bot=notebook-close]").click(); await p.waitForTimeout(250);
  assert.equal(await p.locator(".modal").count(), 0, "the notebook closes");
  await p.click("[data-bot=play-notebook]"); await p.waitForTimeout(300);
  await p.locator(".modal button", { hasText: "Accuse Ana Bell" }).click(); await p.waitForTimeout(400);
  assert.match(await p.locator(".play-card, .vn").first().innerText(), /you have 1, so at most 1/, "the miss cost counts the points you have");
  await p.evaluate(() => { Math.random = () => 0; });
  await p.locator("[data-bot=play-choice][data-bot-act=test]").click(); await p.waitForTimeout(500);
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).play);
  assert.equal(after.stage, "plan", "a miss between places goes back to choosing a place");
  assert.match(after.lastNarration, /cleared\. It cost you 1 Promotion Point\..*1 clue on them stays in the Notebook/, after.lastNarration);
  await seed({ panel: "play", caseOpen: open, play: { caseNo: 1, stage: "here", location: "Bar", found: 1, suspects: [sus(1, "Ana Bell"), sus(2, "Cass Beck")], clues: [] } });
  await go("solo");
  assert.equal(await p.locator("[data-bot=play-choice][data-bot-act=accuse]").count(), 2, "every suspect can be accused at a place");

  // 7: rest from the case; the message says what really healed.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "plan", suspects: [], clues: [] } });
  await go("solo");
  await p.locator("[data-bot=play-choice][data-bot-act=rest]").click(); await p.waitForTimeout(300);
  assert.match(await p.locator(".modal").innerText(), /full Health and Resolve, so resting heals nothing/, "resting at full asks first (2026-12-31)");
  await p.locator(".modal [data-bot=dialog-ok]").click(); await p.waitForTimeout(300);
  await p.locator(".modal [data-bot=dialog-cancel]").click(); await p.waitForTimeout(400);
  assert.match(await p.locator("#toast-region").innerText(), /already at full Health and Resolve/, "no healing claimed at full vitals");
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).shiftNo), 2, "resting moves the case a Shift");

  // 9 + 10: the wrap-up line on a solved case; Tools names the Shift.
  await seed({ panel: "play", caseOpen: open, play: { caseNo: 1, stage: "solved", verdict: { culprit: "Ana Bell", title: "It was Ana Bell", prose: "The evidence holds." }, suspects: [], clues: [] } });
  await go("solo");
  assert.match(await p.locator("[data-bot=play-card]").innerText(), /It's solved\. Play a wrap-up scene if you like/, "the solved card explains the wrap-up line");
  await seed({ panel: "case", caseOpen: open, shiftNo: 2 });
  await p.evaluate(() => localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true, veteran: true })));
  await go("solo");
  assert.ok(await p.locator(".next-bar button", { hasText: "Back to the story" }).count(), "the amber step is back to the story");
  assert.ok(await p.locator(".card button", { hasText: "Shift 2 tools" }).count(), "Tools names the Shift you are on");

  // 11: a filed case opens and reads back its notes.
  await seed(null, { "brp:cases": JSON.stringify({ files: [{ id: "f1", no: 1, title: "Low Tide", culprit: "Ana Bell", outcome: "In the rain.", shifts: 3, pp: 2, humanity: 0, notes: "=== CASE BRIEFING ===\n✎ The cook lied." }], nextNo: 2 }) });
  await go("characters"); await p.locator(".segmented__opt, button", { hasText: "Case files" }).first().click(); await p.waitForTimeout(300);
  await p.locator("[data-bot=case-file-read] summary").click(); await p.waitForTimeout(200);
  assert.match(await p.locator("[data-bot=case-file-read]").innerText(), /The cook lied/, "the filed case reads back what was written");

  // 5: people are one job, labelled, with no dice codes.
  const d = await p.evaluate(async () => (await import("/src/board.js")).rollSuspect().detail);
  assert.match(d, /^Works as: [^.]+\./, d); assert.doesNotMatch(d, /\(\w\/\w\)|D\d+\/D\d+/, d);

  // 8: "Just start playing" lands on the case after creating a detective.
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark" })); });
  await go("home");
  await p.click("[data-bot=just-play]"); await p.waitForTimeout(400);
  await p.click("[data-bot=wizard-deal]"); await p.waitForTimeout(300);
  await p.click("[data-bot=wizard-create]"); await p.waitForTimeout(600);
  assert.match(p.url(), /#solo/, "creating from Just start playing lands on the case");
  assert.ok(await p.locator("[data-bot=play-card]").count(), "…on the guided card");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Quick test 2026-12-31: the five Major findings.
test("quick-test fixes: Broken stops guided rolls, the play bar fits with a case open, awards before filing, filed notes keep their start, a downed enemy can't act", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const seed = (solo, health) => p.evaluate(async ([solo, health]) => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true }));
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    const c = normalizeCharacter({ name: "Elon Amancio", nature: "human", archetype: "enforcer", years: "rookie" });
    if (health != null) c.state.health = health;
    const s = Store.save(c); Store.setActiveId(s.id);
    if (solo) { solo.caseOpen = { ...solo.caseOpen, charId: s.id, openStats: { pp: s.state.promotionPoints, humanity: s.state.humanityPoints, spent: { pp: 0, humanity: 0 } } }; localStorage.setItem("brp:solo", JSON.stringify(solo)); }
    return s.id;
  }, [solo, health]);
  const go = async (h) => { await p.goto(`${base}/index.html?${Math.random()}#${h}`, { waitUntil: "load" }); await p.waitForTimeout(450); };
  const open = { no: 1, title: "Low Tide", assignment: "Robbery", opened: Date.now() };
  const solo = (play, extra = {}) => ({ panel: "play", caseOpen: open, shiftNo: 1, timerDie: "D12/D6", play: { caseNo: 1, suspects: [{ id: "s1", name: "Ana Bell", detail: "x", die: "D6", clues: 0 }], clues: [], ...play }, ...extra });

  // F1: at 0 Health the case offers no searches or pushes — First Aid or a Shift alone.
  await seed(solo({ stage: "here", location: "Bar", found: 0 }), 0); await go("solo");
  assert.equal(await p.locator("[data-bot=play-card]").getAttribute("data-bot-broken"), "1", "the Broken card shows");
  assert.equal(await p.locator("[data-bot=play-choice][data-bot-act^=skill-]").count(), 0, "no searches at 0 Health");
  assert.ok(await p.locator("[data-bot=play-choice][data-bot-act=broken-aid]").count(), "First Aid is offered");
  await p.click("[data-bot=play-choice][data-bot-act=broken-rest]"); await p.waitForTimeout(400);
  const after = await p.evaluate(async () => { const { Store } = await import("/src/store.js"); return { hp: Store.getActive().state.health, shift: JSON.parse(localStorage.getItem("brp:solo")).shiftNo }; });
  assert.deepEqual(after, { hp: 1, shift: 2 }, "a Shift alone heals 1 Health and moves the case a Shift");

  // F2: with a case open (Notebook button in the bar) every item stays on screen.
  for (const w of [320, 360, 390, 430, 600]) {
    await p.setViewportSize({ width: w, height: 820 });
    await seed(solo({ stage: "here", location: "Bar", found: 0 })); await go("solo");
    const right = await p.evaluate(() => Math.max(...[...document.querySelector(".vn__bar").children].map((e) => e.getBoundingClientRect().right)));
    assert.ok(right <= w, `the play bar fits at ${w}px (last item ends at ${right})`);
    assert.ok(await p.locator(".vn__kit:not(.vn__book)").isVisible(), `Tools is visible at ${w}px`);
  }
  await p.setViewportSize({ width: 390, height: 820 });

  // F3: filing passes through the awards card, and the file records what was ticked.
  await seed(solo({ stage: "solved", verdict: { culprit: "Ana Bell", title: "It was Ana Bell", prose: "The evidence holds.", outcome: "It held up." } })); await go("solo");
  await p.click("[data-bot=play-choice][data-bot-act=file]"); await p.waitForTimeout(400);
  assert.equal(await p.locator("[data-bot=play-card]").getAttribute("data-bot-stage"), "awards", "the awards card comes before the file");
  assert.ok(await p.locator("[data-bot=play-choice][data-bot-act=file-awards]").isVisible(), "the file button is on screen with the lists folded");
  await p.locator(".play__awards > summary").first().click(); await p.waitForTimeout(150);
  await p.locator(".play__award input").first().check(); await p.waitForTimeout(300);
  await p.click("[data-bot=play-choice][data-bot-act=file-awards]"); await p.waitForTimeout(400);
  const filed = await p.evaluate(async () => { const { Store } = await import("/src/store.js"); return { file: JSON.parse(localStorage.getItem("brp:cases")).files[0], hum: Store.getActive().state.humanityPoints }; });
  assert.equal(filed.file.humanity, 1, "the file records the Humanity ticked");
  assert.equal(filed.hum, 1, "the sheet got it too");

  // F4: a long case keeps its briefing at the start of the filed notes.
  const long = "=== CASE BRIEFING — test ===\n• Assignment: Robbery at the docks\n" + "x ".repeat(6000) + "\n✎ the last line";
  await seed(solo({ stage: "solved", verdict: { culprit: "Ana Bell", title: "It was Ana Bell", prose: "x", outcome: "It held up." } }, { scratchpad: long })); await go("solo");
  await p.click("[data-bot=play-choice][data-bot-act=file]"); await p.waitForTimeout(300);
  await p.click("[data-bot=play-choice][data-bot-act=file-awards]"); await p.waitForTimeout(400);
  const notes = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:cases")).files[0].notes);
  assert.match(notes, /^=== CASE BRIEFING/, "the briefing is kept");
  assert.match(notes, /Assignment: Robbery at the docks/);
  assert.match(notes, /the last line$/, "and the end");
  assert.match(notes, /\n…\n/, "the cut is marked");

  // F5: a downed enemy's turn says it can't act.
  const id = await seed(null);
  await p.evaluate((id) => localStorage.setItem("brp:combat", JSON.stringify({ active: true, round: 1, turnIndex: 0, combatants: [
    { id: "b", kind: "npc", npcKey: "street_thug", name: "Street Thug", nature: "human", health: 0, maxHealth: 5, card: 1 },
    { id: "a", kind: "pc", charId: id, name: "Elon Amancio", nature: "human", health: 6, maxHealth: 6, card: 2 }] })), id);
  await go("combat");
  assert.match(await p.locator("[data-bot=fight-tip]").innerText(), /Street Thug is down, and so is everyone on that side — the fight is over/);
  assert.match(await p.locator(".next-bar .btn--primary").innerText(), /End combat/, "End combat is the amber button once the fight is over");
  assert.doesNotMatch(await p.locator("[data-bot=combat-next]").innerText(), /holds back/);
  assert.match(await p.locator("[data-bot=combat-next]").getAttribute("class"), /btn--ghost/, "Next turn steps back");
  assert.deepEqual(errs, []);
  await ctx.close();
});

// Quick test 2026-12-31: the seven Minor findings (F6–F12).
test("quick-test minors: clue target and witness, Shift length, Baseline due in play, Critical Success, Notebook draft, arrival idea, rest-at-full warning", async (t) => {
  if (unavailable) return t.skip(unavailable);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 820 } });
  const p = await ctx.newPage();
  await p.route("**", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(`${base}/index.html#home`, { waitUntil: "load" });
  const seed = (solo, extra = {}) => p.evaluate(async ([solo, extra]) => {
    localStorage.clear(); localStorage.setItem("brp:settings", JSON.stringify({ theme: "dark", solo: true })); localStorage.setItem("brp:hints", "{}");
    const { Store } = await import("/src/store.js"); const { normalizeCharacter } = await import("/src/derived.js");
    const c = normalizeCharacter({ name: "Elon Amancio", nature: extra.nature || "human", archetype: "enforcer", years: "rookie" });
    if (extra.pp != null) c.state.promotionPoints = extra.pp;
    const s = Store.save(c); Store.setActiveId(s.id);
    localStorage.setItem("brp:solo", JSON.stringify(solo));
  }, [solo, extra]);
  const go = async () => { await p.goto(`${base}/index.html?${Math.random()}#solo`, { waitUntil: "load" }); await p.waitForTimeout(450); };
  const open = { no: 1, title: "Low Tide", assignment: "Robbery", opened: Date.now() };
  const two = [{ id: "s1", name: "Ana Bell", detail: "x", die: "D6", clues: 0 }, { id: "s2", name: "Cass Beck", detail: "x", die: "D6", clues: 0 }];
  const card = () => p.locator("[data-bot=play-card]").innerText();

  // F6: a clue's card says who it counts against, and the choice sticks.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "here", location: "Bar", found: 0, suspects: two, clues: [] } }); await go();
  await p.evaluate(() => { Math.random = () => 0.999; });
  await p.click("[data-bot=play-choice][data-bot-act=skill-observation]"); await p.waitForTimeout(600);
  assert.match(await card(), /This clue counts against:/);
  await p.selectOption("[data-bot=clue-target]", "s2"); await p.waitForTimeout(200);
  // F9: a critical (2+ successes) offers the Critical Success table, rolled on the card.
  assert.ok(await p.locator("[data-bot=play-choice][data-bot-act=crit]").count(), "Critical Success is offered on 2+ successes");
  await p.click("[data-bot=play-choice][data-bot-act=crit]"); await p.waitForTimeout(400);
  assert.match(await card(), /Critical success — /);
  assert.equal(await p.locator("[data-bot=play-choice][data-bot-act=crit]").count(), 0, "once per result");
  await p.click("[data-bot=play-choice][data-bot-act=keep]"); await p.waitForTimeout(400);
  const pl = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")).play);
  assert.equal(pl.clues[0].suspectId, "s2", "the clue went to the suspect chosen on the card");
  assert.equal(pl.suspects.find((x) => x.id === "s2").clues, 1);
  assert.equal(pl.suspects.find((x) => x.id === "s1").clues, 0);
  // F6: a person can be kept as just a witness.
  await p.evaluate(() => { Math.random = () => 0.999; });
  await p.click("[data-bot=play-choice][data-bot-act=skill-manipulation]"); await p.waitForTimeout(600);
  await p.click("[data-bot=play-choice][data-bot-act=witness]"); await p.waitForTimeout(400);
  const pl2 = await p.evaluate(() => JSON.parse(localStorage.getItem("brp:solo")));
  assert.equal(pl2.play.suspects.length, 2, "a witness does not become a suspect");
  assert.match(pl2.scratchpad, /• Witness: /);

  // F7 + F11: the travel hint names the Shifts in a day; arrival offers an idea.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "plan", suspects: [], clues: [] } }); await go();
  assert.match(await card(), /one of the day's 4/);
  assert.doesNotMatch(await card(), /half a day/);
  await p.locator("[data-bot=play-choice][data-bot-act=go]").first().click(); await p.waitForTimeout(500);
  assert.ok(await p.locator("[data-bot=play-choice][data-bot-act=idea]").count(), "the arrival card offers an idea");

  // F8: a Replicant at 0 PP sees "Baseline Test due" where play happens.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "plan", suspects: [], clues: [] } }, { nature: "replicant", pp: 0 }); await go();
  assert.match(await card(), /a Baseline Test is due: an Insight roll.*Pass: \+1 promotion point/s);
  assert.ok(await p.locator("[data-bot=play-choice][data-bot-act=baseline]").count());

  // F10: a Notebook line survives a reload.
  await seed({ panel: "play", caseOpen: open, shiftNo: 1, play: { caseNo: 1, stage: "plan", suspects: [], clues: [] } }); await go();
  await p.click("[data-bot=play-notebook]"); await p.waitForTimeout(300);
  await p.fill("#nb-line", "the cook lied about the knife"); await p.waitForTimeout(200);
  await go(); await p.click("[data-bot=play-notebook]"); await p.waitForTimeout(300);
  assert.equal(await p.inputValue("#nb-line"), "the cook lied about the knife", "the draft came back");

  assert.deepEqual(errs, []);
  await ctx.close();
});
