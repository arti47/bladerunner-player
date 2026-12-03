/* npm run walkthrough — play the tour campaigns and build the step-by-step walkthrough page.
     node bots/walkthrough.js                      record both tours with the chosen seeds, build the page
     node bots/walkthrough.js --hunt 20            try 20 seeds per tour, keep the one that reaches most
     node bots/walkthrough.js --mode tour-human --seed 5 [--only guided]   one tour, one seed (dev)
   Output: bots/reports/walkthrough/ (index.html + shots), gitignored. Seeds: bots/walkthrough-seeds.json. */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const PB = path.join(ROOT, "node_modules", "play-bots");
const { serve, launch } = require(path.join(PB, "core", "env"));
const { runMode } = require(path.join(PB, "core", "runner"));
const adapter = require("./adapters/blade-runner");
const OUT = path.join(ROOT, "bots", "reports", "walkthrough");
const SEEDS = path.join(ROOT, "bots", "walkthrough-seeds.json");

function arg(k, d) { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; }

async function play(mode, seed, record) {
  const { server, url } = await serve(ROOT);
  const browser = await launch();
  try {
    const opts = { ...adapter.full, sessions: 1, record };
    const out = record || path.join(OUT, "hunt");
    fs.mkdirSync(out, { recursive: true });
    const res = await runMode({ adapter, mode, seed, opts, baseUrl: url, browser, outDir: out, root: ROOT });
    return res;
  } finally { await browser.close(); server.close(); }
}

async function main() {
  const only = arg("--only"); if (only) process.env.TOUR_ONLY = only;
  const hunt = +arg("--hunt", 0);
  const modes = arg("--mode") ? [arg("--mode")] : ["tour-human", "tour-replicant"];
  let seeds = {}; try { seeds = JSON.parse(fs.readFileSync(SEEDS, "utf8")); } catch (_) {}
  if (hunt) {
    for (const mode of modes) {
      let best = null;
      for (let i = 0; i < hunt; i++) {
        const seed = Math.floor(Math.random() * 1e9);
        const dir = path.join(OUT, "hunt", mode + "-" + seed); fs.mkdirSync(dir, { recursive: true });
        const r = await play(mode, seed, dir);
        const w = JSON.parse(fs.readFileSync(path.join(dir, mode + ".json"), "utf8"));
        const score = Object.keys(w.cover).length - (r.fails ? 1000 : 0);
        console.log(`  ${mode} seed ${seed}: ${Object.keys(w.cover).length} covered, missing ${w.missing.length}${r.fails ? `, ${r.fails} FINDINGS` : ""}`);
        if (r.fails) for (const f of r.findings.filter((x) => x.type !== "note")) console.log(`     ${f.type}: ${f.message}`);
        if (!best || score > best.score) best = { seed, score, missing: w.missing };
      }
      try { seeds = { ...JSON.parse(fs.readFileSync(SEEDS, "utf8")), ...seeds }; } catch (_) {}
      seeds[mode] = best.seed;
      fs.writeFileSync(SEEDS, JSON.stringify(seeds, null, 2) + "\n");
      console.log(`${mode}: best seed ${best.seed} — still missing: ${best.missing.join(", ") || "nothing"}`);
    }
    fs.writeFileSync(SEEDS, JSON.stringify(seeds, null, 2) + "\n");
    return;
  }
  const SHOTS = path.join(OUT, "shots");
  fs.mkdirSync(SHOTS, { recursive: true });
  const results = [];
  for (const mode of modes) {
    const seed = +arg("--seed", seeds[mode] || 1);
    for (const f of fs.readdirSync(SHOTS)) if (f.startsWith(mode + "-") && f.endsWith(".jpg")) fs.rmSync(path.join(SHOTS, f));
    const r = await play(mode, seed, SHOTS);
    fs.writeFileSync(path.join(SHOTS, `run-${mode}.json`), JSON.stringify({ seed, pass: r.pass, fails: r.fails, steps: r.steps, ms: r.ms, findings: r.findings }, null, 1));
    console.log(`${mode} seed ${seed}: ${r.pass ? "pass" : "FAIL"} · ${r.steps} actions · ${(r.ms / 1000).toFixed(0)}s`);
    for (const f of r.findings) console.log(`   ${f.type}: ${f.message}${f.detail ? "  — " + f.detail.slice(0, 200) : ""}`);
    results.push(r);
  }
  const all = ["tour-human", "tour-replicant"].filter((m) => fs.existsSync(path.join(SHOTS, `${m}.json`)));
  const b = require("./walkthrough-page").build(OUT, all);
  console.log(`Walkthrough: ${b.shown}/${b.total} functions shown, ${b.steps} steps, ${b.findings} findings → ${path.relative(ROOT, path.join(OUT, "index.html"))}`);
  if (results.some((r) => !r.pass)) process.exitCode = 1;
}
main().catch((e) => { console.error(e); process.exit(2); });
