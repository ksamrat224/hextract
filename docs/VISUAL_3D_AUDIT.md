# Hextract visual and 3D experience audit

**Status:** Design and architecture proposal, 13 December 2026. No implementation is authorized by this document. Gameplay rules, contracts, payout arithmetic, transaction flow, and recovery remain unchanged.

## Executive assessment

Hextract already has a working game and a credible technical foundation. The next visual step should make the extraction loop easier to read and more memorable without making the chain state feel faster than it is. A restrained, orthographic 2.5D dungeon is a good fit. Three.js is already present for a decorative background; React Three Fiber (R3F) and Drei are technically compatible candidates for a *replacement presentation layer* for the extraction board, subject to a small performance and mobile proof of concept. The existing Phaser board should remain available as a fallback during that evaluation.

The highest-priority problem is not a missing 3D feature: in an isolated candidate review, the board's available height collapsed to **0 px at 375×667**, while the page still passed a no-document-overflow check. At 844×390 the visible canvas was only about 230×144 px. Fix those layouts and assert a usable board size before investing in 3D.

## Current product and code map

| Area | Current implementation | Implication for visual work |
| --- | --- | --- |
| Frontend | Next.js 16.4.6, React 19.3.0, Phaser 3.90.0, Three.js 0.181.2. R3F and Drei are not installed. | An R3F scene can be added as a client-only, lazy-loaded renderer; integration must be verified against this exact dependency set. |
| Game board | `app/src/game/PhaserBoard.tsx` renders the 16×10 arena, six doors, player, chamber/portal cues, and keyboard/touch movement using existing SVG artwork. | Keep the same grid, coordinates, interaction callbacks and visible quest state. The renderer must consume game state, not decide it. |
| Existing WebGL | `app/src/game/DungeonAtmosphere.tsx` uses a separate low-power Three.js canvas for desktop atmosphere, with capped pixel ratio, WebGL failure handling and reduced-motion behavior. | Running a full R3F arena alongside this canvas and Phaser would waste GPU resources. A new board should replace the active board renderer and fold in or remove the decorative layer. |
| Practice | `app/src/game/ExtractionGame.tsx` manages local, versioned practice state and browser storage; its update loop ticks at 100 ms. | Practice is the safest place to prototype visual presentation. Browser randomness and simulated credits must remain clearly labeled. |
| Devnet Extraction | `app/src/game/StakedExtractionGame.tsx` displays confirmed run snapshots and session/transaction states. It refreshes periodically and more often for pending loot; a separate 250 ms clock updates time-sensitive UI. | Scene animation must not imply an unconfirmed move, reward or result. Avoid rebuilding the scene on every UI tick. |
| Blockchain | `app/src/lib/staked-extraction-chain.ts` and related chain modules handle stake/reservation, delegation, routed MagicBlock ER, session authorization, VRF, commit, collection and receipt recovery. | The renderer must never sign, calculate rewards, sample randomness or issue additional RPC calls. Visual effects follow validated state. |
| Legacy modes | Hunt and fixed-seed Extraction competition remain separate and recoverable. Hunt has its own `watchHunt` subscription path. | Keep the first 3D pass scoped to current Extraction. Do not silently replace legacy screens or assume Hunt's subscription applies to V2. |

The V2 binary is deployed and one fresh-wallet Devnet lifecycle has been verified, but normal-app V2 creation is disabled (`NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false`). The broader three-room, rejection, renewal, interruption and manual Phantom checks remain release work. The Vercel frontend publication also has a project-access block. This audit does not count as any of those checks; see `docs/STAKED_EXTRACTION_V2.md` for the current release record.

## Gameplay experience audit

The current core loop has meaningful decisions: stake fictional demo credits, choose among six chambers, manage HP and hazards, carry at most two relics, decide whether to risk another room, and reach the portal. V2 has no run countdown; timing encounters and the two-second portal hold still matter. Practice uses unverified browser randomness, while Devnet loot uses authenticated VRF and settles through a confirmed receipt. Those distinctions are product information, not decorative details.

The board is functional but visually flat beside the illustrated landing art. Doors and room names carry most of the identity; the arena gives limited environmental feedback about safe movement, danger, carried loot or the portal. The Devnet panel also has to explain preparation, delegation, session authorization, pending randomness, commit and receipt, so adding visual detail must *reduce* cognitive load instead of surrounding a dense status panel with more effects. The HUD should consistently answer: **Where am I? What can I do now? What is confirmed? What remains at risk?**

The interface already has good foundations: a warm Torch Vault palette, Manrope body text, Silkscreen display typography, readable DOM controls and a separate practice path. The visual inconsistency is between the pixel-inspired brand art, a flat tile board, the decorative 3D backdrop and compact utility panels. A single art direction and stronger responsive hierarchy will do more than a technology swap alone.

## Measured layout findings

Measurements came from the isolated candidate at `http://localhost:3244/extraction/v2` on 12 December 2026; they are snapshots, not a full cross-device performance benchmark.

| Viewport | Board wrapper / actual canvas | Finding |
| --- | --- | --- |
| 1280×720 | Wrapper about 894×383 px; canvas about 613×383 px | The 16:10 canvas fits, but leaves wide unused side gutters. Two canvases are mounted on desktop (board and atmosphere). |
| 768×900 | Canvas about 354×221 px | Board becomes much smaller than the available tablet screen. |
| 375×667 | `.extraction-board` about 41 px high; `.game-canvas` **0 px high** | Critical: the arena is effectively hidden, despite no document overflow. |
| 844×390 | Wrapper about 520×144 px; canvas about 230×144 px | Landscape board is too small for reliable tile reading and touch play. |

The fixed `100dvh` extraction shell, flex/grid sizing, mobile action panel and `.game-canvas { flex: 1; min-height: 0; }` can allocate no height to the board. Existing layout tests in `app/tests/extraction-layout.spec.ts` check overflow and controls but do not assert a minimum playable board. The first fix should establish board minimums and a responsive priority order; the app may need an internal panel scroll or a compact panel state on short screens. Do not solve this by clipping controls or hiding status.

**December 13 update:** The Staked Extraction Devnet screen now allows mobile scrolling and keeps a playable board: the tested canvas area is about 210 px high at 375×667 and 230 px at 844×390. This is a targeted Devnet repair, not completion of the wider layout phase. The V2 Practice board still collapses at 375×667 and needs its own responsive fix.

## Recommended visual direction

Build an **orthographic torch-lit miniature vault**: low-poly geometry with crisp silhouettes, cutaway walls, readable floor lanes, six distinctive chamber entrances and a cyan portal. It should feel related to the existing pixel hero and Torch Vault colors rather than like a generic realistic dungeon. Preserve the 16×10 coordinate system and show every actionable tile from the default camera. Use amber for the primary action and torchlight, teal for extraction, and small room accents for identity. Reserve strong animation and color shifts for confirmed events.

Use the environment to explain state: a faint reachable path or selection marker, a clear adjacent-room affordance, hazard silhouettes before commitment, a brief confirmed room reveal, and a distinct pending-VRF state. A reward reveal should start only after the validated callback; a collection celebration should wait for confirmed settlement. Local movement can feel responsive in Practice, while Devnet movement follows the existing confirmed-action contract. Neither renderer should invent predictive results.

Keep all critical HUD and transaction controls in accessible HTML: wallet status, stake, HP, rooms opened, carried gold, inventory choices, action buttons, pending/failed transaction details, proof and receipt links. Silkscreen suits brief labels and numbers; Manrope suits instructions and long button text. Do not put critical text inside a canvas or Drei `Html` overlays that can be occluded, scale poorly or disrupt focus order. Support keyboard, touch, visible focus, reduced motion and sound-off defaults.

The default camera should show the whole usable arena. An optional inspect control may permit a small bounded rotation and two zoom levels, with a clear reset. Free orbit is a poor default because it can hide doors, break direction cues and conflict with touch movement. The game must be fully playable without camera manipulation.

## Three.js / R3F / Drei feasibility

Three.js is already installed and is suitable for a low-poly orthographic scene. R3F would make scene composition and state-driven visual components easier inside React, while Drei provides glTF loading and camera helpers. The versions available at audit time were R3F 9.8.2 and Drei 10.7.9, whose published peer ranges fit the repository's React 19 and Three 0.181 versions. That is a compatibility indication, **not** proof that the full Next.js build or mobile runtime works; confirm with a small spike before adopting them.

Use a client-only dynamic import for the 3D view, render a loading/fallback surface with stable dimensions, and keep Phaser as a selectable fallback for missing WebGL, context loss and weak devices. One active game canvas should be mounted at a time. Favor an orthographic camera, bounded device pixel ratio, shared materials, instanced/merged repeated tiles and static lighting where possible. Lazy-load the scene and chamber assets by need. Three.js alone could render the board, but R3F gives a clearer boundary between confirmed view state and visual components; Drei should be used selectively rather than importing effects indiscriminately.

Useful primary references: [R3F installation and compatibility](https://r3f.docs.pmnd.rs/getting-started/installation), [R3F Canvas](https://r3f.docs.pmnd.rs/api/canvas), [R3F performance guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance), [Drei glTF loader](https://drei.docs.pmnd.rs/loaders/gltf-use-gltf), [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html), [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), and [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

## Proposed presentation architecture

```mermaid
flowchart LR
  A[Practice engine or confirmed Devnet snapshot] --> B[Pure visual-state adapter]
  B --> C[DungeonView]
  C --> D[R3F arena, when supported and enabled]
  C --> E[Existing Phaser fallback]
  A --> F[Accessible DOM HUD and dialogs]
  G[Existing input callbacks] --> A
  D --> G
  E --> G
```

The adapter should translate existing coordinates, room states, player position, hazard state and pending/terminal status into immutable display props. It must contain no payout, VRF, wallet or path-validation logic. Preserve the board's `onMove`/`onInteract` behavior and original grid coordinates. Separate frequent clock/session updates from scene data so a 100–250 ms React tick does not recreate every tile or GLB. Use visual transitions keyed to confirmed state changes, not network request initiation. The DOM remains the source of accessible controls, and the existing chain modules remain the only transaction boundary.

## Asset brief and licensing

Before buying art, make a one-chamber prototype with original placeholder geometry to validate composition. A coherent commercial low-poly pack can then supply or be adapted into:

- Modular floor, cutaway wall, pillar, doorway and torch pieces with consistent scale and a small texture atlas.
- Six recognizable chamber entrances and focal objects: safe-loot pedestal, timing trap, healing shrine, curse altar, mystery reliquary and higher-risk challenge seal.
- Player model with idle, walk and hit reactions; portal; relic representations; spike/slime hazard cues.
- Restrained embers, dust, torch flicker, portal energy and confirmed reward effects, each with a reduced-motion alternative.

Prefer GLB/glTF with optimized meshes and animation clips. Decide texture compression (KTX2), mesh compression (Meshopt/Draco), instancing and level of detail only after profiling real assets. A license review must confirm commercial browser-game use, modification, packaging/bundling, attribution requirements and whether source files may be kept in the repository. Record vendor, item, purchase/order reference, license text and attribution in `assets/LICENSES.md`; keep private invoices or license keys outside the repo. Existing SVGs and brand assets already have provenance there. No purchased model is assumed to exist today.

## Risks and dependencies

| Risk | Mitigation / dependency |
| --- | --- |
| Mobile board has no usable height or landscape readability | Fix layout first; add minimum board-area assertions at all five target viewports. |
| Three simultaneous canvas/GPU contexts | Mount one arena renderer, reuse atmosphere inside it or remove the decorative canvas. |
| Walls/camera hide interaction targets | Orthographic cutaway view; test every tile and chamber at default camera angle. |
| GPU heat, load size and context loss | Measure real low-end phones; cap DPR and effects; use asset budgets, quality tiers and Phaser fallback. |
| 3D animation outruns chain confirmation | Trigger reward/result effects from validated snapshots and receipts only; show honest pending states. |
| Practice and Devnet presentation diverge | Share the visual adapter while preserving separate authoritative state and recovery paths. |
| Camera gestures conflict with movement | Default static camera; optional inspect mode with bounded controls and separate touch targets. |
| Accessibility regresses | Keep actionable controls and status in DOM; preserve focus, labels, keyboard, reduced motion and high-contrast modes. |
| Mixed art packs break identity or license terms | Approve an art bible and asset manifest before bulk purchase/import. |
| Visual release is mistaken for Devnet readiness | Keep V2 flag, Phantom checks, and Vercel access gate separate from the visual flag. |

## Phased implementation plan

1. **Baseline and layout repair.** Capture before screenshots and frame/load measurements on desktop, tablet and real phones. Fix the 375×667 zero-height board and the tiny 844×390 canvas. Add tests for minimum playable board dimensions, all markers visible, controls accessible and no document overflow. Approve a compact art bible and one reference chamber.
2. **Practice-only 3D vertical slice.** Add a lazy, client-only R3F/Drei prototype of the arena and one chamber with original placeholder geometry. Keep the existing movement/interaction callbacks and Phaser fallback. Test keyboard/touch, context loss, reduced motion and a fixed camera. No chain, rule or payout edits.
3. **Art and feedback system.** Integrate licensed, optimized assets for all six chambers, player, hazards and portal. Add confirmed-state lighting and restrained VFX. Set budgets after measurement; target a stable 30 fps on representative lower-end mobile devices and 60 fps on desktop as goals, not current results.
4. **HUD and responsive polish.** Give the board priority, compress secondary information, clarify current action and confirmed versus pending state, and align modal typography and controls. Keep proofs and recovery legible. Recheck all five viewports and screen-reader/keyboard flows.
5. **Gated Devnet presentation.** Feed the 3D renderer only validated V2 snapshots. Exercise delayed VRF, reload, wallet switch, session renewal, failed approvals, commit and exactly-once receipt recovery. Confirm IDL, transactions, rewards and approval counts are unchanged. Do not equate this with the still-pending manual Phantom release check.
6. **Performance and release review.** Test real mobile Safari and Android Chrome, battery/thermal behavior, asset load over slow networks, WebGL context loss and fallback. Roll out behind a visual feature flag. Preserve the existing normal-app V2 creation gate until its separate acceptance criteria pass.

**Acceptance for this visual work:** the board is usable at 375×667, 768×900, 1280×720, 844×390 and 1920×1080; every action remains keyboard/touch accessible; performance goals are measured on named devices; no animation reveals an unconfirmed outcome; and gameplay rules, contracts, transaction sequence, financial arithmetic and recovery behavior are unchanged.
