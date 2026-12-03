/* Builds the walkthrough page (bots/reports/walkthrough/index.html) from what the tour recorded:
   <mode>.json (chapters, steps, coverage) + run-<mode>.json (the referee's verdict) + the shots. */
const fs = require("fs");
const path = require("path");
const { COVER } = require("./adapters/blade-runner/tour");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// "§3.7" style citations become small reference marks.
const cite = (s) => esc(s).replace(/\((§[\d.]+(?:, §[\d.]+)*)\)/g, '<span class="cite">$1</span>').replace(/\b(Solo Mode(?: p\.\d+)?|Core Ch\d+[^,.)]*)\b/g, "$1");
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const CAMPAIGN = {
  "tour-human": { name: "Campaign one · a human detective", short: "Human", blurb: "A dealt detective, a guided case solved, then every surface of the app in turn: the sheet, gear, a chase in the air, the Kit, the Case Board, a stairwell fight, recovery, the GM screen, advancement, a cold case, and the last bullet." },
  "tour-replicant": { name: "Campaign two · a Secret Replicant", short: "Replicant", blurb: "Built by hand through all ten wizard steps as a human, then a case, the reveal, Replicant pushes and Downtime, a breakdown, and Baseline Tests until the department retires them." },
};

function build(dir, modes) {
  const runs = modes.map((m) => {
    let w = null, r = null;
    try { w = JSON.parse(fs.readFileSync(path.join(dir, "shots", `${m}.json`), "utf8")); } catch (_) {}
    try { r = JSON.parse(fs.readFileSync(path.join(dir, "shots", `run-${m}.json`), "utf8")); } catch (_) {}
    return { mode: m, w, r };
  }).filter((x) => x.w);
  // Where each function was first shown.
  const firstAt = {};
  for (const { mode, w } of runs) w.chapters.forEach((c, ci) => c.steps.forEach((s, si) => { for (const id of s.ids || []) if (!firstAt[id]) firstAt[id] = { mode, anchor: `${mode}-${ci}-${si}`, title: s.title }; }));
  // Some functions are used without a step of their own (counted silently).
  for (const { mode, w } of runs) for (const id of Object.keys(w.cover || {})) if (!firstAt[id]) firstAt[id] = { mode, anchor: null, title: "" };
  const ids = Object.keys(COVER);
  const shown = ids.filter((id) => firstAt[id]);
  const missing = ids.filter((id) => !firstAt[id]);
  const steps = runs.reduce((n, { w }) => n + w.chapters.reduce((m, c) => m + c.steps.length, 0), 0);
  const findings = runs.flatMap(({ r }) => (r && r.findings ? r.findings : []).filter((f) => f.type !== "note"));
  const actions = runs.reduce((n, { r }) => n + (r ? r.steps : 0), 0);
  const date = new Date().toISOString().slice(0, 10);

  const toc = runs.map(({ mode, w }) => `<li><a href="#${mode}">${esc(CAMPAIGN[mode]?.short || mode)}</a><ol>${w.chapters.map((c, ci) => `<li><a href="#${mode}-${ci}">${esc(c.title)}</a></li>`).join("")}</ol></li>`).join("");

  const campaigns = runs.map(({ mode, w, r }) => {
    const meta = CAMPAIGN[mode] || { name: mode, blurb: "" };
    const chapters = w.chapters.map((c, ci) => `
      <section class="chapter" id="${mode}-${ci}">
        <header class="chapter__head"><p class="eyebrow">${esc(meta.short)} · chapter ${ci + 1}</p><h3>${esc(c.title)}</h3>${c.intro ? `<p class="chapter__intro">${esc(c.intro)}</p>` : ""}</header>
        <ol class="steps">${c.steps.map((s, si) => `
          <li class="step${s.shot ? "" : " step--noshot"}" id="${mode}-${ci}-${si}">
            ${s.shot ? `<figure class="phone"><img src="shots/${esc(s.shot)}" alt="${esc(s.title)} — screenshot of the app" loading="lazy" width="390" height="844"></figure>` : ""}
            <div class="step__text">
              <h4><span class="step__no">${ci + 1}.${si + 1}</span> ${esc(s.title)}</h4>
              <p class="story">${esc(s.story)}</p>
              ${s.dice ? `<p class="dice">${String(s.dice).split(/[\s,]+/).filter((x) => /\d/.test(x)).slice(0, 8).map((d) => { const m = d.match(/d(\d+):(\d+)/); const face = m ? +m[2] : +d; const cls = face >= 10 ? "die die--two" : face >= 6 ? "die die--one" : face === 1 ? "die die--bane" : "die"; return `<span class="${cls}" title="${esc(d)}">${m ? `<small>d${m[1]}</small>` : ""}${face}</span>`; }).join("")}</p>` : ""}
              ${s.rule ? `<aside class="rule"><span class="rule__label">Rule</span><p>${cite(s.rule)}</p></aside>` : ""}
            </div>
          </li>`).join("")}
        </ol>
      </section>`).join("");
    return `<article class="campaign" id="${mode}">
      <header class="campaign__head"><h2>${esc(meta.name)}</h2><p>${esc(meta.blurb)}</p>
      <p class="campaign__meta">Seed ${esc(w.seed)} · ${w.chapters.reduce((n, c) => n + c.steps.length, 0)} steps · ${r ? `${r.steps} bot actions · ${Math.round(r.ms / 1000)}s · ${r.pass ? "referee: clean" : `referee: ${r.fails} finding${r.fails === 1 ? "" : "s"}`}` : ""}</p></header>
      ${chapters}
    </article>`;
  }).join("");

  const coverRows = ids.map((id) => {
    const at = firstAt[id];
    return `<li class="${at ? "is-on" : "is-off"}"><span class="cov__mark" aria-hidden="true">${at ? "●" : "○"}</span><span class="cov__name">${esc(COVER[id])}</span>${at ? (at.anchor ? `<a class="cov__at" href="#${at.anchor}">${esc(CAMPAIGN[at.mode]?.short || "")} ${esc(at.title)}</a>` : `<span class="cov__at">used along the way</span>`) : `<span class="cov__at">not reached on these seeds</span>`}</li>`;
  }).join("");

  const html = `<title>Blade Runner Player Walkthrough</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;600&display=swap">
<style>
/* Layout: a case file — sticky index on the left, the playthrough as numbered steps, each a phone
   screenshot beside the story and the rule it showed. Dark first, like the app. */
:root {
  --bg: #0b0f15; --panel: #121925; --panel-2: #18212f; --line: #263244; --fg: #e6edf6; --muted: #93a2b8;
  --amber: #f0a73a; --cyan: #4fd1e0; --ok: #5fd39a; --bane: #f06b5a; --magenta: #e163c4;
  --display: "Chakra Petch", "Segoe UI", system-ui, sans-serif; --body: "Inter", system-ui, -apple-system, sans-serif; --mono: "JetBrains Mono", ui-monospace, Menlo, monospace;
  color-scheme: dark;
}
@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { --bg: #f4f1ea; --panel: #fffdf8; --panel-2: #efe9dd; --line: #d6ccb9; --fg: #1d2530; --muted: #5b6676; --amber: #a8620a; --cyan: #0b7c8a; --ok: #1f7a4e; --bane: #b53a2b; --magenta: #a33489; color-scheme: light; } }
:root[data-theme="light"] { --bg: #f4f1ea; --panel: #fffdf8; --panel-2: #efe9dd; --line: #d6ccb9; --fg: #1d2530; --muted: #5b6676; --amber: #a8620a; --cyan: #0b7c8a; --ok: #1f7a4e; --bane: #b53a2b; --magenta: #a33489; color-scheme: light; }
* { box-sizing: border-box; }
body { background: var(--bg); color: var(--fg); font: 15px/1.6 var(--body); }
a { color: var(--cyan); }
a:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
.wrap { max-width: 1180px; margin: 0 auto; padding-block: 0 4rem; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
.hero { padding-block: 3rem 2rem; border-bottom: 1px solid var(--line); }
.eyebrow { font: 600 .72rem/1 var(--mono); letter-spacing: .14em; text-transform: uppercase; color: var(--amber); margin: 0 0 .6rem; }
h1, h2, h3, h4 { font-family: var(--display); text-wrap: balance; margin: 0; }
h1 { font-size: clamp(2rem, 5vw, 3.2rem); line-height: 1.05; letter-spacing: .01em; }
.hero p { max-width: 62ch; color: var(--muted); }
.stats { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; margin: 1.25rem 0 0; padding: 0; list-style: none; font: 500 .85rem/1.3 var(--mono); }
.stats b { color: var(--fg); font-size: 1.15rem; font-variant-numeric: tabular-nums; }
.stats li { color: var(--muted); }
.layout { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 2.5rem; margin-top: 2rem; }
.toc { position: sticky; top: calc(env(safe-area-inset-top, 0px) + 1rem); align-self: start; max-height: calc(100vh - 2rem); overflow: auto; font-size: .85rem; }
.toc ol { list-style: none; margin: 0; padding: 0; }
.toc > ol > li { margin-bottom: 1rem; }
.toc > ol > li > a { font: 600 .8rem var(--mono); text-transform: uppercase; letter-spacing: .1em; color: var(--amber); text-decoration: none; }
.toc li li a { display: block; padding: .2rem 0 .2rem .7rem; border-left: 1px solid var(--line); color: var(--muted); text-decoration: none; }
.toc li li a:hover { color: var(--fg); border-color: var(--cyan); }
.coverage { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 1.25rem; margin-bottom: 3rem; }
.coverage h2 { font-size: 1.3rem; margin-bottom: .25rem; }
.coverage > p { color: var(--muted); margin: 0 0 1rem; max-width: 62ch; }
.cov { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: .1rem 1.5rem; font-size: .84rem; }
.cov li { display: grid; grid-template-columns: 1rem minmax(0, 1fr); column-gap: .4rem; padding: .3rem 0; border-bottom: 1px dashed var(--line); }
.cov__mark { color: var(--ok); line-height: 1.5; }
.is-off .cov__mark, .is-off .cov__name { color: var(--muted); }
.cov__at { grid-column: 2; font: .72rem/1.4 var(--mono); color: var(--muted); overflow-wrap: anywhere; }
a.cov__at { color: var(--cyan); text-decoration: none; }
.campaign { margin-bottom: 4rem; }
.campaign__head { border-top: 2px solid var(--amber); padding-top: 1rem; margin-bottom: 1.5rem; }
.campaign__head h2 { font-size: clamp(1.5rem, 3.4vw, 2.1rem); }
.campaign__head p { color: var(--muted); max-width: 65ch; margin: .5rem 0 0; }
.campaign__meta { font: .78rem var(--mono); }
.chapter { margin: 2.5rem 0 0; }
.chapter__head h3 { font-size: 1.45rem; }
.chapter__intro { color: var(--muted); max-width: 62ch; margin: .4rem 0 0; }
.steps { list-style: none; margin: 1.25rem 0 0; padding: 0; display: grid; gap: 1.25rem; }
.step { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 1.25rem; padding: 1rem; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; scroll-margin-top: 1rem; }
.step--noshot { grid-template-columns: minmax(0, 1fr); }
.step:target { border-color: var(--cyan); }
.phone { margin: 0; border-radius: 14px; overflow: hidden; border: 1px solid var(--line); background: #000; align-self: start; }
.phone img { display: block; width: 100%; height: auto; }
.step__text { min-width: 0; display: grid; gap: .6rem; align-content: start; }
h4 { font-size: 1.1rem; }
.step__no { font: 600 .75rem var(--mono); color: var(--amber); margin-right: .35rem; font-variant-numeric: tabular-nums; }
.story { margin: 0; max-width: 64ch; }
.dice { display: flex; flex-wrap: wrap; gap: .35rem; margin: 0; }
.die { display: inline-grid; place-items: center; min-width: 2.2rem; height: 2.2rem; padding: 0 .3rem; border-radius: 7px; border: 1px solid var(--line); background: var(--panel-2); font: 600 .95rem var(--mono); font-variant-numeric: tabular-nums; position: relative; }
.die small { position: absolute; top: -.55rem; left: 50%; transform: translateX(-50%); font-size: .58rem; color: var(--muted); background: var(--panel); padding: 0 .2rem; }
.die--one { border-color: var(--ok); color: var(--ok); }
.die--two { border-color: var(--ok); color: var(--bg); background: var(--ok); }
.die--bane { border-color: var(--bane); color: var(--bane); }
.rule { border-left: 3px solid var(--cyan); background: var(--panel-2); border-radius: 0 8px 8px 0; padding: .6rem .8rem; font-size: .88rem; }
.rule p { margin: .15rem 0 0; }
.rule__label { font: 600 .68rem var(--mono); letter-spacing: .12em; text-transform: uppercase; color: var(--cyan); }
.cite { font: 600 .78rem var(--mono); color: var(--amber); white-space: nowrap; }
.findings { margin: 1rem 0 0; color: var(--muted); font-size: .9rem; }
.findings.ok b { color: var(--ok); } .findings.bad b { color: var(--bane); }
.note { color: var(--muted); font-size: .82rem; max-width: 70ch; margin-top: 3rem; border-top: 1px solid var(--line); padding-top: 1rem; }
@media (max-width: 860px) { .layout { grid-template-columns: minmax(0, 1fr); } .toc { position: static; max-height: none; } .toc > ol { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; } .toc li li { display: none; } .toc > ol > li { margin: 0; } }
@media (max-width: 560px) { .step { grid-template-columns: minmax(0, 1fr); } .phone { max-width: 240px; } }
@media (prefers-reduced-motion: no-preference) { html { scroll-behavior: smooth; } }
</style>
<div class="wrap">
  <header class="hero">
    <p class="eyebrow">Blade Runner Player · bot playthrough · ${date}</p>
    <h1>Every function, played once, step by step</h1>
    <p>The app's play bots ran two full solo campaigns through the real screens — tapping only what a player can tap, with honest dice — and a referee worked every result out again from the rulebook. This is what they did, in order, with a screenshot at each turn and the rule it showed.</p>
    <ul class="stats">
      <li><b>${shown.length}</b> / ${ids.length} functions shown</li>
      <li><b>${steps}</b> steps</li>
      <li><b>${runs.length}</b> campaigns</li>
      <li><b>${findings.length}</b> referee findings</li>
    </ul>
    <p class="findings ${findings.length ? "bad" : "ok"}">${findings.length ? `<b>${findings.length} finding${findings.length === 1 ? "" : "s"}:</b> ${findings.map((f) => esc(f.message)).join(" · ")}` : "<b>Referee: clean.</b> Every refereed roll, push, hit, crit, shift, purchase and point change matched the rulebook."}</p>
  </header>
  <div class="layout">
    <nav class="toc" aria-label="Contents"><ol><li><a href="#coverage">Coverage</a></li>${toc}</ol></nav>
    <main>
      <section class="coverage" id="coverage">
        <h2>What was covered</h2>
        <p>Each function the tour sets out to use, and the step where it first appears. Rare events (an instant kill, a clincher, a retirement) were reached by trying seeds, never by fixing the dice; anything no seed reached is marked.</p>
        <ul class="cov">${coverRows}</ul>
      </section>
      ${campaigns}
      <p class="note">House aids — the Case Board and the Meaning Tables — are labelled as such: they are not part of the Blade Runner RPG rules and award nothing. Rule citations (§) point at the app's spec, which is extracted from the Core Rulebook and Solo Mode; the rule text here is paraphrased. A personal play aid; Blade Runner is a trademark of its owners.${missing.length ? ` Not reached on these seeds: ${missing.map((m) => esc(COVER[m])).join("; ")}.` : ""}</p>
    </main>
  </div>
</div>`;
  fs.writeFileSync(path.join(dir, "index.html"), html);
  return { shown: shown.length, total: ids.length, missing, steps, findings: findings.length };
}
module.exports = { build };
