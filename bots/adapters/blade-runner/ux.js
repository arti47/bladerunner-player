/* Blade Runner Player UX bots (npx play-bots ux): what a newcomer does from a first launch,
   step by step, by VISIBLE label — the play-bots personas play these and report where a person
   gets stuck. Every task starts on a fresh device (firstLaunch). Budgets are for a newcomer;
   personas scale them. Modelled on dragonbane-player's bots/adapters/dragonbane/ux.js. */

// First launch: the cold open's one button, a dealt detective, create it (lands on the sheet).
async function firstRun(u) {
  await u.tap("Just start playing");
  await u.tap("Roll me a whole Blade Runner");
  await u.tap("Create Blade Runner");
  // A quick double tap on Create can land on the sheet's "Back to the solo case": come back.
  await u.wait(400);
  if (!(await u.sees("Opposed roll"))) await u.tap({ css: "#nav [aria-label=Detective]", label: "Detective" });
}

// The guided case up to standing in a place: Case → a briefing → take it → name it → a place.
async function openCase(u) {
  await u.tap({ css: "#nav [aria-label=Case]", label: "Case" });
  if (await u.sees("Got it")) await u.tap("Got it");
  await u.tap("Get me a case");
  await u.tap("Take the case");                       // accept the briefing…
  // …and keep its suggested name (a quick double tap may already have done it)
  // A quick double tap can stack a second naming dialog, or open it late: answer every one.
  for (let i = 0; i < 6; i++) {
    await u.wait(250);
    if (await u.sees("Cancel")) await u.tap({ css: ".modal .btn--primary", label: "Take the case" });
    else if (i >= 2) break;
  }
  // A double tap can also close the naming dialog at once (the second tap lands on its backdrop).
  if (await u.sees("Give me a different one")) { await u.tap("Take the case"); await u.wait(300); if (await u.sees("Cancel")) await u.tap({ css: ".modal .btn--primary", label: "Take the case" }); }
  if (await u.sees("Got it")) await u.tap("Got it");
  await u.tap({ tag: "play-choice", label: "a place to go" });
  while (await u.sees("Go in")) await u.tap("Go in");  // an event on the way, then arriving
}

// A guided roll's result card: keep the find, or (on a failure) let it go — a way on, never only ✕.
async function carryOn(u) {
  if (await u.sees("Write it down and carry on")) await u.tap("Write it down and carry on", { why: "After a find, a newcomer looks for a way to carry on" });
  else await u.tap("Let it go", { why: "After a failed roll, a newcomer looks for a way to carry on" });
}

module.exports = {
  firstLaunch: true,
  tasks: [
    { id: "first-case", goal: "Open the app for the first time, get a detective and a case, go somewhere and search it", budget: { taps: 18, seconds: 50 },
      async run(u) {
        await firstRun(u);
        await openCase(u);
        await u.tap("Look the place over", { result: true });
        await carryOn(u);
        await u.expect("Look the place over", "After the search the place offers the next thing to do");
      } },
    { id: "sheet-roll", goal: "Roll a skill from your detective's sheet and close the result", budget: { taps: 8, seconds: 30 },
      async run(u) {
        await firstRun(u);
        if (await u.sees("Skills")) { await u.tap("Skills"); await u.wait(400); }   // phone: the Skills page slides in (a tablet shows every page)
        await u.tap({ css: "[aria-label='Roll Observation']", label: "Observation" }, { result: true });
        await u.tap("Done", { why: "The roll result needs a way on" });
        await u.expect("[aria-label='Roll Observation']", "Back on the sheet after the roll");
      } },
    { id: "write-line", goal: "Write a line in the case notebook", budget: { taps: 18, seconds: 60 },
      async run(u) {
        await firstRun(u);
        await openCase(u);
        if (await u.sees("Notebook")) {                  // Rookie: the play bar's notebook
          await u.tap({ css: "[aria-label^='Notebook']", label: "Notebook" });
          if (!(await u.sees("Add the line"))) await u.tap({ css: "[aria-label^='Notebook']", label: "Notebook" });   // a double tap can close it again
          await u.type(".modal textarea", "The doorman lied about the time.");
          await u.tap("Add the line");
          await u.expect("Written in your notes", "The app says where the line went");
        } else {                                         // Veteran: the Notes tab's quick-add
          await u.tap("Notes");
          await u.type("[aria-label='Add a line to the notes']", "The doorman lied about the time.");
          await u.tap({ css: "[aria-label='Add the line']", label: "Add" });
          await u.expect("The doorman lied", "The line shows in the notes");
        }
      } },
    { id: "look-up", goal: "Look up what pushing a roll means in the rules", budget: { taps: 5, seconds: 25 },
      async run(u) {
        await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" });
        if (!(await u.sees("Rules"))) await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" });   // a double tap can close the menu again
        await u.tap("Rules");
        await u.type("[aria-label='Search rules'], input[type=search]", "push", { odd: false });
        await u.expect("mark", "The rules highlight what matched");
      } },
    { id: "fight", goal: "Start a fight against a thug and attack once", budget: { taps: 18, seconds: 50 },
      async run(u) {
        await firstRun(u);
        await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" });
        await u.tap("Combat tracker");
        await u.tap("Add my character");
        await u.tap("Add adversary");
        if (!(await u.sees("Street Thug"))) await u.tap("Add adversary");   // a double tap can close the picker again
        await u.tap("Street Thug");
        await u.tap("Draw initiative & begin");
        // The fight stage: tap the rival to attack them with whoever is acting.
        await u.tap({ css: "[data-bot=fight-token][data-bot-canhit='1']", label: "the rival on the fight stage" });
        if (!(await u.sees("Cancel"))) await u.tap({ css: "[data-bot=fight-token][data-bot-canhit='1']", label: "the rival on the fight stage" });   // a double tap can close the picker
        await u.tap({ css: ".modal [data-bot=weapon-pick]", label: "a weapon" });
        if (await u.sees("Cancel") && await u.sees("Attack")) await u.tap({ css: ".modal [data-bot=attack-go]", label: "Attack" }, { result: true });
        if (await u.sees("Apply")) await u.tap({ css: ".modal [data-bot=apply-damage]", label: "Apply damage" });
        if (await u.sees("Done")) await u.tap("Done");
        await u.expect("Next turn", "The fight carries on");
      } },
    { id: "rest", goal: "Take a Downtime Shift to recover", budget: { taps: 6, seconds: 25 },
      async run(u) {
        await firstRun(u);
        await u.tap("Downtime Shift", { result: true });
        await u.expect("Downtime", "The app says what the rest did");
      } },
    { id: "theme", goal: "Switch the app to the light theme", budget: { taps: 5, seconds: 20 },
      async run(u) {
        await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" });
        if (!(await u.sees("Settings"))) await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" });   // a double tap can close the menu again
        await u.tap("Settings");
        if (!(await u.sees("Light"))) { await u.tap({ css: "#nav [aria-label=Menu]", label: "Menu" }); await u.tap("Settings"); }   // a double tap on Settings can land on the screen beneath
        await u.tap("Light");
        await u.expect("[data-theme=light]", "The theme changes");
      } },
  ],
  // Game words a newcomer won't know, and what to say instead.
  jargon: [
    { word: "Shift", plain: "a quarter of a day" }, { word: "Downtime", plain: "time off to rest" },
    { word: "Countdown", plain: "the danger timer" }, { word: "push", plain: "try again at a cost" },
    { word: "bane", plain: "a 1 that costs you" }, { word: "Base Dice", plain: "the two dice you roll" },
    { word: "Health", plain: "how hurt you can get" }, { word: "Resolve", plain: "how much stress you can take" },
    { word: "Broken", plain: "out of action" }, { word: "PP", plain: "Promotion Points (job reward)" },
    { word: "Promotion Points", plain: "job reward points" }, { word: "Humanity", plain: "points for compassion" },
    { word: "Chinyen", plain: "black-market money" }, { word: "Replicant", plain: "an artificial human" },
    { word: "Archetype", plain: "your detective's type" }, { word: "Specialty", plain: "a special talent" },
    { word: "Hypothesis", plain: "your theory of who did it" }, { word: "Discovery Check", plain: "a roll to find a new lead" },
    { word: "Baseline Test", plain: "a Replicant's loyalty check" }, { word: "initiative", plain: "turn order" },
    { word: "Kit", plain: "the full toolbox" }, { word: "d12", plain: "a twelve-sided die" },
    { word: "d6", plain: "a six-sided die" }, { word: "Engaged", plain: "close enough to touch" },
  ],
  explained: ".term, .how, .hint, .glossary, [data-gloss]",
  result: ".roll-outcome, .play-card, .result-slot, .toast",
  nav: "#nav",
  help: ".how__toggle, .guidance-chip",
  dialog: ".modal",
  screen: "#screen",
  // Screen name: the route, plus the solo/sheet sub-page when one is open.
  route: "() => { const r = location.hash.slice(1) || 'home'; const t = document.querySelector('#screen [aria-current=page], #screen [aria-selected=true]'); return t && t.textContent.trim() ? r + ' · ' + t.textContent.trim().slice(0, 24) : r; }",
  // Persona level → the app's own interface (Rookie for "new"/"some", Veteran for a veteran).
  level: (lvl) => `(() => { try { const k = "brp:settings"; const s = JSON.parse(localStorage.getItem(k) || "{}"); s.veteran = ${lvl === "veteran"}; localStorage.setItem(k, JSON.stringify(s)); } catch (_) {} })();`,
  undo: [{ id: "remove-item", what: "Remove an item from the inventory by mistake",
    async mistake(u) {   // (the undo check's u taps by label only)
      for (const t of ["Just start playing", "Roll me a whole Blade Runner", "Create Blade Runner", "Gear"]) await u.tap(t);
      await u.eval(() => { const b = document.querySelector("#screen [aria-label^='remove ']"); if (b) b.click(); });
      await u.wait(400);
    }, undo: ["Undo"] }],
  update: { sw: "service-worker.js", prompt: ".toast--action" },
  screens: ["home", "wizard", "sheet", "solo", "combat", "rules", "settings"],
  ends: [],
  // Accepted with the owner (2026-12-12), each with its reason:
  accept: [
    // play-bots 1.3.1 fakes a deploy by intercepting service-worker.js, but Chromium's update
    // check bypasses that interception, so no new version is ever served. The app's prompt
    // works (tests/update.test.mjs; a real on-disk change shows it). Remove once play-bots fixes it.
    { kind: "no-update-prompt" },
  ],
  quiz: [
    { q: "How much Health does your detective have right now?", answer: "() => { const v = document.querySelector('[data-bot=play-status], [data-bot=sheet-vitals]'); return v ? v.dataset.botHealth + ' of ' + v.dataset.botHmax : ''; }" },
    { q: "What does a die need to show to count as a success?", answer: "() => '6 or higher (10 or higher counts twice)'" },
    { q: "What does pushing a roll cost?", answer: "() => 'each 1 rolled costs 1 damage or 1 stress'" },
  ],
  strangerGoals: [
    "Get a detective and take your first case",
    "Search a place, find a clue and write down what it means",
    "Name a suspect and accuse them",
    "Get into a fight and attack once",
  ],
};
