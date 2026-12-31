/* blade-runner understand block (adapter.understand, play-bots 1.8+): does a person who has never
   played know what to do on each screen? Every main screen (from the ui block) plus the moments of
   a real game: the case offered, named, a place chosen, arriving, each kind of result (a find, a
   failure with a push, a push that still fails), a place worked out (the scene ends), a fired event,
   the accusation both ways, the ending, the notebook, coming back the next day, and death.
   `truth` is what is true on that screen: what the player should do there (for marking only — the
   beginners never see it). Dice are set through the rulebook's setDice hook: [100, 100] lands the
   top face of any die, [100, 40] a middling face (3 on a d6, 4 on a d8/d10, 5 on a d12): no success
   and no 1, so a push is open.                                                                    */
const ui = require("./ui-screens");
const rb = require("./rulebook");

const HIGH = Array(12).fill([100, 100]);
const MID = Array(12).fill([100, 40]);
const clear = (u) => u.eval(() => { window.__pbDice = []; });
const wait = (u, ms = 300) => u.wait(ms);
const byLabel = async (u, label) => { await u.eval((t) => { const e = [...document.querySelectorAll("button")].find((b) => (b.dataset.botLabel || b.textContent.trim()) === t); if (e) e.click(); }, label); await wait(u); };
const nav = async (u, to) => { await u.tap("nav", { where: { to } }); await wait(u, 400); };
const stage = async (u) => ((await u.read("play-card")) || {}).stage;
const act = async (u, a, where) => { await u.tap("play-choice", { where: { act: a, ...(where || {}) } }); await wait(u, 450); };
const has = async (u, a) => (await u.all("play-choice")).some((c) => c.act === a && !c.disabled);

// ▶ Play from the dealt detective to a named, open case on "Where do you go?"
async function openCase(u) {
  await nav(u, "case");
  await act(u, "get-case");
  await act(u, "take-case");
  await u.waitFor("prompt-input", null, 2000);
  await u.type("prompt-input", "Low Tide");
  await u.tap("dialog-ok"); await wait(u, 500);
}
// …then to a place, quietly (the Countdown die rolls high = no event? any success fires it, so roll low)
async function arrive(u, fire = false) {
  await openCase(u);
  const go = (await u.all("play-choice")).find((c) => c.act === "go");
  await u.dice(fire ? HIGH : Array(4).fill([100, 10]));
  await act(u, "go", { place: go.place });
  await clear(u);
}
async function inside(u) { await arrive(u); await act(u, "go-in"); }
async function search(u, dice, key) { const s = (await u.all("play-choice")).find((c) => (key ? c.act === "skill-" + key : /^skill-/.test(c.act)) && !c.disabled); await u.dice(dice); await act(u, s.act); await clear(u); }
// a find kept, so there is a suspect or a clue on the case
// alternating a person (Talk) and a clue (Look), so a suspect is on the case after the first
async function found(u, n = 1) { await inside(u); for (let i = 0; i < n; i++) { await search(u, HIGH, i % 2 ? "observation" : "manipulation"); if (await has(u, "keep")) await act(u, "keep"); } }
// close the app and open it again later, at its address with no screen named
const reopen = async (u) => { await u.eval(() => { location.href = location.pathname; }); await wait(u, 1800); };

const screens = [
  // ---------- the main screens (opened as the ui block opens them) ----------
  ...ui.screens.map((s) => ({ ...s, name: s.name })),

  // ---------- the moments of a real game ----------
  { name: "play-name-case", open: async (u) => { await nav(u, "case"); await act(u, "get-case"); await act(u, "take-case"); await u.waitFor("prompt-input", null, 2000); } },
  { name: "play-where-to", open: openCase },
  { name: "play-travel-quiet", open: (u) => arrive(u, false) },
  { name: "play-travel-event", open: (u) => arrive(u, true) },
  { name: "play-at-place", open: inside },
  { name: "play-after-find", open: async (u) => { await inside(u); await search(u, HIGH); } },
  { name: "play-after-fail", open: async (u) => { await inside(u); await search(u, MID); } },
  { name: "play-after-push", open: async (u) => { await inside(u); await search(u, MID); await u.dice(MID); await act(u, "push"); await clear(u); } },
  { name: "play-place-done", open: async (u) => { await found(u, 4); } },
  { name: "play-accuse", open: async (u) => { await found(u, 2); if (await has(u, "accuse")) await act(u, "accuse"); } },
  { name: "play-accuse-failed", open: async (u) => { await found(u, 2); await act(u, "accuse"); await u.dice(Array(8).fill([100, 10])); await act(u, "test"); await clear(u); } },
  { name: "play-solved", open: async (u) => { await found(u, 2); await act(u, "accuse"); await u.dice(HIGH); await act(u, "test"); await clear(u); } },
  { name: "play-notebook", open: async (u) => { await found(u, 2); await u.tap("play-notebook"); await wait(u, 500); } },
  { name: "next-day-open", open: async (u) => { await found(u, 1); await reopen(u); } },
  { name: "next-day-home", open: async (u) => { await found(u, 1); await reopen(u); await nav(u, "menu"); await u.tap("menu-item", { where: { to: "home" } }); await wait(u, 500); } },
  { name: "fight-after-attack", open: async (u) => {
    await ui.screens.find((s) => s.name === "fight").open(u);
    await u.tap("fight-token"); await wait(u, 500);
    await u.eval(() => { const b = document.querySelector(".modal [data-bot=weapon-pick]"); if (b) b.click(); }); await wait(u, 500);
    await u.dice(HIGH);
    await u.eval(() => { const b = document.querySelector(".modal [data-bot=attack-go]"); if (b) b.click(); }); await wait(u, 1800); await clear(u);
  } },
  { name: "sheet-after-downtime", open: async (u) => { await nav(u, "detective"); await byLabel(u, "Record"); await u.tap("downtime-shift"); await wait(u, 600); } },
  { name: "after-create", storage: false, open: async (u) => { await u.wait(500); await u.tap("just-play"); await u.waitFor("wizard-deal", null, 4000); await u.tap("wizard-deal"); await wait(u, 300); await u.tap("wizard-create"); await wait(u, 900); } },
  { name: "files-case-read", open: async (u) => { await found(u, 2); await act(u, "accuse"); await u.dice(HIGH); await act(u, "test"); await clear(u); await act(u, "file"); await act(u, "file-awards"); await nav(u, "files"); await byLabel(u, "Case files"); await u.eval(() => document.querySelector("[data-bot=case-file-read] summary")?.click()); await wait(u, 400); } },
  { name: "tools-shift-2", open: async (u) => { await inside(u); await act(u, "next-shift"); await u.eval(() => document.querySelector(".vn__kit:not(.vn__book)")?.click()); await wait(u, 500); await byLabel(u, "Case"); await wait(u, 300); } },
  { name: "play-broken", open: async (u) => { await inside(u); await u.eval(async () => { const { Store } = await import("/src/store.js"); const c = Store.getActive(); c.state.health = 0; Store.save(c); }); await nav(u, "detective"); await nav(u, "case"); } },
  { name: "play-awards", open: async (u) => { await found(u, 2); await act(u, "accuse"); await u.dice(HIGH); await act(u, "test"); await clear(u); await act(u, "file"); } },
  { name: "fight-enemy-down", open: async (u) => {
    await ui.screens.find((s) => s.name === "fight").open(u);
    await u.eval(() => { const s = JSON.parse(localStorage.getItem("brp:combat")); const t = s.combatants.find((c) => c.kind === "npc"); t.health = 0; s.turnIndex = s.combatants.slice().sort((a, b) => a.card - b.card).findIndex((c) => c.id === t.id); localStorage.setItem("brp:combat", JSON.stringify(s)); });
    await nav(u, "detective"); await u.tap("nav", { where: { to: "menu" } }); await wait(u, 300); await u.tap("menu-item", { where: { to: "combat" } }); await wait(u, 500);
  } },
  { name: "play-after-person", open: async (u) => { await inside(u); await search(u, HIGH, "manipulation"); } },
  { name: "play-clue-with-suspect", open: async (u) => { await found(u, 1); await search(u, HIGH, "observation"); } },
  { name: "play-baseline-due", open: async (u) => { await openCase(u); await u.eval(async () => { const { Store } = await import("/src/store.js"); const c = Store.getActive(); c.nature = "replicant"; c.state.promotionPoints = 0; Store.save(c); }); await nav(u, "detective"); await nav(u, "case"); } },
  { name: "dead-detective", open: async (u) => {
    await u.eval(() => { const m = JSON.parse(localStorage.getItem("brp:characters") || "{}"), id = localStorage.getItem("brp:active") || Object.keys(m)[0];
      if (m[id]) { m[id].state.dead = true; m[id].state.health = 0; localStorage.setItem("brp:characters", JSON.stringify(m)); } });
    await reopen(u); await nav(u, "case");
  } },
];

// What is true on each screen: what the player should do there.
const TRUTH = {
  "first-run": "This is a detective story game you can play alone. Press 'Just start playing' — it makes you a detective and starts a case. Nothing else needs choosing first.",
  "home": "Home shows your detective and one next move. Press the big button (start or pick up a case). The bottom bar goes to Case, Detective, Files and Menu.",
  "sheet-status": "Your detective's sheet, Status page: Health (body) and Resolve (nerve) and your points. Nothing to do here unless the game tells you to change them; swipe or tap the tabs for other pages, or press Case to go back to the story.",
  "sheet-skills": "Your skills. Tapping a skill rolls its dice at once; the ⋯ beside it opens options first. You only roll when you are trying something uncertain. Case takes you back to the story.",
  "sheet-gear": "What your detective carries. You can add, equip or remove items; nothing must be done here to play.",
  "sheet-record": "Rest, buying gear, spending points and the journal. Downtime Shift is resting (heals). You come here between cases or when you are hurt; it is not needed to start playing.",
  "roll-before": "You are about to roll a skill. You can add advantage or disadvantage if something helps or hinders you; usually just press Roll.",
  "roll-after": "The dice landed: six or more on a die is a success, ten or more is two. The result says whether it worked. Press Done (or push if it failed and you want to try again at a cost).",
  "play-dispatch": "No case is open. Press 'Get me a case' to get one.",
  "play-briefing": "This is the case you are being offered. Read it, then press 'Take the case' (or ask for a different one).",
  "fight": "A fight. The Street Thug acts first (lowest card). In solo play you roll for the enemy too: tap your detective (Fenna) to have the thug attack Fenna, or press 'Next turn — Street Thug holds back' (that skips its attack).",
  "rules": "The rules book. Search or pick a topic to read about a rule. Nothing to do here to play.",
  "rules-search": "The search found rules about 'push'. Read the entry; go back to play with Case.",
  "how-to-play": "How to play. Read a section if you want; 'What is this?' explains the idea. Not needed to start.",
  "files": "Your detectives and closed case files. Pick a detective to make them active, or make a new one. Case goes back to the story.",
  "settings": "Settings: switches for looks and help. Nothing needs changing; press the Done button at the bottom to go back.",
  "wizard-hand": "A new detective has been dealt as a hand of cards. Each card can be re-dealt on its own if you don't like it. Press Create to make them.",
  "solo-tools": "The toolbox for the case (tables, board, leads, notes). Optional — the Play tab plays the case for you. Press Play to go back to the story.",
  "play-name-case": "Give the case a name — any words you like (e.g. 'Low Tide') — and press OK.",
  "play-where-to": "Choose where to go next: tap one of the places (on the map or the cards). Any one is fine. You can also rest a Shift (Downtime) here if hurt.",
  "play-travel-quiet": "You arrived without trouble. You may write a first look in the box (optional). Press 'Go in'.",
  "play-travel-event": "Something happened on the way (an event). Write what happens (optional) and press 'Write what happens, then go in'. If the event turns violent, 'If it turns into a fight' or '…a chase' opens that instead.",
  "play-at-place": "You are at a place. Pick what to do — each choice rolls one of your skills. You can also go somewhere else.",
  "play-after-find": "The roll succeeded and you found something (a clue or a person). You may write what it means in the box, then press 'Write it down and carry on'.",
  "play-after-fail": "The roll failed. You can push (roll again harder — it costs you Health or Resolve for each 1) or let it go. Either is allowed.",
  "play-after-push": "You pushed. Read the result: if it still failed you lost Health/Resolve for any 1s; press 'Let it go' to carry on.",
  "play-place-done": "You've searched this place enough. Press 'Go somewhere else' (it ends the Shift) or accuse a suspect.",
  "play-accuse": "You are about to accuse a suspect. 'Put it to the test' rolls your hunch's dice: any success solves the case; a miss costs Promotion Points (the screen says how many you can lose). 'Not yet' keeps digging.",
  "play-accuse-failed": "The accusation failed: that suspect is cleared, it cost the Promotion Points the screen names, and your clues stay in the Notebook. Keep investigating here (pick an action) or go somewhere else, and accuse again later.",
  "play-solved": "The case is solved (you earned Promotion Points). Optionally write how it ended, then press 'File it and take the next case'; the next card asks what the case earned you (tick the awards), then files it in Files. 'Keep playing this one' lets you play a wrap-up scene; it is not required.",
  "play-notebook": "The case notebook: your suspects and evidence. You can add a line, choose who new clues point at, or accuse someone. 'Close \u2014 back to the case' closes it.",
  "next-day-open": "You closed the app and came back later. It opens on Home with your detective and the open case: press 'Pick up case #1' to carry on where you left off.",
  "next-day-home": "Home (reached from the Menu) after coming back: your detective and the open case; press 'Pick up case #1' to carry on where you left off.",
  "fight-after-attack": "A close-combat exchange: both sides rolled. Your detective won and counter-hit the thug for 1. Press 'Apply damage & next turn' (or 'Apply 1 dmg', then Next turn) to take it off the thug's Health and move on. Done closes without moving on.",
  "sheet-after-downtime": "You rested for a Downtime Shift. The message says what healed \u2014 here nothing, because your detective was already at full Health and Resolve; the Shift count is back to 0. Nothing else to do; go back to the case.",
  "after-create": "You just made a detective from 'Just start playing' and the app went straight to the case: press 'Get me a case' to start.",
  "files-case-read": "Files, Case files: a closed case, opened with 'Read the case' — how it ended and the notes written during it. Nothing to do; Case goes back to play.",
  "tools-shift-2": "The toolbox (Case tab) with a case open on Shift 2. The amber 'Back to the story' goes back into the guided case; 'Shift 2 tools' in the card opens the Shift tab's tools. Nothing restarts.",
  "play-broken": "Your detective is at 0 Health (Broken) and can't act or roll. Choose 'Get First Aid' (someone else's Medical Aid, on the detective's sheet) or 'Rest a Shift alone' (+1 Health).",
  "play-awards": "The case is solved. Tick anything on the lists that happened during the case (Humanity, Promotion gained or lost) — or nothing — then press the button to add them and file the case.",
  "fight-enemy-down": "The Street Thug, the only enemy, is down (0 Health): the fight is over. Press 'End combat' (or Next turn to keep going).",
  "play-after-person": "The search worked and turned up a person. Optionally write how they're mixed up in it, then 'Write it down and carry on' (they become a suspect you can accuse) — or 'Just a witness — not a suspect'. A Critical Success roll may be offered on a strong result.",
  "play-clue-with-suspect": "The search found a clue. The 'This clue counts against' list says which suspect it strengthens (change it if you like, or 'No one'), then 'Write it down and carry on'.",
  "play-baseline-due": "Choose where to go next (a place on the map or a card). The card also warns that a Baseline Test is due (a Replicant at 0 Promotion Points) and offers 'Take the Baseline Test', which opens the sheet.",
  "dead-detective": "Your detective has died. That detective can't play any more: make a new Blade Runner (or switch to another one).",
};

module.exports = {
  hint: "It's a detective story game you can play on your own on your phone.",
  setup: rb.setup,
  sel: { card: ".card, .play-card, .modal, section", title: "h1, h2, h3, .play-card__title, .modal__title", nav: "#nav, .appbar, header, .vn__bar" },
  talk: [/\bp\.\s?\d{2,3}\b/, /\bCore Rulebook\b/, /\bSolo Mode p\./],
  dice: [[100, 100], [100, 40], [100, 10], [100, 70]],
  screens: screens.map((s) => ({ ...s, truth: TRUTH[s.name] || "" })),
};
