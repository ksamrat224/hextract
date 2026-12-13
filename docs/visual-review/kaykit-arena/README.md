# KayKit arena visual review

This is the Practice-only main arena art pass on `feat/ui_2d`. The existing first-chamber prototype, Phaser fallback, movement grid, rules, wallet flow and Devnet renderer are unchanged. The 3D flag remains opt-in. Review the production candidate locally at `http://localhost:3260/extraction/v2` while its preview server is running.

| Viewport | Before | After |
| --- | --- | --- |
| Desktop 1280×720 | ![Placeholder arena on desktop](before-desktop.png) | ![KayKit arena on desktop](after-desktop.png) |
| Phone 375×667 | ![Placeholder arena on phone](before-mobile.png) | ![KayKit arena on phone](after-mobile.png) |

The new scene uses 26 curated CC0 KayKit models (about 766 KB on disk), a shared texture atlas, instanced floor and wall meshes, cutaway dividers, six decorated doorways, and a small number of warm, purple and teal light pools. See `docs/KAYKIT_ASSET_INVENTORY.md` and `assets/KayKit-Dungeon-License.txt` for the full inventory and license.

## Verification

- Frontend lint, TypeScript and production build passed. The full browser suite passed **254/254**; the final arena-focused suite passed **10/10** after the last visual changes.
- At 375×667, 768×900, 1280×720, 844×390 and 1920×1080, the canvas remained playable, all six numbered entrances and the player marker stayed inside it, and no model request or browser page error was observed. Keyboard movement, chamber entry and the single-canvas Phaser fallback remained covered by browser tests.
- A cold local production load in headless Chromium with **SwiftShader software WebGL** reached the model-rendered arena in about **2.4 s at 1280×720** and **2.0 s at 375×667**. Asset requests totaled 78 entries (about **723 KB transferred**, 1.19 MB decoded including repeated cached atlas requests). A 2.5-second requestAnimationFrame sample observed about **16 fps desktop** and **51 fps phone-sized viewport**. This is a software-renderer baseline, not a physical phone GPU benchmark; repeat on real mobile devices before widening the rollout.

## Remaining issues and approval boundary

- The mobile page still scrolls vertically to show its existing action panel; it has no horizontal overflow. The arena itself is 333×208 px at 375×667. This pass did not redesign the surrounding dashboard.
- Software WebGL at the desktop viewport is slower than the 30 fps mobile performance goal. The scene already caps DPR, instances repeated geometry, avoids shadows and loads only arena assets; profile a real GPU before choosing a lower quality tier.
- Six chamber interiors are deliberately untouched. Stop here for visual approval before adapting their layouts to the KayKit art direction.
