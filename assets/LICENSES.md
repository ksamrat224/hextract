# Visual and audio assets

The pixel-art SVGs in `app/public/art/` were created for this repository and may be used with the project. No third-party audio is included. Supplied brand artwork is documented below. Reference screenshots in `pictures/` are local design references and are not distributed.

## Supplied V4 brand assets

`app/public/brand/brand-logo.png` and `pixel-hero.png` were supplied by the project owner from local `pictures/` and explicitly requested for use in the application. Source copies remain local; only these approved copies ship. No broader third-party license or authorship is asserted here.

## Discovery journal

The six guardian lore entries and cosmetic route badges were written for this repository. Discovery lighting uses the existing original tiles and programmatic tinting. This polish adds no third-party visual or sound assets.

## Dashboard fonts

- **Manrope**, Copyright 2018 The Manrope Project Authors. Source: [Google Fonts / Manrope](https://github.com/google/fonts/tree/main/ofl/manrope). SIL Open Font License 1.1; full notice ships at `app/public/licenses/manrope-OFL.txt`.
- **Silkscreen**, Copyright 2001 The Silkscreen Project Authors. Source: [Google Fonts / Silkscreen](https://github.com/google/fonts/tree/main/ofl/silkscreen). SIL Open Font License 1.1; full notice ships at `app/public/licenses/silkscreen-OFL.txt`.

Both fonts are self-hosted through Next.js font optimization. The dashboard adopts the supplied `design.md` and reference's layout direction without copying replacement dungeon artwork. Existing door, player, floor and wall SVGs remain unchanged.

## Extraction hazards

The slime, next-step marker, spike tile and damage outline are original programmatic Phaser graphics authored for this repository. No third-party visual or sound asset is added. Existing door, player, floor and wall SVGs remain unchanged.

## Dungeon atmosphere

The stone rim, torchlight and embers are procedural graphics made for this repository; they add no image or audio assets. The optional renderer uses [three.js](https://threejs.org/) (MIT License, Copyright © 2010–2025 three.js authors; license included in the installed package). The original Phaser map and SVG artwork remain unchanged.

## KayKit dungeon arena

The Practice-only 3D arena uses a curated subset of **KayKit: Dungeon Asset Pack 1.1 FREE**, created and distributed by Kay Lousberg ([kaylousberg.com](https://www.kaylousberg.com/)). The supplied pack license is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and explicitly permits personal, educational and commercial projects. Credit is encouraged but not required. A copy of the supplied notice is at `assets/KayKit-Dungeon-License.txt`; the complete source-asset inventory is in `docs/KAYKIT_ASSET_INVENTORY.md`.

Only selected glTF models, their matching binary buffers and the shared `dungeon_texture.png` atlas under `app/public/models/dungeon/arena/` are distributed. The full downloaded pack under the sibling `gltf/` and `textures/` folders is kept local and ignored by Git. The licensed assets do not include a portal or explorer character; those remain original procedural visuals in the current slice.

## Hextract logo

`app/public/brand/hextract.png` is an unchanged copy of the Hextract branding image supplied by the project owner at `pictures/hextract.png`. It is used in the landing screen, dungeon header and browser icons. No third-party license or authorship is asserted. The existing hero art is unchanged.

## KayKit Adventurers Rogue

The Practice-only 3D explorer uses selected files from **KayKit Adventurers Character Pack 2.0 FREE**, created and distributed by Kay Lousberg ([kaylousberg.com](https://www.kaylousberg.com/)). The supplied license is [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) and explicitly allows commercial use. Its full notice is copied to `assets/KayKit-Adventurers-License.txt`.

Only `Rogue.glb`, the Rig Medium General and Movement Basic animation GLBs, and the dagger glTF with its binary and `rogue_texture.png` ship under `app/public/models/characters/rogue/`. The complete downloaded pack remains local and ignored by Git. The character is a visual layer only; it does not change movement or outcomes.
