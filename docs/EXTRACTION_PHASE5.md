# Phase 5 — Extraction release verification

Status: **NO-GO for activation**. The onchain rules and receipt paths passed bounded tests, but two automated browser runs timed out before finishing three rooms under the current one-tile-per-transaction controls. A subsequent fresh entry finalized its delegation on Solana but has not appeared on its router-selected ER. Its ER synchronization repeatedly fails with `InsufficientFundsForRent`; a bounded base-layer top-up did not repair the original delegation snapshot. Manual Phantom observations are still pending. Phase 4A delivered local records; Phase 4B implemented the authority and an existing-authority smoke run. Phase 5 verifies that implementation without changing its rules. Phase 6 will separately address randomness and fairness.

## Candidate

- URL while the local server is running: http://localhost:3240/extraction/competition
- Cluster: devnet; extraction competition rules 1.
- Program: `BenkDp3MuSNQshYqTC7PyiWvpBsCQTT5LX6EGYWCQhvj`.
- Organizer: `FcrKifd5HL356zXZ8agnsMSyLdFZgox65Jxe4JTC3avr`.
- Event: `B3iuvCHABTKVnoM6fQJpAFdyiUGZB8xrpR3ea3ZtZcpn`.
- Registered manual Phantom wallet: `CUo6a4eYDXuFzSvnguQQ3XRMqQAg4XsLLHY4sPa6DSwv`.
- Recoverable automated wallet: `6XjDEpZuv5hsivP9WL72YWQTkx8sJYXthKzFTWvoq9xn`, public recovery tag `phase5-browser-a`.
- Base and routed Asia ER ELF SHA-256: `f90c7a74c03b35362c60caf9dcf6fdb6a87858270b15a1d1b842b5302d5acfba`, 1,031,984 bytes. No Phase 5 deployment.

Normal extraction and hunt V6 environment flags are unchanged. This is not prize-ready fairness or mainnet readiness. Rewards use the disclosed public deterministic seed; they are not extraction VRF.

## Repeatable commands

Run from `app/`. Use the existing configured organizer signer; never export or paste secret keys. Organizer commands default to simulation/review and require `--send` for submission. No event is replaced automatically.

```bash
npm run extraction:organizer -- --command=register --event=B3iuvCHABTKVnoM6fQJpAFdyiUGZB8xrpR3ea3ZtZcpn --player=PUBLIC_WALLET --evidence-dir=../docs/releases/phase5
# Add --send after reviewing the registered address and transaction.

npm run verify:extraction-live -- --scenario=verify --event=B3iuvCHABTKVnoM6fQJpAFdyiUGZB8xrpR3ea3ZtZcpn --organizer=FcrKifd5HL356zXZ8agnsMSyLdFZgox65Jxe4JTC3avr --tag=phase5-browser-a --evidence-dir=../docs/releases/phase5
# --scenario=recover --send resumes this exact entry; it never restarts gameplay.
```

The live runner supports `three-room`, `other-rooms`, `death`, `timeout`, `session-expiry`, `recover` and `verify`. A scenario existing in code does not mean it has passed live. Events and registered entries are explicit inputs. Interrupted active entries must use recovery, not replay a route. Each event permits one consumed entry per wallet. Registration is not public self-registration.

The shared public transaction journal reserves funding, fees and rent before broadcast and stops at the user-approved 0.28 SOL cap or an unresolved signed submission. Only one live writer may run per evidence directory. If a process crashes, inspect the journal and process before removing its `.live-writer.lock`; never remove a live process's lock. A sweep back to the organizer counts its fee, while the returned transfer is recorded separately. Session and test keys are memory-only; test keys are reproducible using the existing organizer secret and public tag. Public evidence contains no private key material.

## Automated acceptance

- [x] Full regression after the client refresh change: **215 browser/unit tests passed**; **45 Rust program tests passed**. Frontend lint, TypeScript and production build passed.
- [x] Base and routed ER program bytes match the local ELF: SHA-256 above.
- [x] Browser preparation rejection left no entry; retry prepared and delegated. Rejected session binding reused the funded in-memory key. Reload, runtime revocation rejection/retry and renewal were exercised with automated wallet signing.
- [x] Browser gameplay sent confirmed ER movement and opened two distinct chambers, including recovery after a controlled client response drop. The original run then timed out at 180 seconds, settled with zero gold and stayed off successful rankings. This is a **failed fresh-wallet browser lifecycle**, not a complete pass.
- [x] A second fresh-wallet browser run removed redundant reads from the test harness but also timed out during the route. Its exact entry was recovered, committed and given one zero-gold base receipt. A subsequent client change removes event, registration and receipt reads from active-action refreshes; lint, TypeScript and focused tests passed, but that latency change has **not** passed a fresh-wallet live lifecycle.
- [ ] The user raised the release cap from **0.25 to 0.28 devnet SOL** for one more fresh-wallet run. Wallet `Bq3zNQJX9UcVZerjGY7gGXMVwhAeFZXsMmoCJ1UExKpw` was funded and registered. Its preparation/delegation transaction `5Ao4Wk3WMMKbU7LTK3ZjgqbzSTcxjNkAo97Vw5J5e15iaQwqBusPJzWPqmz4ey5LBvNjoQBQEVdoE4ywP96AEuJY` finalized at slot **527924096**. The router reports Asia ER delegation, but the ER repeatedly failed its `MagicRoot` account synchronization with `InsufficientFundsForRent` at account index 1. The original delegation snapshot carries **1,081,500 lamports** for 292 bytes; a previously successful run carried **2,133,600 lamports**. A reviewed **1,052,100-lamport** transfer to the existing delegated run confirmed at slot **527933020**, signature `ddpzrTFH5Fc4Ym685YEBF3L96xKtz3cDk8cLHDCERBcy6cPuBq38MMMzZAzx7Xo6E2p87ayJW3hn8NhxhB1CeBY`, yet later ER sync attempts still patched the original **1,081,500**. The base account now has **2,133,600** and the ER account remains absent. This suggests a delegation snapshot/rent synchronization incompatibility; it does not establish which component is defective. No session or timed run began. Preserve this entry and stop live actions until a separately reviewed recovery or compatible fix is established. [Public recovery record](releases/phase5/run-B3iuvCHABTKVnoM6fQJpAFdyiUGZB8xrpR3ea3ZtZcpn-Bq3zNQJX9UcVZerjGY7gGXMVwhAeFZXsMmoCJ1UExKpw.json).
- [x] Separate bounded CLI runs opened rooms 0, 2, 4 and rooms 1, 3, 5. Each visited three distinct rooms, used the two-slot inventory, extracted, committed and created a base receipt. Independent read-only verifiers confirmed **44** and **186** demo gold, respectively, and their leaderboard entries. These runs use the contract's existing multi-step movement path and do not prove browser pacing.
- [x] Live simulations rejected wrong-wallet signing, stale nonce, remote room entry, premature extraction and the old key after runtime revocation. Each left the nonce and phase unchanged. Program tests additionally cover duplicate openings and replay.
- [x] A death run settled with zero banked gold. The commit response was dropped **after real submission**; recovery reconciled the original signature, sent no second commit and created one receipt. This was a controlled client interruption, not a provider outage.
- [x] A prepared session expired before Start; the attempt was rejected, then runtime authorization and base token closure were recorded separately. All eight automated test wallets were checked; remaining liquid SOL was swept back. The public journal now reserves **0.253326670 SOL** against the **0.28 SOL** cap, records **0.084459380 SOL** returned, and has no pending signed submissions. Base fees observed from confirmed receipts total **0.000350 SOL**; ER fees are estimated separately. The newest delegated entry remains unresolved on the ER despite finalized preparation and top-up transactions.
- [ ] Manual Phantom approvals, popup counts, rejection, renewal, wallet switch and collection are unobserved.
- [ ] A full three-room run through the current browser movement controls is unverified. Observed one-tile confirmation pacing exceeded the 180-second run deadline twice; the third entry could not start because its delegated account was not visible on the ER. Activation stays blocked until delegation recovery and a fresh-wallet browser lifecycle pass.

Public [transaction evidence](releases/phase5/transactions.json), [summary](releases/phase5/summary.json), [observations](releases/phase5/observations.jsonl), [three-room receipt](releases/phase5/three-room-verification.json) and [other-room receipt](releases/phase5/other-rooms-verification.json) preserve signatures and failed attempts. Automated Wallet Standard signing is not Phantom verification.

## Required manual Phantom observations

All rows remain **pending** until the user supplies actual observations. Record browser/Phantom versions, public wallet, signatures and popup counts; never secrets.

1. **Hold new manual preparation while the newest delegated test entry is unavailable on the ER.** When the candidate is ready again, connect the registered devnet wallet, reject Prepare entry once, retry and complete preparation. Do not start the timed run until browser pacing has passed a fresh-wallet lifecycle.
2. Authorize the session. Reload while prepared, reconnect, reject End gameplay session once, recover and complete it. Reject token closure once, recover and close it. Renew the session.
3. Start explicitly. Confirm movement and room interactions use the session without new wallet approvals. Visit three distinct rooms and replace an item when prompted. The authoritative three-minute clock continues during dialogs and disconnections.
4. Reach the portal, Begin extraction, wait two chain seconds, Finish extraction. Commit to Solana and separately confirm the base receipt. Verify gold, elapsed time, inventory and leaderboard against the receipt.
5. Switch wallets during an approval and recover with the original wallet; ensure neither entry nor signature is silently replaced. Use a separate explicitly registered entry if this cannot be combined safely with the timed run.
6. Verify keyboard/touch controls, focus restoration and scrolling at 375×667, 768×900, 1280×720, 844×390 and 1920×1080.

A brief demo should show registration/preparation, session authorization, a chamber encounter, portal extraction, commit pending, and the confirmed base receipt. Report measured timings, not a latency promise. Keep activation blocked if any required live or manual check is missing or fails.
