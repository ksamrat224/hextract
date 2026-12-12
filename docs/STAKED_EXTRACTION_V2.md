# Staked Extraction V2 — implementation boundary

Status: **rules prototype only; no wallet-staked Extraction instruction exists or is deployed.** The current main product still has local Extraction Practice, a gated one-entry fixed-seed Extraction competition candidate, and the legacy V5/V6 Hunt. None of these should be described as wallet-staked Extraction.

## Player flow

Connect a Devnet wallet, choose a $1–$100 fictional demo-credit stake, and explicitly start a repeatable Extraction run. The stake is debited and the maximum possible return reserved on Solana before delegation. The player then explores the existing arena and six walkable chambers on MagicBlock, managing 100 HP, a 180-second authoritative clock, a two-relic inventory, timing challenges, hazards and the two-second portal hold. At most three distinct rooms may be opened; the player may extract earlier. Death or timeout returns zero. The portal result is frozen on the ER and committed to Solana; the original stake is **not** refunded again. The player confirms one base-layer collection, which releases the reservation and credits the final return exactly once. A prepared run may be cancelled for a full refund **before Start and before any randomness request**. A pending randomness request must be recovered, never rerolled or replaced with a guessed result.

The old Hunt must remain available under **Legacy Hunt** for unresolved-run recovery. Local Extraction Practice remains a no-wallet way to learn the game. The gated fixed-seed V1 competition and its leaderboard remain separate and unchanged. The default home route should become the wallet-staked Extraction experience only after the new program is deployed and its live lifecycle is verified.

## Proposed demo-credit return schedule

The carried gold is the sum of at most two relics. Its theoretical maximum is 390 (250 + 140). Return includes the stake contribution. Each result is floored to cents. This is a proposed playtest schedule, **not** a published house-edge or profitability guarantee: survival, player route, inventory choices and challenge skill change the distribution.

| Terminal outcome / gold carried through portal | Total return |
| --- | ---: |
| Death, timeout, or 0 gold | 0× stake |
| 1–49 gold | 0.25× stake |
| 50–119 gold | 0.5× stake |
| 120–199 gold | 0.75× stake |
| 200–299 gold | 1× stake |
| 300–349 gold | 1.25× stake |
| 350–390 gold | 1.5× stake |

Reserve `floor(3 × stake_cents / 2)` at creation. The Rust calculation and exhaustive stake/gold boundary tests live in `extraction_stake.rs`. The live instruction must independently recompute both banked gold and payout from the committed run; a browser-supplied score can never credit the ledger.

## Versioned state and authority

Use **new V2 seeds and accounts** for indexed Extraction runs, immutable settlement tickets and receipts. Do not resize or reinterpret the deployed V1 run/receipt, Hunt or V3/V4 accounts. Reuse the existing HuntHouse/HuntPlayer fictional-credit ledger and its one-time allocation so players do not receive a second $100 grant. Its `active` lock should cover both Hunt and Extraction, preventing two overlapping reservations for one wallet; clearing it happens only during base-layer settlement or a proven pre-randomness cancellation. Introduce an explicit rules byte and reject unknown versions. Preserve existing V1/legacy handlers and IDL account layouts for recovery.

| State | Owner and layer | Role | Settlement |
| --- | --- | --- | --- |
| HuntHouse and HuntPlayer | Hextract program, Solana | Shared demo-credit balance, reservation and one active entry | Base-layer only; existing layouts unchanged |
| V2 ticket | Hextract program, Solana | Authority, index, stake, cap, terminal payout and settled bit | Immutable after exactly-once credit |
| V2 Extraction run | Hextract program, created on Solana then delegated | Authoritative movement, HP, clock, inventory, opened mask, pending request and proof | Commit and undelegate at terminal outcome |
| V2 receipt | Hextract program, Solana | Rule version, original stake, gold, return, net, outcome and proof references | Created once after run is back on base |
| Session V2 token | Session Keys program | Four-minute, run-bound movement and encounter authority | Wallet-revocable; never authorizes balance credit |

### Routing

1. **Solana:** initialize the existing ledger only if absent; create the V2 ticket/run, debit stake and reserve the maximum atomically. Create/bind a session only after explicit player action. Delegate the run last.
2. **Router:** resolve the run's actual ER and verify owner/delegation before interaction. Do not hardcode a regional ER endpoint.
3. **ER:** move, enter/leave chambers, request authenticated VRF when a loot encounter needs it, handle the callback, choose inventory, and extract or fail. Keep one pending request and its run/index/room/nonce identity. While pending, freeze movement and the authoritative play clock; on a genuine callback, extend the deadline by exactly the pending interval. Never substitute browser randomness or a loss for a delayed callback.
4. **ER → Solana:** commit and undelegate terminal state. If a signed submission is uncertain, reconcile its original signature and account state before sending another instruction.
5. **Solana:** verify committed state, VRF proofs, gold, return and ticket cap; create a receipt and credit the existing ledger once. Collection remains wallet-only. Token closure and removal of run authorization are separate observable recovery steps.

The V1 public event seed is unsuitable for a staked random-loot mode: its rewards can be computed before staking. The V2 run must use authenticated MagicBlock VRF for each random loot outcome and store each request and fulfillment for independent proof recomputation. Healing and failed timing challenges need no loot draw. The callback may not spend or credit demo balances.

## Release order

1. Build the versioned run/ticket/receipt instructions and VRF callback, with program tests for every chamber, one pending request, replay/spoof rejection, timer pause, cancellation, all payout boundaries, reservation solvency, wallet/session restrictions, death/timeout, commit and idempotent credit.
2. Add the client and browser recovery path. Keep the new Devnet flag off by default. The UI must distinguish local demo gold, wallet-staked demo credits, pending randomness, pending commit and confirmed collection. Keep old Hunt and V1 recovery reachable.
3. Build and compare program/IDL and base/router-selected ER bytes. Use an isolated candidate for fresh-wallet live testing, controlled connection loss and real VRF. Record public evidence. Do not treat local mocks as proof of a live callback or a wallet popup.
4. Complete guided Phantom approval/rejection/reload/renewal/revocation and collection checks. Only then make Staked Extraction the default Devnet path. A failed rollout disables **new** V2 creation while preserving V2 recovery; never restore a binary that cannot read already-created V2 runs.

No program upgrade, Devnet transaction, new allocation, or normal-app feature-flag activation is part of the rules prototype in this document.
