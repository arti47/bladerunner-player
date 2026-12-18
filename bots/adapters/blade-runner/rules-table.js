/* blade-runner rules table (adapter.rules) — one entry per rule the rulebook defines that this app
   automates. Written from the rulebook (Core Rulebook + Solo Mode; summarised in CLAUDE.md §3),
   never from the app's code. Page numbers come from the Stage A extraction notes (CLAUDE.md §0);
   where only the chapter is known, the cite says so and the page is listed as missing.
   status: checked = a ctx.verify / rulebook check exists · manual = can't be checked by a bot ·
   gap = not checked yet (why says what is missing).                                            */
const C = (ch, p) => `Rulebook — Core ${ch}${p ? ", p. " + p : ""}`;
const S = (p) => `Rulebook — Solo Mode${p ? ", p. " + p : ""}`;

module.exports = [
  // ---- Dice (Ch01/Ch03) ----
  { id: "dice.steps", rule: "Step dice: level A = D12, B = D10, C = D8, D = D6.", cite: C("Ch02 (Attributes)"), status: "checked" },
  { id: "dice.faces", rule: "Every die shows a face from 1 to its size, all equally likely.", cite: C("Ch03 (Rolling dice)", 32), status: "checked" },
  { id: "dice.success", rule: "A die showing 6+ is one success, 10+ is two; one success or more and the roll succeeds.", cite: C("Ch03 (Rolling dice)", 32), status: "checked" },
  { id: "dice.base", rule: "Base Dice = the attribute's die + the skill's die.", cite: C("Ch03 (Rolling dice)", 32), status: "checked" },
  { id: "dice.advantage", rule: "Advantage adds a die of the lower Base Die type; disadvantage removes the lower die; they cancel 1:1 and the net is at most one either way.", cite: C("Ch03 (Advantage and disadvantage)", 32), status: "checked" },
  { id: "dice.opposed", rule: "Opposed roll: most successes wins; a tie goes to the side being opposed; only the initiator may push.", cite: C("Ch03 (Opposed rolls)"), status: "checked" },
  { id: "push.failed-only", rule: "Only a failed roll may be pushed, and an NPC's roll never is.", cite: C("Ch01 (Pushing)", 16), status: "checked" },
  { id: "push.keep", rule: "A push re-rolls every die that is not a 1 and not a success; those stay.", cite: C("Ch03 (Pushing)", 33), status: "checked" },
  { id: "push.cost", rule: "Each 1 after a push costs 1 — Health on a STR/AGI roll, Resolve (stress) on INT/EMP; an unpushed 1 costs nothing.", cite: C("Ch04 (Damage and stress)", 71), status: "checked" },
  { id: "push.replicant", rule: "A Replicant suffers stress instead of damage on every push.", cite: C("Ch04 (Damage and stress)", 71), status: "checked" },

  // ---- The character (Ch02) ----
  { id: "derived.health-resolve", rule: "Health = (STR die + AGI die) ÷ 4 round up, Resolve = (INT die + EMP die) ÷ 4 round up; Replicant +2 Health, −2 Resolve; Tough / Hardened +1 each.", cite: C("Ch02 (Health and Resolve)"), status: "checked" },
  { id: "creation.years", rule: "Years on the Force sets attribute and skill increases, specialties and the starting Promotion die (Rookie 4/8/0/D3 … Old-Timer 1/14/3/D10); attributes start at C, skills at D; one attribute may drop to D for one more increase.", cite: C("Ch02 (Years on the Force)"), status: "checked" },
  { id: "creation.replicant", rule: "A Replicant is always a Rookie, gets one more attribute increase (STR or AGI) and starts with 1 fewer Promotion and Chinyen Point.", cite: C("Ch02 (Replicants)"), status: "checked" },
  { id: "creation.nature", rule: "Human or Replicant: D6, 1–3 human, 4–6 Replicant.", cite: C("Ch02 (Human or Replicant)", 28), status: "gap", why: "the deal hides the D6 it rolls; nothing on screen shows the face to referee" },
  { id: "creation.archetype-keys", rule: "The archetype's key attribute must be B or better and its key skills C or better; Cityspeaker and Skimmer are human-only, Doxie Replicant-only.", cite: C("Ch02 (Archetypes)", "39–51"), status: "gap", why: "the referee does not yet hold the archetype table (pp. 39–51); the sheet shows the archetype but not its keys" },
  { id: "creation.chinyen", rule: "Starting Chinyen = the archetype's Chinyen die + the Years modifier (Replicant −1, min 0).", cite: C("Ch02 (Archetypes)", "39–51"), status: "gap", why: "needs each archetype's Chinyen die from pp. 39–51" },
  { id: "replicant.reveal", rule: "A secret Replicant, once revealed: max Health +2, max Resolve −2, every push costs stress.", cite: C("Ch02 (Secret Replicant)", 28), status: "checked" },

  // ---- Combat (Ch04) ----
  { id: "combat.initiative", rule: "Initiative: cards #1–10, one each, act from the lowest; after the last card a new Round.", cite: C("Ch04 (Initiative)"), status: "checked" },
  { id: "combat.damage", rule: "A hit deals the weapon's Damage +1 per success beyond the first (in close combat, beyond the opponent's).", cite: C("Ch04 (Damage)"), status: "checked" },
  { id: "combat.opposed-melee", rule: "Close combat is an opposed roll: the winner hits even if the defender rolled successes; a tie is a miss.", cite: C("Ch04 (Close combat)"), status: "checked" },
  { id: "combat.armor", rule: "Armor rolls 2 dice of its rating; each success stops 1 damage; stopping it all also stops the critical injury.", cite: C("Ch04 (Armor)"), status: "checked" },
  { id: "combat.crit", rule: "Two successes (two over the opponent in close combat) with a Piercing/Crushing weapon is a critical injury: 1 Crit Die + 1 per further success (+1 Killer).", cite: C("Ch04 (Critical injuries)", 73), status: "checked" },
  { id: "vitals.floor", rule: "Health and Resolve never go below 0 (damage, stress, a GM's change).", cite: C("Ch04 (Damage and stress)"), status: "checked" },
  { id: "condition.aiming", rule: "Aiming gives advantage on the next single shot, then it is spent.", cite: C("Ch04 (Careful aim)"), status: "checked" },
  { id: "combat.full-auto", rule: "Full auto: advantage, +1 stress, extra successes may spill onto secondary targets.", cite: C("Ch04 (Full auto)"), status: "gap", why: "the tour fires full auto but nothing referees the spill split yet" },
  { id: "crit.instant", rule: "Crushing 12 and Piercing 8, 10, 12 kill outright.", cite: C("Ch04 (Critical injury tables)", 73), status: "checked" },
  { id: "death.save", rule: "A lethal critical injury forces a STAMINA death save each interval: failure kills, success lingers; a Broken character can't push it.", cite: C("Ch04 (Dying)", 75), status: "checked" },
  { id: "stress.critical", rule: "Broken by stress: roll one Empathy die on the critical stress table; a 1 also costs 1 max Resolve for good.", cite: C("Ch04 (Broken by stress)", 79), status: "checked" },

  // ---- Recovery (Ch04/Ch09) ----
  { id: "recovery.downtime", rule: "A Downtime Shift heals 1 Health (Replicant 2), +1 more with medical care, and 1 Resolve; it resets the Shift count.", cite: C("Ch04 (Recovery)"), status: "checked" },
  { id: "recovery.cadence", rule: "After 3 Investigation Shifts (Married to the Job: 4) without Downtime, each further Shift costs 1 stress.", cite: C("Ch04 (Recovery)"), status: "checked" },
  { id: "recovery.broken-alone", rule: "Broken and alone: +1 Health after a Shift.", cite: C("Ch04 (Recovery)"), status: "checked" },
  { id: "recovery.first-aid", rule: "First Aid: someone else's MEDICAL AID roll heals 1 Health per success.", cite: C("Ch04 (First aid)"), status: "checked" },

  // ---- Advancement (Ch07) ----
  { id: "advance.specialty", rule: "A new specialty costs 5 Promotion Points.", cite: C("Ch07 (Advancement)"), status: "checked" },
  { id: "advance.skill-step", rule: "Raising a skill one step with Humanity Points: D→C 5, C→B 10, B→A 15.", cite: C("Ch07 (Advancement)"), status: "checked" },
  { id: "advance.baseline", rule: "Baseline Test (INSIGHT): pass +1 Promotion; fail +1 Humanity, −1 Promotion, then warning → recalibration (−1 max Resolve, stress healed) → retirement.", cite: C("Ch07 (Baseline Test)"), status: "checked" },
  { id: "advance.pp-loss", rule: "Misconduct costs Promotion Points (never below 0).", cite: C("Ch07 (Promotion Points)"), status: "checked" },
  { id: "advance.awards", rule: "Session awards: each ticked Humanity item +1 Humanity, each Promotion gain +1 PP, each loss −1.", cite: S(), status: "checked" },
  { id: "advance.key-memory", rule: "The key memory gives advantage once per session (+1 stress if the roll still fails after a push).", cite: C("Ch02 (Key memory)"), status: "manual", why: "the app has no session boundary to count 'once per session' against; the player keeps track" },

  // ---- Gear (Ch08) ----
  { id: "gear.purchase", rule: "Only Premium, Rare and Luxury goods need a Connections roll; Incidental and Standard are simply bought.", cite: C("Ch08 (Purchases)", 204), status: "checked" },
  { id: "gear.buy", rule: "Buying pays the item's Cost in Promotion or Chinyen Points and adds it to the inventory.", cite: C("Ch08 (Acquiring gear)", 204), status: "checked" },
  { id: "gear.signature", rule: "Interacting with the signature item heals 1 stress.", cite: C("Ch02 (Signature item)", 34), status: "checked" },
  { id: "gear.sell", rule: "Selling on the black market pays half the Cost, rounded up.", cite: C("Ch08 (Selling)", 207), status: "checked" },

  // ---- Chases (Ch04) ----
  { id: "chase.obstacle", rule: "A chase obstacle is a D12 on the environment's table.", cite: C("Ch04 (Chases)", 81), status: "checked" },
  { id: "chase.distance", rule: "Each maneuver moves the distance one Range Category; at Engaged the prey is caught, past Extreme it gets away.", cite: C("Ch04 (Chases)", 81), status: "checked" },
  { id: "chase.vehicle", rule: "In a vehicle chase Driving uses the vehicle's Maneuverability die; a vehicle weapon's damage comes off Hull.", cite: C("Ch04 (Vehicle chases)", 81), status: "checked" },

  // ---- Solo Mode ----
  { id: "solo.countdown", rule: "Countdown Event Check: roll the timer; any success fires the event and resets it to D6; no success steps the timer up D6→D8→D10→D12→D12/D6…", cite: S(6), status: "checked" },
  { id: "solo.hypothesis", rule: "Hypothesis Check: roll the rating as Base Dice, no push; 2+ successes +5 PP, 1 success +3 PP, none −3 PP (never below 0).", cite: S(), status: "checked" },
  { id: "solo.npc-no-push", rule: "An NPC's roll is never pushed.", cite: S(10), status: "gap", why: "no flow yet reads whether an NPC roll offered a push" },
  { id: "solo.oracles", rule: "The oracle tables (Scene, Question, Cipher, Location, Clues, characters) are read off their printed dice.", cite: S("5–20"), status: "manual", why: "the bots check the dice fit, not which printed entry a face reads — that needs the tables themselves" },
  // ---- House aid (not in the rulebook; CLAUDE.md §3.17) ----
  { id: "house.discovery", rule: "Case Board Discovery Check: D100 + boxes on the board; 101+ is the clincher.", cite: "House aid — CLAUDE.md §3.17 (not in the rulebook)", status: "checked" },
];
