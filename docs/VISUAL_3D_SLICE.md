# Practice V2 visual slice — review record

This is a **practice-only visual prototype** behind `NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=true`. The default is `false`. Devnet, Hunt, competition and legacy extraction keep their existing renderers and rules.

The slice uses React Three Fiber 9.8.2 and Drei 10.7.9 with the installed React 19.3.0 and Three 0.181.2. Its 16×10 map, player position, opened entrances, hazard markers and portal are read through a pure display adapter. Movement and interaction still call the existing Practice handlers. All geometry is original placeholder geometry: instanced stone tiles and cutaway walls, six colored entrance markers, an explorer, torches, a teal portal and a pedestal for **Safe Vault only**. Other chamber interiors still use Phaser. No loot or result animation is inferred before a confirmed state change.

The implementation is in `app/src/game/extraction-visual-state.ts`, `PracticeDungeonBoard.tsx` and `ThreeDungeonBoard.tsx`. `ExtractionGame.tsx` selects the practice-only wrapper; `app/src/app/extraction/extraction.css` repairs the board layout. `app/tests/extraction-practice-v2.spec.ts` and `extraction-three-slice.spec.ts` cover minimum canvas size, keyboard movement, one active renderer and fallback. Package manifests, the example feature flag and test configuration changed only to support this slice.

## Before and after

| Viewport | Before | After |
| --- | --- | --- |
| 375×667 | [Collapsed board](evidence/visual-3d-slice/before-375.png) | [Playable 3D board](evidence/visual-3d-slice/after-375.png) |
| 1280×720 | [Phaser arena](evidence/visual-3d-slice/before-1280.png) | [3D arena](evidence/visual-3d-slice/after-1280.png) |
| 844×390 | [Phaser landscape](evidence/visual-3d-slice/before-844.png) | [3D landscape](evidence/visual-3d-slice/after-844.png) |

The active-run views are [mobile](evidence/visual-3d-slice/active-375.png) and [desktop](evidence/visual-3d-slice/active-1280.png). Screenshots use headless Chromium and SwiftShader; they are visual review evidence, not mobile GPU captures.

At 375×667, the old `.game-canvas` box was **333×0px**. The repaired Practice board is **333×208px**. At 844×390 it grows from **520×144px** to **520×325px**. Narrow Practice layouts now scroll vertically, so the board and controls remain visible instead of being clipped. There is no horizontal document overflow at the five tested viewports.

## Performance sample

Four-second `requestAnimationFrame` samples in headless Chromium with SwiftShader, one warm development-server navigation per viewport:

| Renderer | Viewport | Canvas-ready navigation | Frames / 4 seconds | Median frame | 95th percentile |
| --- | --- | ---: | ---: | ---: | ---: |
| Phaser | 375×667 | 1115 ms | 241 | 16.7 ms | 16.7 ms |
| Phaser | 1280×720 | 825 ms | 240 | 16.7 ms | 16.8 ms |
| Three | 375×667 | 565 ms | 222 | 16.7 ms | 16.7 ms |
| Three | 1280×720 | 659 ms | 217 | 16.7 ms | 16.8 ms |

These are browser scheduling measurements, not GPU frame times. Warm dev navigation times are not comparable load benchmarks. The 3D sample averaged about 55 frames/s in software rendering; real phones and production builds still need profiling. DPR is capped at 1.5, antialiasing is off, floor/wall meshes are instanced, and reduced-motion disables decorative movement.

## Verification and remaining issues

- TypeScript, ESLint and production build passed.
- The full browser run passed **251/252** tests; one unrelated legacy wager fixture timed out under four-worker load and passed immediately when rerun alone. The new slice and minimum board-size tests passed.
- WebGL unavailability falls back to Phaser with a visible reason. The probe accepts software WebGL rather than rejecting it as a performance caveat, and it does not force a context loss before mounting Three. A loading placeholder is used during the probe, so only one game renderer mounts at a time.
- Safe Vault is the only detailed 3D chamber. Five chamber interiors remain Phaser; entrance silhouettes and explorer animation are placeholders. The 3D art direction, visibility and contrast need visual approval before expanding.
- Small screens use document scrolling in Practice V2; the board is visible and playable, but a later HUD pass should reduce text density without hiding credits or controls.
- Software-rendered timing is insufficient to approve low-end mobile performance. Profile physical devices before enabling this renderer by default.

No program, reward, VRF, wallet, transaction, recovery or Devnet flag was changed. The normal-app V2/Devnet release gate remains disabled.
