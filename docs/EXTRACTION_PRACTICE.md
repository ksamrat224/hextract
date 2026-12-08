# Extraction Practice — phase log

## Prototype

Extraction Practice is a separate free, browser-local experiment. From the welcome page choose **Try Extraction Practice**, then start a run. Walk beside an arena door and choose **Enter chamber**. Each door opens a separate walkable chamber with its own layout and encounter object. Walk to that object and inspect it; after resolving the encounter, walk back to the return doorway to reach the exact arena position you left. You may also leave a chamber before attempting its encounter. Open at most three distinct rooms, carry at most two relics and hold Extract beside the blue portal for two seconds before the three-minute deadline. Extracted demo gold is a local score, not a balance, asset or claim.

The six encounters follow the proposed room ranges in `dungeon-upgrade-phases.md`. The trap and legendary challenges use a moving indicator: press Stop in the middle green zone. A cursed relic deals 15 HP when the next encounter is attempted. The healing room can restore up to 30 HP instead of yielding an item. A third item can replace either carried relic or be left behind. Dying or timing out banks zero.

The run, current chamber, arena return position, revealed items and deadline are stored under a separate versioned local-storage key. Time continues on reload or while away, and completed rooms are not rerolled. Storage can be edited and is not authoritative; when unavailable the game remains playable until the page closes. No wallet, MagicBlock, VRF or onchain settlement is used by this mode. The existing hunt, its credits, Daily Route and recovery remain separate.

## Scope and next gate

The two-slot inventory intentionally makes the third item a choice. Phase 3 implements one patrolling slime and one spike tile in the arena for new runs. Human hazard playtesting, competitive rankings and onchain extraction remain pending. Distinct reward rules, timed gameplay and early extraction require a separate versioned program and a fairness/recovery design before any verified Devnet release. Existing V5/V6 hunts and reservations must remain recoverable. The manual Phantom checklist and normal-app V6 activation remain separate pending release checks.

## Playtest observations

No human playtest of the extraction prototype has yet been recorded. Review whether room risks are understandable, the timing challenge works on touch and keyboard, the two-slot choice matters, and three minutes feels appropriate. Do not infer retention or fairness from automated tests.

## Automated verification

- Frontend lint and a production build passed.
- The full browser suite passed 129 tests, including the existing hunt and recovery checks. After the final layout and focus updates, the extraction suite passed 10 tests covering four viewport sizes, room rules, timeout and reload, inventory recovery, touch interruption, keyboard extraction, Escape/focus restoration and unavailable storage.
- Desktop and 375×667 mobile layouts were visually checked. Automated tests do not substitute for a human playtest, wallet verification, or an authoritative competitive score.

## Chamber correction

The initial prototype used dialogs at quest markers, rather than explorable rooms. The correction adds six separate chamber layouts, collision-aware movement, encounter objects and physical return doors. Loot can be resolved only beside the selected chamber's encounter, and extraction is restricted to the arena portal. Entering alone does not consume a room opening or grant loot. Completed encounters cannot repeat. Older version-1 practice saves migrate to the arena without changing their existing loot or deadline.

Chamber verification: frontend lint and production build passed; the full browser suite passed **138 tests**, including all six enter → walk → encounter → return paths, chamber collision/interaction guards, version-1 save migration and reload inside a completed chamber. Desktop and phone chamber screenshots were reviewed; the phone document remains within 375×667. No program, IDL, reward-economy or deployment flag changes are included.

## Pixel UI and keyboard controls

Extraction titles, stat values and buttons now use the already installed Silkscreen font. Descriptions retain Manrope. The landing entry and Back to hunt are styled navigation links; both activate with Tab and Enter. Popup actions have matching 44px targets, a gold primary style, an outlined secondary style and visible focus. Desktop actions use two columns and phone actions stack.

Encounter dialogs focus the primary action, wrap Tab and Shift+Tab within the popup, and use native Enter and Space activation. Escape dismisses an encounter and restores focus; inventory overflow still needs an explicit choice. E remains the arena/chamber interaction key, and extraction retains its hold control. Screenshot review covers 375×667, 768×900, 1280×720 and 844×390. Nine targeted UI/keyboard checks and the production build passed. No new font, package, game rule change or deployment is part of this pass.

Pixel UI verification: the full browser suite passed **147 tests**; frontend lint and the production build passed. The focused keyboard suite also checks forward/backward focus wrapping and the inventory dialog in landscape. This remains local UI verification, not a manual Phantom run or a deployment.

## Informative run recap

Results now separate the banked score from the final carried inventory, showing each relic's room and value, completed encounters, remaining health and recorded run duration. Death and timeout explain why carried gold was lost. Room history is expandable; new inventory decisions identify the exact relics and values replaced or left behind, and healing records the actual HP restored. Existing saves remain compatible; older results without an end timestamp show “Not recorded” instead of inventing a duration. Storage failures are disclosed in the recap. The result timer freezes at completion, and Play again starts a fresh run explicitly.

Verification: 32 extraction rules, browser and keyboard tests passed, including six new recap checks and layouts at 375×667, 768×900, 1280×720 and 844×390. Existing hunt balances, programs, reward tables and deployment flags are unchanged.

## Fixed-screen extraction layout

Extraction now uses the same remaining-height approach as the main hunt: a `100dvh` shell, compact header/stats, a flexible Phaser frame and aligned movement controls. The page and objective sidebar do not scroll. The final result panel contains the banked score, encounter/health summary and both replay/details actions; the complete breakdown and history are available in a separate Run details dialog. Its close control stays visible while its body scrolls. Active inventory is likewise available through a dedicated dialog, with Escape dismissal and focus restoration. Modal windows block movement, interaction and hold-to-extract shortcuts; the run timer still continues.

Layout assertions cover ready, active and settled states at 375×667, 768×900, 1280×720 and 844×390, plus ready/active at 1920×1080. They check both document axes, sidebar content height and action bounds rather than merely hiding scrollbars. Gameplay rules, artwork and transaction behavior remain unchanged. These are local frontend changes, not a deployment or wallet-verification result.

## Phase 3 — arena hazards

New runs use browser-save format 3 (unrelated to onchain hunt reward versions). One slime patrols the lower central passage from `(6,6)` to `(9,6)` and back, dealing 10 HP on same-tile contact. A marked spike tile at `(7,4)` deals 20 HP while active. Resting, warning and active states use different symbols and outlines; the slime shows its next step. No new walls, shortcuts, purchased assets or sounds are introduced.

Environmental hits give one second of immunity and record actual HP lost. Curse and failed encounter damage bypass environmental immunity. Damage interrupts extraction; deadline and death checks take precedence over collection. Normal slime steps last 900 ms, speeding up to 650 ms when 90 seconds remain. Spikes normally rest for 2,400 ms, warn for 1,200 ms and activate for 600 ms; heightened danger shortens resting to 1,600 ms at a cycle boundary. At 30 seconds the objective warns the player to escape.

A rules-owned 100 ms update advances hazards only in the visible arena with no dialog open. Chambers, inventory/encounter/help dialogs and hidden tabs freeze hazards, not the original three-minute deadline. Long scheduling gaps do not replay accumulated collisions. Reload and chamber return grant one second of protection; reload preserves the original deadline, room outcomes, inventory, HP and hazard progress. Hazard clock changes persist at most once per second; gameplay changes, damage and page hiding flush state immediately. Local-storage failure still permits session-only play. Version-1/2 saves finish without hazards; Play again explicitly starts format 3.

The compact HUD includes the danger stage and a How to survive dialog. Static pixel cues and text work with reduced motion and add no sound. Human balance feedback is pending: verify that danger is avoidable, alternate routes matter and three minutes still feels fair. Automated path checks prove reachability, not fun or competitive fairness. Full verification is recorded in [the phase log](phase-log.md).

Phase 3 verification: frontend lint, production build and the final full browser suite (**171 passed**) succeeded. Original SVG assets, program/client instruction interfaces and normal-app feature flags remain unchanged. Human balance acceptance is still pending.

## Phase 4A — Daily Challenge and personal records

Open **Run menu → Play mode** to select Practice or Daily Challenge, then explicitly Start run. Practice is the initial default; mode preference is remembered separately from the active run. Mode changes are blocked during preparation and active play. **Run menu → How to survive** contains the existing instructions. These dialogs freeze hazards, while an active run's deadline continues.

Daily Challenge publishes its UTC date and seed before starting. For rules revision `extraction-hazards-v1`, the seed is `hextract:extraction:daily:v1:extraction-hazards-v1:YYYY-MM-DD`. Each room hashes `${seed}:room:${id}:draw:${counter}` with SHA-256, beginning at counter zero. Interpret the first four digest bytes as an unsigned big-endian integer. For the inclusive room range, reject values at or above `2^32 - (2^32 % rangeSize)` and retry with the next counter, then use `min + value % rangeSize`. A bounded preparation failure offers retry or Practice; it never silently substitutes random loot. Preparation completes before the 180-second timer starts. November 30, 2026 yields room values `[25, 56, 21, 82, 84, 189]`.

All six rewards are pinned when Start is pressed, independent of opening order or midnight rollover. Healing, curse and timing mechanics are unchanged; timing success still matters. Practice continues to use browser randomness. Public deterministic rewards are not VRF, secret loot, verified fairness or competitive integrity.

New active saves use format **4**, with a cryptographically generated 128-bit run ID, mode, rules revision, daily snapshot (Daily only), and recovery annotation. The existing active-run storage key is retained; hunt saves, balances, transaction journals, keys and Daily Route progress are untouched. Formats 1–3 recover without resetting their outcomes and are excluded from new records. Active format-4 reloads preserve the deadline and rewards and mark the record resumed.

**Run menu → Records** filters Practice/Daily and UTC date, with successful rankings or all-outcome history. Each row expands into carried relics and history. Ranking uses banked gold descending, elapsed milliseconds ascending, then run ID ascending. Only successful extraction is ranked; death and timeout record zero banked gold. Run details → View records hands focus to the Records tab; Escape restores focus to Run menu.

Records use `hextract:extraction:records:v1`, separate from the active run. Terminal run IDs are upserted once, including reloads and repeated snapshots; immediate replay flushes the previous result before replacing the active save. Keep the latest 100 runs per mode, Practice best per rules revision and Daily bests for the latest 30 dates. Archived bests remain visible and labeled outside the retained sample. Summary totals and completion rates describe retained runs, not lifetime statistics. Clearing browser data clears these records. Storage failures allow session-only records and disclose that persistence is unavailable.

Official competition is explicitly unavailable: there is no score-submission endpoint, authoritative validation, shared ranking, prize or wallet requirement. Local data can be edited. Phase 4B must first design trusted movement, timing, encounter validation, interruption treatment and eligibility. No program deployment or normal V6 activation occurs in this release.

The player confirmed Phase 3 had been played and was ready to continue on November 30, 2026. Daily Challenge replay value still needs human review after several runs; automated tests do not establish retention improvements. See [Phase 4A verification](phase-log.md).
