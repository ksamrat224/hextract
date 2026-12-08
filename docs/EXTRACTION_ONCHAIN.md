# Phase 4B — MagicBlock extraction candidate

Status: **deployed to devnet; Phase 5 candidate remains NO-GO for normal activation**. A fresh registered wallet subsequently passed the full browser lifecycle with buffered delegation, three chambers, inventory replacement, 106-chain-second extraction, exact-signature finalize recovery and one browser-created 44-gold base receipt. Earlier browser timeouts and an ER synchronization failure remain in the evidence; the synchronization delay is not conclusively explained. Manual Phantom acceptance is pending. See [Phase 5 evidence and checklist](EXTRACTION_PHASE5.md). The user chose MagicBlock/onchain authority before a backend. No database or score-submission API is needed for this candidate: Solana receipt accounts are the source of shared results. Phase 4A browser records remain separate and editable.

## Architecture and trust

The same existing program gains new instructions and separate `extract-*-v1` seeds. Existing V3/V4/V5/V6 accounts, layouts, instructions, rewards and allocations are unchanged. The new rules revision is **extraction competition 1**, not hunt V1 or a new allocation. There are no stakes, credit transfers, tokens or prizes; players pay devnet transaction fees and rent.

- `ExtractionEvent`: base-layer, immutable organizer, index, public 32-byte seed, rules and schedule (180 seconds to seven days).
- `ExtractionEntry`: organizer-only base registration for one wallet/event; consumed atomically when creating the run. Wallets are not unique people. Registration is event eligibility, not Sybil resistance.
- `ExtractionCompetitionRun`: base-created PDA `[extract-run-v1, event, wallet]`, delegated to the router-selected ER. One entry ever per wallet/event, no close or retry instruction. Copies the event schedule/seed so ER actions do not depend on another writable delegated account.
- `ExtractionReceipt`: immutable base-layer PDA `[extract-receipt-v1, run]`, created only after a terminal run has original program ownership again. It is the leaderboard source; delegated, pending or browser-local state is never an accepted receipt.

The program validates one-time registration, wallet/session authority, nonce, cardinal movement, walls, chamber entry/exit, encounter proximity, distinct rooms, inventory, timing challenges, HP, curse, deadline, portal waiting and final totals. No instruction accepts a claimed score, loot value, HP, success boolean or client timestamp. Six room layouts/positions/ranges and the two-slot inventory match the practice prototype.

A public deterministic event seed fixes room values. Hash `hextract:competition:v1` UTF-8 bytes, 32 seed bytes, one room-ID byte, then a little-endian u16 draw counter starting at zero. Read the first four SHA-256 bytes as a big-endian u32; reject at/above `2^32-(2^32 % rangeSize)` and retry, bounded at 1,024 draws; then select `min + draw % rangeSize`. This is **not VRF, secret randomness, anti-bot validation or a claim of cryptographic fairness**. Event registration and the upgrade authority remain explicit trust assumptions.

## Explicit onchain rules differences

Practice is unchanged. The candidate uses `Clock::unix_timestamp` and **whole chain seconds**. Recorded elapsed milliseconds are exact multiples of 1,000; the UI discloses resolution. Order successful receipts by gold descending, elapsed ascending, then run-address ASCII ascending. Failures bank zero and do not rank.

- At most four successful tile steps per chain-second window; each path is bounded to 64 encoded steps and every step collides with the map/hazards. A call cannot spend more than the current four-step allowance. The clock-window policy permits boundary bursts and is not proof of human physical movement.
- Start is explicit after delegation/session preparation. It must leave the full 180 seconds before event closure. The deadline, not browser visibility or a menu, decides timeout.
- Arena hazard time advances in deterministic 250 ms substeps for each elapsed chain second, including disconnections. Hazards freeze in chambers only. Slime position is derived from hazard elapsed time (900 ms/650 ms intervals); spike phase is derived from elapsed time (2,400/1,600 ms rest, 1,200 ms warning, 600 ms active). Crossing 90 seconds switches to the faster formulas. This differs from practice's pause and cycle-boundary rules and needs separate live playtesting.
- Timing challenges persist their start onchain. Stop succeeds in odd chain seconds after that start; same-second stops and starting again while pending are rejected. A failed attempt consumes the room. Timing can be automated; it does not prove human skill.
- Extraction uses explicit Begin, Cancel and Finish controls. Finish needs two chain seconds at the portal. Movement and damage cancel the request. The program verifies elapsed protocol time and location, not physical key-holding. Deadline/death take precedence. This first candidate does not claim identical local hold-control ergonomics.
- Hazards are reconciled on actions; the prototype has an explicit Check hazards/deadline action. Polling only reads state. The displayed timer is an estimate; program time is authoritative. No reload grace or client-supplied pause exists.

These policies require play review before an official event. They are not a prize-ready competitive fairness model.

## Transactions, recovery and UI

`/extraction/competition` is a separate gated candidate using the existing SVG/Phaser board. Normal apps show release status, without wallet actions. Records links to that status; local scores cannot be uploaded. The candidate keeps one primary action beside the board; **Run menu** contains wallet/session/recovery controls and Event & results. The native wallet selector portals into the open menu so it remains clickable, Escape dismisses the correct layer and focus returns properly. A phone canvas has a minimum 300-pixel displayed width at 375×667; setup controls do not squeeze it out.

1. Organizer constructs an event and registers a public player address on base using `buildCompetitionEvent` and `buildCompetitionRegistration`. These helpers return unsigned transactions only; organizer submission/review is explicit.
2. Player preparation builds one base transaction: create the run, then delegate it. Size measurement and simulation precede signing through the existing submission helper. Failed simulation/rejection never triggers an automatic alternative or retry. Real combined CPI compute/propagation remains a live gate.
3. Resolve the run via router `getDelegationStatus`; require an ER route for gameplay. Bind a four-minute, memory-only V2 session on the current runtime after base token creation. New session funding remains 0.002 devnet SOL plus rent/fees. A rejected binding reuses the retained funded key; uncertain transactions require reconciliation. Public token/signer/expiry metadata is separate from practice storage; no private key is persisted.
4. Start, move, enter, resolve, choose inventory and extract with nonce-bound session actions. Movement does not prompt the wallet. One client action is submitted at a time; 1.5-second reads reconcile routing and reject superseded refreshes. Wallet changes remount the candidate and invalidate old guards.
5. Ending a session immediately blocks local signing, then wallet-revokes authorization on the current runtime. Base token closure is a separate explicit wallet action. After reload, derive the token from the run's authorized signer; preserve public recovery metadata until closure. End/close an old key before funding a replacement, avoiding hidden orphaned token funding.
6. Terminal result: wallet schedules `MagicIntentBundleBuilder.commit_and_undelegate`. This is **intent acceptance, not settlement**. Recover until base original ownership is observed. A separate wallet approval creates the immutable receipt. Repeated creation fails onchain; the client first reads an existing receipt and returns without another credit/write. No credit is awarded at any step.
7. Signed submissions use the existing public transaction journal. An uncertain signature blocks another submission; recover its status and the same run. Never silently start another entry or reset its timer. If a reloaded run has no memory session, **Check outcome with wallet** can reconcile its clock/timeout directly with one explicit wallet action without creating or funding another session. A prepared entry that misses the start window remains consumed; no expiry refund or rent-close path is included.

The leaderboard reads base program-owned receipts, then their base program-owned run accounts, and recomputes seed rewards, items, event/organizer/PDA identity, phase, time and sum. Wrong owners, altered totals, incompatible versions and unresolved base state fail closed. Reads are public and currently use RPC account scans; indexing/pagination/rate limiting and independent security review are future production work.

## Enablement and verification

Keep normal configuration unchanged:

```dotenv
NEXT_PUBLIC_EXTRACTION_COMPETITION_ENABLED=false
NEXT_PUBLIC_EXTRACTION_EVENT=
NEXT_PUBLIC_EXTRACTION_ORGANIZER=
```

The candidate additionally requires configured devnet/program ID equality. Existing normal V6 and manual Phantom release gates are unchanged. The browser test candidate uses mocked RPC on localhost:3102; that is not a deployment.

Run:

```bash
NO_DNA=1 anchor build
NO_DNA=1 cargo test
npm --prefix app run lint
npm --prefix app test -- --workers=4
NEXT_TEST_DIST=.next-live-hunts NEXT_PUBLIC_HUNT_V6_ENABLED=false npm --prefix app run build
```

Read-only live receipt verifier (run from `app/`, after a real candidate entry):

```bash
NEXT_PUBLIC_NETWORK=devnet npm run verify:devnet-extraction -- --expect-rules=1 --stage=settled --event=EVENT --organizer=ORGANIZER --player=PLAYER
```

Use `--stage=er` while delegated after a gameplay update to verify routing, base/ER ownership and matching program bytes; use `--stage=settled` after receipt creation to recompute the final result. The two stages cannot substitute for one another. It verifies deployed base bytes against the local ELF and recomputes the settled receipt; it never loads private keys, signs or submits. An active run is not a passed receipt check. Capture ER program bytes and transaction history **while delegated** as separate evidence; a base receipt alone cannot prove the run used the ER rather than base transactions.

### Deployment history and current release gates

- Completed with user approval November 30: extended by 155,464 bytes and upgraded the same program at slot 527856113. Base and router-selected Asia ER match ELF SHA-256 `f90c7a74c03b35362c60caf9dcf6fdb6a87858270b15a1d1b842b5302d5acfba`. Added rent: 789,757,120 lamports; deployment fees: 5,120,000 lamports. See public release evidence.
- The deployed binary/hash and legacy reservation baseline were captured before upgrade; V5/V6 handlers and layouts remain compatible. December 3 read-only comparison confirmed the base, Asia ER and local ELF still match. The historical V5 reservation was not altered.
- Completed on the existing recoverable authority: simulated combined creation/delegation, session-signed start/movement/chamber/open/portal actions, session revocation/token closure, commit/undelegation and base receipt. One safe-room relic banked 39 demo gold in 93 chain seconds; this is not a full three-room or fresh-wallet/manual test.
- A fresh registered wallet completed base create/delegate → observed ER owner → session binding → three chamber encounters and inventory replacement → portal → terminal ER result → commit/undelegate → original base owner → one browser-created receipt. The run took 106 chain seconds and banked 44 demo gold; public signatures and amounts are in [Phase 5 evidence](EXTRACTION_PHASE5.md).
- Automated rejection, uncertain-confirmation recovery, reload/session end/close/renewal, stale nonce, controlled client interruption, death/timeout and duplicate settlement have evidence in Phase 5. Actual Phantom wallet switching, popup counts and rejection/recovery remain pending.
- Manual Phantom interaction and mobile/keyboard review; automated fixtures are not human observations.
- The [isolated Vercel Preview](https://hextract-60e2kigjt-samratkarki225-1939s-projects.vercel.app/extraction/competition) is deployed with Vercel sign-in protection. Normal official play remains unavailable until the manual review passes. No mainnet or prizes are claimed; this test event is not an official competition.

## Sources and limits

The integration uses the repository's pinned Anchor 1.0.2 and MagicBlock SDK 0.16.2 without upgrades. Installed SDK sources and existing hunt delegation/commit contexts were inspected. [MagicBlock transaction lifecycle](https://docs.magicblock.gg/pages/ephemeral-rollups-ers/introduction/transactions) and [Solana clock source](https://github.com/solana-labs/solana/blob/master/sdk/program/src/clock.rs) inform the runtime/time boundaries. LiteSVM validates program logic/account constraints; it cannot prove router, delegation or commit propagation. See [phase log](phase-log.md) for observed results.

The public pre-upgrade review is saved in [release evidence](releases/extraction-candidate-2026-11-30.json): current deployment authority, slot, allocated binary hash, candidate hash, capacity/rent estimate, unchanged legacy IDL definitions and the existing 999-cent V5 reservation. The baseline program dump is kept in ignored `target/extraction-release/`; no private key or secret is part of this evidence.

## November 30 deployment evidence

[Upgrade review](releases/extraction-candidate-2026-11-30.json), [signed public transaction journal](releases/extraction-live-2026-11-30.json), [ER verification](releases/extraction-er-2026-11-30.json) and [settled receipt verification](releases/extraction-settled-2026-11-30.json) record actual observations. The existing historical V5 reservation remains 999 cents with one confirmed reveal; no legacy hunt was changed.

Live testing caught two client integration issues that mocks missed: movement `Vec<u8>` must be converted to a Buffer for Anchor encoding, and RPC discriminator filters require a `memcmp` wrapper. Both were fixed without another program upgrade; regression assertions now cover real IDL encoding and RPC filter structure. An initial harness-only schedule was rejected before signing; missing event configuration interrupted preparation before Start. The same entry was recovered, with the old public session tokens closed explicitly. Session private keys were memory-only and were never written to evidence. Remaining funded signer lamports from exited processes cannot be recovered without their discarded keys; this bounded devnet test does not imply rent/session funding is fully reclaimed.

Read-only re-verification from `app/` uses `NEXT_PUBLIC_NETWORK=devnet node --env-file=.env.local --import tsx scripts/devnet-extraction-live.ts --verify-settled`. The bounded signing harness refuses an existing report unless explicit recovery is requested; do not delete evidence to rerun or register another entry automatically. Its CLI signing is automation, not observed Phantom popups.
