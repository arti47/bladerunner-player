# Test report — quick test, 2026-12-31

Build: `1257af3` (main = branch `claude/project-study-rwdnc0`) · play-bots 1.9.0 · tester: game-tester skill, quick level.

**Rules source.** The rulebook lives in a NotebookLM notebook (CLAUDE.md §2.1), reached through the `notebooklm-mcp` server.
That server's tools (`mcp__notebooklm-mcp__*`) are not among this session's tools, so the rulebook could not be reached; per the source order the **data files
(`data.js`, `data-solo.js`) and CLAUDE.md §3 are the reference**, and every rules finding below cites them, not the printed book.

## Summary

The app works end to end: 246/246 tests, both quick bot modes clean, and an AI player finished a whole case from a fresh
install with no page errors. But **one rule is broken on the default way to play**: a detective at 0 Health (Broken) can still
search, roll and push in the guided case, though the sheet blocks the same roll (observed through the screen). Four more Major
problems sit on that path: the Tools button falls off the play bar at 390 px; filing a case skips the Humanity award; a filed
case's notes lose their beginning; and a Broken enemy is told to attack.

## What ran

| Step | Command / method | Result (summary line quoted) |
|---|---|---|
| 1 Bugs | `npm test` | `# tests 246 · # pass 246 · # fail 0 · # skipped 0` (exit 0) |
| 1 Bugs | `npm run bots:quick` | `BOTS PASSED — 2/2 modes clean (blade-runner-player) · fixed seeds` (exit 0) |
| 2 Rules | `npm run bots:rules` | **Not verified.** Killed by the run's 40-min limit (exit 124) during "planted changes to the game's numbers"; last log line `FATAL page.waitForTimeout: Target page, context or browser has been closed` (the kill, not an app error) |
| 2 Rules | `npx play-bots rules --only dice,cases,random` (output in `rules_subset.log`; the command is recorded here, the log holds its output only) | `0 fail · 0 warn` · `Rules coverage: 13 of 50 rules checked in this run (26%) · 30 checked but not exercised · 2 manual · 5 gaps` (exit 0) |
| 3 Balance | — | Not run (quick level) |
| 4 Play | one `solo-rpg-playtester` session, PLAY mode, fresh install, screen only | Played start to finish: 3 Shifts, a fight, 3 named people, 3 clues, a correct accusation, case filed SOLVED, Downtime (toast "Resolve 2 → 3"). The driver logs errors as `!!` lines: none. Transcript `play/transcript.log`, screenshots `play/shot-*.png` |
| 5 Ease of use | `npm run bots:ux` | `Ease 92/100 · 25 fail · 185 warn · 0 budget(s) broken` (**exit 1**, because of the fails). All 25 fails are in the *Large text (200%)* persona (text above 130 % is unsupported by owner decision, CLAUDE.md §5); every other persona 0 fail. The log's "Worse since the last run: … fails 0 → 25" compares against a 5-persona run on 2026-12-18 that the 200 % persona was not part of; taps per task rose by 1 |
| 5 Ease of use | `npm run bots:ui` | `72/72 pictures as approved · 0 changed · 0 new · 0 fail · 0 warn`. Per-screen layout notes in the dark theme add up to 65 (sheet pages 10 each, wizard-hand 13, fight 3, solo-tools 3, settings 2, roll-before/after 1 each), plus 8 cross-screen style notes; none was raised to a fail or warn, and they were not read one by one in this run |
| 5 Ease of use | Lessons check: `qt/probe.mjs` (reads the screen after seeding state in code) and `qt/probe2.mjs` (screen only, from a fresh install) | 34 patterns: see the lessons check |

**Verified:** the full test suite; the quick bots; the rules bots' dice, worked examples and random states; one complete AI
play session; F1 through the screen alone; the lessons patterns marked passed/failed below; these playtester claims, re-checked
against the code or a screenshot before listing: F2 (screenshots), F3, F4 (that filing offers no awards), F5, F6, F7.

**Not verified:** the rules bots' planted-number check (timed out — L6); balance (quick level); the printed rulebook (server not
connected); multiplayer / two devices (no phone-each mode); the coached game (offered, not run); a real phone; the 65 per-screen
UI notes; the playtester notes listed under *Notes*.

**Shared lessons file.** play-bots 1.9.0 ships only the older pair (`templates/docs/LESSONS-FOR-OTHER-APPS.md`,
`play-together-prompt.md`); this project already has the newer single file (`docs/PLAY-TOGETHER-AND-LESSONS.md`, v4), so there
was nothing newer to merge and nothing to migrate.

Evidence paths are in the session scratchpad, `/tmp/claude-0/s/486588581954/scratchpad/qt/`.

## Findings (worst first)

```
[F1] [Major] A Broken detective (0 Health) can still search, roll and push in the guided case
Pass: qt/probe2.mjs (screen only) | Build/seed: 1257af3, unseeded dice | Confidence: observed
Steps: fresh install → Just start playing → Deal me a detective → Create Blade Runner → Get me a case → Take the case →
       name it "Low Tide" → OK → the first place → Go in → Detective → Adjust by hand → "decrease Health" ×12 (sheet reads
       Health 0) → Case → "Look the place over".
Expected: no skill roll. Broken (Damage) = "no actions or skill rolls" (data.js:255; CLAUDE.md §3.6). The sheet refuses the same
          roll (src/roller.js:266, toast "Broken (Damage) — no actions or skill rolls.").
Actual: all four searches are offered at 0/6; the tap rolled (it reached the roll log) and, on a failure, offered a push.
        Nothing on the card says the detective is Broken.
Evidence: qt/lessons/broken-transcript.txt; qt/lessons/B6s-sheet-health0.png, B6s-case-at-0.png, B6s-rolled-at-0.png.
          Code: src/play.js never checks isBrokenByDamage before a guided roll.
Suggested fix: at 0 Health, ▶ Play shows a Broken card instead of the searches: First Aid (the sheet's helper/NPC flow) or
               "Rest a Shift alone (+1 Health)" — no rolls, no pushes.

[F2] [Major] The Tools button is off the right edge of the play bar at 390 px
Pass: playtester session + qt/probe2.mjs | Build: 1257af3 | Confidence: observed
Steps: any ▶ Play card at 390 px wide with a case open.
Expected: every item of the bar on screen (CLAUDE.md §5.1, 2026-12-12: "every item stays on screen at 320 px").
Actual: the name is cut ("Elon Amar", "Oelson Ba"); the Notebook button shows; Tools is a sliver at the edge.
Evidence: qt/play/shot-10-examine.png, qt/play/shot-13-map2.png, qt/lessons/B6s-case-at-0.png.
Suggested fix: fit the Notebook button (added after the bar was fitted) into the compact bar; test the bar at 390 px with a case open.

[F3] [Major] Filing a solved case skips the Humanity award
Pass: playtester session | Build: 1257af3 | Confidence: observed (no awards offered); predicted (that awards applied later
never reach the file — read from the code, not seen)
Steps: solve a case → "File it and take the next case".
Expected: the session awards (data.js HUMANITY_ALWAYS_TRIGGERS: key memory, key relationship…; CLAUDE.md §3.10) offered before
          the case is filed, because the file records the Humanity the case paid.
Actual: it files at once (src/play.js:457); Files showed "+0 Humanity" (transcript 2271, 2288). The award checklist is only under
        Tools ▸ Wrap, where the player then applied +2 (transcript 2750–2757). Files was not reopened afterwards; the code computes
        the file's Humanity at closing, so a later award cannot reach it (predicted).
Evidence: qt/play/transcript.log 2271, 2288, 2750–2757; src/play.js:457.
Suggested fix: after "How did it go down?", one more card — "What did this case earn you?" with the award ticks — then file.

[F4] [Major] A filed case's notes lose their beginning
Pass: playtester session | Build: 1257af3 | Confidence: observed
Steps: play a 3-Shift case → file it → Files ▸ Case files ▸ Read the case.
Expected: the case's notes from the briefing on.
Actual: the text opens mid-sentence (" rival investigator or agency is also on the case."); the briefing and assignment are gone.
        Cause: the stored notes are the LAST 4,000 characters (src/solo.js:394 `.slice(-4000)`).
Evidence: qt/play/transcript.log 2292; src/solo.js:394.
Suggested fix: keep the start (the briefing) and the end, or raise the cap; mark the cut with "…".

[F5] [Major] A Broken enemy is told to attack
Pass: playtester session | Build: 1257af3 | Confidence: observed
Steps: combat tracker → bring the Street Thug to 0/5 (Broken) → its turn.
Expected: a Broken combatant can't act (data.js:255); the line says so and Next turn moves on.
Actual: "To have Street Thug attack Elon Amancio, tap Elon Amancio"; the tap only opened Elon's row.
Evidence: qt/play/transcript.log 1250–1258; qt/play/shot-25-broken.png, shot-26-broken-attacks.png. Code: the NPC tip in
          src/combat.js does not check the actor's Health.
Suggested fix: on a Broken or dead actor's turn: "Street Thug is down — press Next turn."

[F6] [Minor] Who a new clue counts against is easy to miss
Pass: playtester session | Build: 1257af3 | Confidence: observed
Steps: talk to someone (a person is named) → search and keep a clue.
Expected: the find card says who the clue will count against (the player chooses — CLAUDE.md §3.18).
Actual: a newly named person goes to the front (src/play.js:700 `suspects.unshift(s)`), so the next clue counts against them;
        the find card does not say so. The Notebook does show it ("→ points at Shira Kebede", transcript 1811) and offers "Point new
        clues at them", but not a way to move a clue already filed; every person named by talking is an accusable suspect.
Evidence: qt/play/transcript.log 1811, 2316.
Suggested fix: on the find card, "This counts against: [name ▾]"; "Move to…" on a clue in the Notebook; "Just a witness" on a new person.

[F7] [Minor] The first-trip hint says a Shift is "half a day"
Pass: code read + the hint on the first trip | Build: 1257af3 | Confidence: observed (the hint text appears on the first map card)
Steps: first case → the map ("Where do you go?") → read the hint.
Expected: a Shift is a quarter of a day — data.js:669 ("5–10 hours…; 4 per day"), data.js:670 SHIFTS_PER_DAY = 4.
Actual: "Each trip uses up a Shift — half a day" (src/play.js:303).
Evidence: src/play.js:303; data.js:669–670.
Suggested fix: "a Shift — a quarter of a day".

[F8] [Minor] "Baseline Test due" is not shown while playing
Pass: code read | Build: 1257af3 | Confidence: predicted (no character reached 0 PP in this run)
Steps: a Replicant at 0 Promotion Points → ▶ Play.
Expected: a visible reminder — data.js:237 `triggersAtZeroPromotion: true`.
Actual (code): the chip exists only in the Tools HUD (src/solo.js:511); src/play.js has none.
Suggested fix: the same chip on the play bar, opening the test.

[F9] [Minor] A critical success in guided play offers no Critical Success roll
Pass: playtester session | Build: 1257af3 | Confidence: observed
Steps: ▶ Play → "Put the word out" rolled 3 successes.
Expected: the Solo Mode Critical Success table (data-solo.js:124–125, out of combat, D8), as the sheet offers (CLAUDE.md §14, brp-v47).
Actual: the roll log reads "Connections — guided play · Critical success · 3 successes"; the result card offers only "Write it down
        and carry on" and "Bank a Discovery Check".
Evidence: qt/play/transcript.log 451–452, 711; src/play.js does not use CRITICAL_SUCCESS.
Suggested fix: "🎲 Critical Success" on a 2+ success result.

[F10] [Minor] A Notebook line is lost on a reload
Pass: qt/probe.mjs | Build: 1257af3 | Confidence: simulated (case state seeded in code; typing and reload through the screen)
Steps: case open → Notebook → type a line → reload.
Expected: the line comes back (lessons C7).
Actual: the dialog is closed and the words are gone (results.json `notebookReload: {dialogOpenAfter: 0, wordsKept: false}`).
Suggested fix: keep the draft as typed, as the play card's writing box already does.

[F11] [Minor] The arrival box has no idea button
Pass: qt/probe.mjs | Build: 1257af3 | Confidence: simulated (travel card seeded in code)
Steps: arrive at a place.
Expected: an idea control beside the free-text box (lessons A4); the place and find cards have *Give me an idea*.
Actual: "Rain, neon, who's watching…" box with no idea button (results.json `travelBox.ideaButtonOnCard: false`).
Evidence: qt/lessons/A4-travel-box.png.
Suggested fix: *✦ Give me an idea* (Locations meaning table) on the travel card.

[F12] [Minor] Resting at full Health and Resolve spends a Shift with no warning first
Pass: qt/probe.mjs | Build: 1257af3 | Confidence: simulated (character and case seeded in code)
Steps: at full Health and Resolve → map card → "Rest a Shift (Downtime)".
Expected: a warning before the Shift is spent (lessons C4). The rule is kept: Downtime also resets the Shift count.
Actual: the dialog only asks "under medical care?" (qt/lessons/C4-rest-at-full.png).
Suggested fix: "You're at full Health and Resolve — rest anyway? (it resets your Shifts since Downtime)".

[F13] [Idea] Names differ between the Menu and the screens
Pass: qt/probe.mjs | Build: 1257af3 | Confidence: observed (Menu items and screen titles read from the screen)
Steps: open the Menu; open each screen from it; read its title.
Expected: one name per thing (lessons D1).
Actual: Menu "Rules" → screen "Rules Library"; "Settings" → "Settings & About"; "How to play" → "How to Play".
Evidence: qt/lessons/results.json `menu`, `titles`; qt/lessons/D1-menu.png.
Suggested fix: use the Menu's names as the screen titles.
```

## Notes — reported by the playtester, not re-checked (not counted as findings)

- The dealt key memory reads "…the LA Hills., As an older teenager… adult.. Present:" (qt/play/shot-02-hand.png) — observed in its screenshot, not re-checked.
- Combat roll dialogs list "Discovery Check" in their Words line — playtester's reading, not re-checked.
- The accusation result shows no dice; guided rolls never name the skill used — playtester's reading, not re-checked.
- The ambush rule's "set to card #1" control is an unlabelled "—" button — playtester's reading, not re-checked.
- Attack rolls are logged when rolled, before damage is applied; the extra logged attacks came from the playtester's own driver reloading mid-dialog — unconfirmed, likely a driver artifact.

## Top 5 fixes (player impact against effort)

| # | Fix | Impact | Effort |
|---|---|---|---|
| 1 | F1 — a Broken card in ▶ Play (no rolls at 0 Health; First Aid or rest alone) | A rule is broken on the default path | Small–medium |
| 2 | F2 — fit the play bar at 390 px with the Notebook button | Tools unreachable on common phones | Small |
| 3 | F4 — keep the start of a filed case's notes | The record loses its briefing | Small |
| 4 | F3 — the award card before filing | Humanity owed is lost | Medium |
| 5 | F5 — "<name> is down — press Next turn" on a Broken actor's turn | A rule shown wrongly in every fight that downs someone | Small |

(F6, F7 and F11 are small and worth doing alongside.)

## The lessons check (Lessons part 1)

Confidence follows L7: rows from `probe.mjs` read the screen after state was seeded in code (simulated); rows from
`probe2.mjs`, the playtester's screen-only run, or a plain screen read are observed.

| Pattern | Result | Evidence |
|---|---|---|
| A Ask for the goal first | passed | Cold open: "Dispatch has a case for you · Just start playing", one primary (A1-cold-open.png) |
| A Say what a word means where it appears | passed | Wizard step 1: 8 tappable words; Dispatch uses no game words (A2-wizard.png, A2-after-create.png) |
| A An empty screen says how to begin | passed | "Dispatch has a case for you." |
| A Help with a blank box | **failed** (F11) | Travel box, no idea button (simulated) |
| B One bright button per moment | passed | 1 primary on the cold open; 0 on a place card (tiles); 1 on a failed roll (dice forced) |
| B Every result ends with a way on | passed (dice forced) | Failed roll: Push / Let it go; after the push: Let it go |
| B Keep the action where the hand is | **failed** (F2) | Tools off the play bar at 390 px |
| B One line above the first button | passed | 11 words before the first button in "Name the case" and in a roll dialog |
| B Order of buttons = order of use | passed (dice forced) | Push, then Let it go |
| B End states stop play | **failed** (F1, F5) | Broken detective rolls (observed); Broken enemy told to attack (observed) |
| C Save half-done work | passed | The suite's creation-draft check (a draft survives a reload) passed; the probe's own reload check errored and is not counted; the mid-dialog reload is checked under "Typed words in an open dialog" |
| C Write a result the moment it happens | passed | The guided roll reached the roll log at once (broken-transcript.txt) |
| C Closing a question changes nothing | passed | Escape on "Name the case": no case opened, no briefing in the notes (results.json `afterEscape`; screen-only steps) |
| C Don't spend a limited resource for nothing | **failed** (F12) | Rest at full (simulated) |
| C Owed things stay visible | **failed** (F3; F8 predicted) | Humanity award not offered at filing; Baseline chip only in Tools |
| C Two devices at once | not checked | No phone-each mode |
| C Typed words in an open dialog | **failed** (F10) | Notebook line lost on reload (simulated) |
| D One name per thing | **failed** (F13) | Menu vs screen titles |
| D No twin buttons | passed | Tools ▸ Case: "Back to the story" and "Shift N tools" differ (fixed 2026-12-25) |
| D Deleting must be findable | not checked | |
| D A docked card mustn't cover the screen | not checked | |
| E Every input gets the theme | passed | No input under 16 px or unstyled on 9 screens (results.json `smallInputs: []`) |
| E Zoom | passed | Decided by the owner (CLAUDE.md §5) |
| E Whole words at 320 px | **failed** (part of F2) | Only the sheet's Skills page was swept at 320 px (no cut text); the play-bar name is cut at 390 px; 200 % text is unsupported |
| E Hidden must mean hidden | passed | No `[hidden]` element showing on 6 screens |
| E Decorations over text | not checked | Needs the keyboard open |
| E Real phone before release | **failed** | No `docs/REAL-PHONE-CHECKLIST.md` |
| F Names with nicknames | not checked | The probe's sentences did not use the name |
| F Capitals in generated sentences | passed | Push result "Still nothing. Try somewhere else…" |
| F Say what a number is | **failed** | Play bar "S 2 · D6" with no words beside the numbers (qt/play/shot-13-map2.png); tapping explains them, but beginners could not read them at a glance (2026-12-25) |
| G Ask the level, then check it later | **failed** | Rookie/Veteran is never asked again (no such prompt in `src/`) |
| G Random help automatic | passed | The Countdown rolls itself on every trip |
| G Practice mustn't count | passed | No practice rolls in How to play |
| G Stay true to the source rules | **failed** (F1, F5) | Otherwise the rules bots found nothing (dice, cases, random: 0 fail); the planted-number check timed out |

Every failure is logged under *Blade Runner player (2026-12)* in *Lessons part 2* of `docs/PLAY-TOGETHER-AND-LESSONS.md`.

## Coached game

Offered, not run: the prompt at the top of `docs/PLAY-TOGETHER-AND-LESSONS.md` coaches one real game, one step at a time, and
finds what bots miss (lesson L5). Say "coached game" to start one.

## 10-minute script for real playtesters

1. Fresh install on your phone. Press the big button and do what the app suggests until you're at a place.
2. Search twice. If a roll fails, decide whether to push. Say out loud what you expect before each tap.
3. Talk to someone, then find a clue. Ask yourself: who does this clue point at?
4. Open the Notebook, write a line, and close it.
5. Go somewhere else. Can you find the Tools button? Rest a Shift.
6. Accuse someone. Then file the case and open it in Files.
7. Write down every moment you hesitated, and what you thought would happen.
