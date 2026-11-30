# Extraction phase log

## Phase 3 — arena hazards (November 29, 2026)

**Goal achieved:** New local Extraction Practice runs add one avoidable slime patrol and one telegraphed spike tile, environmental damage protection, timer-based escalation and accessible danger feedback. Existing extraction saves finish under their previous rules. Earlier prototype work is recorded in [Extraction Practice](EXTRACTION_PRACTICE.md).

**Implementation:** `app/src/game/extraction-hazards.ts` owns deterministic clock, collision, cooldown and save validation. The extraction rules create format-3 saves, preserve legacy versions and add return/reload protection. `ExtractionGame.tsx` reconciles the original deadline before gameplay, advances hazards only during visible arena play, cancels extraction on damage and persists important transitions. `PhaserBoard.tsx` receives optional render-only hazard snapshots; existing hunt rendering and instructions stay intact. A How to survive dialog explains damage, cues, escalation and local-only scoring. Hazard art is original programmatic pixel drawing, without added dependencies or sound.

**Commands:**

- `npm --prefix app run lint`
- `npm --prefix app test -- --workers=4`
- `NEXT_TEST_DIST=.next-live-hunts NEXT_PUBLIC_HUNT_V6_ENABLED=false npm --prefix app run build`
- `git diff --check`

**Verification:** Frontend lint passed. The final full browser suite passed **171 tests (4.0 minutes)**, including seven new hazard checks and existing hunt, wallet, transaction, proof, legacy recovery and responsive checks. The production build and `git diff --check` passed. Ready/active layouts cover 375×667, 768×900, 1280×720, 844×390 and 1920×1080; completed recaps and dialogs cover the four core sizes. Phone and landscape screenshots were reviewed. Initial focused checks found a landscape overflow caused by the help control; its layout was corrected. An earlier full run was interrupted, and the next exposed an existing two-clock-sample result fixture (60.001 seconds instead of exactly one minute). That fixture now uses one end timestamp; the final clean suite passed.

**Manual play-through:** No human Phase 3 playtest recorded. Browser automation exercises actual spike damage, moving clear, inventory pause, keyboard/touch controls, encounters, portal extraction, failure, replay, old saves and responsive layouts. Automated results are not evidence of enjoyable pacing.

**Player flow:** Start a fresh run → inspect the marked hazards → explore rooms or walk around danger → choose carried relics → return to the portal → hold to extract → inspect the confirmed local recap or explicitly replay. Environmental hits appear in history and HP; failures bank zero. Existing hunt/Devnet flows remain separate.

**Trust assumptions and limitations:** Free browser-local practice, fictional demo gold and editable local state. The absolute three-minute deadline continues through dialogs, chambers, hidden tabs and reloads. Hazards freeze outside visible arena interaction; long client scheduling gaps do not replay accumulated collisions. Recovery grants one second of protection. These choices prioritize practice usability and are not a tournament fairness model. No wallet approvals, program instructions, network calls, onchain rewards, leaderboard or deployment are added.

**GO/NO-GO:** **GO for local Phase 3 playtesting:** engineering checks pass. **NO-GO for declaring balance accepted or starting competitive/verified extraction:** human feedback remains pending. Review hazard readability, alternate routes, touch/keyboard timing and the three-minute deadline before expanding the feature set.

**Next phase (not started):** Phase 4 leaderboard. Verified competition and onchain extraction need their own authority, fairness, recovery and rollout design; this phase does not authorize them.

## Phase 4A — Daily Extraction Challenge and local records (November 30, 2026)

**Implemented:** Optional Daily Challenge fixes each room's loot using a published UTC seed and revision. Preparation completes before starting the countdown; mode and date remain pinned for an active run. Practice remains the default and uses existing browser randomness. A single Run menu replaces How to survive, with Play mode, Records and How to survive tabs. Records include successful rankings, all-outcome history, retained-sample statistics, archived personal bests and expandable relic/history details. Result details hand off to Records without stacked dialogs.

**Compatibility:** Save format 4 adds stable IDs, mode/revision, a challenge snapshot and resumed metadata. Formats 1–3 recover with their original rules and do not enter new records. Terminal IDs are deduplicated and flushed before immediate replay; failures bank zero. Retention is the latest 100 runs per mode, Practice best per revision and Daily bests for the latest 30 dates. Storage failure leaves session-only gameplay and records available. All records are editable browser data, not verified competition.

**Human evidence:** The player confirmed that they had played Phase 3 hazards and were ready to continue. This closes the qualitative approval-to-proceed gate; it is not a measured balance study or evidence that Daily Challenge improves retention. Daily replay-value feedback remains pending after several real runs.

**Verification scope:** Canonical SHA-256 fixture and rejection sampling, UTC rollover, opening-order independence, immutable daily snapshots, preparation failure, resume without rerolls, legacy recovery, record validation, millisecond ordering, deduplication, retention, mode separation and unavailable record storage. Browser flows cover actual chamber/inventory/portal completion, result-to-records focus handoff, keyboard tabs, Escape, internal scrolling and layouts at 375×667, 768×900, 1280×720, 844×390 and 1920×1080. Existing hunt and Devnet recovery checks remain in the full suite.

**Trust boundary:** No program instruction, account layout, client chain interface, hunt reward table, SVG artwork or normal V6 flag change. No deployment, backend, wallet prompt, official submission, shared leaderboard or prize. Public Daily hashing is not MagicBlock VRF. Manual Phantom verification remains a separate pending release check. Phase 4B verified competition and Phase 5 onchain extraction are not started.

**Final engineering verification:** `npm --prefix app run lint` passed. `npm --prefix app test -- --workers=4` passed all **187 tests** (including 16 new Phase 4A checks). `NEXT_TEST_DIST=.next-live-hunts NEXT_PUBLIC_HUNT_V6_ENABLED=false npm --prefix app run build` passed, including TypeScript checking and static generation. `git diff --check` passed. Reviewed Daily active screenshots at 375×667 and 1280×720 and Records at 844×390; automated checks cover all five target sizes. Screenshots are temporary review artifacts in `/tmp/hextract-daily-*.png` and `/tmp/hextract-records-*.png`. Initial focused checks found and corrected a resume-metadata persistence delay and test fixture/selectors; the final full suite is clean.
