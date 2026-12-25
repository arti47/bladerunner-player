// screens.js — top-level screen renderers (home / characters / rules / settings)
// + party banner. Wizard, sheet, combat, gm, solo mount from their own modules.
import { el, clear, icon, titleCase } from "./core.js";
import { emblem, natureMark, portraitPlaceholder, ringGauge, emptyScene, skyline, stamp } from "./art.js";
import { bigScene } from "./scenes.js";
import { Cases, isSolved } from "./solo.js";
import * as D from "../data.js";
import * as S from "../data-solo.js";
import { NPCS, NPC_BUILD } from "../data-npcs.js";
import { Store, RollLog } from "./store.js";
import { Settings, TOGGLES, THEMES, TEXT_SIZES } from "./settings.js";
import { showToast, promptModal, confirmModal, rollLogCard, openShortcuts, typeText } from "./ui.js";
import { maxHealth, maxResolve } from "./derived.js";
import { navigate } from "./router.js";
import { Sync, linkGoogle, createCampaign, joinCampaign, leaveCampaign, accountLabel, retrySync } from "./sync.js";
import { checkForUpdates, applyUpdate } from "./update.js";

function screen(title, ...blocks) {
  return el("section", { class: "screen" }, el("h1", { class: "screen__title" }, title), ...blocks);
}

// ---- HOME -----------------------------------------------------------------
// One sprite icon per Rules Library section, so the long list reads at a glance (round 5).
const RULE_ICONS = { Glossary: "book", Skills: "dice", Specialties: "star", Conditions: "warn", Weapons: "attack", "Armor & Gear": "shield",
  Augmentations: "sparkle", Combat: "target", Chases: "cab", Vehicles: "cab", "Critical Injuries": "skull", Stress: "resolve", Recovery: "bed",
  "Years on the Force": "badge", Advancement: "up", "Creation Tables": "pen", Archetypes: "person", NPCs: "people", "Solo Mode": "solo" };
export function renderHome(mount) {
  clear(mount);
  const chars = Store.list();
  const active = Store.getActive();
  const rerender = () => renderHome(mount);
  // No paragraphs (radical redesign): a fresh install is a cold open — the
  // city, one line, one button. With a detective it is their card and the one
  // thing to do next. Everything else lives in the Menu.
  const body = el("section", { class: "screen home" },
    el("h1", { class: "visually-hidden" }, "Blade Runner Player"),
    renderPartyBanner(),
    active ? heroCard(active) : coldOpen(chars, rerender));
  const rolls = RollLog.list();
  if (active && rolls.length) {
    body.append(rollLogCard({ emptyHint: "Open sheet and roll something.",
      open: false,
      entries: rolls.slice(0, 20).map((e) => (e.charName ? { ...e, label: `${e.charName} · ${e.label}` } : e)),
      onDelete: (e) => { RollLog.remove(e.id); renderHome(mount); },
      onClear: async () => { if (await confirmModal("Clear the entire roll log?", { title: "Clear roll log", danger: true })) { RollLog.clear(); renderHome(mount); } },
    }));
  }
  mount.append(body);
}
// The whole cold start in one press: Solo Mode on, a detective, then play.
function justPlay() {
  if (!Settings.solo()) Settings.set("solo", true);
  // Creating the detective then lands on the case, as the button promised.
  // [understanding check, 2026-12-25]
  if (!Store.getActive()) { try { localStorage.setItem("brp:wizard.then", "play"); } catch {} showToast("Deal yourself a detective — then the case begins."); navigate("wizard"); return; }
  try { const st = JSON.parse(localStorage.getItem("brp:solo") || "{}"); st.panel = "play"; localStorage.setItem("brp:solo", JSON.stringify(st)); } catch {}
  navigate("solo");
}
function coldOpen(chars) {
  const solo = Settings.solo();
  const step = (n, title, label, onClick, done) => el("li", { class: "start__step" + (done ? " start__step--done" : "") },
    el("span", { class: "start__n" }, done ? "✓" : String(n)),
    el("span", { class: "start__body" }, el("span", { class: "start__title" }, title),
      label ? el("button", { class: "btn btn--sm" + (done ? " btn--ghost" : ""), onClick }, label) : null));
  return el("div", { class: "cold start" },
    el("div", { class: "cold__art" }, bigScene("cold", "home"), skyline("home-sky")),
    el("div", { class: "cold__copy" },
      el("p", { class: "cold__kicker" }, "LAPD · Rep-Detect"),
      el("p", { class: "cold__line" }, ...typeText(chars.length ? "Your detectives are on file." : "Dispatch has a case for you.", { step: 45 })),
      el("button", { class: "btn btn--primary cold__go", "data-bot": "just-play", onClick: justPlay }, "▶ Just start playing"),
      chars.length ? el("button", { class: "btn btn--ghost btn--sm", onClick: () => navigate("characters") }, "Choose a detective") : null,
      el("details", { class: "cold__manual" },
        el("summary", {}, "I'd rather set it up myself"),
        el("ol", { class: "start__list" },
          step(1, "Read the walkthrough", "How to Play", () => navigate("tutorial")),
          step(2, "Playing alone? Turn on Solo Mode", solo ? "Solo Mode is on" : "Turn on Solo Mode",
            () => { Settings.set("solo", !solo); showToast(solo ? "Solo Mode off." : "Solo Mode on."); navigate("home"); }, solo),
          step(3, "Create a Blade Runner", "Create a Blade Runner", () => navigate("wizard"))))));
}
const archLabel = (key) => (key ? (D.ARCHETYPES.find((a) => a.key === key)?.name || titleCase(key)) : "No archetype");
// The active character, front and centre: face, name, vitals, and the two
// places you are most likely going next.
function heroCard(ch) {
  const face = ch.identity?.portraitUrl
    ? el("img", { class: "hero__portrait", src: ch.identity.portraitUrl, alt: "" })
    : portraitPlaceholder(ch.name, "hero__portrait", ch.archetype);
  let caseOpen = null;
  try { caseOpen = JSON.parse(localStorage.getItem("brp:solo") || "{}").caseOpen || null; } catch { /* storage best-effort */ }
  return el("div", { class: "card card--hero hero" },
    el("div", { class: "hero__scene", "aria-hidden": "true" }, bigScene("cold", ch.name)),
    el("div", { class: "hero__row" }, face,
      el("div", { class: "hero__id" },
        el("div", { class: "card__eyebrow" }, "Active character"),
        el("div", { class: "card__title" }, ch.name),
        el("div", { class: "muted hero__kind" }, natureMark(ch.nature), emblem(ch.archetype), `${titleCase(ch.nature)} · ${archLabel(ch.archetype)}`))),
    el("div", { class: "hero__gauges" },
      ringGauge(ch.state.health, maxHealth(ch), "health", "Health"),
      ringGauge(ch.state.resolve, maxResolve(ch), "resolve", "Resolve"),
      el("span", { class: "hero__pts" },
        el("span", { class: "pip" }, icon("badge"), `PP ${ch.state.promotionPoints}`),
        el("span", { class: "pip" }, icon("coin"), `¥ ${ch.state.chinyenPoints}`))),
    el("div", { class: "btn-row hero__actions" },
      // One amber button: the next thing to do. A case in progress beats the sheet.
      Settings.solo() && caseOpen && !ch.state?.dead
        ? el("button", { class: "btn btn--primary hero__go", onClick: () => navigate("solo") }, `▶ Pick up case #${caseOpen.no}`)
        : !ch.state?.dead ? el("button", { class: "btn btn--primary hero__go", onClick: justPlay }, "▶ Play a case") : null,
      el("button", { class: "btn btn--ghost", onClick: () => navigate("sheet") }, "Open sheet")));
}
function vitalsPips(ch) {
  return el("div", { class: "pips" },
    el("span", { class: "pip pip--health" }, `♥ ${ch.state.health}/${maxHealth(ch)}`),
    el("span", { class: "pip pip--resolve" }, `◈ ${ch.state.resolve}/${maxResolve(ch)}`),
    el("span", { class: "pip" }, `PP ${ch.state.promotionPoints}`),
    el("span", { class: "pip" }, `¥ ${ch.state.chinyenPoints}`),
  );
}

// ---- CHARACTERS -----------------------------------------------------------
// Files: your detectives, and the cases they closed (radical redesign).
let filesTab = "detectives";
export function renderCharacters(mount) {
  clear(mount);
  const rerender = () => renderCharacters(mount);
  const seg = el("div", { class: "segmented files__tabs", role: "group", "aria-label": "Files" });
  for (const [k, label] of [["detectives", "Detectives"], ["cases", "Case files"]])
    seg.append(el("button", { class: "segmented__opt" + (filesTab === k ? " segmented__opt--on" : ""), "aria-pressed": filesTab === k ? "true" : "false",
      onClick: () => { filesTab = k; rerender(); } }, label));
  mount.append(screen("Files", seg, filesTab === "cases" ? caseFileList() : detectiveList()));
}
function detectiveList() {
  const chars = Store.list();
  const list = el("div", { class: "list" });
  if (!chars.length) list.append(emptyScene("character", "empty-scene--center"), el("p", { class: "muted empty empty--people" }, "No characters yet. Create your first Blade Runner."));
  const activeId = Store.getActiveId();
  // The one you are playing leads the list (round 4).
  for (const ch of [...chars].sort((a, b) => (b.id === activeId) - (a.id === activeId))) {
    const face = ch.identity?.portraitUrl
      ? el("img", { class: "char-row__face", src: ch.identity.portraitUrl, alt: "" })
      : portraitPlaceholder(ch.name, "char-row__face", ch.archetype);
    list.append(el("button", { class: "list__row char-row" + (ch.id === activeId ? " char-row--active" : ""), "aria-current": ch.id === activeId ? "true" : null,
      "data-bot": "detective", "data-bot-name": ch.name, "data-bot-active": ch.id === activeId ? 1 : 0, "data-bot-dead": ch.state?.dead ? 1 : 0,
      onClick: () => { Store.setActiveId(ch.id); navigate("sheet"); } },
      face,
      el("span", { class: "char-row__body" },
        el("span", { class: "list__main" }, ch.name, ch.state?.dead ? el("span", { class: "badge badge--danger char-row__badge" }, "☠ Deceased") : null,
          ch.id === activeId ? el("span", { class: "tag tag--sm char-row__badge" }, "Active") : null),
        el("span", { class: "list__sub muted char-row__kind" }, natureMark(ch.nature), emblem(ch.archetype), `${titleCase(ch.nature)} · ${archLabel(ch.archetype)}${ch.state?.dead ? " · deceased" : ""}`),
        ch.state && !ch.state.dead ? vitalsPips(ch) : null)));
  }
  return el("div", {}, el("button", { class: "btn btn--primary", "data-bot": "new-detective", onClick: () => navigate("wizard") }, "＋ New Blade Runner"), list);
}
// Closed cases as a stack of folders, each stamped with how it ended.
function caseFileList() {
  const files = Cases.read().files;
  if (!files.length) return el("div", { class: "card" }, emptyScene("leads", "empty-scene--center"),
    el("p", { class: "muted empty empty--pen" }, "No closed cases yet. Close one from Case ▸ Tools ▸ Wrap, or by solving it."));
  const list = el("div", { class: "files__cases" });
  for (const f of files) {
    const solved = isSolved(f.culprit);
    list.append(el("article", { class: "card files__case" + (solved ? " files__case--solved" : " files__case--cold") },
      el("div", { class: "files__tab" }, `CASE #${f.no}`),
      stamp(solved ? "SOLVED" : "COLD", solved ? "ok" : "resolve"),
      el("h2", { class: "card__title" }, f.title),
      f.assignment ? el("p", { class: "muted small" }, f.assignment) : null,
      el("p", {}, el("strong", {}, "Answer: "), f.culprit),
      el("div", { class: "files__stats" },
        el("span", { class: "pip" }, `${f.shifts} Shift${f.shifts === 1 ? "" : "s"}`),
        el("span", { class: "pip" }, icon("badge"), `${f.pp >= 0 ? "+" : ""}${f.pp} PP`),
        el("span", { class: "pip" }, icon("hand"), `${f.humanity >= 0 ? "+" : ""}${f.humanity} Humanity`),
        f.character ? el("span", { class: "pip" }, f.character) : null),
      // Open a filed case to read it back. [understanding check, 2026-12-25]
      el("details", { class: "files__read", "data-bot": "case-file-read" },
        el("summary", { class: "btn btn--sm btn--ghost" }, "Read the case"),
        f.outcome ? el("p", {}, el("strong", {}, "How it ended: "), f.outcome) : null,
        f.notes ? el("div", { class: "files__notes" }, ...String(f.notes).split("\n").filter((l) => l.trim()).map((l) => el("p", { class: /^===/.test(l) ? "files__notes-head" : "" }, l.replace(/^=+\s*|\s*=+$/g, ""))))
          : el("p", { class: "muted small" }, "The notes were not kept for cases closed before this version."))));
  }
  return list;
}

// ---- RULES LIBRARY (searchable) -------------------------------------------
export function renderRules(mount) {
  clear(mount);
  const results = el("div", { class: "rules" });
  const detail = el("aside", { class: "rules__detail", "aria-live": "polite" });
  const search = el("input", { class: "input", type: "search", placeholder: "Search any word — push, Shift, blaster…", "aria-label": "Search rules" });
  const count = el("span", { class: "rules__count muted" });
  const index = buildRulesIndex();
  const cats = [...new Set(index.map((r) => r.cat))];
  // undefined = the topic grid (nothing listed until you search or pick);
  // null = every entry ("All"); a name = that category only.
  let cat = undefined;
  let selected = null;     // wide screens: the entry shown in the detail pane
  const chipRow = el("div", { class: "chips rules__cats", role: "group", "aria-label": "Categories" });
  const paintChips = () => {
    chipRow.replaceChildren(...[null, ...cats].map((c) => el("button", {
      class: "chip chip--sm" + (cat === c ? " chip--on" : ""), "aria-pressed": cat === c ? "true" : "false",
      onClick: () => { cat = c; paintChips(); run(search.value); } }, c || "All")));
  };
  // Mark every occurrence of the query inside a label, as text nodes + <mark>.
  const marked = (text, q) => {
    if (!q) return [text];
    const out = []; const low = text.toLowerCase(); let i = 0, j;
    while ((j = low.indexOf(q, i)) !== -1) { out.push(text.slice(i, j), el("mark", {}, text.slice(j, j + q.length))); i = j + q.length; }
    out.push(text.slice(i));
    return out;
  };
  const body = (it, q) => it.stats
    ? el("dl", { class: "stat-lines" }, ...it.stats.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, ...marked(String(v), q))]))
    : marked(it.desc, q);
  const paintDetail = (it) => {
    detail.replaceChildren(it
      ? el("div", { class: "card" }, el("div", { class: "card__eyebrow" }, it.cat), el("h2", { class: "card__title" }, it.name),
          el("div", { class: "rules__desc" }, ...[body(it, "")].flat()))
      : el("p", { class: "muted" }, "Pick an entry to read it here."));
  };
  function run(q) {
    clear(results);
    const query = q.trim().toLowerCase();
    // Search first: with nothing typed and nothing picked, show the topics as
    // tiles instead of 400 entries.
    if (!query && cat === undefined) {
      count.textContent = "";
      const grid = el("div", { class: "rules__topics" });
      for (const c of cats) grid.append(el("button", { class: "rules__topic", onClick: () => { cat = c; paintChips(); run(search.value); } },
        el("span", { class: "rules__topic-icon" }, icon(RULE_ICONS[c] || "book")), el("strong", {}, c),
        el("span", { class: "muted small" }, String(index.filter((r) => r.cat === c).length))));
      results.append(grid);
      return;
    }
    const hits = index.filter((r) => (!cat || r.cat === cat) && (!query || r.text.toLowerCase().includes(query)));
    count.textContent = query || cat ? `${hits.length} result${hits.length === 1 ? "" : "s"}` : "";
    const byCat = {};
    for (const h of hits) (byCat[h.cat] ||= []).push(h);
    if (!hits.length) { results.append(el("p", { class: "muted" }, "No matches.")); return; }
    for (const [c, items] of Object.entries(byCat)) {
      const group = el("details", { class: "rules__group", open: query || cat ? true : c === "Glossary" });
      group.append(el("summary", {}, el("span", { class: "rules__icon" }, icon(RULE_ICONS[c] || "book")), `${c} (${items.length})`));
      for (const it of items) {
        const row = el("div", { class: "rules__item" + (selected === it ? " rules__item--on" : ""), tabindex: "0",
          onClick: () => { selected = it; paintDetail(it); results.querySelectorAll(".rules__item--on").forEach((n) => n.classList.remove("rules__item--on")); row.classList.add("rules__item--on"); } },
          it.cat === "Glossary" ? el("span", { class: "rules__mono", "aria-hidden": "true" }, it.name.replace(/[^A-Za-z]/g, "").slice(0, 2)) : null,
          el("div", { class: "rules__name" }, ...marked(it.name, query)),
          el("div", { class: "rules__desc muted" }, ...[body(it, query)].flat()));
        row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); row.click(); } });
        group.append(row);
      }
      results.append(group);
    }
  }
  search.addEventListener("input", () => run(search.value));
  paintChips();
  paintDetail(null);
  mount.append(screen("Rules Library",
    el("div", { class: "rules__bar" }, el("div", { class: "rules__search" }, search, count), chipRow),
    el("div", { class: "rules-layout" }, results, detail)));
  run("");
}

function buildRulesIndex() {
  const idx = [];
  // Plain-language vocabulary first: a newcomer searching "push" or "Shift"
  // should land on an explanation, not on a weapon stat line.
  for (const g of D.GLOSSARY) idx.push({ cat: "Glossary", name: g.term, desc: g.text, text: `${g.term} ${g.text}` });
  for (const s of D.SKILLS) idx.push({ cat: "Skills", name: `${s.name} (${attrName(s.attr)})`, desc: s.blurb, text: `${s.name} ${s.blurb}` });
  for (const s of D.SPECIALTIES) idx.push({ cat: "Specialties", name: s.name, desc: s.text, text: `${s.name} ${s.text}` });
  for (const c of D.CONDITIONS) idx.push({ cat: "Conditions", name: c.name, desc: c.text, text: `${c.name} ${c.text}` });
  for (const w of [...D.WEAPONS_MELEE, ...D.WEAPONS_RANGED, ...D.EXPLOSIVES]) {
    const rng = w.minRange ? ` · ${titleCase(w.minRange)}–${titleCase(w.maxRange)}` : (w.maxRange ? ` · ≤${titleCase(w.maxRange)}` : "");
    const crit = w.critDie ? ` · Crit ${w.critDie === "STR" ? "STR" : "D" + w.critDie}` : "";
    const dmg = w.damage != null ? `Damage ${w.damage}` : (w.note || "Special");
    // The same facts as a key/value grid, so a stat line can be scanned column by column.
    const stats = [["Dmg", w.damage != null ? w.damage : (w.note || "Special")], ...(w.critDie ? [["Crit", w.critDie === "STR" ? "STR" : "D" + w.critDie]] : []),
      ...(w.type && w.damage != null ? [["Type", titleCase(w.type)]] : []), ...(rng ? [["Range", rng.replace(/^ · /, "")]] : []),
      ...(w.fullAuto ? [["Auto", "Full auto"]] : []), ["Avail", w.avail], ["Cost", w.cost]];
    idx.push({ cat: "Weapons", name: w.name, stats, desc: `${dmg}${crit}${w.type && w.damage != null ? " · " + titleCase(w.type) : ""}${rng}${w.fullAuto ? " · full auto" : ""} · ${w.avail} (cost ${w.cost})`, text: `${w.name} ${w.type || ""} weapon ${w.blastPower ? "explosive grenade" : ""}` });
  }
  for (const a of D.ARMOR) idx.push({ cat: "Armor & Gear", name: a.name, desc: `${a.rating ? "Armor " + a.rating + " · " : ""}${a.note || ""} ${a.avail} (cost ${a.cost})`.trim(), text: `${a.name} armor ${a.note || ""}` });
  for (const g of D.GEAR) idx.push({ cat: "Armor & Gear", name: g.name, desc: `${g.text} · ${g.avail} (cost ${g.cost})`, text: `${g.name} ${g.text} gear` });
  for (const g of D.AUGMENTATIONS) idx.push({ cat: "Augmentations", name: g.name, desc: `${g.text} · ${g.avail} (cost ${g.cost})`, text: `${g.name} ${g.text} implant augmentation` });
  for (const a of D.ARCHETYPES) idx.push({ cat: "Archetypes", name: a.name, desc: `Key ${attrName(a.keyAttr)} · ${a.keySkills.map((k) => D.SKILLS.find((s) => s.key === k)?.name).join(", ")} · Chinyen D${a.chinyenDie} · ${natLabel(a.nature)}`, text: `${a.name} archetype ${a.blurb}` });
  for (const [label, text] of [["Average human", NPC_BUILD.averageHuman], ["Typical Replicant", NPC_BUILD.typicalReplicant], ["Replicant NPCs", NPC_BUILD.replicantNpcRule]])
    idx.push({ cat: "NPCs", name: `Building an NPC: ${label}`, desc: text, text: `building an npc stat block ${label} ${text}` });
  for (const n of NPCS) idx.push({ cat: "NPCs", name: n.name, desc: `STR ${n.attrs.STR} AGI ${n.attrs.AGI} INT ${n.attrs.INT} EMP ${n.attrs.EMP} · Health ${n.health} · ${n.gear.join(", ") || "—"}`, text: `${n.name} npc` });
  // Combat & movement reference
  for (const r of D.RANGES) idx.push({ cat: "Combat", name: `Range: ${r.name}`, desc: r.desc, text: `${r.name} range zone distance` });
  for (const a of D.COMBAT_ACTIONS) idx.push({ cat: "Combat", name: a.action, desc: `Requires ${a.prereq}${a.skill ? ` · rolls ${D.SKILLS.find((s) => s.key === a.skill)?.name}` : " · no roll"}`, text: `${a.action} combat action ${a.prereq}` });
  for (const [rating, v] of Object.entries(D.BLAST_POWER))
    idx.push({ cat: "Combat", name: `Blast Power ${rating}`, desc: `Damage ${v.damage} · Crit D${v.critDie}. Explosives and vehicle weapons are rated by Blast Power.`, text: `blast power ${rating} explosive grenade charge damage` });
  for (const [unit, text] of Object.entries(D.TIME_UNITS))
    idx.push({ cat: "Combat", name: `Time: one ${unit}`, desc: text, text: `time one ${unit} scale duration how long ${text}` });
  idx.push({ cat: "Combat", name: "Initiative", desc: `Draw once from ${D.INITIATIVE_CARDS} cards; act low→high; the order holds for the whole fight.`, text: "initiative cards order surprise ambush" });
  idx.push({ cat: "Combat", name: "Armor", desc: `When hit, roll ${D.ARMOR_DICE} dice of the armor's rating; each success stops ${D.ARMOR_DAMAGE_PER_SUCCESS} damage. Stop it all and the critical injury is negated too. One suit only.`, text: "armor rating damage reduction protection" });
  // Solo Mode oracles — reachable from the Solo tab, but a player looking up
  // "Scene Check" in the library should find the table, not just the glossary.
  const band = (r) => { const [lo, hi] = r.range || [r.min, r.max]; return lo === hi ? `${lo}` : `${lo}–${hi}`; };
  for (const r of S.SCENE_CHECK) idx.push({ cat: "Solo Mode", name: `Scene Check ${band(r)}`, desc: `${r.result}${r.detail ? ` — ${r.detail}` : ""}`, text: `scene check solo ${band(r)} ${r.result} ${r.detail || ""}` });
  for (const r of S.QUESTION_CHECK) idx.push({ cat: "Solo Mode", name: `Question Check ${band(r)}`, desc: r.result, text: `question check solo yes no ${band(r)} ${r.result}` });
  S.CRITICAL_SUCCESS.forEach((c, i) => idx.push({ cat: "Solo Mode", name: `Critical Success ${i + 1}: ${c.name}`, desc: `${c.text} ${c.bonus}`, text: `critical success solo ${c.name} ${c.text}` }));
  S.SCENE_CATEGORIES.forEach((c, i) => idx.push({ cat: "Solo Mode", name: `Scene ${i + 1}: ${c.name}`, desc: `${c.detail} · ${c.skills.join(", ")}`, text: `scene category solo ${c.name} ${c.detail}` }));
  for (const r of S.NPC_SKILL_LEVEL) idx.push({ cat: "Solo Mode", name: `NPC skill ${band(r)}`, desc: `${r.name} — ${r.dice}`, text: `npc skill level solo ${band(r)} ${r.name}` });
  for (const r of S.NPC_TACTICS) idx.push({ cat: "Solo Mode", name: `NPC tactics: ${r.name}`, desc: r.behavior, text: `npc tactics solo ${r.name} ${r.behavior}` });
  idx.push({ cat: "Solo Mode", name: "Countdown Event Timer", desc: D.GLOSSARY.find((g) => g.term === "Countdown Event Check")?.text || S.COUNTDOWN_TIMER.note, text: "countdown event timer solo escalate" });
  idx.push({ cat: "Solo Mode", name: "Hypothesis Check", desc: `${S.HYPOTHESIS_CHECK.crit.name} ${S.HYPOTHESIS_CHECK.crit.pp} PP · ${S.HYPOTHESIS_CHECK.success.name} +${S.HYPOTHESIS_CHECK.success.pp} PP · ${S.HYPOTHESIS_CHECK.failure.name} ${S.HYPOTHESIS_CHECK.failure.pp} PP. Cannot be pushed.`, text: "hypothesis check solo promotion points" });
  for (const m of S.CASE_START_METHODS) idx.push({ cat: "Solo Mode", name: `Opening a case: ${m.name}`, desc: m.text, text: `start case solo ${m.name} ${m.text}` });

  // Chases
  D.CHASE.procedure.forEach((p, i) => idx.push({ cat: "Chases", name: `Procedure ${i + 1}`, desc: p, text: `chase procedure ${p}` }));
  for (const m of D.CHASE.maneuvers) idx.push({ cat: "Chases", name: `Maneuver: ${m.name}`, desc: `${m.who === "both" ? "Either side" : m.who === "prey" ? "Prey only" : "Pursuer only"}${m.skill ? ` · ${D.SKILLS.find((s) => s.key === m.skill)?.name}` : ""}${m.vehicleSkill ? ` (vehicles: ${D.SKILLS.find((s) => s.key === m.vehicleSkill)?.name})` : ""} — ${m.text}`, text: `chase maneuver ${m.name} ${m.text}` });
  idx.push({ cat: "Chases", name: "Distance & outcome", desc: `${D.CHASE.distance} Caught: ${D.CHASE.caught} Escape: ${D.CHASE.escape}`, text: "chase distance escape caught range" });
  for (const [env, list] of Object.entries(D.CHASE.obstacles))
    list.forEach((o, i) => idx.push({ cat: "Chases", name: `${titleCase(env)} obstacle ${i + 1}`, desc: o, text: `chase obstacle ${env} ${o}` }));
  // Vehicles
  for (const v of D.VEHICLES) idx.push({ cat: "Vehicles", name: v.name, desc: `Maneuverability ${v.maneuverability} · Hull ${v.hull}${v.armor ? ` · Armor ${v.armor}` : ""} · ${v.passengers} seats · ${v.avail} (cost ${v.cost})${v.note ? ` — ${v.note}` : ""}`, text: `${v.name} vehicle spinner car` });
  for (const w of D.VEHICLE_WEAPONS) idx.push({ cat: "Vehicles", name: w.name, desc: `${w.damage != null ? `Damage ${w.damage}` : "Special"}${w.critDie ? ` · Crit D${w.critDie}` : ""}${w.minRange ? ` · ${titleCase(w.minRange)}–${titleCase(w.maxRange)}` : ""}${w.fullAuto ? " · full auto" : ""}${w.note ? ` — ${w.note}` : ""}`, text: `${w.name} vehicle weapon` });
  // Health, stress & recovery
  for (const t of ["crushing", "piercing"])
    for (const e of (t === "crushing" ? D.CRIT_CRUSHING : D.CRIT_PIERCING))
      idx.push({ cat: "Critical Injuries", name: `${titleCase(t)} ${e.roll}: ${e.injury}`, desc: `${e.effect} · heals ${e.healing}${e.instantKill ? " · INSTANT KILL" : e.lethal ? ` · lethal (${e.deathSave} death save)` : ""}`, text: `${e.injury} critical injury ${t}` });
  for (const s of D.STRESS_FACTORS) idx.push({ cat: "Stress", name: `Stress +${s.factor}`, desc: s.text, text: `stress factor ${s.text}` });
  for (const t of ["human", "replicant"])
    for (const e of (t === "human" ? D.CRITICAL_STRESS_HUMAN : D.CRITICAL_STRESS_REPLICANT))
      idx.push({ cat: "Stress", name: `${titleCase(t)} ${e.roll}: ${e.name}`, desc: e.text, text: `critical stress ${e.name} ${t}` });
  idx.push({ cat: "Recovery", name: "Downtime Shift", desc: `Humans heal ${D.RECOVERY.downtimeHealthPerShift.human} Health, Replicants ${D.RECOVERY.downtimeHealthPerShift.replicant}, plus ${D.RECOVERY.medicalCareBonusHealth} more with medical care; Resolve heals the same Shift.`, text: "downtime recovery heal rest shift" });
  idx.push({ cat: "Recovery", name: "Pace of the job", desc: `After ${D.RECOVERY.downtimeShiftsBeforeStress} investigation Shifts without Downtime you start taking stress (4 with Married to the Job).`, text: "downtime cadence shifts stress pace" });
  idx.push({ cat: "Recovery", name: "First Aid", desc: "MEDICAL AID on a Broken character heals Health equal to your successes; Glue gives advantage. Alone, a Broken character regains 1 Health per Shift.", text: "first aid broken medical revive" });
  // Advancement & the job
  for (const y of D.YEARS_ON_FORCE) idx.push({ cat: "Years on the Force", name: `${y.name} (${y.years} yrs)`, desc: `+${y.attrIncreases} attribute · +${y.skillIncreases} skill · ${y.specialties} specialties · Promotion D${y.startingPromotionDie} · Chinyen ${y.chinyenMod >= 0 ? "+" : ""}${y.chinyenMod}`, text: `${y.name} years on the force experience` });
  idx.push({ cat: "Advancement", name: "Learn a specialty", desc: `${D.SPECIALTY_LEARN_COST_PP} Promotion Points and one Shift at the Training Grounds (Downtime).`, text: "specialty cost promotion points training" });
  idx.push({ cat: "Advancement", name: "Raise a skill", desc: `${Object.entries(D.SKILL_INCREASE_COST_HP).map(([lv, c]) => `${lv}→next ${c}`).join(" · ")} Humanity Points. Downtime only; attributes never rise.`, text: "skill increase humanity cost advancement" });
  idx.push({ cat: "Advancement", name: "Humanity Points", desc: `Always earned for: ${D.HUMANITY_ALWAYS_TRIGGERS.join(" ")}`, text: "humanity points compassion key memory relationship" });
  idx.push({ cat: "Advancement", name: "Baseline Test", desc: `${D.SKILLS.find((s) => s.key === D.BASELINE_TEST.skill).name} roll. Pass: ${D.BASELINE_TEST.onSuccess} Fail: ${D.BASELINE_TEST.onFail} ${D.BASELINE_TEST.note}`, text: "baseline test replicant insight" });
  for (const t of [["Key relationship — who", D.RELATIONSHIP_WHO], ["Key relationship — what it's like", D.RELATIONSHIP_LIKE], ["Key relationship — what's going on", D.RELATIONSHIP_GOING_ON], ["Signature items", D.SIGNATURE_ITEMS]])
    idx.push({ cat: "Creation Tables", name: t[0], desc: `D12: ${t[1].join(" · ")}`, text: `${t[0]} ${t[1].join(" ")}` });
  idx.push({ cat: "Creation Tables", name: "Home", desc: D.HOME_TABLE.map((h) => `${h.range[0] === h.range[1] ? h.range[0] : h.range.join("–")}: ${h.text}`).join(" "), text: "home apartment sector 5 where you live" });
  idx.push({ cat: "Creation Tables", name: "Signature item effect", desc: `Interacting with it heals ${D.SIGNATURE_ITEM_HEAL.resolve} stress, once per ${D.SIGNATURE_ITEM_HEAL.period}.`, text: "signature item stress recover session" });
  idx.push({ cat: "Creation Tables", name: "Secret Replicant", desc: `The Game Runner may roll a D${D.SECRET_REPLICANT.secretRollDie} in secret for an apparently human character; on a ${D.SECRET_REPLICANT.secretRollHit} they are a Replicant who doesn't know it. ${D.SECRET_REPLICANT.note}`, text: "secret replicant reveal nexus" });
  idx.push({ cat: "Advancement", name: "Acquiring gear", desc: `Pay the Cost in Promotion Points (LAPD) or Chinyen Points (black market), then roll ${D.SKILLS.find((s) => s.key === D.ACQUISITION.skill).name}. Paying double gives advantage. ${D.ACQUISITION.failureNote}`, text: "acquire gear connections availability cost requisition" });
  for (const t of D.AVAILABILITY_TIERS)
    idx.push({ cat: "Advancement", name: `Availability: ${t.key}`, desc: `${t.time}${t.cost !== "—" ? ` · typical cost ${t.cost}` : ""} · ${t.skill ? "needs a " + D.SKILLS.find((s) => s.key === t.skill).name + " roll" : "no roll needed"}.`, text: `availability ${t.key} ${t.time} purchase` });
  idx.push({ cat: "Advancement", name: "Selling on the black market", desc: D.ACQUISITION.selling.note, text: "sell selling black market chinyen payout" });
  return idx;
}
const attrName = (k) => (k === "MANEUVER" ? "Maneuverability" : D.ATTRIBUTES.find((a) => a.key === k)?.name || k);
const natLabel = (n) => (n === "any" ? "Any" : n === "human" ? "Human only" : "Replicant only");

// ---- SETTINGS -------------------------------------------------------------
export function renderSettings(mount) {
  clear(mount);
  // Grouped inset lists (round 3): one card per group, rows divided inside it.
  const list = (...rows) => el("div", { class: "settings settings-list" }, ...rows);
  const toggles = (g) => TOGGLES.filter((t) => t.group === g).map((t) =>
    toggleRow(t.label, t.desc, !!Settings.get(t.key), t.key, (on) => { Settings.set(t.key, on); showToast(`${t.label} ${on ? "on" : "off"}`); navigate(location.hash.slice(1) || "settings"); }));
  bindSyncRerender();
  mount.append(screen("Settings & About",
    group("Interface", list(...toggles("interface"))),
    group("Play modes", list(...toggles("modes"))),
    group("Appearance", list(themeControl(), textSizeControl(), ...toggles("appearance"))),
    group("Feel", list(...toggles("feel"))),
    group("Account & campaign", accountSection()),
    group("App",
      el("div", { class: "card" },
        el("div", { class: "card__title" }, "App version"),
        el("p", { class: "muted" }, "Updates arrive by themselves."),
        el("button", { class: "btn btn--ghost", onClick: async (e) => {
          const b = e.currentTarget;
          b.disabled = true; b.textContent = "Checking…";
          const waiting = await checkForUpdates();
          b.disabled = false; b.textContent = "Check for updates";
          if (waiting) showToast("A new version is ready.", { timeout: 0, action: { label: "Update now", onClick: applyUpdate } });
          else showToast("You're on the latest version.");
        } }, "Check for updates")),
      el("div", { class: "card" },
        el("div", { class: "card__title" }, "How to Play"),
        el("button", { class: "btn btn--ghost", onClick: () => navigate("tutorial") }, "Open the tutorial →"),
        el("button", { class: "btn btn--ghost only-fine-pointer", onClick: openShortcuts }, "Keyboard shortcuts (?)")),
      el("div", { class: "about muted" },
        el("p", {}, `${D.META.game} · ${D.META.scope}`),
        el("p", {}, "A personal play aid built from your own rulebooks. Numbers and mechanics are extracted; flavor text is paraphrased. Not affiliated with or endorsed by the publisher or rights-holders."))),
    // Settings save as you change them; Done is the way back into play. [UX bots, 2026-12-12]
    el("div", { class: "next-bar" }, el("button", { class: "btn btn--primary", onClick: () => navigate(Settings.solo() ? "solo" : "home") }, Settings.solo() ? "Done — back to the case" : "Done — back to Home"))));
}
// An inset group: eyebrow heading over a stack of rows/cards.
function group(title, ...blocks) {
  return el("section", { class: "settings-group", "aria-label": title },
    el("h2", { class: "eyebrow settings-group__title" }, title), ...blocks);
}
const THEME_LABELS = { dark: "Dark", light: "Light", system: "System" };
function themeControl() {
  const current = Settings.theme();
  const seg = el("div", { class: "segmented", role: "group", "aria-label": "Theme" });
  for (const t of THEMES) {
    seg.append(el("button", {
      class: "segmented__opt" + (t === current ? " segmented__opt--on" : ""),
      "aria-pressed": t === current ? "true" : "false",
      // Say what changed: a recolour alone reads as a tap that did nothing (UX bots, 2026-12-18).
      onClick: () => { Settings.setTheme(t); renderSettings(mount()); showToast(t === "system" ? "Theme follows your device." : `${THEME_LABELS[t]} theme on.`); },
    }, THEME_LABELS[t]));
  }
  return el("div", { class: "settings__row settings__row--static" },
    el("span", { class: "settings__text" },
      el("span", { class: "settings__label" }, "Theme"),
      el("span", { class: "settings__desc muted" }, "Dark, light, or your device's.")),
    seg);
}
function textSizeControl() {
  const current = Settings.textSize();
  const seg = el("div", { class: "segmented", role: "group", "aria-label": "Text size" });
  for (const t of TEXT_SIZES) {
    seg.append(el("button", {
      class: "segmented__opt" + (t === current ? " segmented__opt--on" : ""),
      "aria-pressed": t === current ? "true" : "false",
      "aria-label": `Text size ${t}%`,
      onClick: () => { Settings.set("textSize", t); renderSettings(mount()); },
    }, el("span", { class: `textsize-a textsize-a--${t}`, "aria-hidden": "true" }, "A"), ` ${t}%`));
  }
  return el("div", { class: "settings__row settings__row--static" },
    el("span", { class: "settings__text" },
      el("span", { class: "settings__label" }, "Text size"),
      el("span", { class: "settings__desc muted" }, "Everything larger.")),
    seg);
}
const mount = () => document.getElementById("screen");
function toggleRow(label, desc, checked, key, onChange) {
  if (typeof key === "function") { onChange = key; key = null; }
  const input = el("input", { type: "checkbox", class: "switch__input", checked: checked || null, "data-bot": "setting-toggle", "data-bot-key": key, "data-bot-on": checked ? 1 : 0 });
  input.addEventListener("change", () => onChange(input.checked));
  return el("label", { class: "settings__row" },
    el("span", { class: "settings__text" }, el("span", { class: "settings__label" }, label), el("span", { class: "settings__desc muted" }, desc)),
    el("span", { class: "switch" }, input, el("span", { class: "switch__track" })));
}

// ---- ACCOUNT & CAMPAIGN (Phase 5 sync) ------------------------------------
let syncReRenderBound = false;
function bindSyncRerender() {
  if (syncReRenderBound || !Sync.enabled) return;
  syncReRenderBound = true;
  const refresh = () => { const r = location.hash.slice(1) || "home"; if (r === "settings" || r === "home") navigate(r); };
  Sync.onStatus(refresh); Sync.onParty(refresh);
}

function accountSection() {
  const card = el("div", { class: "card" }, el("h2", { class: "sheet__section" }, "Account & Campaign"));
  if (!Sync.enabled) {
    card.append(el("p", { class: "muted" }, "Cloud sync is off — everything is stored locally on this device. To play with a shared party and combat tracker, add your Firebase keys to firebase-config.js and set FIREBASE_ENABLED = true (see README)."));
    return card;
  }
  if (!Sync.ready) {
    if (Sync.failed) {
      // The raw reason goes in the tooltip: some of them are long unbroken URLs,
      // which is a horizontal-overflow hazard at 360px.
      card.append(el("p", { class: "muted", title: Sync.error || "" },
        "Cloud sync could not connect — you are offline, or the connection is blocked. The app works fully on this device: characters, cases and rolls are all stored locally."));
      card.append(el("button", { class: "btn btn--sm", onClick: async () => {
        showToast("Trying to reach cloud sync…");
        const ok = await retrySync();
        showToast(ok ? "Cloud sync connected." : "Still no connection — carrying on locally.", { kind: ok ? "info" : "warn" });
        navigate("settings");
      } }, "Try again"));
    } else card.append(el("p", { class: "muted" }, "Connecting to cloud sync…"));
    return card;
  }

  card.append(el("div", { class: "muted sheet__note" }, `Signed in: ${accountLabel()}`));
  if (accountLabel().startsWith("Anonymous"))
    card.append(el("button", { class: "btn btn--sm", onClick: async () => { const r = await linkGoogle(); showToast(r.ok ? "Google account linked." : `Link failed: ${r.error}`, { kind: r.ok ? "info" : "error" }); } }, "Link Google account (cross-device backup)"));

  if (Sync.inCampaign) {
    card.append(el("div", { class: "muted sheet__note" }, `Role: ${Sync.role === "gm" ? "Game Runner" : "Player"}`));
    if (Sync.joinCode) card.append(el("div", { class: "joincode" }, "Join code: ", el("strong", {}, Sync.joinCode)));
    card.append(partyList());
    const active = Store.getActive();
    if (active && active.campaignId !== Sync.campaignId)
      card.append(el("button", { class: "btn btn--sm", onClick: () => { const c = { ...active, campaignId: Sync.campaignId, owner: Sync.uid }; Store.save(c); showToast(`${active.name} shared with the party.`); navigate("settings"); } }, `Share “${active.name}” with the party`));
    card.append(el("button", { class: "btn btn--sm btn--ghost", onClick: async () => { if (await confirmModal("Leave this campaign?", { title: "Leave campaign", okLabel: "Leave" })) { await leaveCampaign(); showToast("Left the campaign."); navigate("settings"); } } }, "Leave campaign"));
  } else {
    const actions = el("div", { class: "rec-actions" },
      el("button", { class: "btn btn--sm", onClick: async () => { const name = await promptModal("Campaign name", { title: "New campaign", okLabel: "Create" }); if (name == null) return; const r = await createCampaign(name); showToast(r.ok ? `Campaign created — join code ${r.code}` : `Failed: ${r.error}`, { kind: r.ok ? "info" : "error", timeout: 6000 }); navigate("settings"); } }, "Create a campaign"),
      el("button", { class: "btn btn--sm", onClick: async () => { const code = await promptModal("Enter the three-word join code", { title: "Join campaign", okLabel: "Join", placeholder: "neon-owl-sector" }); if (!code) return; const r = await joinCampaign(code); showToast(r.ok ? "Joined the campaign." : `Failed: ${r.error}`, { kind: r.ok ? "info" : "error" }); navigate("settings"); } }, "Join with a code"));
    card.append(actions);
  }
  return card;
}
let partyOff = null;   // one live party listener at a time (re-rendering Settings must not stack them)
function partyList() {
  const wrap = el("div", { class: "party" });
  if (partyOff) { partyOff(); partyOff = null; }
  partyOff = Sync.onParty((members) => {
    if (!wrap.isConnected) { partyOff?.(); partyOff = null; return; }
    clear(wrap);
    if (!members.length) { wrap.append(el("span", { class: "muted" }, "No members yet.")); return; }
    for (const m of members) wrap.append(el("span", { class: "pip" }, `${m.displayName || "Blade Runner"}${m.role === "gm" ? " · GM" : ""}`));
  });
  wrap.append(el("span", { class: "muted" }, "Loading party…"));
  return wrap;
}

// ---- PARTY BANNER ---------------------------------------------------------
// Shows the current campaign on the Home screen (null in local-only mode).
export function renderPartyBanner() {
  if (!Sync.enabled || !Sync.inCampaign) return null;
  return el("div", { class: "card card--active" },
    el("div", { class: "card__eyebrow" }, "Campaign"),
    el("div", { class: "muted" }, `${Sync.role === "gm" ? "Running" : "Playing"} · join code ${Sync.joinCode || "—"}`));
}
