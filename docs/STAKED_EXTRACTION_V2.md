# Staked Extraction V2 — gated implementation

Status: **V2 binary deployed and one fresh-wallet Devnet lifecycle verified; normal-app V2 creation remains disabled.** The V2 program instructions, versioned run/ticket/receipt accounts, room VRF callback, local Practice rules, setup route and gated Devnet client now exist. `NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false` remains the normal configuration. Manual Phantom approval, rejection and recovery checks have not been observed. The existing Hunt and fixed-seed Extraction competition remain separate and recoverable.

**Local development opt-in, December 13:** The ignored `app/.env.local` enables V2 on the developer's localhost so the Devnet setup and client can be tried at `http://localhost:3000/extraction/setup`. The committed `.env.example` and public release gate remain disabled. A read-only check reconfirmed the deployed binary and the existing settled V2 receipt; this local opt-in does not complete the outstanding Phantom or full-run checks.

**Preparation clock fix, December 13:** A wallet reported preflight error 6031 at `AuthorizeStakedExtractionV2` after the preceding create-run and create-session instructions succeeded inside simulation. The V2 program accepts expiry only through Solana Clock `now + 240`, while the client had used browser time `now + 240`; even a one-second clock difference could exceed the bound. The shared session builder now reads the base-layer Clock sysvar and sets expiry 225 seconds ahead, leaving a 15-second margin. A read-only combined-transaction simulation for public wallet `CUo6a4eYDXuFzSvnguQQ3XRMqQAg4XsLLHY4sPa6DSwv`, prospective index 9 and a $1 fictional-credit stake passed all four instructions at 812 bytes and 91,621 compute units. No transaction was signed or sent; the wallet remained inactive with next index 9 and 8,600 demo-credit cents. This confirms preflight for that state, not a completed Phantom run.

## Player flow

Connect a Devnet wallet, choose a $1–$100 fictional demo-credit stake, and explicitly start a repeatable Extraction run. The stake is debited and the maximum possible return reserved on Solana before delegation. The player then explores the existing arena and six walkable chambers on MagicBlock, managing 100 HP, a two-relic inventory, timing challenges, hazards and the two-second portal hold. **V2 has no run countdown.** At most three distinct rooms may be opened; the player may extract earlier. Death or explicit wallet-confirmed forfeit returns zero. The portal result is frozen on the ER and committed to Solana; the original stake is **not** refunded again. The player confirms base-layer collection, which releases the reservation and credits the final return exactly once. A prepared run may be cancelled for a full refund **before Start and before any randomness request**. A pending randomness request must be recovered or explicitly forfeited, never rerolled or replaced with a guessed result.

The old Hunt is available under **Legacy Hunt** for unresolved-run recovery. The landing Play action opens Extraction setup, with free Practice selected and Devnet one switch away. New Practice runs have a separate, resettable simulated-credit balance; saved timed Practice runs retain their original three-minute rules. The gated fixed-seed V1 competition and its leaderboard remain separate and unchanged. The Devnet option stays unavailable in the normal app until deployment and live verification.

## Proposed demo-credit return schedule

The carried gold is the sum of at most two relics. Its theoretical maximum is 390 (250 + 140). Return includes the stake contribution. Each result is floored to cents. This is a proposed playtest schedule, **not** a published house-edge or profitability guarantee: survival, player route, inventory choices and challenge skill change the distribution.

| Terminal outcome / gold carried through portal | Total return |
| --- | ---: |
| Death, forfeit, or 0 gold | 0× stake |
| 1–49 gold | 0.25× stake |
| 50–119 gold | 0.5× stake |
| 120–199 gold | 0.75× stake |
| 200–299 gold | 1× stake |
| 300–349 gold | 1.25× stake |
| 350–390 gold | 1.5× stake |

Reserve `floor(3 × stake_cents / 2)` at creation. The Rust calculation and exhaustive stake/gold boundary tests live in `extraction_stake.rs`. The base collection instruction independently recomputes the committed room proofs, carried gold and payout; a browser-supplied score cannot credit the ledger.

## Versioned state and authority

Use **new V2 seeds and accounts** for indexed Extraction runs, immutable settlement tickets and receipts. Do not resize or reinterpret the deployed V1 run/receipt, Hunt or V3/V4 accounts. Reuse the existing HuntHouse/HuntPlayer fictional-credit ledger and its one-time allocation so players do not receive a second $100 grant. Its `active` lock should cover both Hunt and Extraction, preventing two overlapping reservations for one wallet; clearing it happens only during base-layer settlement or a proven pre-randomness cancellation. Introduce an explicit rules byte and reject unknown versions. Preserve existing V1/legacy handlers and IDL account layouts for recovery.

| State | Owner and layer | Role | Settlement |
| --- | --- | --- | --- |
| HuntHouse and HuntPlayer | Hextract program, Solana | Shared demo-credit balance, reservation and one active entry | Base-layer only; existing layouts unchanged |
| V2 ticket | Hextract program, Solana | Authority, index, stake, cap, terminal payout and settled bit | Immutable after exactly-once credit |
| V2 Extraction run | Hextract program, created on Solana then delegated | Authoritative movement, HP, inventory, opened mask, pending request and proof; no run deadline | Commit and undelegate at terminal outcome |
| V2 receipt | Hextract program, Solana | Rule version, original stake, gold, return, net, outcome and proof references | Created once after run is back on base |
| Session V2 token | Session Keys program | Four-minute, run-bound movement and encounter authority | Wallet-revocable; never authorizes balance credit |

### Routing

1. **Solana:** initialize the existing ledger only if absent; create the V2 ticket/run, debit stake and reserve the maximum atomically. Create/bind a session only after explicit player action. Delegate the run last.
2. **Router:** resolve the run's actual ER and verify owner/delegation before interaction. Do not hardcode a regional ER endpoint.
3. **ER:** move, enter/leave chambers, request authenticated VRF when a loot encounter needs it, handle the callback, choose inventory, and extract or fail. Keep one pending request and its run/index/room/slot/nonce identity. While pending, freeze movement and hazard progression. A genuine callback resumes the same run without catching up pending hazards. There is no V2 run deadline.
4. **ER → Solana:** commit and undelegate terminal state. If a signed submission is uncertain, reconcile its original signature and account state before sending another instruction.
5. **Solana:** verify committed state, VRF proofs, gold, return and ticket cap; create a receipt and credit the existing ledger once. Collection remains wallet-only. Token closure and removal of run authorization are separate observable recovery steps.

The V1 public event seed is unsuitable for a staked random-loot mode: its rewards can be computed before staking. The V2 run must use authenticated MagicBlock VRF for each random loot outcome and store each request and fulfillment for independent proof recomputation. Healing and failed timing challenges need no loot draw. The callback may not spend or credit demo balances.

The client stores a public commit signature while undelegation propagates. Rechecking that stage reads the same run instead of signing a second commit. A rejected signature clears its marker during transaction reconciliation; a confirmed receipt clears it after collection.

## Release order

1. Complete adversarial program tests for every chamber, callback authentication/replay, long-absence hazards, cancellation/forfeit, reservations, wallet/session restrictions, commit and exactly-once credit. Pure transition and payout tests alone are insufficient.
2. Complete browser recovery tests for rejected and uncertain preparation, pending VRF, wallet changes, renewal/revocation, inventory replacement, interrupted portal hold, commit and collection. Keep the new Devnet flag off by default and old Hunt/V1 recovery reachable.
3. Build and compare program/IDL and base/router-selected ER bytes. Use an isolated candidate for fresh-wallet live testing, controlled connection loss and real VRF. Record public evidence. Do not treat local mocks as proof of a live callback or a wallet popup.
4. Complete guided Phantom approval/rejection/reload/renewal/revocation and collection checks. Only then make Staked Extraction the default Devnet path. A failed rollout disables **new** V2 creation while preserving V2 recovery; never restore a binary that cannot read already-created V2 runs.

**Release gate:** the compatible program upgrade and one fresh-wallet VRF/collection lifecycle are verified, but new V2 run creation remains disabled in the normal app. The user approved a separate **3.6 SOL V2 ceiling** for the upgrade and one bounded fresh-wallet check; this does not change the old Phase 5 cap. Required Phantom observations, full three-room browser play, other encounter branches, rejection/renewal/revocation checks and controlled interruption checks remain before activation. The Vercel project-access block must be resolved before publishing this frontend.

The read-only `npm run verify:staked-extraction -- --wallet=PUBKEY --index=N --stage=base|er|settled` command checks the configured Devnet binary, router-selected ER binary when delegated, stored V2 rules, room proofs and the requested lifecycle stage. It emits public evidence and never loads or signs with a keypair.

The isolated candidate is available **while its local server is running** at `http://localhost:3244/extraction/setup`. It explicitly sets `NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=true` for that process. To restart it from `app/`, use `NEXT_TEST_DIST=.next-staked-v2-candidate NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=true npm run dev -- --hostname localhost --port 3244`. The developer's ignored `app/.env.local` also enables localhost V2, while committed `.env.example` remains `false`. Connect Phantom only with the wallet you intend to test; Devnet stakes are fictional demo credits, while SOL pays rent and fees.

### Fresh-wallet Devnet evidence, December 12, 2026

- Final V3 ELF and both base/router-selected ER executable hashes: `4e06f10752838412e093311e0f7780d6499c178edecb87ec01cec4360be5000b`. Program upgrade signature: [`4sY6ERhEmdNoUhFaJaXotRyVpJay45Hyi26R3HjHPiUgbdkSnkeEkJ3kt461eJ8CYNyXVedv1fXXBRX1ZpjWjq9M`](https://explorer.solana.com/tx/4sY6ERhEmdNoUhFaJaXotRyVpJay45Hyi26R3HjHPiUgbdkSnkeEkJ3kt461eJ8CYNyXVedv1fXXBRX1ZpjWjq9M?cluster=devnet), slot 532187927.
- Recoverable test wallet `7RWgeMbJSuEjQcF118KEySSYjxfqYDanm1jxHGUT5ZrS` prepared one $1 demo-credit stake at run `Gwg7HCm7BjFZixH5ZwYT3X6YahkVXV4TMok5NC5gBZtQ`. The router selected `https://devnet-as.magicblock.app/`. Preparation included the session and delegation in one confirmed transaction. The room request signature was `2XvbToehe7G4B3kow9MKdG1WbStbAnMTeq3o7BSt6SwHD1wrHv3KzE3bg1posMt5A9yYPN8a7fhqGXUgDLptMXns`; the authenticated callback produced **29 gold** and proof recomputation passed. This run intentionally used the valid early-extraction path after one room; it does not prove all three-room branches live.
- The portal froze a **25-cent total return** (including the stake contribution) for 29 gold, then [`3pQR6amiHyrvKxDZNicCY48V5gpriGSFaBjyVmRzgnencEz874gWQNuDPS65U4FezzhF88LCHJPrHDHuR1YdtQF7`](https://explorer.solana.com/tx/3pQR6amiHyrvKxDZNicCY48V5gpriGSFaBjyVmRzgnencEz874gWQNuDPS65U4FezzhF88LCHJPrHDHuR1YdtQF7?cluster=devnet) committed it. The first collection signature `4Rrd6yN3YoB3cSzkjpRZK4Jhf5vzs9veJzz9jYbiAnNf8dTd9T96KMgU5njPk58CQ3mcRsVP5wzCKEZ48Eghkru4` timed out at the client, was absent on both queried RPCs and expired. Recovery read the **same committed run**, then submitted [`YFp9kyPiWMJKSeeqEjoYxYqkytVxWKQcKgbmRsL1ei5SErq9Eu5DtjPtJPHi2ApkH134SEft1BwvWMUUqnajjgG`](https://explorer.solana.com/tx/YFp9kyPiWMJKSeeqEjoYxYqkytVxWKQcKgbmRsL1ei5SErq9Eu5DtjPtJPHi2ApkH134SEft1BwvWMUUqnajjgG?cluster=devnet), which created one receipt and cleared the shared active lock. The confirmed balance was **$99.25 fictional demo credits**: $100 initial allocation − $1 stake + $0.25 return. Remaining liquid test SOL was swept back to the configured payer, leaving 0.000995 SOL in the test wallet.
- The public-only [transaction journal](evidence/staked-extraction-v2-20261212/transactions.json) and [observations](evidence/staked-extraction-v2-20261212/observations.jsonl) preserve the expired attempt alongside confirmed signatures and timings. No private key or session signer was saved. The journal reserved **0.109461635 SOL** for the bounded test transactions; combined with the prior **3.110509875 SOL** upload buffer, gross capital committed was below the approved 3.6 SOL ceiling. These are controlled client/RPC observations, not a provider-outage claim or a Phantom approval count.

### Guided Phantom acceptance — pending actual user observation

Use only the isolated candidate at `http://localhost:3244/extraction/setup`, with Phantom on Devnet. Record the browser and Phantom versions, public wallet address, actual popup counts and public transaction signatures. The user must perform approvals and rejections in their own extension; the CLI run above does not count. Stop and reconcile a signed transaction when the app reports uncertainty. The normal app stays gated until the required checks pass.

| Scenario | Manual result |
| --- | --- |
| Reject the first $1 preparation approval; confirm no V2 stake was created; retry preparation | Pending |
| Start and move with the four-minute session; enter a chamber and receive authentic VRF loot | Pending |
| Reload and renew the session; verify the same run, nonce, inventory and loot remain | Pending |
| End the session; reject one revocation stage, recover it and confirm the old key cannot act | Pending |
| Open up to three distinct rooms, replace or leave an item, hold the portal, commit and collect once | Pending |
| Cancel a separate prepared run before Start and confirm the full demo-credit refund | Pending |
| Switch wallets during an approval and recover with the original wallet | Pending |
| Check proof, receipt, keyboard and touch controls at the five target viewports | Pending |

Pending-request revocation should be attempted if a callback stays pending long enough for human interaction; otherwise record it as **unobserved**, not failed. The required Phantom results must be written here from the user's observations, separately from automated evidence.

### Local verification, December 12, 2026

- Frontend lint, TypeScript and production build passed. A clean full browser rerun passed **238/238**. The earlier run passed **236/238** while two Extraction viewport cases hit the 30-second timeout under concurrent checks; those also passed on a focused rerun (**17/17** Extraction tests). The browser suite covers legacy Hunt and Extraction recovery and new V2 Practice, economy and proof checks; browser mocks are separate from the live transaction evidence above.
- The existing program suite passed, and the focused V2 rules suite passed **10/10** after final proof and pending-session revocation checks. LiteSVM in this repository cannot load the V3 ELF, so the full program suite ran against the equivalent V0 build; the exact V3 build was restored afterward for deployed-byte verification. The final Anchor build passed. The generated and browser IDLs match; all **53 legacy instructions, 18 legacy accounts and 27 legacy types** remain unchanged. The build adds 11 V2 instructions and three V2 accounts.
- A constructed fresh-player preparation measured **826 serialized bytes** for the combined instructions and **671 bytes** before delegation, with player initialization. The bounded live run simulated and submitted its preparation against the upgraded binary.
- The final SBPF V3 ELF is **1,032,672 bytes** (SHA-256 `4e06f10752838412e093311e0f7780d6499c178edecb87ec01cec4360be5000b`). The program was upgraded at Devnet slot **532187927** with signature `4sY6ERhEmdNoUhFaJaXotRyVpJay45Hyi26R3HjHPiUgbdkSnkeEkJ3kt461eJ8CYNyXVedv1fXXBRX1ZpjWjq9M`. The deployed base program and the `devnet-as.magicblock.app` ER both return that exact executable hash. The previous binary was saved outside the repository for comparison. A V0 upload was rejected by Devnet before the compatible V3 build; it did not replace the old program.
- The installed Solana CLI 3.1.10 rejected V3 during local ELF validation; the already-installed CLI 4.2.2 completed the upgrade using the same funded upload buffer. The old 3.110509875 SOL upload buffer was consumed by the successful upgrade, and its rent was reconciled against the program account. A fresh-wallet V2 stake, authenticated VRF reveal, early extraction and exactly-once collection were subsequently verified; the public signatures and receipt are recorded above.
