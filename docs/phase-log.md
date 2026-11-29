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
