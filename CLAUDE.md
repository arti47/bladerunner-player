# Blade Runner Player — Project CLAUDE.md (Canonical Spec)

> **To the AI reading this:** this file is the complete, self-contained build guide for
> **"Blade Runner Player"** — an installable, multiplayer player-character PWA for the
> **Blade Runner RPG** (Free League Publishing). All planning decisions have already been
> made with the user and are recorded in §0. Your job is to execute the three stages below,
> in order, starting from **Stage A** (nothing has been extracted or built yet).
>
> 1. **Stage A — Ingest & Extract (§2, §3):** systematically extract the System Profile
>    from the user's NotebookLM notebook. Never substitute training-data memory of the
>    game for the source — even if you know the game well, the printing wins.
> 2. **Stage B — Checkpoint (§4):** present one sign-off summary to the user.
> 3. **Stage C — Build (§5–§9):** rewrite this file with the completed System Profile,
>    then build phase by phase, autonomously, under the process rules in §10.
>
> Sections marked **LOCKED** are proven architecture from a fully built, rules-audited
> reference implementation — do not substitute or "improve" them.
> Sections marked **CONDITIONAL** apply only if the game actually has that subsystem.
> **This file is the living spec: every code change updates it in the same change (§10.1).**

---

## 0. Decisions already made (user-confirmed 2026-07-04 — do not re-ask)

| # | Decision | Value |
|---|---|---|
| 1 | Rulebook source | The user's **NotebookLM notebook** (see §2.1) is authoritative. No local PDFs. |
| 2 | Content scope | **Core Rulebook + Solo Mode only.** Case files (*Electric Dreams*, *Fiery Angels*) and *Replicant Rebellion* are **excluded entirely** — no expansion data files, no mining them for crunch. |
| 3 | Firebase | Build the full multiplayer layer per the LOCKED architecture. User will create the Firebase project when needed; app runs **local-only** until keys are dropped into `firebase-config.js`. Include Firebase setup instructions in `README.md`. |
| 4 | Use-case priority | Everything equally — follow the template's default phase order (§9) with no re-prioritization. |
| 5 | Hosting | **GitHub Pages.** Plan includes `git init`, GitHub repo, push-to-deploy (see §13). PWA installed on phone from the Pages URL. |
| 6 | App name | **"Blade Runner Player"** |
| 7 | Visual theme | Neo-noir cyberpunk: deep blacks / rain-slate grays, neon amber + cyan accents (touch of magenta), restrained scanline/terminal texture, retro-future display type. **Dark is the primary theme**; light mode is the secondary of the mandatory light/dark toggle. No copying of actual Blade Runner art, logos, or trade dress. |
| 8 | This session's scope | Planning only. Stage A extraction is **not started** — it is the takeover AI's first task. |

**Working directory:** this folder (`bladerunner/`). It is not yet a git repository.

### Checkpoint rulings (user-confirmed 2026-07-04, Stage B)
- **Creation tables:** include the FULL set — archetypes, specialties, key-memory (5 tables),
  AND flavor tables (appearance, name, home) — so "roll a random Blade Runner" works fully.
- **Inventory:** faithful to the book — a simple equipment list + Promotion Point and Chinyen
  Point counters. **No weight, no slots, no ammo counting, no encumbrance.**
- **Baseline Test & economy:** FULL automation — track Promotion + Humanity Points, run the
  Baseline Test (INSIGHT roll + pass/fail consequences), enforce the 5-PP specialty cost and
  the 5/10/15-HP skill-increase costs (Downtime only).
- **Pregens:** core book publishes none → **no `data-pregens.js`**; wizard is the only path.
- **Powers/magic:** none exist → **no `power-automation.js`**.
- **Setting boundary:** include rules chapters 01–04, 07, 08, 09; exclude Ch 05–06 (LA
  setting / factions) except as light flavor.

**Stage A extraction notes** (full working detail, cite when building data files) live at
`scratchpad/EXTRACTION.md` in the session scratch dir. Re-pull from the notebook to verify
any value: sources — Core `4143a6b6-facb-417e-a618-c09634297d93`, Solo
`ec3090dc-17ce-46ee-9023-f43c22d0341a`, notebook `d4b8a1c4-f067-4b33-b2f0-1c9283f81fce`.

---

## 1. What you are building

| | |
|---|---|
| **Game** | Blade Runner RPG (Free League) — core rules only (no setting/adventure content) |
| **Audience** | Players (player-facing tool with an opt-in GM screen — not a GM-first tool) |
| **Platforms** | Phone, browser, desktop — one installable PWA |
| **Core job** | Character **creation wizard** + full in-play **tracker** + native **dice engine** |
| **Multiplayer** | Multiple characters per device + real-time **shared party & combat tracker** |
| **Backend** | Firebase Realtime Database + Storage; offline-capable; runs with no keys in local mode |
| **Theme** | Neo-noir dark (per §0.7) + light/dark toggle |

**Mandatory scope (regardless of game):** creation wizard · full in-play character sheet ·
native dice engine · inventory & resources · searchable rules library · bestiary/NPC
compendium · Firebase multiplayer party with shared combat tracker · GM screen.

**Conditional scope for this project:**
- **Solo mode: PRESENT.** The notebook contains an official *Solo Mode* source — extract
  and build `solo.js` + `data-solo.js`.
- **Expansion content: ABSENT** by user decision (§0.2). No `data-<expansion>.js` files,
  no expansion toggles.
- **Power/spell automation: expected ABSENT** (Blade Runner is not a magic system), but
  confirm during Stage A — if the game has any comparable automatable subsystem, record it
  in §3.9 and decide at the checkpoint.
- **House aids: TWO, both by owner request.** The **Case Board** (§3.17, 2026-07-29,
  `data-house.js` + `src/board.js`) and the **Meaning Tables** (§3.19, 2026-10-01,
  `data-meanings.js` + `src/meanings.js`) are the only non-canon subsystems in the app.
  Each is quarantined in its own data file, labelled "House aid" wherever it appears, and
  never touches the official economy. Anything else non-canon follows the same pattern or
  does not ship (§10.8).

---

## 2. Stage A — Rulebook ingestion (NotebookLM)

### 2.1 The source

Everything comes from this NotebookLM notebook, accessed via the **notebooklm-mcp** MCP
server (tools are named `mcp__notebooklm-mcp__*`):

- **Notebook:** "Blade Runner RPG" — ID `d4b8a1c4-f067-4b33-b2f0-1c9283f81fce`
- **URL:** https://notebooklm.google.com/notebook/d4b8a1c4-f067-4b33-b2f0-1c9283f81fce

| Source | Source ID | In scope? |
|---|---|---|
| Core Rulebook.pdf | `4143a6b6-facb-417e-a618-c09634297d93` | ✅ Core — populates `data.js`, `data-monsters.js`, `data-npcs.js`, (`data-pregens.js` if pregens exist) |
| Solo Mode.pdf | `ec3090dc-17ce-46ee-9023-f43c22d0341a` | ✅ Solo — populates `data-solo.js` |
| Electric Dreams.pdf | `cb26f5b2-723e-4338-b262-08ee1fb87737` | ❌ Excluded (case file / adventure) |
| Fiery Angels.pdf | `7cd58cbd-48b5-4533-bb76-34da214d1624` | ❌ Excluded (case file / adventure) |
| Replicant Rebellion.pdf | `a5264ca5-684d-4b46-ac8e-ded86ba02fce` | ❌ Excluded (campaign module) |
| "Game Master Teaches Role-Playing Game" (note) | `4f41f38c-1ce0-473a-a281-b1b0b3e35b90` | ❌ Excluded (not rules canon) |

When querying, **always pass `source_ids`** restricted to the in-scope sources so answers
never silently blend in case-file content.

### 2.2 Extraction method (in order of preference)

1. **`source_get_content(source_id)` — primary.** Returns the raw indexed text of the PDF
   with no AI processing: **deterministic**, fast, and ideal for bulk extraction (skill
   lists, gear tables, NPC stat blocks). Pull the full raw text of the Core Rulebook and
   Solo Mode first, save them as working files in a scratch directory (never commit them),
   and extract from that text.
2. **`notebook_query(notebook_id, query, source_ids=[...])` — secondary.** Use for
   clarification when the raw text is ambiguous (e.g. table layouts mangled by PDF text
   extraction). Notebook answers are **non-deterministic**: corroborate any surprising or
   load-bearing value with a second, differently-phrased query before recording it.
3. If tools return auth errors, run `notebooklm-mcp-auth` in the terminal (Bash tool) —
   that is the automated re-authentication path.

Map the book's structure first (table of contents / chapter list), then extract section by
section against the §3 profile.

### 2.3 Hard rules for extraction

- Every number, list, table, formula, and procedure in the app comes **from the source**.
  If you cannot find a value, ask the user or mark the feature blocked — never fill gaps
  from memory of the game.
- **Extraction is complete, not sampled.** All skills, all specialties/talents, all gear,
  all NPC/adversary stat blocks in the core book go into the data files. For large
  categories, plan multiple data-extraction sub-phases in the roadmap — completeness is
  non-negotiable.
- **Paraphrase, don't copy.** Extract numbers and mechanics; rewrite all effect and flavor
  text concisely in your own words. Never reproduce rules prose verbatim. Exclude setting,
  adventure, and art content entirely (§12).
- Cite locations as you extract (chapter/section names, and page numbers where the raw
  text preserves them) in data-file comments so the audit (§11) can re-check values fast.

---

## 3. System Profile — COMPLETED (Stage A, verified against source)

> Canonical rules summary. Every number below is extracted from the Core Rulebook / Solo
> Mode. `data*.js` files are the single source of truth; this section is the human-readable
> spec. Full working detail (weapon/NPC stat lines, page cites) is in
> `scratchpad/EXTRACTION.md`. Where a slot says "enumerate in Phase 0", the mechanic is
> fully known but the complete item list must be pulled into the data file during build.

**3.1 Resolution — step-dice (Year Zero variant).** Roll **Base Dice** = attribute die +
skill die. Die by level: **A=D12, B=D10, C=D8, D=D6**. **Success = 6+** (one die); **10+ =
two successes**. ≥1 success = the action succeeds; extra successes = greater effect / more
damage. **Advantage** = add a third die (count all successes); **disadvantage** = remove the
lower Base Die. **Push** = re-roll a FAILED roll only (`PUSH_FAILED_ROLLS_ONLY`; the engine
hides the push button once a roll has a success, and NPC rolls are never pushable); each **1** rolled on a push inflicts 1
damage (if STR/AGI roll) or 1 stress (if INT/EMP roll). **Replicants suffer stress instead
of damage on ALL pushes.** Numerical rolls read face value (ignore successes); D3 = D6÷2
round up. Opposed rolls: only the attacker/initiator may push.

**3.2 Attributes.** STRENGTH, AGILITY, INTELLIGENCE, EMPATHY, scale A–D (A best). Start at
**C** in all four; apply attribute increases from the Years-on-Force table (one step each).
Archetype **key attribute must be B+**. May lower one attribute C→D to gain one extra
increase. **Replicants: +1 increase, must be STR or AGI.** Vehicles have a fifth attribute,
**MANEUVERABILITY** (governs DRIVING), not owned by characters.

**3.3 Derived (exact formulas).**
- **HEALTH = (STR die size + AGI die size) ÷ 4, round UP.** Replicant **+2**.
- **RESOLVE = (INT die size + EMP die size) ÷ 4, round UP.** Replicant **−2**.
- die sizes: D12=12, D10=10, D8=8, D6=6. (Pure functions in `derived.js`/`rules.js`.)

**3.4 Skills (13).** Baseline **D**; increases from Years-on-Force; archetype **key skills
must be C+**. STR: Hand-to-Hand Combat, Stamina, Force. AGI: Stealth, Mobility, Firearms.
INT: Observation, Medical Aid, Tech. EMP: Connections, Manipulation, Insight. MANEUVER:
Driving. Opposed pairs: Stealth↔Observation, Manipulation↔Insight, Interrogation↔Stamina —
run from the sheet's **⚖ Opposed roll** (both sides' Base Dice, tie goes to the side being
opposed, only the initiator may push); the Voight-Kampff test uses the same surface.
Insight also = Replicant Baseline Test. Connections acquires gear (LAPD=Promotion Pts,
black market=Chinyen Pts) and moves between LA locations.

**3.5 Creation (15 steps).** ① Human/Replicant (D6: 1–3 Human, 4–6 Replicant). ② Archetype
(7; **Cityspeaker & Skimmer human-only, Doxie replicant-only**; separate D12 tables per
type; sets key attribute, key skills, specialty options, starting Chinyen die & signature
gear). ③ Years on Force (D12): Rookie(1–2, +4 attr/+8 skill/0 spec/Promotion **D3**/Chinyen
**−1**), Seasoned(3–6, +3/+10/1/**D6**/0), Veteran(7–10, +2/+12/2/**D8**/+1), Old-Timer(11–12,
+1/+14/3/**D10**/+2). **Starting Promotion Pts = roll the listed die. Starting Chinyen Pts =
roll the archetype's Chinyen die + the Years modifier.** Replicants are always Rookies AND
−1 Promotion, −1 Chinyen (min 0), plus the +1 STR/AGI attribute increase. ④ attributes ⑤
Health/Resolve ⑥ skills ⑦ specialties (count by Years; choose or roll archetype table) ⑧ key
memory (roll 5 tables) ⑨ key relationship (roll 3 D12 tables: who / what it's like / what's
going on) ⑩ standard gear (Badge, PK-D Blaster
or .357 Subcompact, KIA, Detective Special Spinner) ⑪ signature item ⑫ appearance ⑬ name ⑭
home (D12 table, 1–4 = the LAPD Sector 5 apartment) ⑮ play. **Secret Replicant** option (wizard nature step): build and
play as a human; the sheet carries a *Reveal Replicant identity* action that flips
`nature`, so the derived formulas apply Health +2 / Resolve −2 and every push costs stress
from that moment. The book's own **secret D6** (a 6 means the
apparently-human character is a Replicant) is offered on the nature step.

**3.6 Conditions (auto-applied by the engine).** Broken-by-damage (0 Health: no
actions/skill rolls, can't defend, further damage → auto crit), Broken-by-stress (stress ≥
Resolve → critical-stress effect), Prone (disadvantage to your own close combat; advantage
to anyone attacking you in close combat), In-cover (disadvantage to anyone shooting you),
Grappled/Restrained (rolls no defence dice), Aiming (advantage to next single shot, then
spent), plus **every critical-injury effect** (skill disadvantages, crawl-only, immobile) and
**every critical-stress effect**. Each is carried as a machine-readable `effect` key in
`CONDITIONS` and read by `roller.js`; combatants in the tracker carry their own
`conditions{}` so an attack knows the target's state.

**3.7 Health, damage & death.** Two tracks (Health/Resolve). Damage = weapon Damage + 1 per
extra success; push-damage = 1 per 1. **Armor** rating A–D: when hit roll **2 dice** of that
type (`ARMOR_DICE`), each success −1 damage; if reduced to 0 the armor also negates the
critical injury (one suit only — the best-rated equipped suit; wearing armor disadvantages
the skills listed on it). Applied automatically in every combat-tracker attack, for PCs and
NPCs alike (NPC armor is matched from their gear list). Riot/police shield: no rating,
disadvantages attackers from the front. **Critical injury** on a crit hit: roll the weapon's
**Crit Die** on the **Crushing** or **Piercing** d12 table (blunt weapons' Crit Die =
attacker STR die); extra successes = extra Crit Dice, choose. **Death procedure:** a lethal
crit forces a **STAMINA death save** each interval (Round → next turn, or Shift); Broken =
can't push the save. Fail = die; success = linger, save again. **Stabilize** with a MEDICAL
AID roll (takes the crit's interval; success bumps the interval up a category; a treated
Shift-crit ends the saves). Self-stabilize (not Broken) = disadvantage; Broken+lethal = two
MEDICAL AID rolls (heal + save), any order. **Instant-kill crits** (Crushing 12; Piercing 8,
10, 12): die immediately, no save. Crit tables (with lethal/interval/healing/effect) →
`data.js`; guided death UI in `sheet.js`. Crits rolled during an attack can be **applied
straight to the target** (PC sheet or NPC tracker entry), and damage landing on an already-
Broken combatant forces a critical injury. **A Broken combatant is still a legal target** —
every attack surface lists them (marked "Broken"), since finishing someone off is how the
procedure ends. **Death saves and Stabilize are available on tracker combatants too**
(`rollCombatDeathProcedure` in `roller.js`), not only on the PC sheet, and a lethal crit on a
combatant card states its lethality and interval. A dead character is inert: `roller.js`
blocks every roll, guided play refuses to open a case, and the sheet's DECEASED banner
carries the wizard and character-switch buttons.

**3.8 Rest & recovery.** Broken recovery: First Aid (MEDICAL AID, heal = successes; Glue =
advantage) or, alone, +1 Health after 1 Shift (applied automatically when a Broken character
logs an Investigation Shift). **Downtime:** humans +1, Replicants +2
Health per Shift (+1 more with medical care/MedChecker); Health & Resolve heal same Shift.
Cadence: after **3 investigation Shifts** need 1 Downtime Shift or accrue stress (Married to
the Job specialty → 4). Resolve loss can be permanent over a campaign (max Resolve drops;
Resolve 0 = unfit to serve). Once-per-Shift stress-heal specialties (Hip Flask/Origami/
Smokes/Counselor) enforced.

**3.9 Powers / magic — NONE.** No spell/power subsystem. `power-automation.js` omitted.

**3.10 Advancement.** Two currencies. **Promotion Points:** earned doing the job; spend on
RDU gear (+ Connections roll) and specialties (**5 PP**, 1 Shift at Training Grounds); lost
for misconduct (min 0; loss → Connections roll or disciplinary action). **Humanity Points:**
session-end, for compassion; always +1 for interacting with key memory, key relationship, or
failing a Baseline Test; spend to raise a **skill** one step during Downtime: **D→C 5, C→B
10, B→A 15**; attributes can't rise. **Baseline Test (Replicants):** at 0 PP or when
required — INSIGHT roll, 1 Shift at LAPD (not Downtime); pass = +1 PP, fail = +1 HP +
escalating penalty by number failed. App fully automates all of this (per ruling).

**3.11 Inventory & wealth.** **No weight/slots/ammo/encumbrance.** Inventory = plain item
list + **Promotion Point** and **Chinyen Point** counters. Gear acquired via PP (LAPD) or
Chinyen (black market/private), each + a Connections roll (double payment = advantage; fail
= wasted time, points kept, one Shift burned) — automated by the sheet's **Acquire gear**
flow over the whole catalog (`ACQUISITION` in `data.js`). Availability tiers **Incidental / Standard / Premium / Rare / Luxury** carry the lead time and
cost band (`AVAILABILITY_TIERS`); **only Premium and rarer need the Connections roll** —
Incidental and Standard goods are simply bought. **Selling** on the black market pays half
the Cost, rounded up, and needs a buyer (Connections roll) at Premium or above.
Weapon fields: Damage, Crit Die (type or "STR"), Damage Type (Piercing/Crushing), Min Range,
Max Range, Availability, Cost, full-auto flag. Enumerate ALL weapons/armor/gear/vehicles in
Phase 0 (7 close-combat + ~8–10 ranged + 5 armor/restraint + vehicles + general gear).

**3.12 Combat.** Zone maps; 5 ranges (Engaged, Short, Medium, Long, Extreme). **Initiative:
10 cards #1–10**, drawn once at start, act low→high, persists all combat; exchangeable;
Surprise/Ambush → auto #1; **Fast Reflexes / Synaptic Implants → draw an extra card and keep
the better one (automated in `drawInitiative`)**; NPC groups may share a card; hidden-
initiative variant re-draws each round. Turn = **1 action + 1 move + free actions**. Move =
1 zone or Short↔Engaged; Sprint (MOBILITY, +1 move/success) as action; leaving/passing an
active Engaged enemy → MOBILITY or provoke a **free attack**. Close combat = **opposed** roll
(winner even if defender hits; tie = miss; only attacker pushes); crit = 2 successes over
opponent. Ranged = straight FIREARMS roll; crit = 2 successes; range/cover/target-size/aim
modifiers; **full auto** (advantage, +1 stress, spill extra successes to secondary targets);
called shots; grapple; ambush. **Chases** (foot & vehicle) run mapless with maneuver &
obstacle tables (vehicles: Maneuverability/Hull/Armor, DRIVING) — implemented in `chase.js`
and surfaced on the Combat screen: environment, distance as a Range Category, per-side
maneuver choice, D12 obstacle roll, and caught/escaped detection. In Solo Mode each side's
maneuver row carries **🎲 Roll it — the \<side\> is an NPC**, which reads the Solo Mode NPC
Chase Maneuvers table (D8) for **that side only** and renders it inline, so nothing has to be
decided that the book says the dice decide, and no note claims a move the other side never
made. **Each side is marked "Your character" or "An NPC"**: an NPC side rolls Driving and its
vehicle weapon on the vehicle's Maneuverability plus its own `NPC_SKILL_LEVEL` dice — never the
player's skills, never the player's key memory, and never pushable (Solo Mode p.010).
**Caught** (distance at Engaged) gives the **pursuer** a free, non-opposed Hand-to-Hand
attack: an NPC pursuer rolls it at its own level; your character's picker offers close-combat
weapons only. No ammo tracking.

**3.13 Bestiary & NPCs.** No monster bestiary. NPC build: avg human = C all; typical
Replicant = B in STR/AGL; Replicant NPC = +1 STR/AGL, +2 Health. **14 Typical NPCs**
(Uniformed LAPD Officer, Blade Runner, Street Urchin, Street Thug, Street Hustler, Metrokab
Driver, Newsrag Reporter, Doxie, Replicant Sympathizer, Human Supremacist, Business
Executive, Corporate Killer, Lab Technician, Medical Doctor) each with attributes/skills/
Health/gear → `data-npcs.js`. `data-monsters.js` may hold the same NPC combatant blocks for
the combat tracker (or fold into npcs — keep one canonical list).

**3.14 Pregens — NONE** published → no `data-pregens.js`.

**3.15 Solo Mode — PRESENT** (`data-solo.js` + `solo.js`). **Verified table-by-table against
the Solo Mode PDF on 2026-07-28 — the data layer matched the printing exactly.** Oracle/
GM-emulator: Blade Runner Origin table (D12); Promotion/Humanity self-award checklists;
Countdown Event Timer (once per Shift when you head to a new location, never in Downtime —
**any success FIRES the event**, then reset to D6; no successes = no event but the timer
escalates D6→D8→D10→D12→D12/D6→…→D12/D12); Scene Check + Scene Categories (D12);
**Question Check** yes/no oracle (with Critical Success + interpretation); **Hypothesis
tracker** (die-rated leads, upgrade/downgrade) + **Hypothesis Check** (roll the rating as
Base Dice, no push; ≥2 succ = crit +5 PP, 1 = success +3 PP, 0 = fail −3 PP, or adv/dis on a
MANIPULATION/CONNECTIONS roll when convincing); NPC Skill Level table, NPC Tactics, NPC Chase
Maneuvers; **Imagining Clues** (Meaning D8, Evidence Descriptor D6→D10, Evidence Type D6→D12);
**Character/NPC generator** (Sphere D6→D8, Trait D6→D12, plus the D10 human/Replicant check —
1 Replicant, 2–9 human, 10 ambiguous); **Cipher** (Method/Focus, D6 block →
D12) and **Location** (Environment/Place, D6 block → D12) — both are **two-tier rolls**, not
uniform picks; the **four official ways to open a case** (trust your gut / follow a thread /
Core Case File Generator / seek inspiration); the **archetype-free solo character** option
(free key attribute & skills, D8 Chinyen); **NPC rolls are never pushed**; Case Briefing tables; Downtime Event table; Countdown Event table.
**One reset, owner ruling 2026-07-29:** the notes panel's only action is **⟲ Start a fresh
case**, which clears the entire case — every solo tab (notes, oracle log, the per-card inline
results, leads, all three checklists, the timer, the Shift counter and its once-per-Shift
markers), **both** roll logs (`brp:solo.log` and the global `brp:rolllog`, so the sheet and
Home read empty too), the Case Board, and any combat or chase left open — and opens on the
Case tab. It **never touches a character**: vitals, points, inventory, injuries and journal
entries all live on the sheet. Preferences (auto-pin, log scope) are not case data and
survive. There is no separate "clear notes" action. **A case has a beginning, a middle and an end (owner report, 2026-08-29):** the Case tab
leads with a three-step **on-ramp** when nothing is open (⚡ Open a case rolls the whole
briefing, asks for a name, and lands you on Shift); with a case open it instead shows
**Case #N — title** with the assignment, the Shift you reached, open leads and board size,
and one button back into play; and **✔ Close the case** (on Case and on Wrap) asks who did
it and how it ended, then files the case with the Shifts it took and the Promotion/Humanity
it paid, writes the summary into the notes, and keeps it in **Case files** — an archive
that survives "Start a fresh case". Closing a case and deleting one are now different acts.
**One open case at a time (owner report, 2026-09-30):** ▶ Play and the Case tab share
`st.caseOpen`; every opener (Case tab, ▶ Play, gut/thread seeds) goes through
`ensureNoOpenCase()` — *Close it first* runs the normal close (filed) then opens the new
one, *Keep working it* cancels — and `openCase()` refuses to overwrite. `st.play` carries
the `caseNo` it belongs to and is reset when a case opens or closes anywhere.
**Flow (audit fixes, 2026-07-29):** a status
strip above the sub-nav carries the active character's Health/Resolve, the Shift number, the
Downtime cadence, the timer die and any banked Discovery Check on **every** panel; Scene rolls
skills/attacks/opposed rolls **in place** through `roller.js`'s modals (no navigation); the
Hypothesis Check and the award checklists **apply their points to the character** on
confirmation (`applyPoints`, floored at 0); a triggered Countdown Event is held as
`st.pendingEvent` and opens the Scene panel as an "Interruption" card until played; and the
sheet and combat tracker each carry a **← Back to the solo case** link while Solo Mode is on. Every oracle
that groups by a D6 rolls the block first, then the scoped D10/D12 within it.

**3.16 GM tables.** Case File Generator (theme/assignment, sector, twist, **Main NPCs —
roll D3+3 for the cast, then each NPC's type/occupation/quirk/name**), Disciplinary Action
table. → GM screen Case panel. Also extracted from Ch09: **Case Table 5 (Clues)**, **Case Table 7 (Final
Confrontation)**, **Case Table 8 (Mood Pieces)**, the **per-sector location tables**
(D6 area → D6 place, all seven sectors), the Core **D8 Downtime event table** (distinct from
Solo Mode's D12), and the session **award checklists** (8 Promotion / 9 losses / 11 Humanity,
distinction at 5 PP in a session).

**3.17 Case Board — HOUSE AID, not canon** (`data-house.js` + `src/board.js`, owner
request 2026-07-29). An optional clue-and-suspect board for solo play, following the
mystery-board procedure popularised by the **Mystery Matrix in Mythic Magazine** (Word Mill
Games) — the *procedure only*: **none of that supplement's tables are reproduced**, and
where it calls for descriptor words this app rolls the official Solo Mode tables instead
(Imagining Clues for a clue, the character generator for a suspect, Cipher for a prompt),
so the board fills with Blade Runner content. Mechanics: up to **20 boxes**, each a clue
(`C`) or suspect (`S`), numbered sequentially; a **connection runs only clue↔suspect** and
never doubles; a **matrix roll** picks a box with the smallest die that reaches the board
(D4/6/8/10/12/20), skipping forward past any box the connection may not land on, and a roll
past the last box is the player's choice, not a re-roll; a **Discovery Check** is `D100 +
boxes on the board` read off `DISCOVERY_OUTCOMES` (nothing / clue / suspect / clue+link /
suspect+link / link two existing / **clincher** at 101+), with an outcome the board cannot
honour degrading to "nothing" rather than being re-rolled; the **clincher** names the
culprit, and a suspect carrying **6 connections** does so on its own. It is quarantined:
its own data file, its own Solo tab, every card headed **"House aid"**, and it **awards
nothing** — the answer is handed back to the book via *Promote to a hypothesis*, so the
official Hypothesis Check pays out. Checks are earned on the sheet: a **successful roll of
Observation / Tech / Medical Aid / Connections / Manipulation / Insight** offers one, only
while Solo Mode is on.

**3.18 Guided play — the default way in** (`src/play.js`, owner report ×2, 2026-08-31).
It rolls through the engine, not beside it: `roller.js` exports **`skillPool(ch, skillKey)`**, which
builds the same Base Dice the sheet does — critical-injury disadvantages, Aiming (and spending it),
critical stress — and the card names what the character's state did to the roll.
Every other surface is a toolbox: it assumes you know which table to roll and what to say
about the answer. **▶ Play** is the first Solo pill and the default panel, and it assumes
you know nothing. It renders **one card at a time** — an eyebrow saying where you are, a
line or two of plain English saying what just happened, and two to four concrete choices —
and it drives the official machinery underneath: the Location tables to offer three real
places, the **Countdown Event Check** as you travel (narrated, not announced), a **Scene
Check** for how hard the place will be, real **skill rolls** (attribute die + skill die,
6+, the failed roll pushable with its cost applied), **Imagining Clues** for what you find,
**Case Table 3** for who you meet (a named person, not a trait blob), and the book's own
**Hypothesis Check** when you accuse someone — a suspect's rating starts at
`HYPOTHESIS.newRating` and upgrades one step per piece of evidence, which is the printed
procedure. Everything found is written into the case notes as it happens. It holds **no
rules and no state of its own**: the case, notes, Shift counter, timer and character live
where they already lived (`st.play` is only which question is on screen), so you can drop
into the other tabs mid-case and come back. **Every guided roll is recorded** — skill rolls,
pushes (with what the push cost), the Countdown check and the Hypothesis Check all append to
the global `RollLog` (`source: "solo"`, so the notes are not written twice), and its Shift
transition reports itself exactly as the Wrap tab's does. **It also feeds the two tracking
surfaces it drives:** every clue and named person becomes a **Case Board** box (a clue is
linked to the suspect it points at), every suspect becomes a **Leads** hypothesis carried at
the rating this panel is using, a disproved accusation removes its lead, and an investigative
success offers **🔍 Bank a Discovery Check** — so dropping into Board or Leads mid-case shows
the case you have been playing. **The briefing arrives before the naming:** ▶ Get me a case
shows what dispatch handed you (assignment, relevance, complication, hook) with *Take the
case* / *Give me a different one*, and only the acceptance asks for a name and writes the
briefing to the notes. Home's first-run card is now a single
**▶ Just start playing** that turns Solo Mode on, sends you to the wizard if you have no
character, and otherwise opens this panel; the manual three-step setup is demoted behind a
collapsed "I'd rather set it up myself". **Scene-first (2026-10-07):** for a Rookie the panel is
the whole screen — a slim status bar with the **Kit**, a full-width picture of the moment
(`src/scenes.js`), the **city map** when choosing where to go (a pin per place the Location
tables offered; tapping one travels), and the card with big choice tiles. It still holds no
rules: the map pins are the same `goTo()` the tiles call.
**The journal is part of play (2026-10-12):** a find's card asks, in a writing box on the card
itself, *What does it mean?* (a clue) / *How are they mixed up in this?* (a person); arriving
asks for a first look, an event *What happens?*, and a solved case *How did it go down?* (it
becomes the filed outcome). The line is filed **with** the find — in the notes (`✎` under its
entry), on its Case Board box, and on the notebook entry — and read back ("You wrote: …") on
the next map and at the accusation. A **Notebook** button (pen icon) on the play bar (with a count)
opens the case as a notebook: suspects (hunch die, clues, your line), evidence (who it points
at, your line), your recent lines, and a line to add. It is where you act: **Point new clues at
them** chooses which hypothesis new evidence strengthens (the player's call in the book), and
**Accuse** opens the accusation. No rule changed.

**3.19 Meaning Tables — HOUSE AID, not canon** (`data-meanings.js` + `src/meanings.js`,
owner request 2026-10-01). The GM-emulator "meaning table" *procedure* — roll on two
columns and read the pair as a prompt — with **original words written for this app and
approved by the owner** (no supplement word list, no film names/places/corporations/
characters, §12). Six tables, each two columns rolled on a **D100** (`MEANING_DIE`):
Actions (Verb × Subject) · Descriptors (Manner × Quality) · Characters (Role × Motive) ·
Locations (Place × Feature) · Objects (Item × Condition) · Events (Event × Fallout) — 1,200
words. It sits **beside** the official Solo Mode Cipher, never replacing it. Reach: a
house-aid card on **Solo ▸ Scene** and **GM ▸ Prep** (results inline with Reroll/Pin);
every table in **Ctrl+K** and the **quick-roll** sheet (a small dialog with Reroll and Pin
to case notes; logged as `source: "solo"`); **▶ Play** offers *✦ Give me an idea* (Locations
when choosing where to go; Actions at a place, Characters once there is a suspect), shown
on the card and written to the notes; a **rolled Case Board box** keeps its official name
and gains a `prompt` line (Objects for a clue, Characters for a suspect). Awards nothing.

---

## 4. Stage B — The Checkpoint (one user sign-off)

Before writing any application code, present a single, readable summary containing:

1. **System Profile digest** — each §3 slot in 1–3 sentences with the key numbers.
2. **Content inventory** — counts per category (skills, specialties, gear, NPCs, solo
   tables, pregens…) so the user sees the extraction scale, plus anything the source did
   not cover.
3. **Proposals** — concrete choices for anything §0 leaves open (e.g. exact palette
   values, rules-vs-setting chapter boundary, pregens present/absent).
4. **Ambiguity list** — every rules point where the book was unclear, with your proposed
   ruling for each. The user confirms or corrects; record rulings in this file.

After sign-off, build autonomously to completion. Ask further questions **only** for newly
discovered rules ambiguities — never for permission to continue.

---

## 5. Architecture — **LOCKED**

- **No build step.** Vanilla JS, native ES modules loaded directly by the browser
  (`<script type="module" src="src/main.js">`). Clone-and-run must always work.
- **Installable PWA:** `manifest.json`, `service-worker.js` (network-first, caches the app
  shell + all data files, versioned `CACHE_VERSION`), an SVG icon, and an in-app
  "Update available — reload" toast when the service worker detects new code.
- **Storage modes:** `localStorage` **local-only mode** works with zero configuration;
  keys in `firebase-config.js` (+ `FIREBASE_ENABLED` flag) switch on cloud sync.
  **Deviation from the original plan (owner decision, recorded 2026-07-28):** this repo is
  public and ships a *live* config (`FIREBASE_ENABLED = true`, project
  `bladerunner-player`) so the Pages deployment has multiplayer with no local setup.
  Firebase web keys are identifiers, not secrets — which means **all access control rests
  on `database.rules.json` + `storage.rules`** — both are tracked in this repo and must be
  deployed with `firebase deploy --only database,storage` (see §14 2026-07-28 rows).
- **Firebase:** Realtime Database (bandwidth-priced, low-latency — right for hundreds of
  tiny vitals/condition writes) + Storage for portraits (client-side canvas compression to
  ~400px before upload).
- **Auth:** instant anonymous launch, no login wall; optional Google account linking in
  Settings for cross-device backup.
- **Roles from day one:** `members/{uid}.role: "player" | "gm"` in the schema **and** in
  `database.rules.json` (players read/write own sheet + shared combat; GM reads/writes
  all) — so the GM screen needs zero migration.
- **Campaigns:** memorable phrase join codes — theme them noir/cyberpunk (e.g.
  `neon-owl-sector`), same three-word mechanic.
- **Themed UI primitives:** no native `alert/confirm/prompt` — a shared `modal()` +
  `showToast/confirmModal/promptModal`, accessible (focus trap, Escape, `aria-modal`,
  focus restore) and sized to the visual viewport (mobile-toolbar safe).
- **Accessibility:** keyboard + screen-reader usable — `aria-live` roll results and
  vitals, labeled icon-only buttons, `aria-current` nav.
- **Responsive:** phone-first; zero horizontal overflow at 360px on every screen.
- **No zoom (owner decision, 2026-09-30 — a deliberate deviation from WCAG 1.4.4):** the
  viewport is locked (`maximum-scale=1, user-scalable=no`), `html` is
  `touch-action: pan-x pan-y` (scrolling stays; pinch- and double-tap-zoom go), and
  `main.js` cancels iOS Safari's `gesture*` events because Safari ignores the viewport
  lock. The owner was told this blocks enlarging text; the in-app **Text size** setting
  (Settings ▸ Appearance: 100 / 115 / 130 %, `data-text` on the root scaling every rem) is
  the replacement.

### 5.1 Visual design system (UX audit, owner decisions 2026-09-30)

Every colour, size, radius, gap and duration in `styles.css` is a **token**; a component
never carries a raw value it could take from the scale. A unit check fails if a rule
reads an undefined custom property or if any text role drops below WCAG AA.

- **Type:** Chakra Petch (display — titles, labels, counters, die faces, nav) · Inter
  (body) · JetBrains Mono (numerals, codes, timestamps). Self-hosted Latin-subset woff2
  in `fonts/` (SIL OFL, `fonts/OFL.txt`), preloaded, and in the SW app shell. Scale:
  8 font sizes (`--fs-2xs`…`--fs-2xl`), 4px spacing grid (`--sp-*`), 5 radii (`--r-*`),
  `--tap: 44px` minimum touch target (enforced for small controls on coarse pointers).
- **Palette — seven roles, one job each:** amber = brand + the primary action (one per screen on a
  flow screen, one per card on a toolbox panel such as Solo/GM) · cyan = interactive affordance / focus · ok (green) = a success · health (red)
  = Health & damage · danger (orange-red) = destructive · magenta = the **house aid**
  (Case Board) · resolve (blue) = Resolve. `--line` is decorative; `--line-strong` is
  every component boundary (≥3:1). The active sub-nav pill is NOT the primary gradient.
- **Themes:** Dark (primary) · Light ("noir by day" — warm paper, slate ink) · System
  (follows `prefers-color-scheme` live). `data-theme` always holds the resolved theme;
  `theme-color` meta tracks `--bg`.
- **Texture (dark):** radial amber/cyan glow, vignette, a perceptible scanline, and a
  1px top highlight on every card (elevation on dark comes from light, not shadow).
  Shadows only on floating layers.
- **Motion:** expressive, dice first; `prefers-reduced-motion` disables all of it.
- **Chrome:** the app bar is ~52px and scrolls away; sub-navs stick at the top with an
  edge fade and keep the active pill in view; `--nav-h` is measured by `router.js`
  (toasts and the wizard footer clear it); the screen mount is not `aria-live` — a
  dedicated `#live` region carries roll announcements (`announce()` in `ui.js`).
- **Icons:** one SVG sprite (`src/icons.js`, mounted at boot) — original 24px stroke
  drawings, `currentColor`, so an icon takes its button's role colour. Labels are still
  written with a glyph prefix in source ("🎲 Roll it"); `el()` in `core.js` swaps any
  glyph in `ICON_GLYPHS` that stands alone or leads/trails a label for its symbol, and
  strips glyphs from `aria-label`/`title`/`<option>` (★ is spoken as "(key)"). A glyph
  inside a word ("D→C") stays typography. No colour emoji reaches the screen.
- **Layout:** the character sheet is a **priority stack** — Vitals (with Resources folded
  in) · Conditions · Attributes + Skills · Inventory stay open; Specialties, Recovery,
  Advancement, Roll Log, Journal and Identity sit behind **one "More" expander** whose open
  state is per-device (`brp:sheet.moreOpen`). A live critical injury or a breakdown is
  never hidden — it joins the stack while it lasts. **Guidance** (`Settings.guidance()`,
  default on) is one switch for every "How to use this" note — a chip on the sheet, Solo
  and GM headers and a row in Settings; it flips `data-guidance` on the root, so nothing
  re-renders. Solo and GM lost their intro cards: a visually-hidden `<h1>`, a tools row
  (auto-pin + guidance), and a **first-visit one-liner** under the sub-nav that goes once
  you move on (`st.introSeen`). **Home** leads with a hero card for the active character
  (face, vitals, *Open sheet*, and *Pick up case #N* when a solo case is open) over an
  icon tile grid. **≥900px:** the bottom nav becomes a 104px left rail and card stacks
  (sheet, multi-card Solo/GM panels, the More body) flow into two columns.
- **Components:** the roll dialog opens a result with a one-line summary (skill · dice ·
  modifier), the dice, the outcome in display type, and **Push** in a sticky footer with
  its cost on the button ("each 1 costs 1 stress"); automatic modifiers are tags. **Dice
  tumble** (numerals cycle, then land in order and flare green or flash red) — only dice
  new to the pool, so a push never re-tumbles a kept die, and the scramble has its own
  generator so it never draws from `Math.random`. The roll log is a **timeline** (outcome
  marker, the dice it rolled, one ⋯ menu per row, pinned to the viewport so the scrolling
  log never clips it). Case notes open as a **read view** (`notesView()` — pinned rolls as
  tagged entries, `=== … ===` as headings; *Edit notes* gives back the plain text). Long
  pickers are **bottom sheets with a search** on a phone (`modal({ sheet, search })`).
  Combat rows are **compact**: while fighting, the combatant whose turn it is opens and
  scrolls into view with a ring, the rest fold to one line (card · name · Health bar ·
  armor · state), and a dying combatant never folds. The wizard has a **labelled stepper**
  (every finished step is a way back), budgets as **meters**, and a line under Next saying
  why it is locked. The Rules Library has sticky search, category chips, highlighted
  matches, weapon stats as a key/value grid, and a reading pane at ≥900px. The Case Board
  puts suspects beside clues with the **connections drawn** between them, a meter towards
  the clincher, and wears magenta. The ▶ Play card is a case file: breadcrumbs, numbered
  choices, **1–9 on a keyboard** press them. Panel entrance, result slide-in and the pip
  that changes on a vital all animate once — never on a re-render that changed nothing.
- **Round 2 chrome (2026-09-30):** Solo's status is **one HUD line** (scrolls sideways if it
  must; the character's name opens the sheet) with auto-pin and guidance behind its **⋯**;
  below 420px the eight Solo tabs are a **4×2 grid** (`segmentNav({ grid: true })`). Each
  Solo/GM panel has **one amber button — its next step — as a sticky `.next-bar`** just
  above the nav; every in-card generator uses the cyan roll style. Leads put the theory on
  its own line; Board boxes keep **Connect** and fold Promote/Pin/Remove into the shared
  `rowMenu()` (`ui.js`), with a labelled Roll/Write 2×2 add grid; **End combat** sits after
  the combatants; with a case open, Solo ▸ Case folds its setup cards into one `.fold` line.
- **Illustrations (`src/art.js`, round 2):** neon monoline SVG drawn in code, themed by
  `currentColor`. **Identity:** one hexagonal emblem per archetype (+ a free-form one), a
  fingerprint (Human) / iris-and-serial (Replicant) mark, a portrait placeholder whose
  colour and initials come from the name, and segmented **ring gauges** (one segment per
  point) for Health/Resolve on Home; badge/coin/hand icons on the three resources. They
  appear on the Home hero, the sheet header, the roster and the wizard's nature/archetype
  choices. **Case & board:** the open case wears a `CASE #N` folder tab (`.card--case`),
  each closed file a SOLVED (culprit named) or COLD stamp; the Case Board is dark cork with
  its boxes as slightly rotated index cards held by magenta pins; initiative cards are drawn
  as small playing cards; a running chase shows `rangeTrack()` — the five Range Categories
  with the pursuer and prey on them; the Countdown card shows `timerLadder()` — every
  escalation step, the current one lit. **Atmosphere:** a slow two-layer rain behind
  everything (`#rain`, dark theme only; `Settings.rain()` — the second toggle that defaults
  ON; hidden under reduced motion), a neon skyline in the app bar (`skyline()`), a boot
  splash whose mark draws on and fades after the first render (never takes pointer
  events), a one-time glow on screen titles, a signal-loss glitch on crit/breakdown badges,
  DECEASED as a double-ruled stamp, and shaded, shadowed dice. PNG install icons (192, 512,
  and a full-bleed maskable 512) live in `icons/`. **Explainers:** the Cheat Sheet draws
  `dicePoolDiagram()` (attribute die + skill die → successes), `pushDiagram()` (the locked
  bane) and `rangeBands()`; the Solo tutorial draws `loopDiagram(SOLO_SEQUENCE)` — every
  number and label passed in from the data layer, each figure with a spoken description.
  Empty states show the icon of what is missing (`.empty--board|combat|people|star|cart|
  shield|pen|dice`, a CSS mask in the cyan role); toasts carry their kind's icon (info /
  warn / close); sheet sub-sections are split by a cyan-to-nothing neon rule.
- **Also:** the Characters list shows each face, vitals and an *Active* tag; the sheet's
  skills sit under their attribute (which shows its die once); empty states carry a mark
  (`.empty`; dashed when no `empty--*` names the missing thing) beside the sentence that names the control; vitals steppers are
  thumb-sized.
- **Feel & flow (round 2, R6):** `feel()` in `ui.js` — a short vibration as dice roll and a
  pattern as they land (success / crit / fail) and when damage is applied (**Haptics**,
  default on); a synthesised clatter on each roll (**Dice sound**, default **off**). Small,
  reversible removals (an inventory item, a combatant, a board box) happen at once with an
  **Undo** toast (`undoToast()`, 6 s) — a character, a whole case or the whole board keep
  their confirm. A new route fades in (opacity only — a transform on `#screen` would become
  the containing block of the fixed ⋯ menus). A horizontal swipe on any screen with a
  sub-nav moves one tab (`bindSwipe()`; ignores text fields, dialogs, the board and anything
  that scrolls sideways); on a keyboard `[` `]` do the same, `/` jumps to a search box and
  `?` opens the shortcut list (also a Settings button on fine pointers). An **Offline** chip
  (fixed top-right) shows while the device has no connection. The ⋯ menu opens upward when
  it would run under the bottom nav, and a rotated index card straightens while its menu is
  open (its transform would otherwise make it the menu's containing block).
- **Round 3 (2026-09-30):** Solo/GM cards lead with **`cardHeads()`** (`ui.js`): a cyan
  icon tile chosen from the title, the title in display type (the `.sheet__section` element and
  its text are kept — cards are keyed by it), and the step/"House aid" label as a chip under
  it. Guidance is an **(i)** in each card's top-right (`howNote()`/`placeHow()`), opening its
  lines under the header, on Solo, GM and the sheet. The Solo HUD is **two short rows** (case +
  name; the numbers), nothing off-screen; the **GM header matches** it (party size, fight
  round, tools behind ⋯). Settings are **grouped inset lists** (Play modes · Appearance ·
  Feel); an ON switch, the guidance chip and every disabled button stop using amber. ▶ Play's
  place/action choices are cyan **destination cards** (`btn--dest`), keyboard badges hidden on
  touch. The roll result shows the **success count as a big numeral** (`data-count`), tints the
  dialog by outcome, bursts behind a critical and cracks a 1. The sheet header is an **LAPD ID
  card** (`badgeNumber()`/`barcode()` from the id). Name-coloured **avatars** (`avatar()`) on
  board suspects, NPC combatants, leads that name a suspect and the GM party. Each Solo/GM
  panel's first card carries a faint **drawing** (`sceneArt()`); the big empties (no
  character, empty board, no fight) get **`emptyScene()`** art. Combat: an **initiative strip**
  (mini cards in turn order, current lit, tap to open that row), a **hit flash** on the row that
  lost Health, a **pulse** on a dying one, **Remove behind ⋯**, and the chase card **folded**
  behind *Set up a chase* until used. **Tap a skill to roll at once** (automatic modifiers only);
  long-press it or press its **⋯** for the full options. A **quick-roll button** (`quick.js`)
  floats on every screen with a living character (not the wizard); **Ctrl+K** opens a palette
  of every screen, Solo tab and skill roll. Solo tabs whose step is done this Shift carry a
  **green dot**. Desktop panels flow in masonry columns (3 at ≥1400px); buttons glow when
  pressed, cards light on hover (no transform), a scanline sweeps a newly opened tab, and the
  active nav item wears a neon bar.
- **Round 4 (2026-10-01):** the quick-roll FAB steps aside while scrolling down (back on the way
  up, or on its own after 2 s without scrolling), and is hidden on a panel with a `.next-bar` and under a dialog; toasts are capped at the
  viewport (`max-width: min(460px, 100%)`) and read as a terminal (mono text typed in, a cursor);
  the chase vehicle `<select>` is one line (a column flex-basis made it ~150px) and "Round N"
  never wraps; panel watermarks sit in the card head; ▶ Play crumbs never repeat the eyebrow and
  each place card carries a drawing chosen by its place word (`placeArt()`); Case Board tools are
  one row (Connect · Prompt) with the guide and **Clear the board** (danger) behind ⋯, suspects
  are mugshots (height-chart backdrop) and clues evidence tags (folded corner, string hole); the
  roster lists the active character first; the HUD's second row has separators; the roll dialog's
  dice sit in a felt tray; the Countdown card shows `countdownDial()`; closing a case slams a
  SOLVED/COLD stamp (`stampSlam()`, decorative, no pointer events, off under reduced motion); the
  sheet's ID card shimmers and screen titles flicker once (dark); Home's first-run card wears the
  skyline. **UX:** notes **quick-add** (`notesView({ quickAdd })`, Solo + GM), **Undo** for a lead
  and a journal entry, a sticky **mini-vitals** bar on the sheet once Vitals scrolls away
  (decorative copy, `aria-hidden`), palette **Recent** (`brp:palette`, 5) + icons, and ★ key /
  • trained marks in the palette and quick roll. **Layout:** ≥1280px Solo panels carry the case
  notes in a sticky side column (`.solo-aside`), the Play card is capped at 720px on desktop, and
  the wizard review is the ID card about to be issued.
- **Round 5 (2026-10-01):** **generated noir portraits** (`portraitPlaceholder(name, cls, arch)`
  in `art.js`: hat/hair/coat/detail picked by a stable hash of the name, nudged by archetype,
  drawn as a dark silhouette with a neon rim; initials a corner tag); **Health as a heartbeat,
  Resolve as a wave** (`vitalWave()`, flat at 0, faster when low); attributes drawn as their
  **die silhouette** (`dieShape()`), skills with a **D→A grade meter** (`levelMeter()`),
  resources as **stamped tokens**; a **silhouette per weapon kind** in pickers and inventory
  (`weaponArt()`, kind read from the weapon's own fields); case notes as a **case file** (lined
  paper, typewriter mono, stamped headings, clipped slips); a **floating −n/+n** when a vital or
  a combatant's Health changes; **d6 shows pips**, dice drop and bounce, **sparks** behind a
  critical; a **Shift clock** (`shiftClock()`, `SHIFTS_PER_DAY` in `data.js`) in the HUD and
  the Shift card; each lead's rating as a **dial** (`stepDial()`); **tutorial spot drawings**
  (`spotArt()`) and neon step numerals (label text unchanged); Rules Library **section icons**
  and glossary **monograms**; closed cases as a **stack of tabbed folders**; the wizard's
  **Years-on-the-Force timeline** (`yearsTimeline()`) and attribute die chips; a **skyline
  floor** that drifts with scroll (`#skyfloor`, dark only) and a **Spinner light** crossing the
  app-bar skyline; **paper grain** and stamp chips in light; **five more empty scenes**
  (journal, inventory, leads, specialties, roll log); the Case Board draws its **strings on a
  phone** too, looping along the right edge. Defects: the mini-vitals bar floats (no blank band
  above the ID card), the panel drawing skips the roll-log card and is fainter on paper, Home
  tiles fill the last row, a wrapped button row fills each line.
- **Radical redesign (2026-10-07) — the app is the game.** **Navigation:** four bottom
  destinations — **Case** (the guided solo case when Solo Mode is on, the lobby otherwise) ·
  **Detective** (the sheet) · **Files** (detectives + closed case files) · **Menu** (a bottom
  sheet: Home, Combat tracker, Rules, How to play, GM screen, Settings). **Rookie / Veteran**
  (`Settings.veteran()`, default Rookie, `data-ui` on the root): Rookie keeps ▶ Play as the
  whole screen — a slim status bar (`.vn__bar`: name, ♥/◈ meters, Shift clock, timer, **Kit**)
  over a **full-width scene** and one card; the Kit opens the toolbox (HUD + the eight tabs,
  `st.lastKit` remembers the tab) and the ▶ Play pill comes back. Veteran shows the tabs and HUD
  on the scene too, and the sheet's vitals buttons always. **Scenes** (`src/scenes.js`):
  `bigScene(kind, seed)` — a seeded night skyline, rain, wet-street reflections and a foreground
  per place word (street, building, bar, clinic, dock, factory, tower, shop, rooftop, transit,
  tunnel, ruin) or moment (dispatch, travel, event, interrogation, evidence, solved, dead, cold);
  `cityMap()` — an invented grid of blocks, a river and a freeway with a pin per place on offer
  (tap to travel), dimmer pins where you have been and a marker where you are. Never film art.
  **Play card:** a picture, a typed-in title on Dispatch, one or two lines (data text is shown
  raw; app text gets **tappable game words** — `termify()` turns glossary terms into buttons that
  open their one-line meaning), choices as **two-across tiles** (small options on a quieter chip
  row), the guided roll's dice on the card, a witness/suspect as a **portrait set into the
  scene**, a find as an **evidence tag**, and each find **flying onto the Case Board**.
  **One-time hints** (`hint(key, text, token)`, `brp:hints`): the first case, the first trip
  (Shift + Countdown), the first roll, the first push, the first suspect, the first accusation —
  each shows once for its moment and "Got it" retires it. **Toasts are a one-line ticker** at the
  top (a new plain message replaces the last; Undo/Update toasts stay). **Home** is a **cold open**
  on a fresh install (the city, "Dispatch has a case for you.", ▶ Just start playing; the manual
  steps folded) and, with a detective, their card with **one** amber next move — no tile grid.
  **Files** adds a Case files tab (folders stamped SOLVED/COLD). **Rules** opens on **topic
  tiles**; nothing is listed until you search or pick (All lists everything). **Wizard:** step 1
  leads with **Deal me a detective**; Review is the **hand** — eight cards (nature, archetype,
  years, strengths, memory, relationship, name, look), each **re-dealt on its own** (`redeal()`;
  upstream kept, downstream re-rolled, legal by construction) or edited. **Sheet:** the ID card
  over **four pages you swipe** — Status · Skills · Gear · Record — all in the DOM in a snap
  carousel whose height follows the page (`brp:sheet.page` remembers it; a wound or breakdown sits
  on Status; ≥900px the pages are columns); vitals side by side, the −/+ buttons behind **Adjust
  by hand** in Rookie (`brp:sheet.adjust`); skills as **two-across tiles**. **Combat:** the
  initiative strip is a **fight stage** of portrait tokens with Health bars — tap the actor to
  open their row, tap anyone else to **attack them** with the actor (target carried into the
  attack: `rollCombatAttack(c, commit, { targetId })`). **The dice moment:** a roll's result
  fills a phone screen with bigger dice. **Notes** read as a **timeline** with a mark per entry
  kind. **Rain sound** (`Settings.ambient()`, off) — filtered noise after a tap. Copy cut
  throughout (Settings descriptions to a few words, the wizard's and sheet's notes to a line).
- **Dice** wear their type: `die--d6|d8|d10|d12` silhouette + a `d10` size tag, and an
  `aria-label` naming die, face and result (`dieNode()` in `roller.js`).

---

## 6. File structure — **LOCKED**

| File | Purpose |
|---|---|
| `index.html` | App shell: header, bottom nav, screen mount, module entry |
| `styles.css` | Neo-noir theme (dark primary + light) + all component styles |
| `data.js` | **Core rules library** — every §3 list/table/formula from the Core Rulebook |
| `data-monsters.js` | Adversary/bestiary stat blocks incl. attack behavior |
| `data-npcs.js` | Humanoid NPCs / archetypes / animals |
| `data-pregens.js` | Published pre-generated characters (CONDITIONAL on §3.14) |
| `data-solo.js` | Official Solo Mode tables (PRESENT for this project) |
| `data.js` addition | `GLOSSARY` — plain-language definitions of the vocabulary the UI uses (see §14 2026-07-29 newcomer row). |
| `data-house.js` | **HOUSE AIDS — not canon.** The Case Board procedure (§3.17). Quarantined so every canonical data file stays pure book. |
| `data-meanings.js` | **HOUSE AID — not canon.** The Meaning Tables (§3.19): six tables × two D100 columns of original words. Quarantined like `data-house.js`. |
| `data-gm.js` | GM reference: Case File Generator + disciplinary actions (project-specific) |
| `firebase-config.js` | Placeholder config + `FIREBASE_ENABLED` flag |
| `database.rules.json` | RTDB security rules (player/GM roles, ownership + role validation) |
| `storage.rules` | Cloud Storage rules — portraits only, authed, ≤1 MB images |
| `manifest.json`, `service-worker.js`, `icon.svg` | PWA |
| `icons/` | PNG install icons rendered from `icon.svg`: 192, 512, and a full-bleed maskable 512 (mark inside the 80% safe zone). In the SW app shell and the manifest. |
| `fonts/` | Self-hosted woff2 (Chakra Petch 500/600/700, Inter variable, JetBrains Mono variable) + `OFL.txt`. In the SW app shell. |
| `src/chase.js` | Chase tracker (foot/ground/aerial) surfaced on the Combat screen; obstacle rolls land in an inline result slot |
| `src/play.js` | **Guided play** (§3.18): the one-question-at-a-time loop that drives the official machinery for someone who has read nothing |
| `src/board.js` | Case Board (house aid, §3.17): the `Board` store (`brp:board`), the pure board operations, and the Solo ▸ Board panel |
| `src/quick.js` | Quick-roll button + Ctrl+K palette (UX round 3) |
| `src/scenes.js` | Big scene illustrations and the city map for guided play (radical redesign) |
| `src/meanings.js` | Meaning Tables — house aid (§3.19): the roll, the shared card, the anywhere dialog |
| `tests/reachability.test.mjs` | The reachability lens (§11.2): drives the real app and reports every finding per run. `tests/harness.mjs` holds the browser discovery + static server it shares. |
| `.claude/agents/solo-rpg-playtester.md` | **Playtest agent** (owner-supplied, installed 2026-09-08). Plays a full solo session through the real UI — building its own Playwright driver — and reports where play stalls rather than whether the code is correct. AUDIT mode (seeded, ≥3 seeds, CI-gateable) and PLAY mode (one beat at a time, written up as a session). Complements the §11.2 lenses: they ask "is this reachable", it asks "can a person play a session". |
| `bots/` + `.claude/skills/play-bots/` | **play-bots** (`github:arti47/play-bots#v1.0.0`, dev-only, installed 2026-11-28): bots that play the app through its real screens and report stalls, rules mismatches, invariant breaks and JS errors. `bots/adapters/blade-runner/` is the adapter, **ported 2026-11-28**: modes **solo** (cold open → dealt detective → guided ▶ Play cases end to end) and **p2-table** (two detectives on one device, GM-less: pass the phone through Files, roll on your own sheet, take beats of the shared case); `referee.js` re-derives every result from the rulebook (§3), never from `src/`; the app carries invisible `data-bot*` tags for it (below). No phone-each mode: play-bots' stand-in Firebase speaks the v8/compat SDK, this app the modular v10. `bots/package.json` marks the folder CommonJS because the project is `"type": "module"`; `blockRoutes` keeps runs local-only (the app ships a live Firebase config). `npm run bots:quick` / `npm run bots`; report in `bots/reports/latest/` (gitignored). Not in the SW app shell. |
| `data-bot` tags | Invisible attributes the play bots tap and read — **keep them through any redesign** (a control the bots use that loses its tag is a bot stall). Controls: `nav[to]`, `just-play`, `wizard-deal`, `wizard-create`, `new-detective`, `detective[name,active,dead]`, `skill[key,level,attr]`, `roll-push`, `roll-done`, `play-choice[act,place]`, `play-write`, `play-notebook`, `dialog-ok`, `dialog-cancel`, `prompt-input`. Readings: `play-status` (name, health/hmax, resolve/rmax, pp, nature, case, shift, timer), `play-card` (stage, title; result: ok, skill, attr, pushed, canpush, mods, banes; travel: the Countdown roll `cd*`; accuse: die, clues; after a Hypothesis Check: `check*`), `sheet-vitals`, `attribute[key,level]`, `die[size,face]` (the true face, even mid-tumble), `roll-outcome[succ,banes,pushed,skill,attr,net,attrLevel,skillLevel]`, `dialog[title]`. |
| `tests/` + `package.json` | Dev-only headless regression harness (`npm test`; `update.test.mjs` runs the service worker for real); dev-only `playwright-core`; `node_modules` gitignored; not in the SW app shell |
| `README.md` | Setup incl. Firebase steps, GitHub Pages deploy, and the personal-use licensing note (§12) |
| `CLAUDE.md` | This document — the project's living canonical spec |

*(No `data-<expansion>.js` files exist in this project — expansions excluded per §0.2.)*

### 6.1 `src/` module map — **LOCKED** responsibilities

One module per responsibility; explicit `import`/`export`, nothing smuggled through
`window`. Runtime cycles (sheet ↔ roller ↔ combat) are safe under ESM live bindings.

| Module | Responsibility |
|---|---|
| `core.js` | Foundational constants, DOM/util helpers (incl. the glyph→icon swap in `el()`, `icon()`, `stripGlyphs()`), raw dice functions, `appendToNotes`. No imports. |
| `icons.js` | The SVG icon sprite (§5.1) — `mountSprite()` at boot. |
| `art.js` | Illustrations (§5.1): monoline neon SVG drawn in code — archetype emblems, nature marks, the name-coloured portrait placeholder, ring gauges, and the case/board/atmosphere/explainer graphics. Decorative only (`aria-hidden`). |
| `ui.js` | Themed modals/toasts/confirm/prompt + the shared inline result slot (`resultSlot`/`renderToHtml`) used by Solo & GM. |
| `rules.js` | Pure rules lookups over the data libraries (find ability, parse gear, build skills, requirement checks) + the Solo two-tier oracle rolls (`rollColumn`/`rollGrouped`) shared by Solo and the Case Board. |
| `derived.js` | Character-derived calculations (effective maxima, encumbrance, equipped gear, data normalization/migration) + the Shift transitions (`applyInvestigationShift`/`applyDowntimeShift`/`downtimeLimitFor`) shared by the sheet and Solo. |
| `settings.js` | Feature toggles (solo, GM screen, advanced automation, guidance) + theme (`applyTheme`, Dark/Light/System) + `applyGuidance`. |
| `store.js` | Local/cloud character persistence + combat mirroring + global roll log (`RollLog`), which mirrors sheet/combat rolls into the solo Case Notes while Solo Mode is on. |
| `sync.js` | Firebase auth, campaigns, join codes, presence + theme. |
| `wizard.js` | Creation wizard + pregens (if §3.14 present). |
| `roller.js` | The dice engine: every roll type, push flows, damage applier. |
| `sheet.js` | The full character sheet + all in-play tracking UI. |
| `combat.js` | Shared combat tracker: initiative, turn state, combatant cards, conditions. |
| `chase.js` | Foot & vehicle chases: distance, maneuvers, D12 obstacle tables (§3.12). |
| `play.js` | Guided play (§3.18) — renders ONE card at a time (where you go, what you do, what you found) and calls the same engines the tabs expose. Holds no rules and no state of its own; solo.js hands it the case, the notes and the character. |
| `board.js` | Case Board — **house aid** (§3.17). Owns `brp:board`, the pure board operations (connect/discovery/matrix roll/clincher), and the Solo ▸ Board panel. Imports no canon-only module beyond the tables it fills boxes from. |
| `solo.js` | Solo assistant — PRESENT (official Solo Mode). Panels: **▶ Play** (guided, the default) · Case · Shift · Scene · **Board** (house aid) · Leads · Wrap · Notes. |
| `gm.js` | GM dashboard — panels follow the arc of a session: Prep · Play · Fight · Wrap · Notes. |
| `tutorial.js` | "How to Play" — opens with **What is this?** (what a roleplaying game is, no jargon), then procedural walkthroughs (setup / solo / **Case Board** / table) + a live cheat sheet. Every number is read live from `data.js` / `data-house.js`. |
| `screens.js` | Top-level screen renderers (home/rules/about) + party banner. |
| `router.js` | Bottom nav (Case · Detective · Files · Menu) + the Menu sheet; preserves scroll on in-screen re-renders. |
| `main.js` | Entry point / boot. |
| `update.js` | PWA update flow: spot a new deploy, offer the toast, apply it and reload. |
| `meanings.js` | Meaning Tables — **house aid** (§3.19). `rollMeaning(key)`, `meaningTables()`, the card Solo ▸ Scene and GM ▸ Prep share (`meaningCard`), and `openMeaningRoll` for Ctrl+K / quick roll. Holds no state; words live in `data-meanings.js`. |
| `quick.js` | The quick-roll button (roll any skill from any screen) and the Ctrl+K command palette (every screen, Solo tab and skill roll). Holds no rules and no state. |
| `scenes.js` | `bigScene(kind, seed)` and `cityMap({ options, visited, here, seed, onPick })` — seeded, original noir illustrations for ▶ Play, Home and the Files hero. Decorative (`aria-hidden`); never draws from `Math.random`. |

*(`power-automation.js` omitted unless Stage A finds a §3.9 subsystem.)*

When adding or moving a `src/` file: update this file's tables **and** the service-worker
app-shell list, then bump `CACHE_VERSION` — in the same change.

---

## 7. Data model (Firebase) — **LOCKED** shape; field names follow the game

```
joinCodes/{code}: campaignId          // lookup index for three-word join codes

campaigns/{campaignId}
  meta:    { name, joinCode, createdAt, ownerUid }
  members/{uid}: { displayName, role: "player" | "gm", lastSeen }   // presence
  combat:  { active, round, turnIndex, combatants[] }               // mirror of local Combat, §3.12
  broadcast/{pushId}: { text, ts, from }                            // GM→players feed (reserved)

characters/{characterId}
  owner, campaignId
  identity:  { name, <§3.5 option fields>, appearance, <§3.10 identity fields>, portraitUrl }
  secretReplicant: bool                                            // v4 — built human, Replicant on reveal (§3.5)
  attributes:{ <§3.2 attributes> }
  derived:   { <§3.3 derived stats> }
  state:     { health, resolve, conditions{key:true}, criticalInjuries[], criticalStress{name,text}|null,
               promotionPoints, chinyenPoints, humanityPoints, baselineFails, shiftsSinceDowntime,
               shiftUses{key:true}, permanentResolveLoss, dead,
               spent{pp,humanity} }                                // v5 — deliberate spends
  skills:    { <name>: { level, specialty?, mark? } }              // shape per §3.4
  abilities: [ ... ]                                               // specialties/talents/features
  inventory: { items[] (weight/qty/equipped/quality per §3.11), tiny[], money{...} }
  companions:[ ... ]   effects:[ ... ]   notes: ""   advancementLog:[ ... ]
  journal:   [ { id, ts, text } ]                                  // v3 — timestamped journal entries
```

**Critical-injury entry** (`state.criticalInjuries[]`): `{ id, injury, type, roll, lethal,
deathSave: "round"|"shift"|null, instantKill, healing, effect, disadvantage[], flag,
stabilized }`. **Local combat** (Phase 4, pre-Firebase) is stored under `brp:combat` via
`store.js` `Combat`: `{ active, round, turnIndex, combatants[{ id, kind:"pc"|"npc", charId?,
npcKey?, name, nature, health, maxHealth, card, conditions{key:true}, criticalInjuries[] } ] }`;
Phase 5 mirrors this into `campaigns/{id}/combat`. Combatant `conditions` drive the attack
engine (§3.6) and `criticalInjuries` record crits applied from an attack (§3.7).

**Chase state** (local-only, §3.12) lives under `brp:chase` via `chase.js` `Chase`:
`{ active, env:"foot"|"ground"|"aerial", round, distIdx, obstacle{roll,text,die}|null,
prey, pursuer, vehicles{prey,pursuer}, hull{prey,pursuer}, log[] }`. `distIdx` indexes `RANGES`; below 0 = caught, past the end = escaped.

**Case lifecycle** (local-only, §3.15). The open case lives in `brp:solo.caseOpen`:
`{ no, title, assignment, opened, character, charId, openStats{pp,humanity} }` — `openStats` is the
character's points at the moment the case opened, so closing can report what the case paid;
`charId` (2026-10-07) names that character, so switching the active character mid-case
does not diff someone else's points (older cases fall back to the active character).
`st.play` also carries `clues[{ name, detail, mine, suspectId, suspectName }]`, each suspect's
`mine` (your line), `draft` (the writing box, kept across a reload) and `lastMine`; and `shift` (the Shift it is at a place in), `visited[]` and `lastPlace`
(the city map's pins), and each Play suspect a `lead` flag once a Leads hypothesis owns its
rating; `st.lastKit` is the toolbox tab the Kit button reopens.
**Closed case files live in their own key, `brp:cases`** — `{ files[{ id, no, title,
assignment, culprit, outcome, shifts, pp, humanity, opened, closed, character }], nextNo }`
— deliberately outside `brp:solo` so "Start a fresh case" cannot wipe the record.

**Per-device view preferences** (local-only, not case data): `brp:palette.recent` (the
last five Ctrl+K picks), `brp:sheet.page` (the sheet page last shown) and `brp:sheet.adjust`
(the vitals buttons shown in Rookie), `brp:hints` (`{ key: token | "done" }` — one-time hints),
`brp:sheet.moreOpen` (legacy, unused since the pages), `brp:solo.introSeen` / `brp:gm.introSeen` (the first-visit
one-liner), and `brp:settings.guidance` (§5.1).

**Case Board state** (local-only, house aid, §3.17) lives under `brp:board` via `board.js`
`Board`: `{ boxes[{ id, n, kind:"clue"|"suspect", name, detail, prompt?, links[boxId] }], nextN,
checks, solvedId|null }`. `links` is kept symmetric on both boxes, `checks` is the bank of
earned Discovery Checks, and `solvedId` is set by a clincher. Solo's "Start a fresh case"
calls `Board.clear()` (see §3.15 for everything that action clears). Not mirrored to
Firebase and not part of `SCHEMA_VERSION` — it is per-device scratch state, like `brp:chase`.

**Global roll log** (local-only, not mirrored) is stored under `brp:rolllog` via `store.js`
`RollLog`: newest-first in storage, **rendered oldest-first** so every screen reads top to
bottom, capped 150, entries `{ id, ts, source:"sheet"|"combat"|"solo"|"gm",
charId?, charName?, label, text, pin?, dice? }` — `dice` is `[[size, face], …]` for rolls the
engine made (added 2026-09-30; older entries simply draw no dice). Every dice roll in `roller.js` appends here; Solo/GM
oracle rolls also mirror in. The sheet filters by `charId` for a per-character view (pinning there writes a
`journal[]` entry on that character); Home shows the whole log. Solo ▸ Log & Notes can show
either the oracle's own log or **the global log**, and pins either into the case notes
(`st.logScope`).

Rules: every rules number the schema references lives in the data files; every schema
addition ships with a normalization path that back-fills defaults on old characters (never
crash on old data); every field addition is documented in this section **in the same
change**. Current `SCHEMA_VERSION = 5`. **v5 `state.spent`** counts points *deliberately spent*
(a specialty, a skill step, gear bought with Promotion Points — never a penalty). A closed
case reports `(points now − points at opening) + (spent now − spent at opening)`, so a case
that funded a skill step still files as having paid for it; `caseOpen.openStats` carries the
spend counters alongside the balances.

---

## 8. Settings & toggle pattern — **LOCKED**

All optional surfaces follow one pattern: a flag in `settings.js`
(`Settings.<flag>() → !!get("<flag>")`, off by default), a toggle row in Settings & About
with a one-line description, every related UI checks the flag before rendering, and nav
tabs for gated modes are hidden by the router when off. Explicit user choice always beats
role-based defaults (store `true`/`false` distinctly from unset).

Toggles for this project: **Veteran interface** (off = Rookie, the default) · **solo mode** · **GM screen** · **advanced/GM automation** (if
built) · **guidance** (defaults ON: `guidance() → get("guidance") !== false`) · **rain** (defaults ON, dark theme only) · **haptics** (defaults ON) · **dice sound** (off) · **rain sound** (`ambient`, off). **Text size** (100/115/130 %) sits beside Theme in Appearance. No expansion toggles (§0.2). **Theme** is not a toggle but a three-way choice
(Dark · Light · System, default Dark) in Settings ▸ Appearance (§5.1).

---

## 9. Build roadmap — check items off as they complete

At Stage C start, replace §3 above with the **completed** System Profile (with checkpoint
rulings), make the file tables real, and keep this roadmap's checkboxes current.

Build strictly in order:

- [x] **Phase 0 — Foundations:** scaffold all §6 files ✅; neo-noir theme ✅; PWA shell
  (manifest/SW/icon) ✅; app shell with router + local storage ✅; core mechanical data
  library ✅. Boots with **zero console errors** (verified headless).
- [x] **Phase 0b — Complete data extraction:** full ranged weapons + explosives (data.js);
  general gear + augmentations; chase procedure/maneuvers/3 obstacle tables + vehicles +
  vehicle weapons; **data-solo.js** (origin, checklists, scene/question/critical-success
  oracles, scene categories, NPC skill level, hypothesis + countdown timer rules, Cipher
  36+36, Location 36+36, Downtime + Countdown event tables); **data-gm.js** (Case File
  Generator: theme/assignment/sector/twist + disciplinary actions); all flavor tables
  (archetype appearance/names ×7, memory-feel 12). Verified: Rules Library shows Weapons
  (23), Armor & Gear (18), Augmentations (8); search returns full weapon stats; **zero
  console errors**. Case Table 3 (Main NPCs) now COMPLETE — `CASE_MAIN_NPCS` in `data-gm.js`
  (8 types × D6 occupation/quirk/first/last, faithful to the printing incl. the duplicate
  "Mechanic") powers the GM Main NPC generator.
- [x] **Phase 1 — Creation Wizard:** `wizard.js` — 10-screen flow (nature → archetype →
  years → attributes → skills → specialties → key memory → key relationship → identity →
  review). Honest generation (D6/D12/D3 rolls + point rolls at finish), all §3.3
  derivations live, legality validation gates every step: attribute budget (with C→D
  refund + Replicant STR/AGI bonus rule), key-attribute B+, skill budget, key-skill C+,
  specialty count. Nature-filtered archetypes; Replicants forced to Rookie. Saves +
  activates the character. No pregens (§3.14). Creation helpers added to `rules.js`.
- [x] **Phase 2 — Core Tracker:** `sheet.js` — the live sheet wired at the `sheet` route.
  Vitals (Health/Resolve) as dot tracks + steppers clamped to true maxima with auto-derived
  Broken (Damage)/(Stress) badges; resource counters (Promotion/Chinyen/Humanity, min 0);
  manual condition toggles (Prone/In-Cover/Grappled/Aiming; Broken is auto-derived); read-only
  Attributes + Skills (die sizes, key-skill ★) and Specialties; faithful Inventory (item list
  + equipped toggle + add/remove, **no encumbrance** per §3.11); editable Identity & Notes
  (blur-to-save); portrait upload with client-side canvas downscale to 400px → JPEG data URL in
  `identity.portraitUrl`; Switch/Delete character (closing the earlier delete-UI gap). Every
  mutation persists through `Store` immediately (normalization/migration already in `derived.js`).
- [x] **Phase 3 — Dice Engine:** `roller.js` — native step-dice resolution (§3.1). Base
  Dice = attribute die + skill die; 6+ = 1 success, 10+ = 2, 2+ = critical. **Advantage**
  adds a third die of the *lower* die's type; **disadvantage** removes the lower die (keep
  the higher); adv/disadv cancel 1:1 and net is capped at one (verified against Core p032).
  **Push** re-rolls every die not showing a 1 (banes lock, successes kept); banes in the
  final pool inflict damage (STR/AGI) or stress (INT/EMP), Replicants always stress —
  applied to the roller's own vitals and persisted. Auto-applies state to the roll: Aiming →
  Firearms advantage, active critical-injury disadvantages; **Broken (Damage) blocks all
  skill rolls**. Wired into the sheet: tap any skill to roll (Driving prompts a
  Maneuverability die); "⚔ Roll an attack" picks any weapon → straight FIREARMS (ranged) or
  HAND-TO-HAND (close) roll, computes damage = weapon Damage + 1 per extra success, and on a
  crit rolls the real Crushing/Piercing d12 tables (crit-die count = 1 + extra successes +
  Killer specialty; "STR" crit die uses the attacker's Strength die; instant-kill entries
  flagged). Key-memory advantage option (+1 stress if you still fail after pushing). No
  fumble table exists in BR — push banes ARE the failure consequence. Opposed close-combat
  defence, Full Auto option (+1 adv, +1 stress for PCs), aiming, and applying damage to targets directly within the tracker are fully implemented in Phase 4.
- [x] **Phase 4 — In-Play Systems:** all four surfaces live on the sheet + a local combat
  tracker. **Guided death/critical-injury procedure** (`sheet.js`): "Take a critical injury"
  rolls the real Crushing/Piercing d12 table (choose type + Crit Die); lethal crits expose
  STAMINA **death saves** (no push while Broken; fail = die, success = linger) and MEDICAL
  AID **stabilize** (self = disadvantage, advanced gear = advantage; success raises the
  interval Round→Shift, a treated Shift-crit ends the saves); instant-kill entries kill
  outright → DECEASED banner. **Broken by stress**: rolls one Empathy Base Die on the
  human/Replicant critical-stress table (faces ≥6 map to entry 6; a rolled 1 also
  permanently lowers max Resolve — `state.permanentResolveLoss`, subtracted in `maxResolve`).
  **Recovery** (§3.8): Downtime Shift (human +1 / Replicant +2 Health, +1 Resolve, +1 more
  with medical care), Investigation Shift (accrues stress past the 3-Shift limit; 4 with
  Married to the Job), First Aid (MEDICAL AID, heal = successes, Glue = advantage), and
  once-per-Shift stress/Health heals from owned specialties + carried consumables (gated by
  `state.shiftUses`, reset each Shift). **Advancement** (§3.10): learn specialty (5 PP,
  respects `maxTimes`), raise skill with Humanity (D→C 5, C→B 10, B→A 15, one step), Baseline
  Test for Replicants (INSIGHT; advantage at full Resolve, disadvantage below half; pass +1
  PP & resets escalation; fail +1 Humanity −1 PP + warning→recalibration(−1 max Resolve, heal
  stress)→retirement) with an `advancementLog`. **Local combat tracker** (`combat.js` at the
  `combat` route, reachable from Home + the sheet; state in `store.js` `Combat`): 10
  initiative cards drawn once, act low→high, order persists; add the active PC and bestiary
  NPCs (data-npcs.js); per-combatant Health steppers, editable initiative card (Surprise →
  #1), **In-Combat Dice Rolling** (`⚔ Attack` and `🎲 Skill` buttons per combatant for both PC and NPC: interactive ranged/full-auto/aiming attacks with one-click "Apply Damage to Target", opposed close combat rolling attacker and defender dice simultaneously with counter-attack damage, and NPC STR/AGI push banes deducting Health), Next-turn/round advance, End combat. Sync deferred to Phase 5.
- [x] **Phase 5 — Multiplayer & Sync:** `sync.js` — the full Firebase layer, **loaded via
  dynamic `import()` only when `FIREBASE_ENABLED` is true**, so local-only mode never touches
  the network (verified: zero gstatic/CDN requests). Anonymous auth on launch + optional
  Google account linking; campaigns with themed three-word join codes (`neon-owl-sector`) via
  a `joinCodes/{code}→cid` index; party presence (members + `onDisconnect` lastSeen); role
  (`gm`|`player`) persisted and restored across reloads. Two-way mirroring: `store.js`
  `Store.save`/`Combat.save` push to RTDB (`mirrorCharacter`/`mirrorCombat`, no-ops unless
  synced & in-campaign), and the sheet (`watchCharacter`) + combat tracker (`Sync.onCombat`)
  pull remote edits with an echo-guard against self-writes; `applyRemote` writes locally
  without re-mirroring. Portraits upload to Storage (`uploadPortrait`). Settings gains an
  **Account & Campaign** panel (sign-in state, link Google, create/join/leave, join-code
  display, party list, "share character with the party"); Home shows a campaign banner.
  Security rules extended (`joinCodes`, character read = any campaign member). PWA
  update-toast was already wired in Phase 0. README documents the keyless-by-default model +
  Firebase setup. **App remains fully functional keyless/local-only** (verified). NOTE: the
  live Firebase paths are code-complete but not runtime-verified — the user supplies keys
  per §0.3; they must be exercised against a real project before relying on multiplayer.
  portraits, PWA update toast. (App must remain fully functional keyless/local-only.)
- [x] **Phase 6 — Conditional surfaces:** solo mode (official Solo Mode tables + assistant
  flow); GM screen (party panel, peek sheets, drop-in combatants, hand out damage/
  conditions, rollable §3.16 reference tables); advanced automation behind one shared
  toggle — only for subsystems the game actually has.
- [x] **Hardening (always):** committed regression-test harness (`tests/` + `package.json`,
  dev-only `playwright-core`, `npm test` = **109 checks: 67 Node unit + 42 headless smoke**) ✅;
  a11y basics asserted in the harness ✅; full **rules-accuracy audit** (§11) closed across
  two passes (changelog brp-v20/v21) ✅. (A deeper manual screen-reader pass remains optional.)
- [x] **Deploy:** GitHub Pages live — repo `arti47/bladerunner-player` is **public** with
  Pages enabled, served from the branch root (`.nojekyll`); no Actions workflow needed.
  (PWA phone install: user-verified outside this repo.)
- [x] **How to Play (post-Phase-6, user request):** `src/tutorial.js` at route `#tutorial`
  (no nav tab — reached from the Home tile and a Settings card). Segmented panels
  **Setup · Solo · At the Table · Cheat Sheet**, last panel persisted in `brp:tutorial`.
  Setup covers toggles → wizard → sheet → optional campaign sync; Solo teaches the
  8-step oracle loop (briefing → scene → question/clue/NPC → act → hypotheses →
  countdown → combat → close the shift); At the Table splits Game-Runner prep, in-session
  play, running a fight, and between-session Downtime/advancement. Steps carry deep-link
  buttons into the matching route. **Every rules number in the Cheat Sheet is read live
  from `data.js`** (`LEVEL_DIE`, `SUCCESS_THRESHOLD`/`DOUBLE_THRESHOLD`, `PUSH_BANE_FACE`,
  `RANGES`, `INITIATIVE_CARDS`, `RECOVERY`, `SPECIALTY_LEARN_COST_PP`,
  `SKILL_INCREASE_COST_HP`, `CONDITIONS`) — nothing mechanical is hardcoded (§10.2).
- [x] **Fidelity audit (2026-07-28):** every §3 mechanic re-checked against the app and the
  gaps closed — armor procedure, condition effects, crit application, auto-crit while Broken,
  extra initiative cards, gear acquisition, Secret Replicant, the chase subsystem, D3+3 main
  NPCs, and a Rules Library that now indexes every extracted table. See the §14 row for the
  full work-list, including the three items that still need the source book.
- [x] **UX/UI redesign (2026-09-30, owner audit → 27 decisions):** Phase 1 foundation
  (tokens, fonts, palette, themes, defects D1–D6) · Phase 2 SVG icon sprite · Phase 3 layout
  (priority-stack sheet, guidance switch, compact headers, Home hero, desktop rail) ·
  Phase 4 components (roll dialog + dice motion, timeline log, notes view, bottom-sheet
  pickers, compact combat rows, wizard stepper, Rules Library, Case Board, Play card) ·
  Phase 5 verification (126 surface renders: 21 surfaces × 360/390/1280 × dark/light, zero
  errors, zero overflow) + the four remaining audit items. **Round 2 (same day):** R1 chrome
  · R2 identity art · R3 case & board art · R4 atmosphere · R5 explainers · R6 feel & flow
  (haptics, dice sound, text size, undo, keys, swipe, offline) · R7 verification (168 renders
  incl. 130 % text). **Round 3 (same day, one batch):** card headers + (i) guidance, two-row
  HUD, GM header, grouped settings, destination cards, cinematic roll result, ID-card sheet
  header, avatars, panel art, empty-state art, initiative strip + hit feedback, tap-to-roll,
  quick-roll button, Ctrl+K palette, tab dots, masonry/micro-interactions/nav bar. **Round 4** (one batch) and **round 5** (portraits, signals, dice, weapons, case-file notes, clocks, dials, tutorial/rules art, folders, atmosphere). **Radical redesign (2026-10-07):** the app is the game — four destinations, Rookie/Veteran, scene-first ▶ Play with a city map, cold open, Files, search-first rules, a dealt detective, sheet pages, fight stage, dice moment, timeline notes, hints, tappable words, a ticker. Spec: §5.1.
- [x] **Security follow-up (closed 2026-07-28):** RTDB rules hardened (no character seizure
  via `newData.owner`, no self-promotion to `gm`, join codes no longer enumerable, plus
  `.validate` on owner/campaignId/role/portraitUrl) and **`storage.rules` is now tracked in
  the repo** (portraits only, authed, ≤1 MB, image content types, everything else denied).
  Base64 portraits are stripped from the RTDB mirror. **The owner must deploy both rule
  files** — `firebase deploy --only database,storage`.

**Per-feature spec format (mandatory for every roadmap item):**
- **Rule:** the canonical mechanic with exact numbers (cited to the source).
- **Target:** file · module · function.
- **Behavior/UI:** what to build and where it appears.
- **Schema:** new fields — name · type · default · location (and §7 updated).
- **Acceptance:** how to confirm it works in a browser.

---

## 10. Process rules — **LOCKED**

1. **Living spec.** This CLAUDE.md is canonical. **Every code change updates it in the
   same change** — features, data model, file tables, roadmap checkboxes, changelog.
   A code change with a stale CLAUDE.md is incomplete.
2. **Single source of truth.** All rules data and numbers live in the `data*.js` files.
   Never hardcode a rules value in a `src/` module — if a table is missing, add it to the
   data layer first.
3. **Changelog table.** Every change appends a dated row to §14: what, why, root cause for
   fixes, verification performed, cache version.
4. **Verify in a real browser.** Every phase/feature is verified headless (Playwright,
   Firebase requests aborted) before being marked complete: the flow works end-to-end
   with **zero console errors**. "Syntax is valid" is not verification.
5. **Committed regression harness.** `npm test` boots the app headless and asserts at
   minimum: boot/wiring smoke (every tab, zero JS errors); §3.3 derivation invariants
   across generated + pregen characters; dice-engine invariants; inventory/encumbrance
   math; zero horizontal overflow at 360/390px on every screen; a11y basics; and every
   closed audit finding. Every bug fix adds a check that would catch its return.
6. **Cache discipline.** Any shipped-file change bumps `CACHE_VERSION`.
7. **Root-cause fixes.** Debug to the actual cause before editing; record cause + fix in
   the changelog. No symptom-patching.
8. **Scope guard.** Core rules + official Solo Mode only. No setting/adventure content, no
   case-file content. Nothing invented presented as official — any house convenience is
   explicitly labeled a house aid.
9. **Module discipline.** Respect §6.1 responsibilities; export/import explicitly; split a
   module that outgrows its job along the same lines.
10. **Audit hygiene (adopted 2026-08-29).** Every audit reports **all** findings per run,
    never stop-on-first. A clean run must state what it covered **and** what it did not, so
    "clean" is a bounded claim. When a check is disabled, skipped, or optional, the run must
    say so in its output — a silent skip reads exactly like a pass (this is why the browser
    suites print a `!! NOT RUN` banner and the count of checks that did not execute).
11. **Merge to `main` every time (owner instruction, 2026-07-28).** Work still happens on
    the session's feature branch, but every finished change is merged into `main` and pushed
    in the same pass — never left sitting on the branch waiting for a pull request. Order:
    `npm test` green → commit on the branch → push the branch → `git checkout main` →
    `git merge origin/main --ff-only` (pick up anything pushed meanwhile) → merge the branch
    → **re-run `npm test` on the merge result** → push `main` → return to the branch.
12. **Reporting and fidelity (owner instruction, 2026-10-07).** Report progress to the owner
    only as percentages (5%, 10% … 100%), then a brief outcome — no running commentary. Every
    change keeps the app faithful to the rules (§2.3, §10.2): a link between surfaces must
    never let a once-per-X action run twice or a rule apply to the wrong side.
13. **Linked surfaces (adopted 2026-10-07).** Shared state has one owner: the Shift counter,
    once-per-Shift markers and pending Countdown Event live in `brp:solo` and every Shift
    (Wrap, ▶ Play, the sheet's Investigation/Downtime/purchase Shifts via
    `advanceSoloShift()`) moves them; a PC's Health, conditions, critical injuries and death
    live on the character and the combat tracker re-reads them each render (`syncPcs()`),
    writing to the sheet *before* it commits; a lead's rating lives on Leads and ▶ Play reads
    it (`linkToTabs()`). A new surface that touches any of these goes through the owner.

---

## 11. Rules-accuracy audit — mandatory before "done"

Re-verify the finished app against the source:

- **Data values:** spot-check every category; fully check every formula and every
  creation table.
- **Engine behavior — audit hardest here:** gating, options, limits, and sequencing (push
  legality and costs, recovery once-per-X, critical-injury option choices, NPC attack
  counts, advantage stacking, restriction enforcement). In the reference project the data
  layer audited essentially flawless while nearly all real findings were engine behaviors
  that deviated from the book — expect the same.
- Document findings as a numbered work-list (**Rule / Target / Fix / Why**); close each
  with a regression check; record what was **verified clean** so future audits don't
  re-litigate it.
- Re-verification method: pull the app's value from the data files, query the notebook for
  the canonical value (`notebook_query`, in-scope `source_ids` only), compare; corroborate
  surprising answers with a second, differently-phrased query before editing.

### 11.1 Two different jobs (adopted 2026-08-29)

"Audit until there are no more errors" is two jobs, and conflating them is why repeated
audits never terminate:

| Job | Question | Terminates? |
|---|---|---|
| **Converge** | Is the code clean against the checks that exist? | Yes — run `npm test`, fix, repeat; stop when it passes **twice in a row with no source change between**. Do not add checks or widen scope while converging. |
| **Widen** | Is there a *kind* of fault nothing looks for yet? | No — so scope each pass to **one named lens**, build a permanent machine-checkable version of it, run it to zero, and wire it into `npm test`. |

### 11.2 Lens register — what the suite can and cannot see

Each lens is a permanent audit in `tests/`, reports **every** finding per run (never
stop-on-first), and prints its own coverage boundary on a clean run.

| Lens | Where | Covers | Does not cover |
|---|---|---|---|
| **Play bots** (2026-11-28) | `bots/adapters/blade-runner/` (`npm run bots:quick` / `npm run bots`; not part of `npm test`, whose `tests/bots-referee.test.mjs` pins the referee to the rules) | Plays real sessions through the tags: stalls (a needed control missing or a stage with nothing to do), JS errors, rules (guided and sheet skill rolls — successes, outcome, Base Dice; pushes — kept dice, the cost and its track; Countdown fire/escalate; Hypothesis Check outcome and Promotion with the 0 floor; derived max Health/Resolve), consistency (play bar ↔ sheet, Files ↔ the active detective, timer bar ↔ the check), invariants (vitals in range, dice faces, no sideways scroll). | Combat tracker, chases, the GM screen, the Kit tabs, advancement and purchases, Downtime/death procedures, multiplayer; it plays only the choices the guided card offers. |
| **Reachability** (2026-08-29) | `tests/reachability.test.mjs` | R1 capability→control (runtime crawl **and** a static check that every named export in `src/*.js` is referenced); R2 accessible names, no glyph-only or bare-jargon labels; R3 dialogs labelled/leaveable/Escape-closing; R4 empty states name a control on their screen; R5 no control throws or empties the screen (storage snapshotted and restored around every click); R6 the app offers a control for anything it can write; R7 cold start reaches a sheet by clicking alone; R8 every panel explains itself; R9 dialog contents. 25 surfaces. | Visual affordance; screen-reader narration of content; wording quality; tab order outside dialogs; Firebase paths; scanability of long pickers; deep multi-step flows walked to completion. |

Unused lenses, roughly by expected yield: fidelity to source · correctness of core
transforms under sequencing · the primary flow measured in interactions · hostile input ·
storage failure (quota, denied, two tabs) · migration from older records · accessibility of
content · first-run/empty states · failure messaging · performance envelope.

---

## 12. Content & IP rules

- Extract **numbers and mechanics**; **paraphrase all effect/flavor text concisely —
  never copy rules prose verbatim.** No setting, adventure, art, or logo content.
- "Blade Runner" is a licensed, trademarked property. The app's theme *evokes* neo-noir
  cyberpunk generically (§0.7) — it must not reproduce film/game artwork, logos, or trade
  dress.
- The generated app is a **personal play aid** built from the user's own books. State in
  the README that if the user publishes or distributes it, licensing is their
  responsibility.
- **House aids from third-party supplements (added 2026-07-29):** mechanics may be
  implemented; **tables, word lists and prose may not**. The Case Board (§3.17) follows the
  Mystery Matrix *procedure* from Mythic Magazine and reproduces none of its content — its
  boxes are filled from the user's own Solo Mode tables. The credit line is stated in
  `data-house.js` and shown in the app. A regression check fails if any long word list
  appears in `data-house.js`.
- **Meaning Tables (added 2026-10-01):** words written for this app, not taken from any
  supplement; a unit check pins them to their own file so no canonical data file or the Case
  Board file ever carries them.
- Repo visibility: the plan called for a **private** repo (the app derives from licensed
  rulebooks the user owns). The owner chose **public** instead (free Pages from a branch).
  Mitigation that keeps this defensible: the repo holds **no rulebook prose or art** — only
  extracted numbers/mechanics with paraphrased effect text (§12 rules above still apply,
  and are the reason this is acceptable). Revisit if verbatim text is ever added.

---

## 13. Deployment — GitHub Pages

**As deployed (2026-07-28):** repo `arti47/bladerunner-player`, **public**, Pages enabled,
**Source: deploy from branch `main` / root**. `.nojekyll` keeps Jekyll from rewriting the
static files. No build step and no Actions workflow — `git push` to `main` *is* the deploy.

1. `.gitignore` covers `node_modules/` + scratch/raw-text working files.
2. Firebase config is committed and live (see §5) — access control therefore lives entirely
   in `database.rules.json` + Storage rules.
3. Verify the live URL loads with zero console errors after each deploy; the SW
   update toast prompts installed clients to reload (bump `CACHE_VERSION`, §10.6).
4. *(If the repo is ever made private, Pages needs a paid plan or the official
   `actions/deploy-pages` workflow uploading the repo root as the artifact.)*

---

## 14. Changelog

| Date | Change | Why | Verification | Cache |
|---|---|---|---|---|
| 2026-07-04 | Project planned; CLAUDE.md instantiated from RPG-PLAYER-APP-TEMPLATE.md with all user decisions (§0). | Kickoff | n/a | n/a |
| 2026-07-04 | Stage A extraction complete (Core + Solo read cover-to-cover via NotebookLM); §3 replaced with verified System Profile; Years-on-Force Promotion/Chinyen reading corroborated by 2nd query. | Stage A | Extraction notes in scratchpad/EXTRACTION.md | n/a |
| 2026-07-04 | Stage B checkpoint signed off: full creation tables, faithful inventory (no ammo/encumbrance), full Baseline/economy automation, no pregens, no power automation. | Stage B | User confirmed | n/a |
| 2026-07-04 | Phase 0: scaffolded index.html, styles.css (neo-noir dark+light), data.js + data-npcs.js (core mechanical library), src/ modules (core, ui, rules, derived, settings, store, screens, router, main), manifest/service-worker/icon, firebase-config placeholder, database.rules.json. Home + Characters + searchable Rules Library + Settings live; router with gated Solo/GM tabs; localStorage persistence. | Phase 0 foundations | Headless (Claude Preview): boots, Home/Rules/Settings render, rules search works (7 groups, 13 skills), theme + solo-toggle gating verified, **zero console errors** | brp-v1 |
| 2026-07-04 | Phase 0b: completed data extraction — full ranged weapons + explosives + vehicles + chase system (data.js), general gear + augmentations, data-solo.js (full solo oracle), data-gm.js (case generator + disciplinary), archetype appearance/name tables + memory-feel. Rules Library index extended to gear/explosives/augmentations. | Complete, verified data before features | Headless: Weapons (23)/Armor & Gear (18)/Augmentations (8) render, "ender assault" search returns full stat line, data-solo/data-gm parse, **zero console errors** | brp-v2 |
| 2026-07-04 | Phase 1: creation wizard (src/wizard.js) + creation/legality helpers in rules.js; wired into router; wizard styles. Full 10-step flow with dice rolls and step validation. | Phase 1 | Headless full run: built Dutch Szalay (Human Enforcer Seasoned) — attrs STR A/AGI B allocated (budget 3/3 gated), skills 10/10, Enforcer key-attr/skill rules enforced, specialty rolled (Fast Reflexes), memory generated from tables, name rolled; saved with Health 6/Resolve 4, Promotion 3/Chinyen 2, standard gear, set active + shown on Home. Replicant path filters archetypes (Doxie in; Cityspeaker/Skimmer out) + forces Rookie. **Zero console errors** | brp-v4 |
| 2026-07-04 | Bug fixes before Phase 2: (a) service-worker fetch handler did `new URL(request)` (a Request never stringifies to a URL, so it threw on every fetch — runtime caching & offline fallback silently never ran); fixed to `new URL(request.url)`. (b) `validateAttributes` only checked the aggregate step budget, so a player could lower two attributes C→D and bank two extra increases; added a check that at most one attribute may sit below C (§3.2/Ch02). (c) Removed the stale "ranged list is a confirmed subset / TODO" comment in data.js (Ch08 lists completed in Phase 0b). | Root-cause fixes (SW never cached; illegal attr allocation allowed; stale doc) | Headless: app boots + sheet flow runs with **zero console errors** after fixes | brp-v5 |
| 2026-07-04 | Phase 2: `src/sheet.js` (live character sheet) wired at the `sheet` route, replacing the placeholder; sheet styles in styles.css; sheet.js added to SW app shell. Vitals dot-tracks + steppers clamped to maxima with auto Broken badges; Promotion/Chinyen/Humanity counters (min 0); manual condition toggles; read-only attributes/skills/specialties; faithful inventory (add/remove/equip, no encumbrance); blur-to-save identity & notes; portrait upload (canvas downscale→400px JPEG data URL); switch/delete character. Dev launch.json port moved 8777→8778 (other chat held 8777). No schema fields added (reuses existing state/identity/inventory). | Phase 2 Core Tracker | Headless (Claude Preview, 360px): seeded Enforcer renders all sections; Health/Resolve = 7/4 (STR A+AGI B+Tough; INT C+EMP C) correct; decrement clamps at 0 → Broken (Damage) badge; increment clamps at max 7; Humanity clamps at min 0; Prone toggle persists to localStorage; **no horizontal overflow at 360px**; **zero console errors** | brp-v5 |
| 2026-07-04 | Phase 3: `src/roller.js` (native dice engine) + sheet wiring (skills tap-to-roll; "⚔ Roll an attack" weapon picker) + roll-modal styles; roller.js added to SW app shell. Advantage/disadvantage/push mechanics re-verified against the raw Core text (scratchpad core-clean.txt lines 2802/2930/2932/2936): advantage = +die of the lower type; disadvantage = remove lower die; adv/dis cancel 1:1, capped at one; push re-rolls all non-1 dice, banes → damage (STR/AGI) / stress (INT/EMP), Replicants always stress. Auto adv from Aiming/crit-injuries; Broken blocks skill rolls. Attack damage = weapon Damage +1/extra success; crit at 2+ successes rolls the real Crushing/Piercing d12 tables (crit-dice = 1 + extra successes + Killer; "STR" crit die = attacker STR die). No schema fields added. | Phase 3 Dice Engine | Headless (Claude Preview, 360px), deterministic via Math.random overrides: Firearms w/ Aiming → auto-advantage, 3 dice incl. a d8 of the lower type; disadvantage → 1 die; forced-max attack (.44 Special, Killer) → 4 successes, Damage 5 (2 +3), 4× d12 crit → Piercing 12 "Shattered head" instant-kill; forced-bane INT (Tech) push → 2 stress, health unchanged (the apparent −1 in an earlier run was reclampVitals correcting an injected over-max health, not damage); Broken (Health 0) blocks skill rolls w/ toast; **no horizontal overflow at 360px**; **zero console errors** | brp-v6 |
| 2026-07-04 | Phase 4: in-play systems in `src/sheet.js` (guided death/critical-injury procedure, Broken-by-stress crit + permanent Resolve loss, Rest & Recovery, Advancement incl. Baseline Test) + `src/combat.js` (local combat tracker) + `Combat` store in store.js + combat access on Home/sheet + styles; combat.js added to SW app shell. Schema v2: `state.permanentResolveLoss/dead/shiftUses` + injury ids (back-filled in normalize; `maxResolve` subtracts permanent loss). Recovery/death/Baseline numbers re-sourced from the raw Core text (scratchpad lines 3672–3786, 4008–4070, 8590–8632). | Phase 4 In-Play Systems | Headless (Claude Preview, 360px), deterministic via Math.random: Replicant Doxie Health 8/Resolve 2 correct; learn specialty −5 PP (6→1); raise Firearms D→C −5 Humanity; Downtime (Replicant) +2 Health/+1 Resolve, clears stress crit, resets shifts; Broken-by-stress rolls EMP-die effect ("I've Seen Things"); take lethal Piercing-5 injury → STAMINA death save success=survive / fail=die+DECEASED banner; combat: add PC+NPC, draw init (act #2 before #8), Next-turn wraps to Round 2, damage clamps 5→3; Baseline fail #1 = +1 Humanity/−1 PP/verbal warning. **No horizontal overflow at 360px**; **zero console errors** | brp-v7 |
| 2026-07-04 | Phase 5: `src/sync.js` (Firebase auth/campaigns/join-codes/presence + character & combat mirroring, SDK via dynamic import behind FIREBASE_ENABLED) + store.js mirror/applyRemote hooks + sheet.js `watchCharacter` + combat.js `Sync.onCombat` + Settings Account & Campaign panel + Home party banner (screens.js) + main.js `initSync` + README.md + .gitignore; database.rules.json extended (joinCodes index, member-read on characters); sync.js + firebase-config.js added to SW app shell. Local combat store `applyRemote` added. | Phase 5 Multiplayer & Sync | Headless (Claude Preview, local-only): boot clean; **network shows only same-origin modules — zero gstatic/Firebase CDN requests** (SDK dynamic-import never fires when disabled); Settings shows "Cloud sync is off" panel; sheet renders all 11 sections with `ensureCharWatch` no-op; Home shows no party banner; **zero console errors**. Live Firebase paths code-complete but NOT runtime-verified (needs user keys per §0.3). | brp-v8 |
| 2026-07-04 | Bug fixes for Combat Tracker rolls and End Combat modal: (a) Added exported `WEAPONS` array combining `WEAPONS_MELEE` and `WEAPONS_RANGED` in `data.js` and robust lookup in `resolveCombatant` (previously `D.WEAPONS.find` threw a TypeError when clicking attack or skill buttons). (b) Fixed `confirmModal` and `promptModal` in `src/ui.js` where `onClose` was invoked by `close()` before action button resolution completed, causing every modal to resolve to `false`/`null`. (c) Bumped service worker cache to `brp-v9`. | Root-cause fixes for combat tracker buttons | Verified syntax and promise resolution; zero console errors | brp-v9 |
| 2026-07-04 | Armed weapons display & robust weapon matching: (a) Added `matchWeapon` helper in `src/roller.js` for fuzzy/robust matching of starting gear and inventory items against canonical weapon tables. (b) Updated `resolveCombatant` and weapon pickers in `src/roller.js` to partition weapons into `armedWeapons` (`equipped: true`) and `inventoryWeapons` (`equipped: false`), rendering an explicit "Armed & Ready (Equipped)" section with visual badges at the top of attack modals. (c) Updated starting inventory in `src/wizard.js` and `normalizeCharacter` in `src/derived.js` to assign exact weapon keys and set Badge and PK-D 5223 Blaster as equipped by default. (d) Bumped service worker cache to `brp-v10`. | Combat tracker & attack modal UI improvements | Verified syntax, weapon matching, and equipped filtering; zero console errors | brp-v10 |
| 2026-07-04 | Phase 6: Conditional surfaces — `src/solo.js` (Solo Mode Assistant mounted at `#solo` when enabled; oracle & scene checks, cipher/location generators, interactive countdown timer & hypothesis tracker, milestone checklists; state persisted to `brp:solo`) + `src/gm.js` (GM Screen mounted at `#gm` when enabled; Live Party Panel monitoring all PC vitals/conditions with one-click damage/stress/condition modifiers, Drop-in Combatant Generator injecting adversaries from `data-npcs.js` into active combat, rollable Case File & Disciplinary generator; state persisted to `brp:gm`). Wired into `src/router.js`; added to `service-worker.js` app shell; bumped cache to `brp-v11`. | Phase 6 Solo Mode & GM Screen | Headless: Solo Mode rolls scene/question checks, generates ciphers, and upgrades/triggers countdown timer; GM Screen renders party vitals, modifies health/resolve, drops NPCs into combat tracker, and generates case briefings. Zero console errors. | brp-v11 |
| 2026-07-04 | Solo/GM **phase-of-play reorganization** — segmented sub-nav (`segmentNav` in `src/ui.js`) swaps one panel into view, remembering the last panel per tab (`brp:solo.panel`/`brp:gm.panel`). **Solo:** Start · Scene · Track · Session · Log & Notes. **GM:** Party · Case · Combat · Log & Notes. New **Start-a-Case** panel (user-flagged gap): Trust-your-gut / Follow-a-thread seed a `=== NEW CASE ===` note; Solo **Case Briefing** generator (new `CASE_BRIEFING` tables in `data-solo.js`: Assignment D6×D10 / Relevance / Complication / Personal Hook) with a one-tap ⚡ full briefing → notes; the Core Case File Generator surfaced in Solo too; Origin Seed. GM Combat panel gains an "Open Combat Tracker →" shortcut. Buttons standardized via shared `card/grid/btn` builders + `.segnav/.panel` CSS. **Bug fixed in this pass:** the full-briefing handlers wrote the briefing to notes, then `record()` re-wrote a stale state snapshot and clobbered it — note-writers (`pinNote`/`prependNote`) and `record()` now mutate the same `st` object. Also: `node --check` parsed the ESM files as CommonJS and missed a stray `;` inside an object literal (blanked the whole app); now verifying with `node --input-type=module --check`. | User: Solo/GM felt messy + "Start a case" not actionable | Headless (Claude Preview, 375px): Solo 5 pills, Start panel builds full briefing into notes (Assignment line present) + logs it; Scene/Track/Session swap + persist across reload; GM 4 pills, party shows PP 5/¥ 3/HUM 1, Case full-briefing lands in notes, reopens to last panel (Case); pills scroll, no page overflow; **zero console errors** | brp-v17 |
| 2026-07-04 | **Rules-accuracy audit (§11) — pass 1 (dice engine + in-play systems).** Cross-checked `roller.js` and `sheet.js` recovery/advancement/death/Baseline against the raw Core text. **Two engine bugs fixed:** (F1) opposed close-combat crit in `runOpposedMeleeModal` passed `attSucc−defSucc+1` to `damageBlock`, inflating crit-dice by one (margin 2 → 2 dice, should be 1) and printing a "Damage to target" figure one higher than the damage actually applied — now passes the true margin and suppresses the duplicate line via a new `damageBlock(..., {showDamageLine})` param (§3.12: crit = 2 successes *over* opponent). (F2) **Aiming was never consumed** — `state.conditions.aiming` gave Firearms advantage on *every* shot; added `consumeAiming()` so the aim is spent on the next Firearms roll (Ch08 Careful Aim, §3.6 "next single shot"). **Verified clean** (no change needed): push re-roll/bane→damage-vs-stress/Replicant-always-stress, adv/disadv cancel+cap, Broken-by-damage blocks skill rolls, Downtime heal (+1/+2 Health, +1 Resolve, +1 care), 3-Shift stress cadence, First Aid gating, once-per-Shift consumables, death saves (no push while Broken)/stabilize interval bump, crit-stress EMP-die (6+ cap, 1→−1 max Resolve), Baseline advantage/disadvantage + fail ladder, specialty 5 PP + skill 5/10/15 Humanity. **Deferred minors** (logged, not yet fixed): per-effect "no skill rolls" gating for Broken-by-stress effects #3/#5; max-Resolve-0 retirement flag; key-memory/signature once-per-session enforcement. | §11 audit — engine behavior first | Headless (Claude Preview, fresh origin to defeat python-server heuristic caching): F2 — 1st Firearms shot = 3 dice + "Aiming: +1 advantage" then aiming CLEARED, 2nd shot = 2 dice/no auto; F1 — forced margin-4 opposed crit shows one "Hits for 4", crit "3× d10" (was 4), no duplicate damage line; **zero console errors** | brp-v20 |
| 2026-07-04 | **Rules-accuracy audit (§11) — pass 2 (combat tracker + data layer) & closed 2 deferred minors.** Audited `combat.js` initiative/turn logic — faithful to §3.12 (10 cards, low→high, order persists, wrap→round++); no bugs (minor UX note only: a combatant added mid-combat has `card:null` → sorts first until assigned). Data-layer spot-check all clean: crit instant-kill flags (Piercing 8/10/12, Crushing 12), lethal death-save intervals, `SKILL_INCREASE_COST_HP {D:5,C:10,B:15}`, `SPECIALTY_LEARN_COST_PP 5`, `RECOVERY` amounts, full Years-on-Force table (+4/+8/D3/−1 … +1/+14/D10/+2), archetype key-attr/skill + nature restrictions. **Closed minors:** (M1) critical-stress effects now enforce their mechanics — added `noSkillRolls`/`skillDisadvantage`/`noPush` flags to `CRITICAL_STRESS_HUMAN/REPLICANT` (data.js), carried into `state.criticalStress`, enforced in `roller.js` (block skill/attack rolls & weapon picker; #6 "Shakes? Me Too" = −1 disadvantage + no push; surfaced in the auto-note). (M2) losing your final Resolve (permanent loss → max Resolve 0, from a stress-crit 1 or a Baseline recalibration) now retires the character (`state.dead`, §3.8). Remaining deferred: key-memory/signature once-per-session (no session concept — documented house behavior). | §11 audit pass 2 + close M1/M2 | Headless (Claude Preview, fresh origin): noSkillRolls effect blocks Firearms with toast (no modal); "Shakes? Me Too" → net Disadvantage, 1 die, push button hidden, auto-note "Shakes? Me Too: −1"; **zero console errors** | brp-v21 |
| 2026-07-04 | Solo **Start-a-Case panel streamlined** (`src/solo.js` `panelStart` + `.solo-alt` CSS). Re-verified the Case Briefing tables against the Solo Mode source (scratchpad solo-clean.txt lines 722–870): the four tables (Assignment D6×D10, Relevance D12, Initial Complication D12, Personal Hook D12) are **faithful/verbatim** and the dual case-start method (Solo Briefing vs Core Case File Generator) is source-backed (p.14). Cleanup: collapsed 4 stacked cards → 3 (merged "Start a Case"+"Case Briefing" into one lead card with ⚡ full-briefing primary; demoted the Core generator to a collapsed `<details>` "Alternate: Core Case File Generator"; kept Origin as "Solo Blade Runner Origin"). **Removed the invented "Trust your gut / Follow a thread" labels** (not source terminology — the book's two methods are "Use the Case File Generator" / "Seek Inspiration"; §10.8) → replaced with one honest "✍ Blank case note" convenience. NOTE: SW cache was already at brp-v18 on takeover (an undocumented bump; changelog rows below misordered at v17/v15) — reconciled to v19 here. | User: Solo start page felt cluttered — verify vs source | Headless (Claude Preview, 375px): Start panel = 3 sections; Core generator collapsed by default, expands + rolls (Theme→modal); ⚡ full briefing writes to Case Notes + Roll Log; no 375px overflow; **zero console errors** | brp-v19 |
| 2026-07-04 | Solo/GM roll-flow overhaul + bug fixes. **Flow:** added a shared **Roll Log** (collapsible card near top, newest-first, capped 50, per-row pin/delete + clear) and a `resultModal` with a **📌 Pin to notes** action, both in `src/ui.js` (`rollLogCard`, `resultModal`). Every Solo/GM oracle/generator roll now logs a labeled one-liner AND shows its modal; pinning prepends `• [Label] result` to the screen's notes. Logs are per-screen (`brp:solo`/`brp:gm`, new `log[]` field). Tidied all roll buttons (inline styles → CSS classes: `.roll-grid/.roll-row/.roll-result/.rolllog*/.party-*`), added `--ok/--warn` theme tokens. **GM bug fixes (root cause):** party panel read wrong state keys (`state.promotion/chinyen/humanity` → `promotionPoints/chinyenPoints/humanityPoints`) and `identity.archetype` → top-level `archetype` (mapped to name via `rules.archetype`), so PP/¥/HUM showed 0 and "Unknown Archetype"; Rewards modal wrote the same wrong keys; Conditions modal listed non-BR conditions (starving/dehydrated/exhausted/freezing) → replaced with real `data.js` CONDITIONS (Prone/In-Cover/Grappled/Aiming); `Store.Combat.get()` was undefined (Combat is a separate export) → import `{ Store, Combat }` and use `Combat.get()/save()` so "Drop into Combat" no longer throws. | User: Solo/GM rolls felt messy (results vanished); + real GM bugs found while there | Headless (Claude Preview): Solo — Scene Check logs `D8→4 · Challenging`, modal has Pin, Cipher logs `Conceal × Technology`, pin-from-row writes `• [Cipher] …` to notes; GM — party panel shows Doxie/PP 2/¥ 1/HUM 3/♥6/7/◈2/3, Theme roll logs, Drop-into-Combat adds NPC (no throw), Rewards +1 writes `promotionPoints` 2→3 (no stray `promotion`), Conditions lists Prone/In-Cover/Grappled/Aiming; no 360px overflow; **zero console errors** | brp-v15 |
| 2026-07-04 | **Closed the Phase 0b Main NPCs data gap + GM generator.** Extracted the complete **Case Table 3 (Main NPCs)** from the raw Core text into `CASE_MAIN_NPCS` (`data-gm.js`): 8 types (Corporate/Security/Entertainment/Street/Crime/Science/Tech/Other), each a D6 occupation/quirk/first-name/last-name sub-table (all 6-length; kept the printing's duplicate "Mechanic" in the Tech row faithfully, and the mislabeled Science quirk normalized to 6 sequential entries). Added a **Main NPC generator** to the GM `Case` panel (`gm.js` `panelCase`): D8 type + 4× D6 → "Firstname Lastname — Occupation (Type); quirk", shown in a result modal, logged, and pinnable. Updated §9 Phase 0b roadmap line (gap closed). | Finish the known partial-data item before the NPC-name generator (user request) | Headless (Claude Preview, fresh 8787 origin, 375px): page module exposes `CASE_MAIN_NPCS` (8 types, all sub-tables ×6); clicking 🎲 Main NPC → "Nombeko Koslovski — Journalist (Other); quirk: Overly eager", log pin `[NPC] …` written; Solo Scene Check still logs `D8→5 · Challenging`; no 375px overflow; **zero console errors**. (Note: the failure seen mid-build was python http.server heuristic caching serving a stale `data-gm.js` on the old origin — resolved on a fresh origin; the code was always correct.) | brp-v22 |
| 2026-07-04 | **Committed regression harness (Hardening §10.5).** Added `package.json` (dev-only `playwright-core`, `type:module`, `npm test`) + `tests/unit.test.mjs` (24 Node checks: level/dice mapping, 13 skills, 7 archetypes w/ nature+key rules, Years-on-Force numbers, crit tables 12+12 w/ instant-kill rows, advancement costs, 24 specialties, weapons well-formed, 14 NPCs, GM Main-NPCs 8×6, Solo tables 36/36/20/12, §3.1 successesFor + dice ranges, §3.3 Health/Resolve formulas incl. Replicant±/Tough/Hardened, normalize/reclamp, creation legality: attr/skill budgets + Replicant STR/AGI bonus + key-attr B+/key-skill C+) + `tests/smoke.test.mjs` (headless Chrome via playwright-core, cross-origin/Firebase requests aborted → hermetic: every route renders w/ zero console errors, no 360/390px overflow, a11y basics). `node_modules` gitignored; tests NOT in the SW app shell (no cache bump). Roadmap Hardening item checked. | Process rule §10.5 committed harness | `npm test` → **35 pass / 0 fail** (24 unit + 11 smoke), system Chrome, Firebase blocked | n/a (dev-only, not shipped) |
| 2026-07-05 | **Global roll log + per-character journal (user request).** New `RollLog` store in `store.js` (`brp:rolllog`, newest-first, cap 150). `roller.js` now logs every roll — skill rolls, procedural rolls (death save/stabilize/first aid/Baseline), attacks, pushes, and in-combat PC/NPC skill/ranged/opposed rolls — with `{label,text,charId,charName,source}`; Solo/GM oracle `record()` mirror into it too (`source:"solo"|"gm"`). Sheet gains a **Roll Log** section (This-character / All-rolls toggle, pin-a-row-to-journal, delete/clear) and a **Journal** section (add/delete timestamped entries); Home shows a collapsed global roll-log card. Schema **v3**: `character.journal[] {id,ts,text}` (normalized/back-filled in `derived.js`). **Root-cause fix (pre-existing):** Attributes `.stat` grid overflowed 360px by ~5px because grid items couldn't shrink below the longest attribute name ("Intelligence") — added `min-width:0` + ellipsis on `.stat__name` and trimmed `.stat` padding .8→.6rem. Added a unit test for the v3 journal back-fill. | User asked to log roll results + add a journal (solo & non-solo) | `npm test` → **36 pass / 0 fail** (25 unit + 11 smoke, headless Chromium). Drove the real UI: rolled Hand-to-Hand on the sheet → logged `Success · 1 succ` with charId/charName/source=sheet; sheet Roll Log shows the row; pinning wrote `[Hand-to-Hand Combat] Success · 1 succ` to the journal; Home global roll-log card present; no 360/390px overflow. | brp-v23 |
| 2026-07-05 | **Solo Mode: new oracles + fixed roll procedure (from a fresh NotebookLM extraction of the Solo Mode source).** (a) **Imagining Clues** (`data-solo.js` `CLUE_MEANING` D8, `CLUE_EVIDENCE_DESCRIPTOR` D6→D10 with result+detail, `CLUE_EVIDENCE_TYPE` D6→D12) + a Solo "Imagining Clues" card (Meaning / Descriptor / Type / ⚡ Full clue). (b) **Character/NPC generator** (`CHARACTER_SPHERE` D6→D8, `CHARACTER_TRAIT` D6→D12) + a Solo "Character (NPC)" card (Sphere / Trait / ⚡ Full NPC, combined with NPC Skill Level). (c) **Hypothesis Check** (`HYPOTHESIS_CHECK` rewards) + a 🎲 Check button per hypothesis row: rolls the rating as Base Dice (no push), ≥2 succ = crit +5 PP, 1 = +3 PP, 0 = −3 PP. (d) **Root-cause fix:** Cipher & Location were rolled with a uniform `pick()` over the flat 36-word arrays; the book's real procedure is a **two-tier roll** — D6 selects a block (1–2/3–4/5–6), then D12 scopes the entry within it. Verified the word lists were already complete and in block order, so only the roll changed (`rollColumn`/`rollGrouped` in `solo.js`); the shown result now reports both dice. All new/oracle rolls feed the global roll log. Added 4 unit tests (clue/character/hypothesis tables + Cipher/Location block sizes). | User: add clue/character oracles, Hypothesis Check, and fix the D6→D12/D10 roll | `npm test` → **40 pass / 0 fail** (29 unit + 11 smoke). Drove the UI: Cipher → "Chase × Violence" (D6/D12 shown), ⚡ Full clue → "Subtle Book/magazine", ⚡ Full NPC → "Suspicious · Medicine", Hypothesis Check (D8 rating) → "Success +3 PP" logged to the global log; zero console errors. | brp-v24 |
| 2026-07-05 | **Roll Log row layout fix (user-reported).** A long combat label (e.g. "Ranged PK-D 5223 Blaster (.44 Special) — Cadence") starved the result column: the old `.rolllog__row` grid `auto auto 1fr auto` sized the `nowrap` label to full width, squeezing "Critical success…" into a 1-character-wide column that wrapped vertically. Rebuilt the row as a two-line grid (`grid-template-areas`: time+label+actions on top, result text spanning the full width below); the label now truncates with ellipsis and the result text always gets a full line. Affects the Roll Log everywhere it renders (sheet, Home, Solo, GM). | User screenshot: result text wrapped one char per line | Headless 360px: seeded 3 rolls incl. the long combat label → each row shows time + ellipsised label + pin/✕ on line 1 and the full result on line 2; no horizontal overflow. | brp-v25 |
| 2026-07-05 | **Roll-log spelling fix (user-reported).** The roll-log summary read "0 succes" / "1 succ": `outcomeSummary` in `roller.js` built the count from the stem `succ` + `es`. Moved the pure helper to `core.js` (`outcomeSummary`, no imports) with the correct `success`/`successes` stem, imported it into `roller.js`, and added a unit test asserting the exact strings (incl. singular "1 success" and a no-"succes" guard). | User screenshot: "Failure · 0 succes · 2 banes" | `npm test` → **41 pass / 0 fail** (30 unit + 11 smoke); outcomeSummary(0,0)="Failure · 0 successes", (1,0)="Success · 1 success". | brp-v26 |
| 2026-07-05 | **Solo NPC Tactics + NPC Chase Maneuvers (closes a §3.15 gap).** §3.15 already listed "NPC Tactics, NPC Chase Maneuvers" but the tables had never been extracted into `data-solo.js`. Added `NPC_TACTICS` (D8: Reckless 1 / Strategic 2–4 / Careful 5–7 / Cowardly 8, each with behavior) and `NPC_CHASE_MANEUVERS` (D8 pursuer/prey columns: Stand-and-shoot 1, Pursue/Flee 2–5, Cut-off/Block-or-hide 6–7, Stand-and-shoot 8), verbatim from the Solo Mode Combat & Chases section. New Solo **"Combat & Chase"** card in the Scene panel rolls both (logged + pinnable). The "Patch yourself up while Broken" rule was already covered by the sheet's First Aid (MEDICAL AID, advantage with Glue); zone/obstacle guidance reuses the existing Location + Core chase-obstacle tables. Added a unit test covering the full D8 of both tables. | User supplied the verbatim Combat & Chases tables | `npm test` → **42 pass / 0 fail** (31 unit + 11 smoke). Drove the UI: NPC Tactics → "Careful", NPC Chase Maneuver → Pursue/Flee; zero console errors. | brp-v27 |

| 2026-07-28 | **Project study + spec reconciliation (no app-behavior change).** Read the whole tree and re-ran the harness. (a) **Harness portability fix:** `tests/smoke.test.mjs` only knew macOS Chrome paths, so the 11 headless smoke checks **silently skipped on Linux/CI** — `npm test` looked green while running unit-only. Browser discovery now tries `CHROME_PATH` → `PLAYWRIGHT_BROWSERS_PATH` chromium bundles (`chrome-linux/chrome`, then `headless_shell`, newest revision first) → macOS app bundles → `/usr/bin/{google-chrome,chromium,chromium-browser}` → playwright's `channel:"chrome"`, and existence-filters the list. (b) **Spec drift corrected:** §5/§12/§13 said "repo must be private / never commit real keys"; reality is a **public** repo with a **live** `firebase-config.js` (`FIREBASE_ENABLED = true`) and Pages served from the `main` root — documented as an owner decision with its consequence (rules files are now the *only* access control). (c) Roadmap: **Deploy** checked (Pages live); harness count corrected 35→42; new open **Security follow-up** item. README's Firebase + Pages sections rewritten to match. **Findings raised, not yet fixed (await owner go-ahead):** RTDB rules allow (1) any authenticated user to seize any character node via `newData.owner == auth.uid`, (2) a member to write `role:"gm"` onto their own member node (privilege escalation), (3) global `joinCodes` read → enumerate + join any campaign; Storage rules are untracked. | Study request; found the harness was under-running and the spec had drifted from the deployment reality | `npm test` → **42 pass / 0 fail** (31 unit + **11 smoke, no longer skipped**) on Linux with no `CHROME_PATH` set — every route renders, zero console errors, no 360/390px overflow | n/a (dev/docs only — no shipped file changed) |
| 2026-07-28 | **"How to Play" tutorial (user request).** New `src/tutorial.js` mounted at `#tutorial` via `router.js`; entry points = a Home tile ("How to Play") and a Settings card — deliberately no bottom-nav tab (six tabs already). Four segmented panels (`segmentNav`, last panel persisted in `brp:tutorial`): **Setup** (choose Solo/GM toggles → creation wizard → sheet orientation → optional campaign sync), **Solo** (the 8-step oracle loop: case briefing → scene check → question/clue/NPC oracles → act & push → hypothesis tracker → countdown timer → combat with NPC Tactics → close the shift; plus solo habits), **At the Table** (Game-Runner prep + case generator, in-session play & the live party panel, running a fight in the tracker, between-session Downtime/advancement), **Cheat Sheet** (rolling, vitals, combat, recovery, point costs, conditions). Steps carry deep-link buttons that navigate straight to the relevant route. Panels warn when the mode they describe is toggled off. Per §10.2 the cheat sheet reads every number live from `data.js` — no rules value is hardcoded in the module. Added `.tut__*` styles, `src/tutorial.js` to the SW app shell, and `tutorial` to the smoke-test route sweep. | User asked for a tutorial on running the game solo and non-solo | `npm test` → **43 pass / 0 fail** (31 unit + 12 smoke). Drove the UI headless at 360px: all four panels render (4/2/4/6 cards), no horizontal overflow, panel choice survives reload, "Combat Tracker →" deep-links to `#combat`, Home shows the "How to Play" tile; zero console errors (only the expected aborted Firebase requests from the hermetic proxy). | brp-v28 |
| 2026-07-28 | **Exhaustive fidelity + button audit — engine gaps closed.** Drove every control on all 10 routes headless (three levels deep: screen → modal → nested modal, state reseeded before each click) and re-checked all of §3 against the code. **Zero JS errors were found in any control**; the fidelity gaps were unimplemented mechanics, now built: **(1) Armor** — `ARMOR_DICE`/`ARMOR_DAMAGE_PER_SUCCESS` in `data.js`, `armorFor`/`rollArmor` in `roller.js`; every tracker attack (ranged, opposed melee, counter-hit) rolls the target's suit, subtracts successes, and suppresses the critical injury when it stops everything; best equipped suit only; NPC armor matched from their gear; a push re-rolls it against the new damage. **(2) Conditions** — Prone / In-Cover / Grappled were display-only; `CONDITIONS.effect` now carries `selfMeleeDisadvantage`/`attackerMeleeAdvantage`/`attackerRangedDisadvantage`/`cannotDefend`, combatants carry their own `conditions{}`, and the engine reads them (target picker on ranged attacks, defender rolling no dice when Grappled/Broken, Prone biting your own close combat on the sheet too). **(3) Criticals** now apply to the target (PC sheet or NPC entry) from the attack modal, and damage landing on an already-Broken combatant forces a critical-injury roll. **(4) Fast Reflexes / Synaptic Implants** draw an extra initiative card and keep the better one. **(5) Gear acquisition** (§3.11) — new `ACQUISITION` table + sheet flow over the whole catalog: pay Promotion or Chinyen, optional double payment for advantage, CONNECTIONS roll, failure keeps the points and burns the Shift. **(6) Secret Replicant** (§3.5) — wizard option + sheet reveal that flips `nature` (schema **v4** `secretReplicant`). **(7) Chases** (§3.12) — new `src/chase.js` on the Combat screen: environment, distance as a Range Category, per-side maneuvers, D12 obstacle rolls off the right table, caught/escaped detection; state in `brp:chase`. **(8) Opposed rolls** (§3.4) — generic sheet surface for Stealth↔Observation, Manipulation↔Insight, Interrogation↔Stamina and the Voight-Kampff test; tie goes to the opposed side, only the initiator may push. **(9)** Broken-and-alone now heals 1 Health per Shift. **(10) GM** rolls D3+3 for the main cast. **(11) Rules Library** now indexes Combat, Chases, Vehicles, Critical Injuries, Stress, Recovery, Years on the Force and Advancement — previously ~8 extracted tables had no UI anywhere. **Bugs fixed:** the key-memory tick didn't update the net-dice badge (roll used it, badge didn't); `partyList()` added a Firebase listener per Settings render and never removed one; portraits were mirrored into RTDB as base64 on every save while `uploadPortrait` sat unused (now uploads to Storage for shared characters); armor read unequipped items; a pre-armor damage figure printed next to the post-armor one; `.switch__input` sat under its own track so pointer automation couldn't reach it. **Harness:** the smoke sweep navigated by hash, so only the first route was ever a cold boot — every route now loads fresh (and the harness's own blocked cross-origin requests no longer masquerade as app errors); `npm test` degrades gracefully when `playwright-core` is missing instead of failing 12 checks. **Closed by the later Ch08/Ch09 pass** (see the final 2026-07-28 row): the Case File Generator's remaining tables were extracted; the printing has no victims/complications tables — Table 5 is Clues and Table 8 is Mood Pieces — and no ranged range-band modifier table exists (range is min/max per weapon). | User asked for an exhaustive audit of system fidelity, feature coverage and every button | Headless crawl: 10 routes / 180 controls, 3 levels deep — **zero console errors, zero broken handlers** (the only click failures were a collapsed `<details>` and the covered switch input, both harness/CSS artifacts, the latter fixed). `npm test` → **66 pass / 0 fail** (40 unit + 26 smoke), including new guards for armor maths, condition effects, acquisition currency, Secret Replicant ±2, chase tables, D3+3, opposed rolls, Broken-alone healing, tracker conditions/crits, and the key-memory badge. | brp-v29 |
| 2026-07-28 | **Solo Mode verified against the actual source PDF (user-supplied) — one inverted rule fixed, four gaps closed.** Extracted the Solo Mode book and diffed every table against `data-solo.js`: Cipher (36+36), Location (36+36), Character Sphere/Trait, Clue Meaning/Descriptor/Type, Case Briefing ×4, Origin, Scene/Question/Critical-Success/NPC-Skill, NPC Tactics & Chase Maneuvers, Downtime & Countdown events, and all three checklists — **every entry, block range and second die matched the printing** (only cosmetic spacing differed). The faults were behavioral: **(1) the Countdown Event Check was inverted** — the book says *any* success on the timer FIRES the event (then reset to D6), while a miss means no event but escalates the die; the app did the exact opposite, so events fired only on a failed roll and the timer ran backwards. Fixed in `solo.js` and in the `COUNTDOWN_TIMER` note. **(2) NPCs could push rolls** — Solo Mode p.010 says never push for NPCs; the tracker's three push buttons are now gated to player characters. **(3)** Added the **D10 human/Replicant check** (`NPC_NATURE`, 1 Replicant / 2–9 human / 10 ambiguous) to the solo NPC generator, including in ⚡ Full NPC. **(4)** Restored the book's **four ways to open a case** (`CASE_START_METHODS`) in the Start panel — an earlier pass had removed "trust your gut / follow a thread" as invented; the printing has all four. **(5)** Added the **archetype-free solo character** option (`SOLO_NO_ARCHETYPE`: free key attribute and skills, D8 Chinyen) as a wizard choice gated behind Solo Mode, with a `FREEFORM_ARCHETYPE` record in `rules.js` so every archetype consumer and both validators keep working. Tutorial's countdown step rewritten to the correct rule. | User supplied the Solo Mode PDF — the source the earlier audits could not reach | `npm test` → **76 pass / 0 fail** (45 unit + 31 smoke). New guards: timer fires-on-success and escalates-on-miss (driven through the real UI both ways), NPC push suppressed, NPC nature table, four case-start methods rendered, archetype-free build validating on budgets alone, plus spot-checks pinning the verified table contents. | brp-v30 |
| 2026-07-28 | **Core rules reference (user-supplied) — push rule corrected, three missing creation tables added.** Diffed the Core reference against the app: archetype D12 tables (both natures), all seven archetypes' key attribute/skills/Chinyen die, Years on the Force, attribute/skill baselines and budgets, Health/Resolve formulas, both D12 critical-injury tables (lethality, death-save interval, healing, effect), stress factors, ranges, combat actions, chase maneuvers and the memory tables **all matched the printing**. Fixes: **(1) pushing is for FAILED rolls only** ("If you fail a Base Dice roll, you can push the roll") — the engine offered a push after any roll, including successes; added `PUSH_FAILED_ROLLS_ONLY` and gated every push button (opposed rolls gate on losing the exchange, so the initiator can still push a lost contest). **(2) Key relationship** was free text — added the book's three D12 tables (who / what it's like / what's going on) and a Roll-all step in the wizard. **(3) Signature item** was free text — added the D12 table, a roll button, and its once-per-session 1-stress recovery on the sheet's once-per-Shift row. **(4) Home** was free text — added the D12 table (1–4 = the LAPD Sector 5 apartment) with a roll button. **(5) Secret Replicant** now also offers the book's own secret D6 (a 6 means the apparently-human character is a Replicant). **(6)** `COMBAT_ACTIONS` unarmed-attack prerequisite corrected to "Unarmed". Rules Library gained a **Creation Tables** section covering all of the above. | User supplied the Core rules reference — the source the earlier audits could not reach | `npm test` → **84 pass / 0 fail** (51 unit + 33 smoke). New guards: push offered only on a failure (driven through the real UI both ways), the three relationship tables, signature-item table + heal, home table coverage across a full D12, secret-D6 constants, and a creation-table sweep pinning archetypes/memory/combat prerequisites to the printing. | brp-v31 |
| 2026-07-28 | **"Fix everything" pass — security rules closed, every remaining specialty effect wired.** **Security (the last open roadmap item):** `database.rules.json` had three holes, all fixed — (a) `characters/$chid` accepted `newData.owner == auth.uid`, so any signed-in user could seize any character node; creation now requires setting yourself as owner and updates require existing ownership or the campaign GM, with `owner` immutable except to a GM; (b) a member could write `role:"gm"` onto their own node — `role` now validates that only the campaign creator (`meta.ownerUid`) or an existing GM can grant `gm`; (c) `joinCodes` was globally readable, so every campaign code could be enumerated — the list read is gone and only a *known* code resolves. Added `.validate` on `campaignId` (must be a campaign you belong to), portrait URL length, and name/code lengths. **`storage.rules` is now tracked in the repo** (portraits only, authed, <1 MB, image content types, everything else denied), and `mirrorCharacter` strips `data:` portraits so base64 never reaches the database. **Specialty effects:** the four machine-readable effects that nothing read are now wired — Cashflow (+1 Chinyen per Case File) and Sycophant (+1 Promotion Point per session) as milestone buttons on the sheet, People Person as a second key-relationship field, Protected as a CONNECTIONS roll that shaves a Promotion Point loss (with a plain "lose PP" path when it isn't owned); Counselor heals 1 stress on another character on this device, once per Shift. **Full auto** now offers the §3.12 spill of extra successes onto secondary targets, labelled in the UI as a house aid because the printing leaves the split to the table. | User: fix everything still open | `npm test` → **91 pass / 0 fail** (56 unit + 35 smoke). New guards assert each rules hole stays shut (parsed from `database.rules.json`), that `storage.rules` is scoped and capped, that every specialty carrying an `effect` is read by some engine module, and drive the milestone/loss/second-relationship/signature-item flows through the real UI. | brp-v32 |
| 2026-07-28 | **Core Ch08/Ch09 pass (user-supplied transcription) — purchase economy corrected, Game Runner tables completed.** Diffed the chapters against the app. **Ch08 fixes:** (1) the **Purchases table** was missing entirely — availability now carries lead time, cost band and, crucially, **whether a CONNECTIONS roll is needed at all**; the app rolled for everything, but Incidental and Standard goods are simply bought. Added the missing **Luxury** tier. (2) **Selling** on the black market was absent — new flow pays half the Cost rounded up, and needs a buyer (Connections roll) at Premium or above. (3) The Detective Special Spinner seats **2**, not 4; added the DMV 137, Squad Transport (Luxury, 10) and Carrier to the fleet. (4) Tear gas lingers D6 Rounds and both gas grenades act on everyone in the zone with no action; the Explosive's cost note now states the real doubling (C=1, B=2, A=4). (5) Four incidental consumables (Ko-Kuma, beer, hard alcohol, Experience) added. (6) The Baseline Test also triggers when Broken by stress. **Verified clean:** every weapon stat line, all six armor/restraint rows, all eight augmentations, the medical table, vehicle weapons, and the Training Grounds 5-PP specialty cost. **Ch09 additions (previously flagged as unavailable):** Case Table 5 (Clues, D8 + D6 sub-tables), Case Table 7 (Final Confrontation, D10 location × D10 environment), Case Table 8 (Mood Pieces, three D8 columns), the **per-sector location tables** for all seven sectors (D6 area → D6 place), the Core **D8 Downtime event table** (the Solo book's D12 is a different, also-official table — both are now kept), and the session award checklists with the 5-PP distinction threshold. All are rollable from the GM Case panel; the Rules Library indexes the new purchase/selling rules. | User supplied Chapters 08 and 09 — the last missing source | `npm test` → **103 pass / 0 fail** (66 unit + 37 smoke). New guards pin the Purchases table (which tiers roll), the sell maths (half, rounded up), the corrected fleet, the explosives notes, and every new Ch09 table's dice coverage; smoke drives a Standard buy with no roll, a Premium buy that rolls, a real sale, and all five new GM table buttons. | brp-v33 |
| 2026-07-28 | **Solo Case Notes: clear + reset (user request).** The scratchpad had no way to empty it — pinned rolls and briefings only ever prepended. Added two actions under the notes textarea in Solo ▸ Log & Notes: **✕ Clear notes** (empties the scratchpad only; the roll log, hypotheses, checklists and Countdown Timer are untouched, and it no-ops with a toast when already empty) and **⟲ Start a fresh case** (wipes notes, roll log, hypotheses, all three milestone checklists, and resets the timer to `ESCALATION_STEPS[0]`). Both sit behind a confirm. | User asked for a way to clear everything in the Solo case notes | `npm test` → **104 pass / 0 fail** (66 unit + 38 smoke). The new smoke check drives both buttons through the real UI and asserts what each one does and does not touch. | brp-v34 |
| 2026-07-28 | **Bottom nav stranded mid-screen on iOS (user-reported, with screenshot).** Root cause: `.nav` was `position: fixed; bottom: 0` **with a `backdrop-filter`**. On iOS the fixed bar is positioned against the layout viewport, so while Safari's toolbar collapses/expands the bar is left behind at the old offset, and the blurred compositing layer keeps it stale until something else forces a repaint — it "flies up and sticks". Fixed by taking the bar out of `fixed` entirely: `body` is now a flex column (`min-height: 100dvh` with a `100vh` fallback), `.screen-host` is `flex: 1 0 auto`, and `.nav` is `position: sticky; bottom: 0` — a real flow item that the browser pins to the visible bottom and parks below the content at the end of the page. Dropped the nav's `backdrop-filter` for an opaque background, and removed the now-pointless 84px bottom padding reserve on `.screen-host` (the bar occupies its own space). | User: "Menu flies up when I scroll down. And gets stuck there." | `npm test` → **105 pass / 0 fail**. New smoke check measures `innerHeight − nav.bottom` at 0/25/50/90/100 % scroll on three routes and across a viewport resize mid-scroll (what a collapsing toolbar looks like to the page) — 0 px everywhere — and asserts the last content element clears the bar at the end of the page. | brp-v35 |
| 2026-07-28 | **Branch work now merges to `main` in the same pass (owner instruction).** Merged the session branch into `main` (which had moved ahead with the owner's PR merges plus an uploaded-files commit) and pushed. Recorded the standing rule as §10.11 so later sessions do the same: test → commit → push branch → fast-forward `main` → merge → re-test the merge result → push `main`. **Flag for the owner:** `main` now carries `src/blade_runner_rpg_rules.md` and `src/blade_runner_rpg_solo_mode.md` — full rulebook prose in a **public** repo, which §12 explicitly rules out (the repo's defensibility rests on holding only extracted numbers and paraphrased effect text). They are inert at runtime (not imported, not in the service-worker shell). Recommend deleting them from the repo and keeping them in the gitignored scratch dir; not done unilaterally since the owner added them. | Owner: "Merge everything to main. Do this always." | `npm test` → **105 pass / 0 fail** on the merge result before pushing `main`. | n/a (docs/process) |
| 2026-07-28 | **Case notes now read top to bottom (user request).** Both scratchpads prepended — every pinned roll and generated briefing landed *above* what came before, so the notes read backwards. Added `appendToNotes()` in `ui.js` (single blank line between entries, ragged trailing whitespace never compounds, empty additions are no-ops) and switched Solo's `pinNote`/`addNote` (was `prependNote`) and the GM's `pinNote` + full-briefing writer to it. Both textareas now scroll to the bottom on render so the newest entry is in view, and the card subtitles say so. The Roll Log stays newest-first — it is a timestamped log, not the notes. | User: "Case notes. Flow should be from top to bottom… currently the other way round." | `npm test` → **107 pass / 0 fail** (67 unit + 40 smoke). A unit test pins the append/whitespace maths; a smoke test drives Solo (existing note → briefing → pinned roll) and the GM notes, asserting each new entry lands after the last. | brp-v36 |
| 2026-07-28 | **Pinned rolls never reached the case notes (user-reported).** Two causes, both fixed. (1) **Mislabelled pin:** the sheet's Roll Log — the only log that holds actual *dice* rolls — showed a 📌 labelled "Pin to notes" that writes a `journal[]` entry on the character, not a case note. Relabelled "Pin to this character's journal"; `rollLogCard` now takes `pinLabel`/`title`/`head`, and Solo and GM say "Pin to case notes". (2) **Unreachable rolls:** the Solo Log & Notes panel only ever listed the oracle's own log, so a Firearms roll, an attack, or anything else rolled on the sheet or in the tracker could not be pinned into the case notes at all. That panel now has a scope toggle — **Solo oracle / All rolls** (`st.logScope`) — where "All rolls" lists the global `RollLog` (labelled with the character) and pins any row straight into the notes; delete/clear act on whichever log is shown. Verified the six oracle pin paths and the log-row pin were already working, so the fault was reach and labelling, not the pin itself. | User: "Pinned rolls never appear in case notes" | `npm test` → **108 pass / 0 fail** (67 unit + 41 smoke). The new smoke test rolls Firearms on the sheet, asserts the sheet pin advertises the journal, switches Solo to "All rolls", finds the sheet's roll there, pins it, and checks it lands at the bottom of the case notes. | brp-v37 |
| 2026-07-28 | **Roll logs now read top to bottom as well (user-reported).** Re-drove every case-notes path first: three oracle pins, a log-row pin, and a sheet roll pinned from Solo all appended at the **bottom**, so the notes themselves were already correct (and stay so). The remaining top-inserting surface was the **Roll Log card itself**, which sits directly above the notes in Solo ▸ Log & Notes — its newest row was first, which is what "newest roll entry at the top" describes. `rollLogCard` now renders its entries oldest-first (storage stays newest-first, so the callers' `slice(0, N)` still takes the most recent N) and scrolls the list to the newest row after render. Applies everywhere the card appears — sheet, Home, Solo, GM. | User: "Newest roll entry appending to top of case notes again. Should be bottom." | `npm test` → **109 pass / 0 fail** (67 unit + 42 smoke). The new check seeds three known rolls and asserts the rendered order is oldest→newest on Home and in Solo's "All rolls" scope, then pins the last row and confirms it lands at the end of the case notes. | brp-v38 |
| 2026-07-28 | **Solo assistant re-ordered to the book's sequence of play (user audit).** The tabs grouped buttons by tool type, so the two actions that OPEN every Shift sat in different tabs — Location was the 4th button of a "Prompts" card on **Scene**, and the Countdown Event Check lived on **Track** (the end-of-Shift tab). Audited all 30 Solo buttons against the Investigation Procedure (Solo Mode p.005) and rebuilt the panels as the loop itself: **Case** (origin → open a case → briefing) · **Shift** (step 1 Location → step 2 Countdown Check) · **Scene** (step 3 frame → step 4 roll / clues / people / combat) · **Leads** (step 5 review → step 6 Hypothesis Check) · **Wrap** (step 7 end the Shift, Downtime scene, award checklists) · **Notes**. Every card carries a `Step n` eyebrow and each panel ends with a "next step →" button. **Fixes along the way:** the Core Case File Generator printed "Assignment uses D*n*" with no Assignment button — added one, armed by the Theme roll (`st.selectedTheme`, matching `gm.js`); dropped the "Blank case note" button that duplicated the Trust-your-gut seed; NPC Skill Level moved next to the other NPC rolls; Crit Success moved out of scene-framing into the skill-roll card; Downtime Event moved beside the checklists. **New behavior:** "End the Shift" and "Take Downtime instead" now drive the active character — the Shift transitions moved out of `sheet.js` into `derived.js` (`applyInvestigationShift`, `applyDowntimeShift`, `downtimeLimitFor`) so the sheet and Solo share ONE implementation (§10.2); Solo tracks `shiftNo` and per-Shift `shiftFlags` and **soft-gates** the once-per-Shift Countdown Check and hypothesis review (marked "✓ done this Shift", a repeat asks to confirm — owner ruling). Legacy `panel` keys migrate (start→case, track→leads, session→wrap). Tutorial Solo panel updated to the new tab names. **Root cause of the one bug found in build:** the panel dispatch ran before the `const` helpers below it, so `doneChip` hit its TDZ and blanked the screen — helpers now precede the dispatch. | User: "the buttons don't follow the sequence of play" | `npm test` → **110 pass / 0 fail** (31 unit + 12 route smoke + engine checks), incl. a new check pinning the pill order, the legacy-panel migration, and Location-before-Countdown on the Shift panel. Drove the whole loop headless at 360px: Case→Shift→Scene→Leads→Wrap renders 3/2/5/2/3 step-headed cards with no overflow; Countdown roll marks "✓ done this Shift" and a second press asks to confirm; "End the Shift" moved the character 0→1 Shifts since Downtime, bumped shiftNo to 2 and cleared the flags; zero console errors. | brp-v39 |
| 2026-07-28 | **GM screen re-ordered to the session arc + the last open flags closed.** (a) **`gm.js`** had the same fault the Solo audit found: tools grouped by type, so case prep, table play, and the aftermath were mixed on one **Case** panel while the disciplinary roll sat inside the case-building card. Panels are now **Prep** (build the case → Main NPC generator → clues & finale) · **Play** (live party panel → scene dressing: Location + Mood) · **Fight** (drop-in combatant) · **Wrap** (session awards → disciplinary + downtime) · **Notes**, each card headed with where it falls in the session and each panel ending with a "next" button; legacy panel keys migrate (party→play, case→prep, combat→fight). **Root cause of a bug caught in build:** the party card declared a local `const grid` that shadowed the module's button-row helper `grid()` — renamed to `rows` before it could throw. (b) **§12 fix:** deleted `src/blade_runner_rpg_rules.md` and `src/blade_runner_rpg_solo_mode.md` — full rulebook prose in a public repo, flagged twice and never actioned. They are now gitignored working files; the repo again holds only extracted numbers and paraphrased effect text. Neither was imported or in the SW shell, so nothing at runtime changes. (c) Tutorial text updated to the new GM tab names. (d) Two new regression checks: GM pill order + per-panel card lists + legacy migration, and every `navigate()` target in `tutorial.js` resolves to a route that renders. | User: "fix everything" | `npm test` → **112 pass / 0 fail** (31 unit + 12 route smoke + engine/flow checks). Drove the GM screen headless at 360px: pills Prep/Play/Fight/Wrap/Notes, legacy `party` opens Play, cards land 3/2/1/2/1 with no overflow, and Theme→Assignment, Mood, and Disciplinary all roll; zero console errors. | brp-v40 |
| 2026-07-28 | **Oracle results now land inline, in the card that rolled them (user request).** Every Solo/GM roll opened a modal you had to dismiss, so a result could not be read next to the card, compared with another card's result, or kept while you rolled something else. Rolls now write into a **result slot** appended to the card that produced them — title, the same rendered content the modal showed, a timestamp, and **↻ Reroll · 📌 Pin · ✕** actions — and each tab gains a **✕ Clear these N results** button. The modal is gone from both screens (`resultModal` is now used only by `chase.js`). Implementation: `ui.js` gains `resultSlot()` and `renderToHtml()` (the result is serialized to markup at roll time, so it survives a reload; everything is built with `el()`/text nodes, so typed text is escaped on the way in); each module's `btn()` records the pressed button in `activeBtn`, so `show()` knows the owning card and the slot's Reroll can re-click that exact button (which is why Reroll still works after a reload, when the handler itself is long gone); results persist in `brp:solo.results` / `brp:gm.results`, keyed by card title. The Countdown Event Check and the Hypothesis Check route through the same surface. | User: "after rolling, can you make the result appear in the relevant panel? Add a clear button to each panel? With the reroll button?" | `npm test` → **113 pass / 0 fail**; four older checks updated from `.modal` to `.result-slot`. New check drives the whole surface: no modal on a roll, the slot lands in the rolling card, a second card keeps its own, the per-tab clear counts 2, Reroll re-runs that button (forced to a known face) without adding a slot, results survive a reload, pinning writes to the case notes, and the GM screen behaves identically. Zero console errors at 360px. | brp-v41 |
| 2026-07-28 | **Inline results finished off: chase obstacles, a per-card history, and auto-pin.** (a) `chase.js` was the last oracle-style roll still opening a modal mid-fight — **Reveal obstacle** now renders the same `resultSlot` (with Reroll and dismiss) under the button, and the roll records the die size so the slot titles itself correctly after a reload. (b) **Per-card history:** `st.results[cardTitle]` became a list capped at `RESULT_HISTORY = 3`, rendered oldest→newest so a card can hold a few draws to compare (Cipher, Location, clues); only the newest offers Reroll, each entry dismisses individually, and the per-tab clear counts every entry shown. Old single-object results migrate through `resultList()`. (c) **Auto-pin:** a chip above the sub-nav on both screens (`st.autoPin`) writes every roll's pin line straight into the case notes / GM scratchpad, so solo play needs no pin taps. **Bug found while testing:** the GM clue renderer passed `null` children straight to `append()`, which renders a literal "null" — the modal had always done this too; fixed at the call site and the regression check now fails on a stray `null` in any Ch09 result. | User: "fix all" (items 2–4 of the suggestions) | `npm test` → **113 pass / 0 fail**; three checks updated for the new surface. Drove it headless at 360px: 4 Scene Checks leave 3 slots with 1 Reroll button, auto-pin flips `aria-pressed` and lands `• [Question] Yes` in the notes, dismissing one entry leaves the rest, the chase obstacle renders inline with zero modals, no overflow, zero console errors. | brp-v42 |
| 2026-07-28 | **Case generator showed no result (user-reported).** Root cause: `paintResults` hangs a result slot on the `.card` that owns the button, but Solo's **Core Case File Generator** lived in a bare `<details class="solo-alt">` outside any card — `cardTitleOf()` returned null, so Theme / Assignment / Sector / Twist logged and toasted but rendered nothing. (Its `open` state was also lost on every roll, since a rerender rebuilt the element.) Fixed by giving the generator a real card (`stepCard("Alternative", "Core Case File Generator")`) with the `<details>` inside it and `st.altOpen` persisted through a `toggle` listener, so it stays open while you roll. Its Assignment button is relabelled **Core Assignment** to distinguish it from the Solo briefing's. **Guard added:** `show()` now falls back to a `LOOSE` (`"__panel"`) bucket rendered at the end of the panel, so a roll fired from outside any card can never again vanish into a toast; the per-tab clear counts it. | User: "Case generator? Results not shown" | `npm test` → **114 pass / 0 fail**. New sweep check clicks **every** 🎲 button on Solo Case/Shift/Scene and GM Prep/Play/Wrap and asserts a result slot exists in that button's own card (a plain slot count would miss the failure once a card's 3-entry history is full). Headless at 360px: all four Core-generator rolls now render inline and the details stays open; zero console errors. | brp-v43 |
| 2026-07-28 | **The ⚡ full-briefing buttons showed no result either (user-reported).** Both "⚡ Generate full briefing" (Solo) and "⚡ Full Case Briefing" (GM) wrote their block to the notes and logged it, but never called `show()`, so nothing appeared in the card — the same class of gap as the Core generator, missed because the new sweep check only clicked 🎲 buttons. Both now render the briefing inline (Assignment/Relevance/Complication/Hook, and Theme/Sector/Assignment/Twist) while still writing the full block to the notes; `show()` takes `skipAutoPin` so auto-pin does not add a duplicate one-liner underneath the block it just wrote. The GM version also loses its "are you sure?" confirm — it is a generator, and the result is now visible and dismissable. **Sweep check widened to ⚡ as well as 🎲**, which is what would have caught this. | User: "Generate full briefing still doesn't show results in panel" | `npm test` → **114 pass / 0 fail** (the notes-order check now pins from the Relevance slot, since the briefing's own slot shares that card). Headless: both briefing buttons render a four-part inline result and still append the block to the notes. | brp-v44 |
| 2026-07-28 | **"Still doesn't show" — the real cause: the page scrolled away from the result.** The briefing WAS rendering (verified in the DOM), but `router.js` `render()` called `window.scrollTo(0, 0)` on *every* render, and every roll re-renders the screen. So pressing a button halfway down the long Case panel snapped the view back to the top while the new slot sat ~1900px down — invisible, and indistinguishable from "nothing happened". This also made the earlier two reports look unfixed. Fixes: (a) the router now only jumps to the top when the **route** changes, and restores `scrollY` on an in-place re-render — this helps the sheet and combat tracker too; (b) Solo/GM remember the card that just rolled (`freshResult`) and `scrollIntoView({block:"nearest"})` its newest slot after paint; (c) switching a sub-tab explicitly scrolls to the top, since that IS a new view. | User: "Still doesn't show." | `npm test` → **115 pass / 0 fail**. New check scrolls to the ⚡ button on a long panel (scrollY 1192), clicks, and asserts the page keeps its place (1421, not 0) and the new slot is inside the viewport, then that a tab switch still lands at the top. | brp-v45 |
| 2026-07-28 | **Sheet and combat rolls now write themselves into the solo Case Notes (user request).** In solo play nobody else is keeping the record, but only oracle rolls could reach the notes — a Firearms roll or a tracker attack lived in the roll log and had to be pinned by hand. `RollLog.add()` (the single funnel every roll passes through) now mirrors entries whose `source` is `sheet` or `combat` — which covers skill rolls, pushes, opposed rolls, attacks, crits, procedural rolls and chase obstacles — into `brp:solo.scratchpad` as `• [Character · Label] outcome`, but only while `Settings.solo()` is on. Oracle rolls (`source: "solo"`/`"gm"`) are deliberately excluded: those screens already decide what goes in, via pin or the auto-pin chip. To keep the layering clean, the pure `appendToNotes()` moved from `ui.js` to `core.js` (`ui.js` re-exports it, so the note-writing screens keep one import surface) — `store.js` may now import it without depending on the UI layer. | User: "Rolls from character sheet should appear in solo case notes when solo is activated." | `npm test` → **116 pass / 0 fail**. New check rolls Firearms on the sheet with Solo on and finds `• [<name> · Firearms] …` appended after the existing notes; asserts an oracle roll is NOT double-written; asserts nothing is written at all with Solo off. | brp-v46 |
| 2026-07-29 | **Panels now teach their own use; a finished roll says what comes next (user: "how to use each panel? still not intuitive").** Card subtitles said what a card *was*, never when to press which button — the Scene tab's "Roll it out" card offered Question Check / Crit Success / Cipher with no cue for which one a given moment calls for. (a) Every Solo and GM card gains a collapsed **"How to use this"** note (`HOW` map keyed by card title, rendered in the same pass that paints results): each line is *what you press* → *when, and what you do with the result* — e.g. Crit Success is "after you roll two or more successes outside combat", Gather Clues is "after a successful search/examine/interview on your sheet", the Countdown check is "once per Shift, right after you pick the location". Procedure only; no rules numbers (§10.2). (b) The sheet's skill-roll result gains a **next-steps block** (`nextSteps()` in `roller.js`): a failure points at the push and its cost, a success states that one success is enough and what extra successes buy (with the three cases the book actually mechanises), and a **critical outside combat offers 🎲 Crit Success (D8) inline** — the Solo Mode table now rolls where you are instead of sending you to another screen, and logs to the roll log/case notes like any other roll. | User asked how to use each panel; screenshots of "Roll it out" and "Gather clues" | `npm test` → **117 pass / 0 fail**. New check asserts every card on Solo ▸ Scene and GM ▸ Prep carries guidance lines, that a forced critical shows the next-steps block and renders the crit-table result inline, and that a forced failure points at the push. Drove all six Solo tabs at 390px: guidance present on 14/14 roll cards, no overflow, zero console errors. | brp-v47 |
| 2026-07-29 | **Update toast now has an Update button (user request).** The old toast just said "Update available — reload to refresh" and the service worker called `skipWaiting()` in `install`, so a mid-session deploy could swap modules under the player with no way to apply it deliberately. New flow: the worker **installs and waits**; the page shows a **sticky toast — "A new version is available." · [Update now] · [✕]** — and pressing it posts `SKIP_WAITING` to the waiting worker, which activates, drops the stale cache, and the page reloads once on `controllerchange`. New `src/update.js` owns this (kept out of `main.js` so Settings can import it without a `main → router → screens` cycle); `showToast` gained `action: {label,onClick}` and `timeout: 0` for toasts that must not disappear before they can be pressed. The app now also calls `registration.update()` on launch and whenever it returns to the foreground, so an installed PWA notices a GitHub Pages deploy without being reinstalled, and **Settings ▸ App version ▸ Check for updates** does it on demand. **Two bugs found by driving it:** (1) the first install fires `controllerchange` via `clients.claim()`, so the naive reload-on-controllerchange bounced every new visitor — reload now happens only after a pressed update (`updateRequested`); (2) `#toast-region` is `pointer-events: none`, so the new button could not be clicked at all — actionable toasts take pointer events back. | User: "Add ability to click button on toast to update app when new code in GitHub." | `npm test` → **119 pass / 0 fail**, including a new `tests/update.test.mjs` that runs the **real** service worker: installs it, serves a bumped `CACHE_VERSION` as a "deploy", asserts no toast on first install, a waiting worker + both caches after the check, then presses the button and asserts the old cache is gone, the toast cleared, the app re-rendered, zero page errors — plus a guard that the toast button is the top element at its own centre. | brp-v48 |
| 2026-07-29 | **`SOLO_SEQUENCE` corrected to the printing and given consumers.** The Solo tabs were re-ordered to the Investigation Procedure in the previous pass, but `data-solo.js` still held the old five-line paraphrase of that procedure — **dead data with no reader**, while `solo.js` labelled its cards with nine hardcoded `"Step n"` strings (§10.2). Replaced it with the printing's **seven numbered steps** (`{step, title, text, where}`, Solo Mode p.005); `stepCard()` now takes the step *number* and builds the eyebrow from the table, and the Shift panel carries a collapsed **"The Investigation Procedure — the whole loop"** reference rendered from it, each step naming the tab that serves it. Cards outside the numbered loop ("Before you start", "Get briefed") still pass a string. No mechanic or layout changed. | The sequence of play was stated in two places and the data-layer copy was the wrong one | `npm test` → **120 pass / 0 fail**. A unit check pins the seven steps, their tab mapping, that `solo.js` reads the table, and that no `stepCard("Step` literal survives; the existing panel-order smoke test now also asserts the rendered procedure list matches the data in step order. | brp-v49 |
| 2026-07-29 | **Case Board — the one house aid (owner request).** Incorporated the mystery-board procedure popularised by Mythic Magazine's Mystery Matrix into solo play **without removing or changing anything already there**. New `data-house.js` (quarantined, non-canon: `BOX_MAX 20`, clue↔suspect-only `CONNECTS`, `MATRIX_DICE` + `matrixDie()`, `DISCOVERY_OUTCOMES` D100+boxes, `CLINCHER_CONNECTIONS 6`, `DISCOVERY_SKILLS`) and new `src/board.js` (the `Board` store at `brp:board`, the pure board operations, and the panel). Solo gains a **7th pill, Board**, between Scene and Leads — `Case · Shift · Scene · Board · Leads · Wrap · Notes`; every card is headed **House aid**. Boxes are filled from the **official** Solo tables (Imagining Clues / character generator / Cipher) — **none of the supplement's tables are reproduced** (§12), and a unit check fails if a long word list ever lands in `data-house.js`. **Discovery Checks are earned on the sheet:** a successful Observation, Tech, Medical Aid, Connections, Manipulation or Insight roll offers `🔍 Earn a Discovery Check` in the result's next-steps block (Solo only), banked and spent on the Board. The board **awards nothing** — a clincher (or a suspect on 6 connections) offers **★ Promote to a hypothesis**, so the case still closes through the book's own Hypothesis Check. `rollColumn`/`rollGrouped` moved from `solo.js` into `rules.js` so both screens share one implementation. **Three real bugs found by driving it headless, all fixed:** the card-level Connect button was passed straight to `btn()` and received the click event as its `from` argument ("Sundefined is already connected…"); `named()` was a `const` declared below the render body that calls `boxList()`, so it hit its TDZ and blanked the panel (the same fault class as the earlier `doneChip` bug); and "Let the board decide" neither persisted the link nor honoured a failed `connect()`, so a duplicate link was reported but never saved — `matrixRoll` now takes an `accept` predicate and skips forward past any box the connection may not land on. | Owner: "Can you incorporate the mystery crafter into the system without losing any of the current features" | `npm test` → **131 pass / 0 fail**. Nine new unit checks pin the house-aid labelling and the no-word-table promise, gap-free discovery ranges with boundary totals, the die ladder, connection legality/symmetry/removal, the 20-box cap, the 6-connection clincher, outcome degradation, and that `DISCOVERY_SKILLS` are real skills read by `roller.js`. Smoke drives the whole loop at 360px: add rolled + typed boxes, connect by pick list and by board roll, a Discovery Check, a forced clincher, promote-to-hypothesis landing in Leads, the sheet earning a check (and not offering one for Firearms, nor with Solo off), and "Start a fresh case" wiping the board. Zero console errors, zero overflow. Two harness fixes came with it: the board test now forces the die so it covers both the landed-on-a-box and the past-the-last-box branches (a 1-in-6 flake caught it), and `npm test` runs its files with `--test-concurrency=1` — three parallel Chromium instances were starving the service-worker test's 20s waits. | brp-v50 |
| 2026-07-29 | **Case Board walkthrough (user request).** The feature shipped with per-card "How to use this" notes, but no start-to-finish guide. `src/tutorial.js` gains a **5th panel, Case Board** — `Setup · Solo · Case Board · At the Table · Cheat Sheet` — holding: what the aid is and that it is **not canon**; a **10-step walkthrough** (turn Solo on → open a case → first boxes → interpret and pin → connect what you can justify → earn checks on the sheet → spend one → watch the connection counts → promote to a hypothesis → housekeeping); the **Discovery Check outcome table rendered from `DISCOVERY_OUTCOMES`**, band for band; how to read each outcome (including the degrade rule); a **rules-at-a-glance** card; a **worked Shift** end to end; and habits. Per §10.2 every number comes from `data-house.js` — box cap, clincher threshold, D100, the die ladder, and the earning skills (via `skillName`) — so correcting the aid corrects its documentation. The Solo panel's summary card now points at the guide instead of duplicating it, and both cross-panel buttons work in either direction. The board itself carries **📖 Step-by-step guide**, which opens the tutorial *on that panel*: the tutorial's remembered-panel key moved to `core.js` as `TUTORIAL_KEY` and `solo.js` passes the board an `openGuide()` (no new import in `board.js`, so no router cycle). **One bug caught by driving it:** the import edit for `data-house.js` silently no-op'd against a stale anchor, so the panel threw `H is not defined` and rendered blank — found on the first headless run, not by reading the diff. | User: "Create a tutorial on how to use this feature. Step by step guide." | `npm test` → **132 pass / 0 fail**. The new check asserts the five pills, that the walkthrough's steps are numbered in order with no gaps, that the rendered outcome bands equal `DISCOVERY_OUTCOMES` exactly, that the cap/threshold/dice text matches the live data, that nothing leaks `undefined`/`NaN`, both panel-switch buttons, zero overflow at 390px, and that the board's guide button lands on the Case Board panel even when the tutorial was last left on Setup. | brp-v51 |
| 2026-07-29 | **Countdown Timer reset left the "done this Shift" marker standing (user-reported).** `✕ Reset` set `st.timerDie` back but never cleared `shiftFlags.countdown`, so the card kept showing **✓ done this Shift** after a reset and the next roll asked "already done this Shift — roll again?". A reset is an **undo**, so it now clears the flag, drops that card's stale result slot, and returns the die to `ESCALATION_STEPS[0]`. The button label also read a hardcoded `"D6"` (§10.2) and now names the first step of the ladder from `data-solo.js`. | User: "The reset timer for shift don't work. Still shows 'done this shift' when I reset" | `npm test` → **133 pass / 0 fail**. The new check drives it through the real UI: forces a miss (die escalates D8→D10, chip appears, flag true, result slot present), presses Reset, and asserts the chip, the flag, the slot and the die are all back — then rolls again and asserts no confirm prompt appears. Also pins that the label is built from the data. | brp-v52 |
| 2026-07-29 | **Solo notes: one reset that means it (owner request).** Removed **✕ Clear notes** — with two buttons it was never clear which one you wanted, and the narrow one is the less useful. **⟲ Start a fresh case** now clears the whole case rather than most of it: it already wiped notes/oracle log/leads/checklists/timer, and now also clears **`st.results`** (the per-card inline result slots on *every* tab — the gap behind "all roll results"), the **global `RollLog`** (owner ruling: the sheet's and Home's roll-log cards read empty afterwards too), `Combat` and `Chase` (a fight or chase left over from the closed case), the Case Board, and the Shift counter + once-per-Shift markers; it then opens on the **Case** tab. It **never touches a character** — Health, Resolve, points, inventory, injuries, the Downtime cadence and journal entries are all sheet state — and preferences (auto-pin, log scope) survive as they are not case data. The confirm dialog now states both halves of that. GM-screen state is out of scope: it is not a solo tab. | Owner: "Remove the 'clear notes'… 'Start a fresh new case' — clear everything in all the solo tabs… all roll results… all pinned entries. But don't change character sheet" | `npm test` → **132 pass / 0 fail** (the old two-button test was rewritten and the narrower board-wipe check folded into it). The check seeds state on every tab plus the board, an active fight, an active chase, a global roll-log entry and a character with real data, then asserts the Clear-notes button is gone, all fourteen pieces of case state are cleared, and Health, Promotion Points, `shiftsSinceDowntime` and the journal are untouched. | brp-v53 |
| 2026-07-29 | **Solo flow audit (§11) — 8 findings, none fixed yet.** Drove a full solo case headlessly (390px) and measured the loop rather than reading it. **Verified seamless:** the pill chain Case→Shift→Scene→Leads→Wrap→Shift is complete with exactly one primary next-step per panel; the panel choice survives navigation and reload; sheet and tracker rolls auto-mirror into the case notes; End the Shift / Take Downtime drive the real character; once-per-Shift actions soft-gate; no panel dead-ends or errors with no character present; zero console errors across the loop. **Findings (work-list):** (1) every skill roll leaves the screen — Scene step 4 ends in "Open sheet to roll →", and returning resets scroll 1893→0, although `openSkillRoll(ch,key,onDone)` is a standalone modal Solo could open in place; (2) none of the three outbound jumps (sheet ×2, combat) has a return path — bottom nav only; (3) the Hypothesis Check computes its ±PP and never applies it (forced crit: result "+5 PP", character 0→0) while the next tab's Shift buttons do drive the character; (4) the award checklists count ticks but never total or apply them ("move the totals onto your sheet"), though Humanity = ticks and PP = gains − losses are fully derivable; (5) vitals, the Shift number and the Downtime-limit warning render on the **Shift** tab only — not on Scene, where damage and stress actually land; (6) a banked Discovery Check is invisible outside the Board tab, and the sheet's earn button names Solo ▸ Board without offering a jump; (7) a fired Countdown Event dead-ends in prose with no "frame a scene about it" step; (8) Notes is the only panel with no next-step. Following only the primary buttons skips the Board — intentional, since a house aid must not sit in the canon chain. | User: "Is there a seamless flow of gameplay for solo? Audit." | Headless drive of all 7 panels with and without a character, the full primary-button chain, all three outbound jumps, a forced Hypothesis crit, and status visibility measured per panel. No code changed. | n/a (audit only) |
| 2026-07-29 | **Solo flow: all 8 audit findings fixed.** (1) **Scene rolls in place** — a skill select + **⚄ Roll · ⚔ Attack · ⚖ Opposed** on the "Roll it out" card call `openSkillRoll`/`openWeaponPicker`/`openOpposedSkillRoll` directly, so the most-repeated action in solo play no longer costs a round trip to the sheet and your place on the page (the last skill rolled is remembered in `st.lastSkill`). (2) **Return paths** — the sheet and the combat tracker each carry **← Back to the solo case** while Solo Mode is on. (3) **The Hypothesis Check pays out** — it computed ±PP and never applied it; a one-tap confirm ("did that end the case?", which is the book's own condition) now applies it via a new `applyPoints()` floored at 0. (4) **The award checklists total and apply** — the card shows `Humanity +2 · Promotion +2 −1 = +1` and an **✔ Apply to \<name\>** button writes both and clears the lists; it no longer says "move the totals onto your sheet". (5+6) **One status strip above the sub-nav on every panel** — name, ♥/◈ against their maxima, Shift number, Downtime cadence (warning-coloured at the limit), the timer die, and a tappable **🔍 n** when Discovery Checks are banked; previously vitals and the Downtime warning existed on the Shift tab only, which is not where damage lands. The sheet's earn button also gained **Spend it on the Board →** (`SOLO_KEY` moved into `core.js` so `roller.js` can target a solo tab). (7) **A fired Countdown Event follows you** — held as `st.pendingEvent`, it renames the Shift panel's next-step to "The event interrupts — play it out →" and opens Scene with an **Interruption** card carrying the event text, a pin, and ✓ Played it out; ending a Shift or starting a fresh case clears it. (8) **Notes gained a next-step** back into the loop. | User: "Fix everything" after the solo-flow audit | `npm test` → **133 pass / 0 fail**. One new check drives all eight through the real UI at 390px: the strip on all 7 panels with its numbers, the 13-skill select + three roll buttons with the hash never leaving `#solo`, the earn→Board jump landing on the Board tab, both back-links, a forced crit paying +5 PP on the character, the awards line and its application (+1 PP / +2 Humanity, lists cleared), the pending event through trigger → renamed next-step → Interruption card → cleared, the Notes next-step, and zero overflow. Also fixed a pre-existing race in `update.test.mjs`: it asserted against the old execution context while the update's reload was in flight ("Execution context was destroyed") — it now waits for the navigation and a complete document first, and passed three runs in a row. | brp-v54 |
| 2026-07-29 | **Newcomer audit (user: "how idiot proof is it?") — fixes applied across every screen.** Drove the app from a wiped install as someone who has never read the rulebook or played a solo RPG. **Findings:** (1) the cold Home screen was six equal tiles with no starting point, and **Solo Mode is off by default**, so a solo player never discovered the mode existed; (2) the vocabulary the whole app speaks — push, bane, Broken, Shift, Downtime, oracle, hypothesis, Base Dice, prey/pursuer — was defined nowhere; (3) the wizard demanded ten screens of decisions with no basis for making them; (4) the character sheet is thirteen sections deep and explained none of them (Solo/GM had gained "How to use this" notes, the sheet and tracker had not); (5) the combat tracker and the chase card assumed you knew what an initiative card or a "prey" was. **Fixes:** a **first-run "Start here" card** on Home (read the walkthrough → turn Solo Mode on in one tap, which surfaces the Solo tab immediately via `navigate()` → create a character), self-retiring once a character exists and dismissable; a **`GLOSSARY`** of 27 terms in `data.js`, indexed first in the Rules Library and open by default, so searching "push" explains pushing instead of returning a weapon; **⚄ Roll me a whole Blade Runner** in the wizard (`quickBuild()` rolls nature/archetype/years/attributes/skills/specialties/memory/relationship/identity, legal by construction — key attribute B+, key skills C+, exact budgets, Replicant STR/AGI bonus — and lands on Review so nothing saves behind your back); **"How to use this" on all 13 sheet sections**, on the combat tracker (the five presses of a fight, in order) and on the chase card; and plain-language Settings toggle copy ("Playing on your own, with no one running the game?"). | User asked for a careful audit of how usable the app is with no prior knowledge, applied to all functions | `npm test` → **136 pass / 0 fail** (3 new checks: the cold-start path end to end including the Solo tab appearing and the rolled character passing both creation validators; guidance present on every sheet section, the tracker and the chase card; the glossary leading the Rules Library with a usable definition of "Push"). Drove a fresh install at 390px: Home → toggle → wizard → quick build → Create → sheet, zero console errors, no overflow. | brp-v55 |
| 2026-07-29 | **"What is this?" — the tutorial now starts before the rules (user request, closing the last newcomer gap).** Every other panel assumed the reader knows what "narrate a scene" means; someone who has never played a roleplaying game had nothing to stand on. New first panel in `tutorial.js` (`panelBasics`), and the **default panel for a fresh install**: *What a roleplaying game is* (you play one person, you describe rather than move pieces, dice settle only what is uncertain, nobody wins, it takes as long as it takes) · *What this app does for you* (sheet, dice, and — solo — the referee's job; it will not imagine the scene) · *One turn of play, start to finish* (a six-beat worked example: picture the room → say what you do → roll only if in doubt → read the dice → say what it looks like → repeat) · *If you are playing on your own* (you are both sides of the table; ask the dice only what you have not already decided; say yes to what you roll; write it down), ending with buttons into Setup and the solo loop. Deliberately carries **no rules vocabulary at all** — the glossary and cheat sheet pick that up one panel later. | User: "Yes fix that" — the app never explained what a roleplaying game is | `npm test` → **137 pass / 0 fail**. The new check asserts the panel leads the sub-nav and is the default on a fresh install, that its four cards are in order, that it hands off to Setup, and that none of the six jargon terms it exists to precede ("Base Dice", "Resolve", "Broken", "Countdown", "Hypothesis", "Promotion Point") appear anywhere in it. Drove a wiped install at 390px: tutorial opens on the panel, no overflow, zero console errors. | brp-v56 |
| 2026-07-29 | **Solo case creation was missing tables the book names (user-reported).** The Solo book gives four ways to open a case; two of them point at tables that were only reachable from the **GM screen**, which a solo player never turns on — so the generator stopped short. Added to Solo ▸ **Case**: (a) **Case Table 3 (Main NPCs)** in the Core Case File Generator — 🎲 Main NPC and ⚡ Full cast (D3+3), the same rolls `gm.js` has, because "Use the Case File Generator" cites Tables 1–4 and the app only offered 1, 2, 4 and 6; (b) a new **"Flesh out the case"** card for the book's "seek inspiration" method — ⚡ Someone involved (sphere + trait + skill level + human/Replicant), 🎲 Where it starts (Location), 🎲 Cipher; (c) a collapsed **"More Core case tables"** inside it — Clue (Ch09 Table 5), Sector location (Table 4 detail, with a sector picker), Final Confrontation (Table 7) and Mood (Table 8), all previously GM-only. Open states persist (`st.moreOpen`). No new data: every table already existed in `data-solo.js`/`data-gm.js` — this is reach, not extraction. | User: "some parts missing from the solo case creation process. Some tables were not rolled" | `npm test` → **138 pass / 0 fail**. The new check pins the full set the book names (briefing ×4 + origin, Core Theme/Assignment/Main NPCs/Sector/Twist, and the inspiration tools), then clicks all **19** rolls on the tab and asserts each renders a result in its own card with no `null`/`undefined` holes. Drove it at 390px: 19/19 render, no overflow, zero console errors. | brp-v57 |
| 2026-07-29 | **Whole-app reachability audit — data the player could not get at (user request).** Diffed every `export const` in the five data files against every reader in `src/`. **Eight tables had no reader at all:** `ATTR_LEVEL_DESC` / `SKILL_LEVEL_DESC` (the plain-language grades — the sheet showed only "C d8"), `BLAST_POWER` (explosives and vehicle weapons are rated by it), `TIME_UNITS` (how long a Round and a Shift are), `NPC_BUILD` (how to stat someone on the fly), `NPC_SKILL_DEFAULT`, `DISTINCTION_THRESHOLD` (while `gm.js` **hardcoded "Five or more"** — §10.2), and `AVAILABILITY` (a flat list superseded by `AVAILABILITY_TIERS`). **Fixes:** the sheet now reads "C d8 · Average" and lists the skill grades; the Rules Library gained Blast Power, the time scale, and three "Building an NPC" entries; the GM Prep panel gained **📋 How to stat an NPC**; Solo's NPC card names the default proficiency; the awards card reads the threshold from the data; the duplicate `AVAILABILITY` was deleted. **Also closed a reach gap the scan cannot see:** the whole Solo Mode oracle was searchable nowhere — the Rules Library now indexes a **Solo Mode** group (42 entries: Scene Check, Question Check, Critical Success, Scene Categories, NPC skill/tactics, the Countdown Timer, the Hypothesis Check and the four ways to open a case), so a player can look up "Scene Check" without turning Solo Mode on. | User: "audit for any missing elements not present for the user to use" | `npm test` → **139 pass / 0 fail**, including a new unit check that fails if ANY `export const` in `data*.js` has no reader in `src/` — the guard that keeps extraction and UI in step. Drove it at 390px: attribute rows read "C d8 · Average", the five searches (blast power / scene check / building an npc / one round / hypothesis check) all hit, the GM NPC-build card renders; zero console errors. **Still open, reported not fixed:** vehicles are Rules-Library-only — the chase tracker never asks which vehicle you are in, so Maneuverability, Hull and Armor and `VEHICLE_WEAPONS` have no play surface; and an Explosive Charge cannot be placed at a chosen Blast Power. | brp-v58 |
| 2026-07-29 | **The last two unreachable mechanics: vehicles in a chase, and placed explosives.** (a) **Vehicles were reference-only** — `VEHICLES` and `VEHICLE_WEAPONS` rendered in the Rules Library and nowhere else, so a car or Spinner chase ran on nothing but the range track. A non-foot chase now carries a **vehicle per side**: pick it, and the card shows Maneuverability / Hull / Armor, gives Hull steppers, rolls **🎲 Driving at that vehicle's Maneuverability** (`openSkillRoll` gained a `maneuver` override instead of always defaulting to C), and offers **⚔ Vehicle weapon** — a FIREARMS roll whose damage (weapon + 1 per extra success) lands on the *other* side's Hull, with a wreck notice at zero. State: `vehicles{prey,pursuer}` + `hull{prey,pursuer}` in `brp:chase` (§7). (b) **Placed explosives could not be used at all** — the weapon picker listed only `thrown` explosives, and an Explosive Charge carries the damage *range* "2–4" rather than a number, so even reaching one fell through to "special effect". Added a **Placed charges** group and `resolveBlastPower()`: choosing A/B/C resolves damage and Crit Die from `BLAST_POWER` before the attack rolls, on both the sheet and the tracker. | User: "fix everything" — the two items left open by the reachability audit | `npm test` → **141 pass / 0 fail**. Two new checks drive it: a ground chase where a Civilian Ground Car and a Spinner show their real stats, the Spinner's Driving roll reads *Maneuverability d10*, and a forced-max Autocannon burst takes the pursuer's Hull to 0/4; and an Explosive Charge picked from **Placed charges**, resolved at Blast Power A (Damage 4 · Crit d12) and rolled through to damage. | brp-v59 |
| 2026-08-29 | **Converge pass (audit prompt A).** Ran `npm test`, fixed, repeated; stopped on two consecutive green runs with no source change. **One finding, and it was the suite lying:** the run reported `pass 78 / fail 0` while **63 checks silently skipped** — `node_modules` had been reclaimed with the container, so `playwright-core` was missing and every browser-driven check took the graceful-skip path. Node's runner exits 0 on skips, so the whole browser layer read as a pass. Root cause: a skip is indistinguishable from a pass in TAP output. Fixed by `announceSkip()` in the new `tests/harness.mjs` — each browser suite now prints `!! NOT RUN — <reason>` plus the count of checks that did not execute, and §10.10 makes that a standing rule. | Audit prompt A | `npm test` twice: **141 pass / 0 fail / 0 skipped**, no source change between. Skip banner verified by forcing `CHROME_PATH=/nonexistent`. | n/a |
| 2026-08-29 | **Reachability lens (audit prompt C) — 12 + 13 + 6 + 5 findings, all closed.** New `tests/reachability.test.mjs` drives the real app over **25 surfaces** (every route plus every solo/GM/tutorial panel), clicking every visible button with localStorage snapshotted and restored around each click, and reports **every** finding per run. **R1 (12):** ten exports were reachable from nothing — `APP_NAME`, `clamp`, `rollDice`, `totalSuccesses`, `totalBanes` (`core.js`), `rollOnArray`, `dieForLevel`, `isBetterOrEqual`, `valueLevel` (`rules.js`) and `resultModal` (`ui.js`, orphaned when the chase moved to inline result slots); five of them were referenced *only by their own unit tests* — implemented, tested, wired to nothing. All deleted, tests updated. **R2 (13):** `flavorField` put its `<label>` beside the input instead of associating it, so **six identity/notes fields on the sheet had no accessible name at all** (now `for`/`id` + `aria-label`); the portrait upload took its name from the 🕵 emoji inside its own label; the solo pills and the Cipher button were named by bare jargon — `segmentNav` now takes a `hint` and `btnNamed()` gives a spoken name that still contains the visible label. **R4 (6):** empty states that named no control — the roll log (now per-screen via `rollLogCard({ emptyHint })`), the combat tracker, the journal, specialties and critical injuries all now quote a control that is on that screen. **R7 (1):** finishing the wizard navigated to **Home**, so a cold start never landed on the thing it had just built — now `navigate("sheet")`; the quick-build toast also named a button ("Finish") that does not exist ("Create Blade Runner"). **Lens corrections found while running it:** the static check could not see `$`/`$$` (word boundaries do not apply to `$`), R4's capture stopped at the first full stop — cutting off the sentence that names the control — and R9 demanded a default action from 60-button pickers. | Audit prompt C | `npm test` → **151 pass / 0 fail**. The lens runs to zero twice and prints its coverage boundary (25 surfaces, R1–R9, and eight things it deliberately does not see) on every clean run. | brp-v55 |
| 2026-08-29 | **A case now has a beginning, a middle and an end (owner report: "i still dont know how to start playing… sustaining play and ending the game well").** The third one was not a documentation gap — the app had **no ending**: nothing anywhere closed a case, the Wrap tab ended a *Shift* and looped back to the streets, and the only thing that finished a case was **⟲ Start a fresh case**, which deleted it. So ending a case and destroying its record were the same action. **Beginning:** with no case open the Case tab leads with a three-step on-ramp — **⚡ Open a case** rolls the full briefing, asks for a name, records the assignment, and drops you on the Shift tab (or **✍ Open a blank case** when you already know the case). **Middle:** with a case open the tab shows **Case #N — title**, the assignment, the Shift reached, open leads and board size, and one *Pick up where you left off* button; the status strip now names the case instead of just counting Health. **End:** **✔ Close the case** (on Case and on Wrap) asks who did it and how it ended, computes the Shifts taken and the Promotion/Humanity earned by diffing the character against `openStats` recorded at opening, writes a dated summary into the notes, and files it. **Closed cases are kept in their own store (`brp:cases`, §7) that "Start a fresh case" never touches** — a campaign now leaves a record, and an old file is the seed for the book's "follow a thread" method. Tutorial gains **A case, start to finish** — the three moments, including what "the case is over" actually means (a Hypothesis Check settles the question; a dead trail is also an ending, filed unsolved). | Owner could not start, sustain, or end a game | `npm test` → **152 pass / 0 fail**. The new check drives the whole lifecycle: the three-step on-ramp, opening (numbered, named, assignment kept, briefing in the notes, landing on Shift), resuming (the card names the case, the Shift and the open leads), closing (culprit prefilled from the leads, 4 Shifts, +5 PP from a 2→7 swing, summary in the notes), and that a fresh-case wipe leaves the filed case standing. Two existing sweeps were widened: a generator that opens a dialog before it can finish now counts as having shown a result. | brp-v56 |\n
| 2026-08-31 | **Guided play — the app now plays the game with you (owner, twice: "i still dont know how to start playing… needs to be idiot proof… just directly play straight from the app").** The tabs were a toolbox; nothing ever said *what to do*. New `src/play.js` + a **▶ Play** first pill, now the default Solo panel: one card at a time, plain English, two to four concrete choices, no tables and no jargon. It drives the official machinery — three real places off the Location tables, the Countdown check narrated as you travel, a Scene Check for the danger, genuine skill rolls with the push offered in plain words and its cost applied, Imagining Clues for finds, **Case Table 3 for named people** (a suspect is "Nombeko Koslovski — Politician, argumentative", not "Youthful Warfare contact"), and the book's **Hypothesis Check** when you accuse: a suspect's rating starts at `HYPOTHESIS.newRating` and upgrades one step per piece of evidence, which is the printed procedure. Everything found is written into the notes as it happens; solving pays out and files the case. It holds **no rules and no state of its own** (`st.play` is just which question is on screen) so the other tabs still work mid-case. **Home is now one press** — ▶ Just start playing turns Solo Mode on, routes to the wizard if there is no character, else opens Play; the old read-first three-step setup is demoted behind a collapsed "I'd rather set it up myself", because the report was from someone too lazy to read it. `rollMainNpc` lifted to module scope in `solo.js` so both screens share it. **Bug found in build — the third of its kind:** `rollPlaces`/`poolFor`/`upgrade` were `const` arrows declared below the stage dispatch that calls them, so the panel hit a TDZ and rendered blank; all are now hoisted `function` declarations, as the earlier `doneChip` and `named()` faults should have taught. **Lens correction:** the reachability cold-start clicked a control inside a collapsed `<details>`, so its hook timed out — it now requires `:visible`. | Owner could not start playing after two rounds of documentation | `npm test` → **153 pass / 0 fail / 0 skipped**, reachability lens clean over 26 surfaces. The new check drives a whole case through the guided panel: one choice with no case, three places offered, arrival in one press, four concrete actions, a find written to the notes unprompted, a named suspect, a failed roll offering the push and Resolve actually dropping, the accusation paying Promotion Points, and the closed case filed with its culprit. | brp-v60 |\n
| 2026-09-08 | **Installed the `solo-rpg-playtester` agent** (owner-supplied) at `.claude/agents/solo-rpg-playtester.md`, checked into the repo so it travels with the project rather than living in one machine's user config. It is a **playtest** lens, not a code lens: it learns the game from the app itself (rules data → in-app tutorial → spec, writing a six-heading brief first), builds a label-driven Playwright driver whose commands persist state between invocations, then either **AUDITs** (seeded page RNG *plus* a separate driver PRNG for branch choice, ≥3 seeds, non-zero exit on a stall) or **PLAYs** (decides in the fiction, writes prose each beat, finishes properly so end-of-session economy fires). Its finding classes are ranked by how disabling they are — a stall, a fiction dead end, a described capability with no control, a silent state change, a lie in the record — and it is explicitly barred from reporting code quality, which the existing suites own. No app file changed, so no cache bump. | Owner supplied the agent and asked for it to be installed | `npm test` → **153 pass / 0 fail / 0 skipped**; the file is frontmatter-valid (`name`, `description`, `tools`) and 211 lines copied verbatim. The first run of this pass reported `pass 78 / skipped 75` — `node_modules` had been reclaimed with the container again, and the §10.10 `!! NOT RUN` banners are what made that visible rather than passing as green; `npm install` restored it. | n/a (agent definition — nothing shipped) |
| 2026-09-09 | **Exhaustive playtest audit (`solo-rpg-playtester`, AUDIT mode, seeds 2/11/23) — 15 findings, none fixed.** Verdict: **a solo session plays start to finish on every seed with zero console errors** — cold start → quick-built Blade Runner → case → travel → rolls/pushes → clues → named suspects → accusation → case filed with its points, clicking only what the app offers (seed 23 closed on a critical success; 2 and 11 failed the accusation, lost PP and correctly continued). Findings, most disabling first: (1) **a Broken combatant cannot be attacked** — every target list filters `health > 0` (`roller.js` 857/952/1012), so ranged, full-auto spill and opposed melee all lose the target, and with every enemy down the attack dialog has no Target section yet still prints damage and a crit with nowhere to apply them; the §3.7 "damage on an already-Broken combatant forces a crit" path exists only via the card's `−` stepper. (2) **A dying NPC is invisible in the tracker** — a lethal crit renders identically to a cosmetic one, with no interval and no Death save/Stabilize controls, while the PC sheet shows both. (3) **A dead Blade Runner keeps playing** — the DECEASED banner names the wizard but offers no control, skills still roll, and Solo happily opens a new case for the corpse. (4) **`▶ Play` changes vitals with no record** — `play.js` rolls dice itself instead of through `roller.js`, so no guided roll reaches `RollLog`, and its `endShift` skips the `record()`/toast the Wrap tab uses, so passing the Downtime limit costs 1 Resolve silently. (5) **"Follow a thread" never reads `brp:cases`** — it writes a blank template while the filed cases sit in the same card. (6) **Chases ignore a wrecked vehicle** (toast only, still offers Driving) and **"Caught" fires one step past Engaged**, so the threshold the card prints does nothing. (7) **The record overstates a failed hypothesis** — `applyPoints` floors at 0 but the notes and case file still say −3. (8) The award checklists are `<details>` that collapse on every tick. (9) Case Board results render into the loose bucket, so they appear under Case/Shift/Leads/Wrap too. (10) `logRoll` runs before any push, so an unpushed failure is logged as carrying a bane. (11) The briefing is appended to the notes before the "Name the case" dialog is accepted. (12) Offline, Settings sits on "Connecting to cloud sync…" forever. (13) Two controls the app tells you to use are not buttons (the tracker's initiative `<span>`, Solo's unlabelled question-odds `<select>`). (14) The wizard ships an unnamed character — Identity's `Next ›` is enabled with every field blank. (15) Minors: a Replicant at 0 PP is never told a Baseline Test is due; no gate on searching one location 11 times; two generated suspects shared a name. **Not covered:** GM screen, Firebase/multiplayer, blow-by-blow combat (armor dice, spill, aiming consumption, ambush order), PWA/update/theme, keyboard & screen-reader passes, exhaustive data sweeps, migration/quota/two-tab. | Owner: "Run this agent to cover all the functions in the app. Be exhaustive." | Label-driven Playwright driver in the scratchpad (page `Math.random` seeded and fast-forwarded across invocations, branch choice from a separate driver PRNG, state on disk per seed); repo untouched, no app source changed. | n/a (audit only) |
| 2026-09-09 | **All 15 playtest findings fixed.** **(1) A Broken combatant can be attacked** — the three target lists in `roller.js` filtered `health > 0`, so ranged, full-auto spill and opposed melee all lost a downed adversary and the attack dialog printed damage with nowhere to put it; the filters are gone and a target chip reads "♥0 Broken". **(2) A dying NPC is legible and treatable** — a combatant card now states `lethal — <interval> save` and carries **Death save (STAMINA)** and **Stabilize (MEDICAL AID)**, driven by a new `rollCombatDeathProcedure()` that mirrors the sheet's procedure (failure marks the combatant dead and, for a PC, their sheet; a successful stabilize raises Round→Shift then ends the saves). **Found while there:** `openCombatSkillExecute` called `nextSteps(ch, …)` with no `ch` in scope — a ReferenceError on every tracker skill-roll result — now `rc.pc || null`, and `nextSteps` tolerates a null character. **(3) A dead Blade Runner is inert** — `blockIfDead()` gates all four `roller.js` entry points, guided play shows an end-of-the-line card instead of handing out cases, the status strip and the Characters roster mark the death, and the DECEASED banner carries **＋ New Blade Runner** / **Switch character**. **(4) Guided play keeps a record** — `play.js` logs every roll (skill, push, Countdown, Hypothesis) to `RollLog` as `source: "solo"`, says in the notes and a toast what a push cost, and its `endShift` now runs the Wrap tab's `record()`/toast so passing the Downtime limit is no longer a silent −1 Resolve. **(5) "Follow a thread" reads `brp:cases`** — it opens a picker of the filed cases and seeds the note with the case number, title, assignment and how it ended. **(6) Chases:** a wrecked vehicle is a state (badge, log line, Driving and Vehicle-weapon disabled), and **Caught fires at Engaged** (`distIdx <= 0`, the threshold the card itself prints) with a card offering the free attack. **(7) The record stops overstating** — `applyPoints` floors at 0 and now returns the swing it actually applied; the hypothesis note, the guided accusation, the awards line and the toast all quote that. **(8)** Award checklists remember their open state (`st.checkOpen`) so a tick no longer closes the list. **(9)** The loose result bucket is **per tab** (`__panel:<panel>`), so a Board result rolled from a dialog no longer appears under Case/Shift/Leads/Wrap; the legacy shared bucket is dropped on read. **(10)** `outcomeSummary(succ, banes, pushed)` — an unpushed 1 costs nothing, so it is no longer logged as a bane (the same in the on-screen outcome line). **(11)** The briefing is written to the notes only after the case is named, in both the guided panel and the Case tab. **(12)** `initSync` marks a failure (with a 12s timeout on the SDK import and the anonymous sign-in) and Settings says the app is offline and offers **Try again**, instead of "Connecting to cloud sync…" for ever. **(13)** The tracker's initiative card is a real `<button>` with an accessible name; the Solo question-odds `<select>` has one too. **(14)** The wizard gates Identity on a non-empty name (updating the Next button in place, so the caret is not stolen mid-word). **(15)** A Replicant at 0 Promotion Points gets a **⚠ Baseline Test due** chip in the status strip; a worked-out location demotes its four actions and promotes "Go somewhere else"; generated people re-roll a duplicate name. | Owner: "Fix all" | `npm test` → **165 pass / 0 fail / 0 skipped** (78 unit + 87 browser). Twelve new checks, one per finding: a Broken target offered by name, a dying NPC's save controls, a dead character rolling nothing and being marked everywhere, a guided roll reaching the roll log with no phantom bane, the thread picker naming a filed case, a wreck that survives a re-render with Driving disabled plus the Caught card at Engaged, a 1-PP character losing exactly 1 on a failed hypothesis, a checklist still open after a tick, a board result absent from four other tabs, a cancelled name prompt leaving no briefing, the offline account panel, the name-gated wizard, and the Baseline chip. | brp-v61 |
| 2026-09-09 | **The two bugs the fix pass turned up, closed properly.** Both were fixed inside the previous change but only one carried a regression check, and one of them existed twice. **(a)** `openCombatSkillExecute` rendered its result with `nextSteps(ch, …)` and had no `ch` in scope — a ReferenceError on **every** skill roll started from the combat tracker (the sheet's own rolls pass a real character, which is why nothing caught it). Fixed to `rc.pc || null` with `nextSteps` tolerating a null character; a new check now rolls Observation for an NPC in the tracker and asserts the result renders with no console error. **(b)** The shared `__panel` result bucket — a roll fired from a dialog has no owning card, and every panel read the same key, so the result appeared under all of them. `solo.js` was made per-tab in the same pass; **`gm.js` had the identical defect and was not touched**. It is now `__panel:<panel>` there too, with the legacy shared key dropped on read, and a check asserts a Prep result stays off Play/Fight/Wrap. | Owner: "Fix the two extra bugs found" | `npm test` → **167 pass / 0 fail / 0 skipped**. Two new checks, one per bug. | brp-v62 |
| 2026-09-09 | **All 9 findings from the PLAY-session journal fixed.** The playtester played a full case (Chaya Hoff, "Rainfall", 4 Shifts + Downtime, closed on a critical Hypothesis Check) and reported friction rather than faults; every item is closed. **(1) Guided play now feeds the surfaces it drives** — it kept the case to itself, so the Board read *"Empty board"* and Leads *"No active hypotheses"* while `▶ Play` privately tracked both, and the tester re-typed eleven boxes by hand. Each kept clue and named person now becomes a Case Board box (the clue linked to the suspect it points at), each suspect a Leads hypothesis at the panel's own rating (`playId` ties the two), a disproved accusation drops its lead instead of leaving it at full rating, and an investigative success offers **🔍 Bank a Discovery Check** — previously the Board's economy was unreachable from the default panel. **(2+5) The chase rolls the NPC's maneuver where the chase is** — the card offered a *Prey maneuver* row with no way to roll one while the deciding table sat three taps away on Solo ▸ Scene; both the chase card (Solo only) and the Scene card now roll **one side at a time**, so the pinned note can no longer claim a move the other side never made. **(3)** ▶ Get me a case **shows the briefing first** (assignment/relevance/complication/hook, with *Take the case* / *Give me a different one*) and asks for a name only on acceptance; the Case tab's prompt now carries the briefing text in the dialog. **(4)** Attack log labels named the attacker twice (`Chaya Hoff · Ranged … — Chaya Hoff`) and never the target — now `Ranged <weapon> → <target>` and `Close combat <weapon> → <defender>`, with the character column still naming the attacker. **(6)** A closed case undercounted what it paid: the `openStats` diff read zero for a case whose Humanity was spent on a skill step before closing. Schema **v5** adds `state.spent{pp,humanity}` (incremented by the specialty, skill-raise and Promotion-Point purchase flows — never by a penalty), and `closeCase` adds the spend delta back. **(7)** Declining a push left the push offer standing as the current situation — the card now says the line of enquiry came to nothing. **(8)** The creation draft is persisted to `brp:wizard` on every paint and restored (merged over a fresh draft, so a shape change cannot crash it), cleared on finish and on cancelling out of step 1 — ten screens of decisions used to vanish if a phone backgrounded the tab. **(9)** The travel card stopped telling you *"There is no wrong answer"* on Shift 4: with a suspect it names them, after Shift 1 it points at what you turned up. | Owner: "Fix all" after the PLAY session | `npm test` → **175 pass / 0 fail / 0 skipped**. Nine new checks, one per finding: the board and leads filled by guided play with the clue linked and the lead dropped on a failed accusation, the chase's per-side NPC roll and its one-column pin, the briefing on screen before any prompt, an attack log line naming the target, a case paying 5 Humanity with none left in the pocket, a refused push clearing its offer, a quick-built draft surviving a reload at step 10, and the Shift-4 travel card naming the suspect. Three existing checks moved with the code: the schema check to v5 (plus spend back-fill inside a legacy `state`), the guided-play walk through the new briefing card, and — a real fault the fix exposed — `router.js` called `renderWizard(m, { restart: true })` on **every** navigation, so a draft could not have survived a reload even with persistence; the restart is gone and the wizard clears its own draft on finish or on backing out of step 1. | brp-v63 |
| 2026-09-10 | **All 15 findings + minors from the CHORUS play session fixed.** **(1) Guided play now rolls the engine's dice** — `▶ Play` built a bare `[attributeDie, skillDie]` pool, so the panel aimed at beginners silently discarded their own character sheet; `roller.js` exports `skillPool()` (the sheet's own auto-advantage maths, Aiming consumed, notes returned) and `play.js` calls it, reporting *"Your condition counted: Cracked skull: −1"*. Its push now keeps successes as the engine does, and is not offered when nothing can re-roll. **(2) The chase knows what an NPC is** — both sides rolled the player's character, offered them the player's key memory and allowed a push the book forbids; each side is now marked **Your character / An NPC**, an NPC rolling the vehicle's Maneuverability + its `NPC_SKILL_LEVEL` dice inline, unpushable, labelled as such (`npcSide`/`npcLevel`/`npcRoll` in `brp:chase`). **(3)** Damage landing on a Broken combatant now offers **☠ Roll the forced critical injury** — the rule was announced in a toast with no control anywhere. **(4)** Death was one press with no way back: the DECEASED banner carries **↺ Undo — that was a misclick** behind a confirm. **(5)** `matchWeapon` tested the whole *"A or B"* gear string, so a fuzzy rule hit the back half and armed the Corporate Killer with a pistol from neither option; a choice is now split and matched half by half. **(6)** The opposed-melee counter-hit used `weapons[0]` — a slung rifle's *ranged* Damage — and now picks a melee weapon (or bare hands) and names it. **(7)** A combatant's own condition chips never fed their own attack; `selfCombatMods()` reads Aiming, Prone and crit-injury disadvantages from the card, and Aiming is spent by the shot. **(8)** The tracker's weapon picker gained **Thrown / explosives** and **Placed charges**, so a charge can be resolved *at* somebody. **(9)** `pushable()` now requires a die that can actually re-roll — an all-1s pool changed nothing and charged its banes again. **(10)** A lethal `shift`-interval wound owes a save every Shift and nothing ever asked: the sheet's Investigation/Downtime Shift and the Premium-purchase Shift prompt it, and Solo's Shift buttons warn and write it into the notes. **(11)** Opening a case clears the closed case's leads, once-per-Shift markers and pending event. **(12)** A case opened by the Core Case File Generator files with its rolled assignment (`st.coreAssignment`). **(13)** A once-per-Shift heal at full vitals is refused instead of burned. **(14)** *"A Shift to arrive"* now costs a real Shift on a Premium purchase, won or lost. **(15)** Full auto splits its extra successes — each is **either** +1 damage to the primary **or** one spilled elsewhere, the primary figure dropping as you assign, friendly targets marked. **Minors:** the archetype-free build no longer advertises a name-roll button it cannot render (and says ⚄, not 🎲); Scene's roll card no longer claims rolls happen elsewhere; the Board's Connect message distinguishes "nothing to connect" from "already fully connected"; the close-case control reads **✔ Close the case (solved or cold)**; Board suspects are named people off Case Table 3, not trait blobs; a dead NPC is refused as dead, not Broken; the character journal reads oldest-first like the notes and the log; awards and applied Promotion swings are written into the case notes; and blur-to-save restores focus to the element Tab was moving to. **Not fixed, deliberately:** a vehicle wrecked in a chase stays sellable in inventory — the chase's vehicle picker is scratch state, not an inventory link, and wiring them would make the chase mutate the sheet. | Owner: "Fix all" after the CHORUS session | `npm test` → **188 pass / 0 fail / 0 skipped**. Twelve new checks, one per major finding plus a minors sweep: an injured character's guided pool losing a die, an NPC chase roll at its own level that opens no player dialog and says it is never pushed, the forced-crit button, an undone death, a gear choice arming from its own options, an all-1s failure offering no push, a Shift prompting the save it owes, a new case dropping the old leads while keeping the generated assignment, a heal refused at full Resolve, a Premium buy moving the cadence, a spill taking its success off the primary's damage, and named board suspects + journal order. Three existing checks were corrected: two forced every die to a 1 and then asserted a push was offered — which is now precisely what the engine refuses — and the chase test caught a real slip in this pass, where the edit that added the who-is-driving chips replaced the vehicle `<select>`'s append instead of preceding it. | brp-v64 |
| 2026-09-30 | **UX/UI audit + Phase 1 of the visual redesign — foundation.** Audit (read-only): 6 defects, measured contrast, 49 headless screenshots; owner took 27 decisions (§5.1). Phase 1 ships the foundation. **Defects fixed:** (D1) the app-bar background ended on a hardcoded `rgba(16,21,29,.85)`, so in light mode the title was ~1.1:1 — now tokens only; (D2) `--accent`, `--surface-2`, `--font-mono` were read and never defined (the solo status link and the board tags lost their colour) and `--magenta` was defined and never used — all defined, magenta given the house-aid role; (D3) `theme-color` was fixed dark — `applyTheme()` now copies the resolved `--bg`; (D4) toasts sat at a hardcoded `84px` and covered content — `--nav-h` is measured by `router.js` (ResizeObserver); (D5) `<main>` was `aria-live`, so every re-render re-read the page — a dedicated `#live` region + `announce()` in `ui.js`; (D6) 8 sub-nav pills clipped silently — edge-fade mask and the active pill scrolled into view. **Contrast:** light amber/cyan were 3.37/3.90 on panel and every boundary was ~1.4:1 — new palette passes AA for all nine text roles on bg/panel/panel-2 in both themes and `--line-strong` ≥3:1. **System:** full token layer (8 font sizes replacing 24, 4px spacing replacing 81 values, 5 radii replacing 10), self-hosted fonts (`fonts/`, OFL), seven colour roles, "noir by day" light theme, Dark/Light/System theme control, atmospheric texture + card top-highlights, themed selects/checkboxes/scrollbars/disclosure chevrons, focus ring on every interactive element, 44px touch targets on coarse pointers, the five tag components and five micro-label classes consolidated at CSS level, Settings grouped into inset sections, the app bar ~52px and no longer sticky, dice wear their type (`dieNode()`: silhouette + size tag + spoken label). | Owner: "Audit. How to improve on the UX and UI? And aesthetic even more pleasing." → "Full: new visual language" | `npm test` → **194 pass / 0 fail / 0 skipped**. New: 3 unit checks (no undefined custom property; every text role AA and boundaries 3:1 in both themes; no hardcoded app-bar colour, reduced-motion present, every shipped font declared and in the app shell) and 3 smoke checks (theme tri-state incl. live System re-resolve and `theme-color`; toast clears the nav, app bar not sticky, active pill in view at 360px; die markup + label). The a11y smoke check now asserts the mount is NOT live. Headless sweep of 9 routes × 2 themes at 390px: zero errors, zero overflow. | brp-v65 |
| 2026-09-30 | **UX Phase 2 — SVG icon sprite; no colour emoji anywhere.** ~330 glyph occurrences across 11 modules (🎲 ⚄ ⚔ 📌 ▶ ✕ …) rendered as platform-dependent colour stickers that ignored the palette. New `src/icons.js`: 47 original stroke icons in one inline sprite. Rather than rewrite every label, `el()` in `core.js` maps each glyph in `ICON_GLYPHS` to its symbol when the glyph stands alone or leads/trails a label, keeps prose arrows ("D8 → D10") as text, and strips glyphs from spoken attributes and `<option>`s (★ → "(key)"). Nav glyphs, the empty-portrait 🕵, the ● / ○ equip toggle and the ♥ / ◈ vitals all became icons. **Follow-on fixes:** the Case Board's rolled and written "＋ Clue/＋ Suspect" buttons differed only by glyph, so they got distinct spoken names ("— rolled from the tables" / "— written by you"); the sheet's Acquire-gear button used ⚖ while its own guidance said 🛒 — now 🛒; Solo/GM Reroll matched its button by raw `textContent`, which would break for results saved before this change — both sides are now normalised with `stripGlyphs()`. **Bug caught in build:** the icon/text spacing fix first trimmed every text child, which glued "Blast Power A — Damage 4" into "Blast Power A—Damage 4" — only a child that carries an icon is trimmed now. | Owner decision: full sprite, every emoji replaced | `npm test` → **196 pass / 0 fail / 0 skipped**. ~110 test matchers moved from glyph-prefixed labels to plain names (glyph-anchored names now use `exact: true`), glyph-prefix detection in two sweeps now keys on `.i--dice/.i--bolt`. New: a unit check that every glyph maps to a drawn symbol and every symbol is reachable, plus `stripGlyphs` behaviour; a smoke sweep of all 10 routes + 13 Solo/GM panels asserting no label glyph renders as text, the sprite is mounted, and plain children keep their spacing. | brp-v66 |
| 2026-09-30 | **UX Phase 3 — layout.** **Sheet:** 14 equal sections and ~10,400px at 390px became a priority stack — Vitals (Resources folded in) · Conditions · Attributes + Skills · Inventory — over one **More** expander (Specialties, Critical Injuries, Recovery, Advancement, Roll Log, Journal, Identity) whose open state persists in `brp:sheet`; a live injury or breakdown is lifted into the stack; `paintGuidance()` now reads every heading in a folded card so Vitals+Resources and Attributes+Skills keep both sets of notes; the character name is the page's `<h1>`. **Guidance:** a new `guidance` setting (default ON, the only toggle that is) and a header chip on the sheet/Solo/GM hide or show every "How to use this" note through a root attribute. **Solo/GM:** the intro card that cost ~320px on every panel is gone — a visually-hidden `<h1>`, a tools row (auto-pin + guidance), and a dismissable first-visit one-liner (`introLine()` in `ui.js`, `st.introSeen`); the ▶ Play card now starts above the fold at 390px. **Home:** the duplicate title became a hidden `<h1>` and a one-line tagline; a hero card (portrait/person icon, vitals, *Open sheet*, *Pick up case #N* when a solo case is open) over a 3-column icon tile grid (4 at desktop). **≥900px:** 104px left rail nav, content up to 1120px, the sheet / multi-card Solo-GM panels / the More body flow into two columns with framing elements spanning both; toasts and the wizard footer re-anchored for the rail. Attribute cells use an auto-fit grid so names never truncate in a half-width card. | Owner decisions Q4, Q8, Q13–Q16, Q21, Q27 of the UX audit | `npm test` → **200 pass / 0 fail / 0 skipped**. New: the sheet's stack order, what sits behind More, More closed on a new device and remembered once opened, an injury joining the stack, folded guidance; the guidance switch hiding every note across screens and coming back, the intro card gone and the one-liner gone after a tab switch, the Solo `<h1>` intact; the Home hero and icon tiles; and at 1280px a left rail on six routes with no overflow and a two-column sheet. The smoke harness seeds `brp:sheet.moreOpen` so existing checks keep reaching the sections behind More. | brp-v67 |
| 2026-09-30 | **UX Phase 4 — components.** **Roll dialog:** result opens with a summary line, the push states its cost on the button in every push flow (skill, opposed, procedural, attack, tracker), automatic modifiers are green/red tags, the stepper reads as one joined control, and every dialog's last action row is a sticky footer. **Dice motion:** new dice tumble (own LCG, never `Math.random`), land in order, flare/flash; kept dice after a push stay still (`WeakSet` of dice already drawn); the outcome fades in after they land. **Roll log:** `logRoll()` now stores `dice` (11 call sites), rows get outcome markers and mini dice, and pin/remove moved behind one 44px ⋯ whose menu is `position: fixed` so the scrolling list cannot clip it. **Notes:** `notesView()` in `ui.js` — read view by default, *Edit notes* for the textarea, storage unchanged. **Pickers:** `modal({ sheet, search })` — Choose a weapon, Combat attack, Acquire gear, Sell, Learn a specialty, Add adversary, Follow a thread and Connect are bottom sheets below 700px; the first five searchable; a touch screen does not get its keyboard popped by focusing the search. **Combat:** compact rows (Health bar, armor, Dying/Broken/Dead in the summary), turn row auto-open + scrolled + ring, `openRows` for rows opened by hand, a dying row never folds. **Wizard:** labelled stepper with jump-back, `budgetMeter()` (`role="meter"`), `whyNot()` under Next (kept live while typing a name). **Rules Library:** sticky bar with search + result count + category chips, `<mark>` highlights, `stats` key/value grid for weapons, reading pane ≥900px. **Board:** suspects/clues in two columns with SVG connection curves (`drawLinks()`), a clincher meter, link chips, magenta house-aid cards. **Play:** breadcrumbs, numbered choices with chevrons, 1–9 keyboard shortcuts (not while typing or under a dialog), slide-in. **Bugs caught in build:** (1) the panel and result-slot entrance animations replayed on every re-render (every roll re-renders) — now only on a tab change (`panel--enter`) and the newest slot (`result-slot--fresh`); (2) the scripted `dice:` insertion cut the tail off a one-line button handler in `roller.js` (`paint(); } }, "⚄ Roll")))`) — caught by the syntax check and restored, then every edited line was diffed against the original; (3) a collapsed combat row hid a dying NPC's death-save controls — dying rows now never fold. | Owner decisions Q12, Q17–Q20, Q23–Q26 and the dialog/motion answers | `npm test` → **210 pass / 0 fail / 0 skipped**. New checks: the roll dialog (tumble happens, lands, never calls `Math.random`, summary, push cost, settled faces match their labels, a locked 1 does not re-tumble); the timeline log (markers, mini dice, ⋯ ≥44px opens the actions); notes read/edit round-trip; a searchable bottom-sheet picker anchored to the bottom edge; compact combat rows incl. dying-never-folds and the new-turn ring; the pip pulse; the wizard stepper/jump-back/meter/why-not; Rules Library chips, marks, stat grid and reading pane; the Board's two columns, one curve per connection and the meter's segment count from `CLINCHER_CONNECTIONS`; the guided card's numbers and keyboard shortcut. Two existing checks moved with the code (open the thug's folded row; read play choices without the number). | brp-v68 |
| 2026-09-30 | **UX Phase 5 — verification + the four audit items left.** Built the remaining recommendations: the **Characters** list shows faces (or the person icon), vitals pips and an *Active* tag with `aria-current`; the sheet's **skills sit under their attribute** heading (with that attribute's die) and the per-row attribute is hidden; **empty states** (`.empty`) carry a faint dashed mark beside the sentence that names the control, on the tracker, board, roster, specialties, inventory, injuries, journal and every roll log; **vitals steppers** are thumb-sized. **Verification sweep:** all 10 routes + 8 Solo + 5 GM panels at 360 / 390 / 1280 × dark / light — **126 renders, zero page errors, zero console errors, zero horizontal overflow**, 84 screenshots reviewed. **Bug caught by the sweep:** the new Characters rows stacked face-over-text because `.list__row` (declared later) won the cascade over `.char-row` — the rule is now `.list__row.char-row`. **Harness honesty (§10.10):** the smoke suite's `!! NOT RUN` banner still claimed **51** checks when the file registers **116** — it now counts its own `test(` calls plus the route loop, so the number can never drift again. Spec wording corrected: amber marks the primary action per *flow* screen, and per card on the Solo/GM toolbox panels (which is how they already rendered). | Owner decisions Q28 (phase 5 = verify) + audit items 21/24/29/33 | `npm test` → **211 pass / 0 fail / 0 skipped**, twice, no source change between. New check: roster row layout/face/pips/`aria-current`, five skill groups with no repeated attribute, a ≥44px vitals stepper, the dressed empty tracker. | brp-v69 |
| 2026-09-30 | **Zoom locked (owner question: "Why can zoom in and out").** Two causes: nothing set `touch-action`, so quick repeated taps on a button (the vitals −/+, Reroll, Next turn) triggered the browser's **double-tap zoom**; and the viewport tag allowed **pinch zoom** on purpose. Typing was not a cause — every field is 16px, the size below which iOS zooms on focus. Owner chose to stop both, after being told this fails WCAG 1.4.4 and that iOS ignores `user-scalable=no`. So: viewport `maximum-scale=1, user-scalable=no` (Android/Chrome), `html { touch-action: pan-x pan-y }` (drops pinch and double-tap zoom while keeping scroll in both directions, including the horizontal chip rows), and `lockZoom()` in `main.js` cancelling `gesturestart/change/end` for iOS Safari. Recorded in §5 as a deliberate deviation. | Owner decision | `npm test` → **212 pass / 0 fail / 0 skipped**. New check asserts the viewport lock, the computed `touch-action`, and that a dispatched `gesturestart` is cancelled. | brp-v70 |
| 2026-09-30 | **UX round 2 — audit + R1 (fixes & chrome).** Second audit on populated states (open case, board, leads, a fight) found: hypothesis text squeezed to ~70px by four buttons; four icon buttons on every board box; an uneven add-button wrap; **End combat** full-width orange right under Next turn; ~190px of Solo chrome (tools row + 2-line strip + clipped pill row); up to four amber buttons per panel with the real next step half-width at the foot of a 2,800px page; setup cards still shown with a case open; text-wall tutorial. Owner took: neon monoline art, all four graphics sets, one HUD line + 4×2 tabs, one amber + sticky next bar, all UX additions, rain on in dark. **R1 ships:** one-line HUD with a ⋯ (auto-pin, guidance) and the name linking to the sheet; the 4×2 tab grid below 420px; `.next-bar` on the 11 next-step rows (Case's appears once a case is open — before that the on-ramp's *Open a case* is the next step); 12 in-card primaries demoted to the roll style; Leads rows stacked with named ▲/▼/✕; `rowMenu()` extracted from the roll log and reused per board box; the Roll/Write add grid; End combat moved after the combatants; Case setup folded while a case is open. | Owner: second UX audit, "Go, all phases" | `npm test` → **214 pass / 0 fail / 0 skipped**. Two new checks: the HUD's height, no separate tools row, all 8 tabs visible in two rows, exactly one amber button on the panel pinned above the nav, a lead's full-width text, both tools behind ⋯; the folded Case setup, End combat ≥80px from Next turn, and Connect + ⋯ per board box. One existing check opens a box's ⋯ before pinning. | brp-v71 |
| 2026-09-30 | **UX round 2 — R2 identity graphics.** New `src/art.js` (in the SW shell): `emblem(key)` — seven distinct archetype motifs in one hexagon frame plus a free-form one; `natureMark()` — fingerprint / iris; `portraitPlaceholder(name)` — a coat-collar silhouette in one of five role colours chosen by a stable hash of the name, with initials; `ringGauge()` — one arc segment per point. Wired into the Home hero (rings replace the ♥/◈ pips there; PP/¥ get badge/coin icons), the sheet header, the roster rows, and the wizard's nature and archetype choices (grid layout with the art on the left). New sprite icons `badge`, `coin`, `hand` on the resource counters. **Bugs caught by screenshots:** `.choice` (declared later) overrode the art choice's grid, `.sheet__portrait { display: block }` threw the placeholder's initials into a corner, and the header wrapped the name under the portrait once the guidance chip joined it — fixed by specificity, an explicit grid on placeholders, and a full-width tools row under the face and name. The icon-reachability unit check now also accepts a symbol named as a string in `src/` (the resource icons are chosen by name, not glyph). | Owner: all graphics sets, neon monoline | `npm test` → **215 pass / 0 fail / 0 skipped**. New check: every archetype has a distinct emblem, nature marks by class, a stable placeholder colour, initials, a ring with one segment per point and a spoken label, the hero's rings/emblem/mark, three resource icons, the name beside the face. | brp-v72 |
| 2026-09-30 | **UX round 2 — R3 case & board graphics.** `art.js` gains `rangeTrack()`, `timerLadder()` and `stamp()`. Solo ▸ Case: the open-case card wears a `CASE #N` folder tab; closed case files carry a SOLVED / COLD stamp (SOLVED when a culprit is named, COLD for "unsolved", "unknown", "no one"). Solo ▸ Board: cork texture (both themes), rotated index cards, a magenta pin on each. Combat: initiative cards drawn as playing cards (40×54, still a real button). Chase: a distance track under the round line. Shift: the escalation ladder under the timer die. **Bug caught by the new check:** the playing-card rule lost to the later `.combatant__init` rule of equal specificity, so the "card" rendered 44×44 — now `.combatant .combatant__init`. | Owner: all graphics sets | `npm test` → **216 pass / 0 fail / 0 skipped**. New check: the folder tab text, SOLVED then COLD in filing order, every ladder step with the current one lit, a taller-than-wide initiative card, and the chase track's label, lit stop and both markers. | brp-v73 |
| 2026-09-30 | **UX round 2 — R4 atmosphere.** Rain: `#rain` layer created at boot, two masked streak layers at different speeds, shown only when the resolved theme is dark, `Settings.rain()` is on (new toggle, default ON per the owner) and motion is allowed. `skyline()` in `art.js`, appended to the app bar (invented towers, a beacon, a ship light). Boot splash in `index.html` (mark draws on; `dismissSplash()` fades it after the first render; `pointer-events: none` so an early tap can never be swallowed). Title glow-in (dark only). Glitch-in on crit/breakdown badges; DECEASED as a rotated double-ruled stamp. Shaded dice (lit edge, dark foot, drop shadow). **Install icons:** `icon.svg` was declared `any maskable` — a rounded-corner icon under a mask gets cropped; now PNG 192 / 512 (`any`) + a full-bleed maskable 512 rendered with Chromium, all in the manifest and the SW shell. | Owner: atmosphere set, rain on in dark | `npm test` → **217 pass / 0 fail / 0 skipped**. New check: rain shown in dark, hidden by the toggle, in light and under reduced motion; the skyline; the splash gone or non-interactive; every manifest icon fetches 200 and is in the offline shell, one of them maskable. | brp-v74 |
| 2026-09-30 | **UX round 2 — R5 explainers.** `art.js` gains `dicePoolDiagram`, `pushDiagram`, `loopDiagram`, `rangeBands` (dice drawn with the roll dialog's own die markup); the tutorial places them under the Cheat Sheet's *Rolling* and *Combat* cards (`withFigure()`) and in *The solo loop* (`steps(…, figure)`), all numbers and names read from `data.js` / `SOLO_SEQUENCE`. Empty states: per-kind icon masks. Toasts: kind icon (new `info` sprite symbol). Sheet sub-section dividers: neon gradient rule. **Caught in build:** range labels truncated to "ENGA…" at 360px (uppercase + ellipsis) — now mixed case and wrapping; the loop's arrowhead sat on node 1 — now placed on the ring between the first two stops and rotated to the tangent. Content unchanged. | Owner: round-2 audit, delivery R5 | `npm test` → **218 pass / 0 fail / 0 skipped** (first run caught `--i` read without a CSS definition — now defaulted on `.bands__band`). New smoke check: three Cheat Sheet figures with thresholds and bands equal to the data, a loop with one node per `SOLO_SEQUENCE` step, the empty-list mask, and the three toast icons; 360px dark + light sweep of both tutorial panels, zero errors, zero overflow. | brp-v75 |
| 2026-09-30 | **UX round 2 — R6 feel & flow.** Settings: `haptics` (on), `diceSound` (off), `textSize` + `TEXT_SIZES`, `applyTextSize()`; Appearance gains a Text size control. `ui.js`: `feel()` (vibration patterns + WebAudio clatter), `undoToast()`, `openShortcuts()` + `bindGlobalKeys()` (`?`, `[` `]`, `/`), `bindSwipe()`, `bindOfflineChip()`; wired in `main.js`. `roller.js` buzzes on fresh dice and on applied damage. Undo replaces instant/confirmed removal for inventory items, combatants and board boxes (box returns with its links). Route change fades `#screen` in (opacity, `backwards` fill). Owner asked for View Transitions; built as a CSS fade instead because `startViewTransition` renders the new DOM asynchronously, which would delay every navigation's DOM. **Bugs caught in build:** (1) the combatant Undo referenced `state`/`mount`, which exist only inside `renderCombat` — the Remove button threw and did nothing; now `Combat.get()`/`lastMount`. (2) **Pre-existing since R3:** a board box's ⋯ menu rendered off-screen (x −24, y 1150) because the rotated index card is the containing block of its `position: fixed` menu — the card now straightens while its menu is open. (3) The same menu opened under the bottom nav on a low box — `rowMenu()` now flips upward above the nav. | Owner: round-2 audit, delivery R6 | `npm test` → **219 pass / 0 fail / 0 skipped** (first run: the reachability lens R3 caught the shortcut dialog with no button to leave by — now has Close; the theme check read every `.segmented__opt` on Settings and saw the new Text size options — now scoped to the Theme group). New smoke check in its own touch-enabled context: a roll vibrates (≥2 patterns) and not with Haptics off, no AudioContext while Dice sound is off; inventory/combatant/board Undo restore in place (the box with its links); the board menu on screen and above the nav; `]`/`[` step tabs, `?` lists shortcuts, a left swipe steps a tab; 130 % text = 20.8px root with no overflow on sheet/solo/settings; offline chip shows while scrolled and hides online. | brp-v76 |
| 2026-09-30 | **UX round 2 — R7 verification.** Sweep: 21 surfaces (8 routes + 8 Solo + 5 GM panels) at 360 / 390 / 1280 × dark / light, plus 360-dark and 390-light at **130 % text** — 168 renders, 84 screenshots reviewed. **Two real defects found, both fixed:** (1) the shared tag/chip base was `white-space: nowrap`, so a chip carrying table text overflowed — the sheet's once-per-Shift **Signature item (…)** chip pushed a 360px page 34–134px sideways depending on the rolled item (reproduced in 4 of 12 random builds at 130 %); chips and tags now wrap inside the line and every pill is capped at `max-width: 100%`. (2) On desktop the half-width Attributes card cut the names to "S" / "A" / "Intel…" / "Em…" because the grade word added in the reachability pass ("d12 · Extraordinary") shared the line — `.stat` is now a two-row grid (name, then grade + die). The boot splash is still fading 250 ms after a cold load in the sweep's screenshots; that is its designed 500 ms fade on a full reload, not a defect. | Owner: round-2 delivery R7 | `npm test` → **221 pass / 0 fail / 0 skipped** (first run caught a race in the More-remembered check: `<details>` fires `toggle` as a queued task and the test reloaded before the save — the test now waits for the saved preference). Two new checks, each shown failing without its fix: the longest `SIGNATURE_ITEMS` entry at 130 % on a 360px sheet, and no `.stat__name` truncated at 1280px / 100 % or 360px / 130 %. Sweep re-run after the fixes: zero page errors, zero console errors, zero overflow. | brp-v77 |
| 2026-09-30 | **UX round 3 — audit + one-batch build.** Audit of 21 screens × 2 themes + 15 populated states found: Solo/GM card titles rendered as 11px amber eyebrows under a second eyebrow (no real title); the notes roll-log empty icon overlapping its text (`.rolllog__empty` overrode the empty-state gutter); the Solo HUD cutting Resolve/Shift/timer off-screen at 390px; the GM header still an older tools row; three amber place choices on ▶ Play and 1–9 badges on touch; disabled amber buttons rendering muddy brown; settings as seven separate cards with feel toggles under *Play modes*; amber on switches and the guidance chip; *CASE #N* said three times on the open case; Remove beside Health on combat rows; the Shift card repeating the HUD; the chase card always expanded; the Rules chip row cut with no fade. **Owner took (13 answers):** icon-tile headers, corner watermark art, destination cards, cinematic roll result, LAPD ID card, all combat items, avatars everywhere, grouped settings, (i) guidance, two-row HUD, GM matching Solo, FAB + tap-to-roll + Ctrl+K + tab dots, all polish, one batch. **Built:** see §5.1 *Round 3* — `ui.js` `cardHeads`/`howNote`/`placeHow` + segment dots; `art.js` `badgeNumber`/`barcode`/`avatar`/`sceneArt`/`emptyScene`; new `src/quick.js` (quick-roll button + Ctrl+K palette, in the SW shell); `roller.js` `openSkillRoll(…, { quick })` and `data-count` on the outcome; `sheet.js` tap-to-roll with long-press and a ⋯ options button per skill; `combat.js` initiative strip, hit flash, dying pulse, Remove in `rowMenu`; `chase.js` setup folded behind *Set up a chase* (open state survives its own re-renders); `settings.js` toggles carry a `group`. **Caught in build:** long step chips ("Before the session") squeezed titles to one word per line — the chip moved under the title on a two-column grid; a first watermark attempt gave every card child `position: relative; z-index: 1`, which would have trapped each ⋯ menu inside its own stacking context — replaced by `isolation: isolate` on the card and `z-index: -1` on the art; the roll-count check assumed 4 successes from d12+d6 (it is 3) — it now compares with the count the dialog states. Content unchanged. | Owner: round-3 audit | `npm test` → **224 pass / 0 fail / 0 skipped**. Two existing checks moved with the design (GM auto-pin now behind the header's ⋯; the Solo HUD height bound 48→96px for two rows), 14 sheet skill clicks now use *Roll options for …* where the check needs the options step, and two chase checks open the fold first. Three new smoke checks: headers/(i)/two-row HUD with every cell on screen/GM HUD/grouped settings; destination cards with no amber, tap-to-roll straight to a result whose big numeral equals the stated count, options by button, quick-roll (13 skills, rolls, hidden in the wizard), Ctrl+K opening a Solo tab; ID-card badge = `badgeNumber(id)`, barcode, avatars on lead/suspect/NPC, panel art, tab dots, initiative strip order + tap-to-open, no Remove beside Health, hit flash, folded chase, empty-fight art. Sweep 360/390/1280 × dark/light + 130 %: 168 renders, zero errors, zero overflow. | brp-v78 |
| 2026-09-30 | **Play↔Case link fix (owner report: "When I start a case in play tab, I can also start another case in the other tab… they don't know that a case already exists").** Root cause: both tabs share `st.caseOpen`, but `openCase()` never checked for an open case (it overwrote it — the case was neither closed nor filed), the gut/thread seeds wrote a NEW CASE note mid-case, and ▶ Play's step state (`st.play`) was never reset when a case opened or closed elsewhere — a stale Dispatch offer could open a second case over the first. Fix: `ensureNoOpenCase()` in `solo.js` guards every opener with *A case is already open — Close it first / Keep working it* (close = the normal filed close); `openCase()` refuses an overwrite and returns false; `st.play` carries `caseNo` and is dropped when it does not match the open case, and both `openCase`/`closeCase` reset it. | Owner bug report | `npm test` → **225 pass / 0 fail / 0 skipped**. Legacy `st.play` with no `caseNo` is adopted by the open case (a saved Dispatch offer is not). New smoke check: a stale Play offer vanishes once the Case tab opens a case, Play shows that case, a seed on the Case tab asks first (Keep working it keeps it; Close it first files #1), a Play-opened case shows on the Case tab with `st.play.caseNo` tied to it, and closing on the Case tab resets Play. | brp-v79 |
| 2026-10-01 | **UX round 4 — one batch.** Defects: FAB over content and dialogs (now hides on scroll-down, on a `.next-bar` panel and under a dialog); toast ran off a 390px screen (`width: max-content` with a 460px cap); chase vehicle `<select>` ~150px tall (root cause: `.roll-select { flex: 1 1 200px }` inside the column-flex `.chase-veh`, so the basis became height); "Round 2" wrapping; Play's "Shift 3" in both crumbs and chip; board tools wrapping into three rows; active character not first; HUD row 2 with no separators; palette/quick-roll rows with no icons or key marks. Graphics: dice tray, countdown dial, case-closed stamp slam, place drawings on destination cards, mugshot suspects + evidence-tag clues, ID shimmer, neon title flicker, terminal toasts, Home skyline, watermark moved into the card head. UX: notes quick-add, Undo for leads and journal entries, sticky mini-vitals, palette recents. Layout: desktop Solo notes column (≥1280), Play capped at 720px, wizard review as an ID card. Also: a filed case whose culprit was left blank ("Never established") now stamps COLD, not SOLVED (`isSolved()` shared by the archive and the slam). | Owner: round-4 UX audit, "then one batch" | `npm test` → **226 pass / 0 fail / 0 skipped**. Two existing checks moved: the round-3 FAB check scrolls to the top first (the FAB now steps aside on scroll-down), and the R6 board-box Remove exposed a real stacking fault — an open ⋯ on a suspect was painted over by the clue column (`.board__group { z-index: 1 }` both) — now the group/box holding an open menu is raised. New smoke check covers every item above at 390px plus the desktop notes column at 1366px; the board-guide check now opens ⋯ first. Sweep: 84 renders, zero errors, zero overflow. | brp-v80 |
| 2026-10-01 | **Quick-roll button returns on its own.** After scrolling down the FAB stayed hidden until you scrolled back up, which strands it on a page you cannot scroll up much. It now also comes back after 2 s without scrolling (`FAB_IDLE_MS` in `quick.js`). | Owner: "Yes add" | `npm test` → **226 pass / 0 fail / 0 skipped**. The round-4 check now asserts away on scroll-down, back after 2.3 s idle, away again on the next scroll-down, back on scroll-up. | brp-v81 |
| 2026-10-01 | **UX round 5 — audit + one batch (visuals).** Audit of 40 screens found 7 defects: a ~70px blank band above the sheet's ID card (the hidden mini-vitals bar was `position: sticky` and kept its layout height), the panel drawing colliding with the Roll Log's count, the drawing reading as a pasted box on light paper, an empty cell beside Settings on Home, portrait initials across the face, ragged wrapped button rows, and no strings on a one-column Case Board. All fixed. Built (owner choices): generated noir portraits; ECG/waveform vitals; die-shape attributes, grade meters, stamped tokens, weapon silhouettes; case-file notes; floating change numbers; d6 pips, bounce and crit sparks; Shift clock (new `SHIFTS_PER_DAY = 4` in `data.js`, from TIME_UNITS — §10.2); lead dials; tutorial spot art + neon numerals; Rules section icons + glossary monograms; folder-stack case files; wizard timeline + die chips; skyline floor, passing Spinner light, light paper grain; five empty scenes; board strings on a phone. Text content unchanged. Meaning tables (owner request) drafted separately for review — not in this change. | Owner: round-5 UX audit | `npm test` → **227 pass / 0 fail / 0 skipped**. Two existing checks moved: round 4 now finds the Shift clock where the Shift drawing was, and `--sky-y` gets a CSS default (the custom-property check caught it). Sweep 84 renders, zero errors, zero overflow. New smoke check covers every item (portrait stability, initials in the corner, no band above the ID card, two signals and flat at 0, 4 die shapes, 13 meters with B = 3 lit, round tokens, inventory/picker weapon kinds, journal scene, a −1 float, d6 pips on a real roll, HUD/Shift clocks, a lead dial's label, typed notes, two folder tabs, a phone board string, tutorial spots + numeral with label text intact, rules icons + monogram, wizard timeline + 4 die chips, skyline floor dark-only, paper grain, no Home hole, no overflow, no errors). | brp-v82 |
| 2026-10-01 | **Meaning Tables — the second house aid (owner request; words owner-approved).** New `data-meanings.js` (6 tables × 2 columns × D100 = 1,200 original, setting-neutral neo-noir words, `HOUSE_AID`, `MEANING_DIE`) and `src/meanings.js` (`rollMeaning`, `meaningTables`, `meaningCard`, `openMeaningRoll`), both in the SW shell. Reach, as the owner chose: a house-aid card on Solo ▸ Scene and GM ▸ Prep; every table in Ctrl+K and the quick-roll sheet (dialog with Reroll and Pin to case notes, logged to the roll log); ▶ Play's *✦ Give me an idea* (Locations / Actions / Characters by moment, shown on the card and written to the notes); and rolled Case Board boxes keep their official name and gain a meaning-table `prompt` (Objects / Characters). The official Cipher is untouched. §1, §3.19, §6, §6.1, §7 (box `prompt`), §12 updated. | Owner: "I am thinking of generating a meanings table… specific for this game" → 7 answers → "good to go" | `npm test` → **229 pass / 0 fail / 0 skipped** (the GM panel-order check now expects the Meaning tables card on Prep). New unit check: six tables, both columns exactly D100 with no repeats, the file labelled HOUSE AID / original, and no canonical file or `data-house.js` holding any of it. New smoke check: the Scene card's six buttons and an inline Actions pair drawn from the table, the GM Prep card, Ctrl+K → Events dialog + Pin into the notes, quick roll's six rows under a house-aid heading, a Play idea on the card and in the notes, a rolled Board clue carrying an Objects prompt. The round-3 quick-roll check now counts skill rows by their dice icon. | brp-v83 |
| 2026-10-07 | **Linkage audit — every surface that shares state now shares it (owner: "are all the parts / tabs that need to be linked together linked?").** Seven gaps, all fixed. **(1) Countdown twice in one Shift (rules):** ▶ Play rolled its own check without marking the Shift, so the Shift tab could roll it again, and a check made on the Shift tab was re-rolled by Play — the book allows one per Shift. Play now marks `shiftFlags.countdown`, holds a fired event in `st.pendingEvent` (the Scene tab's Interruption), uses the Shift tab's result if it was already rolled, and clears the event on *Go in*. **(2) Sheet Shifts did not move the case:** the sheet's Investigation / Downtime / purchase Shifts advanced the character but not the case's Shift counter, markers or pending event — new `advanceSoloShift()` in `store.js` (Solo on, case open, the active character) does, and writes the line into the notes. **(3)** Play stayed "at" a place after the Shift ended on another tab — it now returns to *Where do you go?* and says why; Play's own Shift end also warns of an owed Shift-interval death save (it skipped `warnShiftSaves`). **(4) Leads ↔ Play:** a lead re-rated or deleted on Leads kept its old rating or stayed accusable in Play — Play reads ratings from Leads and drops a suspect whose lead is gone. **(5) Tracker ↔ sheet:** a PC combatant was a snapshot — push banes, heals, GM damage, Prone or a crit on the sheet never reached the fight (so the attack engine read stale conditions). `syncPcs()` re-reads Health, max, conditions, injuries and death from the sheet on every render; a PC's condition chip and a spent aim write to the sheet; the five tracker paths that wrote a PC (damage, spill, death save, stabilize, aim) write the sheet *before* committing. **(6) Chase caught (rules):** the free attack opened the player's full weapon picker whichever side they were on — the book gives it to the **pursuer**, Hand-to-Hand. An NPC pursuer now rolls it at its level; yours offers close-combat weapons only (`openWeaponPicker(…, { closeOnly })`). **(7)** Closing a case diffed the *active* character's points — switch characters mid-case and the file recorded the partner's. `caseOpen.charId` now names the case's detective. §10.12–13 record the owner's reporting rule and the shared-state owners. | Owner: linkage audit, "always make sure this app still faithful to rules" | `npm test` → **230 pass / 0 fail / 0 skipped**. New smoke check drives all seven: no second Countdown after the Shift tab's (timer unchanged, the Shift tab's event on the way), Play's check marking the Shift and the Scene interruption, a sheet Investigation Shift moving the case to Shift 2 and Play back to *Where do you go?*, a D10 rating and a dropped lead read from Leads, the tracker showing the sheet's 3/6 and Prone and writing In Cover back, both caught branches (NPC roll; close-only picker), and a case filed at Kaz's +2 with the partner active. | brp-v84 |
| 2026-10-07 | **Radical redesign — the app is the game (owner: "cluttered, too wordy, not enough graphics… intimidating… be as radical as possible"; then "follow all your recommendations").** Measured first (22 screens at 390px): ~250px of chrome above ▶ Play, 18–55 controls per Solo tab, 333 words on Scene, 5 amber buttons on a fresh Home, a 3,051px sheet with 92 controls, no large picture anywhere. Built, all 21 recommendations (the Visual-novel direction; the desk alternative was not taken): **(1)** four destinations — Case · Detective · Files · Menu (a bottom sheet for Home, Combat, Rules, How to play, GM, Settings); **(2)** Rookie/Veteran (`veteran`, default Rookie): the toolbox, HUD and vitals buttons step back for a Rookie; **(3)** ▶ Play as a visual novel — a slim bar with the Kit, a full-width picture per moment, one card, tiles; **(4)** new `src/scenes.js`: seeded original noir scenes (12 place kinds + 8 moments) and a made-up **city map** whose pins travel; **(5)** a cold-open Home and a hero with one next move (no tile grid); **(6)** the first case teaches itself through **one-time hints** (`hint()`, `brp:hints`); **(7)** a **dealt detective**: Deal me a detective, then a hand of eight cards each re-dealt on its own, legal by construction (`redeal()`, `quickBuild(lock)`); **(8)** portraits of witnesses and suspects set into the scene, finds as evidence tags that **fly onto the Case Board**; **(9)** **tappable game words** (`termify()` → glossary); **(10)** toasts as a **one-line ticker** at the top; **(11)** **Files** with a Case files tab; **(12)** **search-first Rules** (topic tiles); **(13)** the sheet as **four swipeable pages** (Status · Skills · Gear · Record) under the ID card, vitals side by side, skills as tiles, hand buttons behind *Adjust by hand*; **(14)** a **fight stage** — tap a rival to attack them with whoever is acting (`rollCombatAttack(…, { targetId })`); **(15)** the **dice moment** fills a phone screen; **(16)** **notes as a timeline**; **(17)** an optional **rain sound** (`ambient`); and copy cut throughout (Settings rows to a few words, play prose to a line or two). **Rules fidelity:** no mechanic changed — every scene, map pin and tile drives the same engine calls as before (the map pins call the same `goTo()`; the dealt hand re-runs the book's tables; the fight stage only pre-selects a target the attack already offered). **Caught in build:** the art's entrance scaled it past the viewport for 300ms (a horizontal-overflow failure) — now opacity only; a clip-path typewriter cut multi-line titles mid-word — now per-letter spans (text whole in the DOM); the cold-open scene sliced into blobs in a tall box — now a wide band; a board ⋯ menu placed before its card straightened — re-placed over two frames; the mini-vitals bar ignored a Vitals card scrolled off *sideways* (another sheet page). | Owner: radical UX/UI rethink | `npm test` → **231 pass / 0 fail / 0 skipped**; 84-render sweep (360/390/1280 × dark/light) zero errors, zero overflow. 13 existing checks moved with the design (nav labels, Home hero, sheet pages, rules topics, the fight stage's tap, settings groups, play prose; the FAB check now takes its scroll distances from the page's own height — a fixed 1100px flaked once on a shorter sheet page), and one new check drives the whole redesign: the cold open, the four destinations, a dealt hand re-dealt five times and still legal, the scene with no tabs, a hint with a tappable word retired by Got it, the one-line ticker, a pin per place and a pin that travels, the Kit and back, Veteran's tabs, timeline marks, Files, topic tiles, the fight stage pre-selecting its target, and a full-screen roll result. | brp-v85 |
| 2026-10-12 | **The journal is part of play (owner: "the gameplay and journalling link is not intuitive and strong enough").** Root cause: the find card *told* you to "say it out loud, then write it down" and offered nowhere to write — the notes were a tab away behind the Kit, and nothing you wrote ever came back into play. Now every find card carries a writing box (*What does it mean?* / *How are they mixed up in this?*; also a first look on arrival, *What happens?* on an event, *How did it go down?* on a solved case, which becomes the filed outcome); the line is filed with the find in the notes, on its Case Board box and in the notebook, and is read back on the next map and at the accusation. A **Notebook** button on the play bar opens the case as a notebook — suspects, evidence (and who it points at), your lines, add a line — and drives play: *Point new clues at them* picks which hypothesis new evidence upgrades, *Accuse* opens the accusation. Drafts survive a reload. No rules changed. | Owner report | `npm test` → **232 pass / 0 fail / 0 skipped**. New smoke check: lines kept with two people, in the notes and on their board box; the notebook count; refocusing from the notebook sends the next clue (and its hunch upgrade) to that suspect; a clue's line under its note; a notebook line in the notes and shown back; accuse from the notebook reads your line; a draft survives a reload; no overflow at 360px. | brp-v86 |
| 2026-11-28 | **Installed play-bots** (owner: "add the repo arti47/play-bots and install the play bots"). Ran its `init --game blade-runner --update`: `play-bots` pinned to `v1.0.0` in devDependencies, scripts `bots` / `bots:quick`, a starter adapter in `bots/adapters/blade-runner/`, `bots/reports/` + `bots/.drive/` gitignored, the project skill `.claude/skills/play-bots/`, and the **upstream `solo-rpg-playtester` agent** — it replaces the copy installed 2026-09-08 (same agent, newer revision: it can also seat a pass-and-play table). Two project fixes: `bots/package.json` (`"type": "commonjs"`) because the adapter uses `require` and this project is ESM — `doctor` failed without it; and `blockRoutes` for the Firebase SDK/auth/database hosts so bot runs never sign in to the live project. No shipped file changed. | Owner request | `npx play-bots doctor` all ✓; `npm run bots:quick` → solo **pass**, 13 actions, 0 findings; `npm test` → **232 pass / 0 fail / 0 skipped**. | n/a (dev-only) |
| 2026-11-28 | **Play bots ported to Blade Runner** (owner: "Port"; modes: solo + a GM-less table, owner's choice). **Tags:** invisible `data-bot*` attributes on the controls a player uses and the numbers a referee needs (§6 row) in `play.js` (each choice carries its act, the card its stage and readings — the Countdown dice and the Hypothesis Check dice are now kept on `st.play` as `lastCd` / `lastCheck` so the card can expose them), `roller.js` (every die's true face, the outcome, push/done), `sheet.js`, `wizard.js`, `router.js`, `screens.js`, `ui.js` (dialogs). Nothing a player sees changed. **Adapter:** `flows.js` (deal a detective from the cold open or Files, pass the phone, roll on the sheet with a push, and one beat of guided play per call: take a case, travel, roll, push or let go, keep a find with a written line, accuse, file), `referee.js` (from §3: step dice, 6+/10+, Base Dice and advantage, push keep-and-cost, derived maxima with Replicant/Tough/Hardened, Countdown fire/escalate, Hypothesis Check with the Promotion floor), `index.js` (modes, session script, invariants, drive hooks). | Owner request | `npm run bots:quick` → solo + p2-table **pass**, 0 findings; full `npm run bots` (base 353583211) → both **pass**, 368 actions: 10 cases opened, 8 filed, 18 accusations (successes and failures), 10 pushes, 23 trips with Countdown checks — all refereed clean. **The referee was shown to bite:** a temporary break (a guided roll needing 2 successes) failed the run with `rules: 1 success is a success, the app shows a failure`; reverted. New `tests/bots-referee.test.mjs` (2 checks) pins the referee to the rules. `npm test` → **234 pass / 0 fail / 0 skipped**. | brp-v87 |
