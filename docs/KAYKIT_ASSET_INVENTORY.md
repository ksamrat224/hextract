# KayKit Dungeon Pack 1.1 asset inventory

Source: supplied `KayKit_Dungeon_Pack_1.1_FREE` download by Kay Lousberg. License: CC0 1.0 (see `assets/KayKit-Dungeon-License.txt`). The source glTF folder contains 211 models; all use a shared 1024×1024 RGBA `dungeon_texture.png` atlas. Coordinates below are raw accessor-space bounds before node transforms. Most meshes use +Y as up. Floor surfaces lie in X/Z; wall modules extend along X and face ±Z. The arena scales small floor tiles by 0.5 and four-unit walls/doorways by about 0.25 to fit the one-unit gameplay grid.

Only rows marked **Yes** are copied into the tracked `arena/` directory. Each selected `.gltf` has its matching `.bin`; the atlas sits beside them so glTF texture URIs remain valid. The complete downloaded source remains ignored by Git.

## Arena mapping

| Gameplay element | Selected models | Placement and orientation |
| --- | --- | --- |
| Walkable 16×10 grid | `floor_tile_small` plus broken and decorated variants | One model per tile, scaled 0.5; no collision changes. |
| Boundary and divider walls | `wall`, `wall_corner`, `wall_cracked`, `wall_arched` | Four-unit modules scaled about 0.25; vertical runs rotate 90°. Foreground and inner dividers are cut away for visibility. |
| Six chamber doors | `wall_doorway`, `pillar`, colored banners | The model already includes a door mesh. It sits toward the edge of each quest tile; the door mesh hides only after that entrance is confirmed opened. |
| Copper Watch / Silver Sentinel | Yellow banner and `chest` / white banner and `sword_shield_gold` | Small heraldic props above or behind the entrance, clear of the approach tile. |
| Emerald Maw / Obsidian Keep | Green banner and weeds / brown banner and `candle_lit` | Entrance identity only; no altered room odds or mechanics. |
| Crown Vault / Dragon Hoard | Blue banner and `chest_gold` / red banner and `barrel_large` | Entrance identity only; labels remain visible. |
| Structural and ambient details | `pillar_decorated`, `torch_mounted`, `barrel_small`, `rubble_half` | On non-walkable wall tiles, with a small fixed set of warm lights. |
| Player and extraction portal | Original procedural geometry | No matching player or portal exists in this pack; the portal retains cool teal lighting. |

All source models use one textured material and the same atlas. The chosen door, chest and a few other props contain more than one mesh; those are cloned with shared geometry/material, while repeated single-mesh floors and walls are instanced. The raw bounds below are not collision shapes and are never fed into gameplay.

| Model | Used in arena | Raw bounds X×Y×Z | Triangles | Dependencies | Intended use |
| --- | --- | ---: | ---: | --- | --- |
| `banner_blue` | No | 1.50×3.20×0.31 | 97 | banner_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_brown` | No | 1.50×3.20×0.31 | 97 | banner_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_green` | No | 1.50×3.20×0.31 | 97 | banner_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_blue` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_brown` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_green` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_red` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_white` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternA_yellow` | **Yes** | 1.50×3.20×0.31 | 110 | banner_patternA_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_blue` | No | 1.50×3.20×0.31 | 97 | banner_patternB_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_brown` | No | 1.50×3.20×0.31 | 97 | banner_patternB_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_green` | No | 1.50×3.20×0.31 | 97 | banner_patternB_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_red` | No | 1.50×3.20×0.31 | 97 | banner_patternB_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_white` | No | 1.50×3.20×0.31 | 97 | banner_patternB_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternB_yellow` | No | 1.50×3.20×0.31 | 97 | banner_patternB_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_blue` | No | 1.50×3.20×0.31 | 97 | banner_patternC_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_brown` | No | 1.50×3.20×0.31 | 97 | banner_patternC_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_green` | No | 1.50×3.20×0.31 | 97 | banner_patternC_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_red` | No | 1.50×3.20×0.31 | 97 | banner_patternC_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_white` | No | 1.50×3.20×0.31 | 97 | banner_patternC_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_patternC_yellow` | No | 1.50×3.20×0.31 | 97 | banner_patternC_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_red` | No | 1.50×3.20×0.31 | 97 | banner_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_blue` | No | 2.23×3.20×0.37 | 639 | banner_shield_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_brown` | No | 2.23×3.20×0.37 | 639 | banner_shield_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_green` | No | 2.23×3.20×0.37 | 639 | banner_shield_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_red` | No | 2.23×3.20×0.37 | 639 | banner_shield_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_white` | No | 2.23×3.20×0.37 | 639 | banner_shield_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_shield_yellow` | No | 2.23×3.20×0.37 | 639 | banner_shield_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_blue` | No | 1.10×3.17×0.36 | 83 | banner_thin_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_brown` | No | 1.10×3.17×0.36 | 83 | banner_thin_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_green` | No | 1.10×3.17×0.36 | 83 | banner_thin_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_red` | No | 1.10×3.17×0.36 | 83 | banner_thin_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_white` | No | 1.10×3.17×0.36 | 83 | banner_thin_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_thin_yellow` | No | 1.10×3.17×0.36 | 83 | banner_thin_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_blue` | No | 3.70×3.20×0.36 | 263 | banner_triple_blue.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_brown` | No | 3.70×3.20×0.36 | 263 | banner_triple_brown.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_green` | No | 3.70×3.20×0.36 | 263 | banner_triple_green.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_red` | No | 3.70×3.20×0.36 | 263 | banner_triple_red.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_white` | No | 3.70×3.20×0.36 | 263 | banner_triple_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_triple_yellow` | No | 3.70×3.20×0.36 | 263 | banner_triple_yellow.bin, dungeon_texture.png | entrance heraldry |
| `banner_white` | No | 1.50×3.20×0.31 | 97 | banner_white.bin, dungeon_texture.png | entrance heraldry |
| `banner_yellow` | No | 1.50×3.20×0.31 | 97 | banner_yellow.bin, dungeon_texture.png | entrance heraldry |
| `barrel_large` | **Yes** | 1.80×2.00×1.80 | 561 | barrel_large.bin, dungeon_texture.png | environment / entrance prop |
| `barrel_large_decorated` | No | 1.94×2.56×1.86 | 1,047 | barrel_large_decorated.bin, dungeon_texture.png | environment / entrance prop |
| `barrel_small` | **Yes** | 1.00×1.02×1.00 | 207 | barrel_small.bin, dungeon_texture.png | environment / entrance prop |
| `barrel_small_stack` | No | 1.85×1.77×1.00 | 1,149 | barrel_small_stack.bin, dungeon_texture.png | environment / entrance prop |
| `barrier` | No | 4.00×1.10×0.50 | 90 | barrier.bin, dungeon_texture.png | other pack prop (not used) |
| `barrier_colum_half` | No | 2.35×1.40×0.70 | 86 | barrier_colum_half.bin, dungeon_texture.png | other pack prop (not used) |
| `barrier_column` | No | 4.00×1.40×0.70 | 110 | barrier_column.bin, dungeon_texture.png | other pack prop (not used) |
| `barrier_corner` | No | 2.39×1.40×2.39 | 128 | barrier_corner.bin, dungeon_texture.png | other pack prop (not used) |
| `barrier_half` | No | 2.00×1.10×0.50 | 42 | barrier_half.bin, dungeon_texture.png | other pack prop (not used) |
| `bed_decorated` | No | 2.61×1.70×3.06 | 1,410 | bed_decorated.bin, dungeon_texture.png | other pack prop (not used) |
| `bed_floor` | No | 1.50×0.56×3.00 | 232 | bed_floor.bin, dungeon_texture.png | other pack prop (not used) |
| `bed_frame` | No | 1.50×1.06×3.00 | 304 | bed_frame.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_A_brown` | No | 0.37×0.89×0.37 | 144 | bottle_A_brown.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_A_green` | No | 0.37×0.89×0.37 | 144 | bottle_A_green.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_A_labeled_brown` | No | 0.37×0.89×0.37 | 144 | bottle_A_labeled_brown.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_A_labeled_green` | No | 0.37×0.89×0.37 | 144 | bottle_A_labeled_green.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_B_brown` | No | 0.55×0.89×0.55 | 144 | bottle_B_brown.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_B_green` | No | 0.55×0.89×0.55 | 144 | bottle_B_green.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_C_brown` | No | 0.74×0.91×0.74 | 144 | bottle_C_brown.bin, dungeon_texture.png | other pack prop (not used) |
| `bottle_C_green` | No | 0.74×0.91×0.74 | 144 | bottle_C_green.bin, dungeon_texture.png | other pack prop (not used) |
| `box_large` | No | 1.50×1.50×1.50 | 188 | box_large.bin, dungeon_texture.png | environment / entrance prop |
| `box_small` | No | 1.00×1.00×1.00 | 188 | box_small.bin, dungeon_texture.png | environment / entrance prop |
| `box_small_decorated` | No | 1.49×1.48×1.49 | 928 | box_small_decorated.bin, dungeon_texture.png | environment / entrance prop |
| `box_stacked` | No | 3.48×3.31×3.63 | 2,173 | box_stacked.bin, dungeon_texture.png | environment / entrance prop |
| `candle` | No | 0.33×0.87×0.33 | 66 | candle.bin, dungeon_texture.png | environment / entrance prop |
| `candle_lit` | **Yes** | 0.33×1.05×0.33 | 120 | candle_lit.bin, dungeon_texture.png | environment / entrance prop |
| `candle_melted` | No | 0.33×0.70×0.33 | 66 | candle_melted.bin, dungeon_texture.png | environment / entrance prop |
| `candle_thin` | No | 0.19×0.87×0.19 | 66 | candle_thin.bin, dungeon_texture.png | environment / entrance prop |
| `candle_thin_lit` | No | 0.19×1.05×0.19 | 120 | candle_thin_lit.bin, dungeon_texture.png | environment / entrance prop |
| `candle_triple` | No | 0.50×0.87×0.39 | 198 | candle_triple.bin, dungeon_texture.png | environment / entrance prop |
| `ceiling_tile` | No | 4.00×0.35×4.00 | 60 | ceiling_tile.bin, dungeon_texture.png | other pack prop (not used) |
| `chair` | No | 0.75×1.23×0.75 | 294 | chair.bin, dungeon_texture.png | other pack prop (not used) |
| `chest` | **Yes** | 1.70×0.97×1.91 | 728 | chest.bin, dungeon_texture.png | environment / entrance prop |
| `chest_gold` | **Yes** | 1.70×1.21×1.91 | 1,568 | chest_gold.bin, dungeon_texture.png | environment / entrance prop |
| `coin` | No | 0.36×0.13×0.36 | 80 | coin.bin, dungeon_texture.png | other pack prop (not used) |
| `coin_stack_large` | No | 1.44×1.16×1.66 | 1,776 | coin_stack_large.bin, dungeon_texture.png | other pack prop (not used) |
| `coin_stack_medium` | No | 0.99×0.64×1.03 | 968 | coin_stack_medium.bin, dungeon_texture.png | other pack prop (not used) |
| `coin_stack_small` | No | 0.96×0.48×0.90 | 416 | coin_stack_small.bin, dungeon_texture.png | other pack prop (not used) |
| `column` | No | 0.70×1.40×0.70 | 44 | column.bin, dungeon_texture.png | pillar / structure |
| `crates_stacked` | No | 2.09×2.14×2.25 | 1,331 | crates_stacked.bin, dungeon_texture.png | environment / entrance prop |
| `floor_dirt_large` | No | 4.00×0.21×4.00 | 104 | floor_dirt_large.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_large_rocky` | No | 4.00×0.39×4.00 | 187 | floor_dirt_large_rocky.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_A` | No | 2.00×0.19×2.00 | 45 | floor_dirt_small_A.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_B` | No | 2.00×0.19×2.00 | 36 | floor_dirt_small_B.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_C` | No | 2.00×0.21×2.00 | 33 | floor_dirt_small_C.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_D` | No | 2.00×0.14×2.00 | 20 | floor_dirt_small_D.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_corner` | No | 2.00×0.15×2.00 | 56 | floor_dirt_small_corner.bin, dungeon_texture.png | floor / tile variant |
| `floor_dirt_small_weeds` | No | 2.00×0.30×2.00 | 416 | floor_dirt_small_weeds.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_allsides` | No | 2.20×2.00×2.20 | 360 | floor_foundation_allsides.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_corner` | No | 2.10×2.00×2.10 | 202 | floor_foundation_corner.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_diagonal_corner` | No | 2.10×2.00×2.10 | 111 | floor_foundation_diagonal_corner.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_front` | No | 2.00×2.00×2.10 | 123 | floor_foundation_front.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_front_and_back` | No | 2.00×2.00×2.20 | 202 | floor_foundation_front_and_back.bin, dungeon_texture.png | floor / tile variant |
| `floor_foundation_front_and_sides` | No | 2.20×2.00×2.10 | 281 | floor_foundation_front_and_sides.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_big_grate` | No | 4.00×1.05×4.00 | 292 | floor_tile_big_grate.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_big_grate_open` | No | 4.00×1.05×4.00 | 284 | floor_tile_big_grate_open.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_big_spikes` | No | 4.00×2.10×4.00 | 638 | floor_tile_big_spikes.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_extralarge_grates` | No | 8.00×1.13×8.00 | 772 | floor_tile_extralarge_grates.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_extralarge_grates_open` | No | 8.00×1.13×8.00 | 764 | floor_tile_extralarge_grates_open.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_grate` | No | 4.00×1.03×2.00 | 142 | floor_tile_grate.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_grate_open` | No | 4.00×1.03×2.00 | 140 | floor_tile_grate_open.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_large` | No | 4.00×0.15×4.00 | 188 | floor_tile_large.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_large_rocks` | No | 4.00×0.64×4.00 | 338 | floor_tile_large_rocks.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small` | **Yes** | 2.00×0.15×2.00 | 66 | floor_tile_small.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_broken_A` | **Yes** | 2.00×0.15×2.00 | 94 | floor_tile_small_broken_A.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_broken_B` | **Yes** | 2.00×0.15×2.00 | 76 | floor_tile_small_broken_B.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_corner` | No | 2.00×0.15×2.00 | 31 | floor_tile_small_corner.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_decorated` | **Yes** | 2.00×0.77×2.00 | 390 | floor_tile_small_decorated.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_weeds_A` | **Yes** | 2.00×0.30×2.00 | 589 | floor_tile_small_weeds_A.bin, dungeon_texture.png | floor / tile variant |
| `floor_tile_small_weeds_B` | No | 2.00×0.30×2.00 | 447 | floor_tile_small_weeds_B.bin, dungeon_texture.png | floor / tile variant |
| `floor_wood_large` | No | 4.00×0.15×4.00 | 272 | floor_wood_large.bin, dungeon_texture.png | floor / tile variant |
| `floor_wood_large_dark` | No | 4.00×0.15×4.00 | 272 | floor_wood_large_dark.bin, dungeon_texture.png | floor / tile variant |
| `floor_wood_small` | No | 2.00×0.15×2.00 | 78 | floor_wood_small.bin, dungeon_texture.png | floor / tile variant |
| `floor_wood_small_dark` | No | 2.00×0.15×2.00 | 78 | floor_wood_small_dark.bin, dungeon_texture.png | floor / tile variant |
| `keg` | No | 1.80×2.05×2.00 | 807 | keg.bin, dungeon_texture.png | environment / entrance prop |
| `keg_decorated` | No | 3.52×2.05×2.00 | 2,058 | keg_decorated.bin, dungeon_texture.png | environment / entrance prop |
| `key` | No | 0.90×0.40×0.14 | 160 | key.bin, dungeon_texture.png | other pack prop (not used) |
| `keyring` | No | 1.03×0.26×1.21 | 728 | keyring.bin, dungeon_texture.png | other pack prop (not used) |
| `keyring_hanging` | No | 0.68×1.22×0.38 | 728 | keyring_hanging.bin, dungeon_texture.png | other pack prop (not used) |
| `pillar` | **Yes** | 1.50×4.00×1.50 | 136 | pillar.bin, dungeon_texture.png | pillar / structure |
| `pillar_decorated` | **Yes** | 2.23×4.00×1.71 | 761 | pillar_decorated.bin, dungeon_texture.png | pillar / structure |
| `plate` | No | 0.97×0.13×0.97 | 120 | plate.bin, dungeon_texture.png | other pack prop (not used) |
| `plate_food_A` | No | 1.02×0.79×0.97 | 547 | plate_food_A.bin, dungeon_texture.png | other pack prop (not used) |
| `plate_food_B` | No | 0.97×0.24×0.97 | 306 | plate_food_B.bin, dungeon_texture.png | other pack prop (not used) |
| `plate_small` | No | 0.49×0.13×0.49 | 120 | plate_small.bin, dungeon_texture.png | other pack prop (not used) |
| `plate_stack` | No | 1.00×0.56×1.00 | 360 | plate_stack.bin, dungeon_texture.png | other pack prop (not used) |
| `rubble_half` | **Yes** | 4.00×3.50×3.00 | 390 | rubble_half.bin, dungeon_texture.png | environment / entrance prop |
| `rubble_large` | No | 8.13×3.50×3.18 | 788 | rubble_large.bin, dungeon_texture.png | environment / entrance prop |
| `shelf_large` | No | 2.00×0.45×0.50 | 76 | shelf_large.bin, dungeon_texture.png | other pack prop (not used) |
| `shelf_small` | No | 1.00×0.40×0.50 | 60 | shelf_small.bin, dungeon_texture.png | other pack prop (not used) |
| `shelf_small_candles` | No | 1.00×0.99×0.50 | 231 | shelf_small_candles.bin, dungeon_texture.png | other pack prop (not used) |
| `shelves` | No | 2.00×1.95×0.50 | 152 | shelves.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs` | No | 5.00×5.10×4.00 | 358 | stairs.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_long` | No | 5.00×5.10×8.00 | 442 | stairs_long.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_long_modular_center` | No | 2.00×4.00×8.00 | 54 | stairs_long_modular_center.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_long_modular_left` | No | 1.50×5.10×8.00 | 248 | stairs_long_modular_left.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_long_modular_right` | No | 1.50×5.10×8.00 | 248 | stairs_long_modular_right.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_modular_center` | No | 2.00×4.00×4.00 | 54 | stairs_modular_center.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_modular_left` | No | 1.50×5.10×4.00 | 206 | stairs_modular_left.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_modular_right` | No | 1.50×5.10×4.00 | 206 | stairs_modular_right.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_narrow` | No | 4.00×5.10×4.00 | 358 | stairs_narrow.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_wall_left` | No | 4.00×5.10×5.00 | 574 | stairs_wall_left.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_wall_right` | No | 4.00×5.10×5.00 | 574 | stairs_wall_right.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_walled` | No | 5.00×4.00×4.00 | 790 | stairs_walled.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_wide` | No | 7.00×5.10×4.00 | 358 | stairs_wide.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_wood` | No | 3.30×4.05×6.00 | 296 | stairs_wood.bin, dungeon_texture.png | other pack prop (not used) |
| `stairs_wood_decorated` | No | 3.30×4.05×6.00 | 2,537 | stairs_wood_decorated.bin, dungeon_texture.png | other pack prop (not used) |
| `stool` | No | 0.75×0.50×0.75 | 172 | stool.bin, dungeon_texture.png | other pack prop (not used) |
| `sword_shield` | No | 2.23×1.67×0.34 | 542 | sword_shield.bin, dungeon_texture.png | environment / entrance prop |
| `sword_shield_broken` | No | 1.43×1.96×0.34 | 396 | sword_shield_broken.bin, dungeon_texture.png | environment / entrance prop |
| `sword_shield_gold` | **Yes** | 2.23×1.67×0.34 | 542 | sword_shield_gold.bin, dungeon_texture.png | environment / entrance prop |
| `table_long` | No | 2.00×1.00×4.00 | 280 | table_long.bin, dungeon_texture.png | other pack prop (not used) |
| `table_long_broken` | No | 2.41×1.27×4.40 | 550 | table_long_broken.bin, dungeon_texture.png | other pack prop (not used) |
| `table_long_decorated_A` | No | 2.06×1.89×4.00 | 1,961 | table_long_decorated_A.bin, dungeon_texture.png | other pack prop (not used) |
| `table_long_decorated_C` | No | 2.00×2.77×4.03 | 3,499 | table_long_decorated_C.bin, dungeon_texture.png | other pack prop (not used) |
| `table_long_tablecloth` | No | 2.00×1.00×4.00 | 354 | table_long_tablecloth.bin, dungeon_texture.png | other pack prop (not used) |
| `table_long_tablecloth_decorated_A` | No | 2.06×1.89×4.00 | 2,035 | table_long_tablecloth_decorated_A.bin, dungeon_texture.png | other pack prop (not used) |
| `table_medium` | No | 2.00×1.00×2.00 | 256 | table_medium.bin, dungeon_texture.png | other pack prop (not used) |
| `table_medium_broken` | No | 2.28×0.97×2.43 | 247 | table_medium_broken.bin, dungeon_texture.png | other pack prop (not used) |
| `table_medium_decorated_A` | No | 2.00×1.89×2.00 | 1,186 | table_medium_decorated_A.bin, dungeon_texture.png | other pack prop (not used) |
| `table_medium_tablecloth` | No | 2.00×1.00×2.00 | 270 | table_medium_tablecloth.bin, dungeon_texture.png | other pack prop (not used) |
| `table_medium_tablecloth_decorated_B` | No | 2.00×1.89×2.00 | 1,200 | table_medium_tablecloth_decorated_B.bin, dungeon_texture.png | other pack prop (not used) |
| `table_small` | No | 1.00×1.00×1.00 | 192 | table_small.bin, dungeon_texture.png | other pack prop (not used) |
| `table_small_decorated_A` | No | 1.04×1.62×1.21 | 986 | table_small_decorated_A.bin, dungeon_texture.png | other pack prop (not used) |
| `table_small_decorated_B` | No | 1.01×2.16×1.00 | 1,576 | table_small_decorated_B.bin, dungeon_texture.png | other pack prop (not used) |
| `torch` | No | 0.55×1.04×0.55 | 216 | torch.bin, dungeon_texture.png | torch / light prop |
| `torch_lit` | No | 0.55×1.13×0.55 | 270 | torch_lit.bin, dungeon_texture.png | torch / light prop |
| `torch_mounted` | **Yes** | 0.55×1.06×0.62 | 278 | torch_mounted.bin, dungeon_texture.png | torch / light prop |
| `trunk_large_A` | No | 1.50×1.00×1.30 | 204 | trunk_large_A.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_large_B` | No | 1.50×1.00×1.30 | 204 | trunk_large_B.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_large_C` | No | 1.50×1.00×1.30 | 204 | trunk_large_C.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_medium_A` | No | 0.95×0.73×0.88 | 148 | trunk_medium_A.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_medium_B` | No | 0.95×0.73×0.88 | 148 | trunk_medium_B.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_medium_C` | No | 0.95×0.73×0.88 | 148 | trunk_medium_C.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_small_A` | No | 0.68×0.48×0.58 | 204 | trunk_small_A.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_small_B` | No | 0.68×0.48×0.58 | 204 | trunk_small_B.bin, dungeon_texture.png | other pack prop (not used) |
| `trunk_small_C` | No | 0.68×0.48×0.58 | 204 | trunk_small_C.bin, dungeon_texture.png | other pack prop (not used) |
| `wall` | **Yes** | 4.00×4.00×1.00 | 494 | wall.bin, dungeon_texture.png | wall / doorway module |
| `wall_Tsplit` | No | 4.00×4.00×2.50 | 596 | wall_Tsplit.bin, dungeon_texture.png | wall / doorway module |
| `wall_Tsplit_sloped` | No | 4.00×4.00×2.50 | 555 | wall_Tsplit_sloped.bin, dungeon_texture.png | wall / doorway module |
| `wall_arched` | **Yes** | 4.00×4.00×1.00 | 724 | wall_arched.bin, dungeon_texture.png | wall / doorway module |
| `wall_archedwindow_gated` | No | 4.00×4.00×1.00 | 732 | wall_archedwindow_gated.bin, dungeon_texture.png | wall / doorway module |
| `wall_archedwindow_gated_scaffold` | No | 4.00×4.00×1.00 | 674 | wall_archedwindow_gated_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_archedwindow_open` | No | 4.00×4.00×1.00 | 635 | wall_archedwindow_open.bin, dungeon_texture.png | wall / doorway module |
| `wall_broken` | No | 4.00×4.00×1.00 | 784 | wall_broken.bin, dungeon_texture.png | wall / doorway module |
| `wall_corner` | **Yes** | 2.50×4.00×2.50 | 443 | wall_corner.bin, dungeon_texture.png | wall / doorway module |
| `wall_corner_gated` | No | 2.50×4.00×2.50 | 557 | wall_corner_gated.bin, dungeon_texture.png | wall / doorway module |
| `wall_corner_scaffold` | No | 2.50×4.00×2.50 | 515 | wall_corner_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_corner_small` | No | 1.50×4.00×1.50 | 223 | wall_corner_small.bin, dungeon_texture.png | wall / doorway module |
| `wall_cracked` | **Yes** | 4.00×4.00×1.26 | 2,010 | wall_cracked.bin, dungeon_texture.png | wall / doorway module |
| `wall_crossing` | No | 4.00×4.00×4.00 | 698 | wall_crossing.bin, dungeon_texture.png | wall / doorway module |
| `wall_doorway` | **Yes** | 4.00×4.00×1.00 | 1,068 | wall_doorway.bin, dungeon_texture.png | wall / doorway module |
| `wall_doorway_Tsplit` | No | 8.00×4.00×2.50 | 1,096 | wall_doorway_Tsplit.bin, dungeon_texture.png | wall / doorway module |
| `wall_doorway_scaffold` | No | 4.00×4.00×1.00 | 1,150 | wall_doorway_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_doorway_sides` | No | 5.00×4.00×4.00 | 1,160 | wall_doorway_sides.bin, dungeon_texture.png | wall / doorway module |
| `wall_endcap` | No | 1.07×4.00×1.00 | 222 | wall_endcap.bin, dungeon_texture.png | wall / doorway module |
| `wall_gated` | No | 4.00×4.00×1.00 | 449 | wall_gated.bin, dungeon_texture.png | wall / doorway module |
| `wall_half` | No | 2.00×4.00×1.00 | 272 | wall_half.bin, dungeon_texture.png | wall / doorway module |
| `wall_half_endcap` | No | 2.00×4.00×1.00 | 268 | wall_half_endcap.bin, dungeon_texture.png | wall / doorway module |
| `wall_half_endcap_sloped` | No | 2.00×4.00×1.00 | 230 | wall_half_endcap_sloped.bin, dungeon_texture.png | wall / doorway module |
| `wall_open_scaffold` | No | 4.00×4.00×1.00 | 196 | wall_open_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_pillar` | No | 4.00×4.00×1.50 | 540 | wall_pillar.bin, dungeon_texture.png | wall / doorway module |
| `wall_scaffold` | No | 4.00×4.00×1.00 | 584 | wall_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_shelves` | No | 4.00×4.00×1.37 | 1,582 | wall_shelves.bin, dungeon_texture.png | wall / doorway module |
| `wall_sloped` | No | 4.00×4.00×1.00 | 257 | wall_sloped.bin, dungeon_texture.png | wall / doorway module |
| `wall_window_closed` | No | 4.00×4.00×1.00 | 664 | wall_window_closed.bin, dungeon_texture.png | wall / doorway module |
| `wall_window_closed_scaffold` | No | 4.00×4.00×1.00 | 736 | wall_window_closed_scaffold.bin, dungeon_texture.png | wall / doorway module |
| `wall_window_open` | No | 4.00×4.00×1.00 | 604 | wall_window_open.bin, dungeon_texture.png | wall / doorway module |
| `wall_window_open_scaffold` | No | 4.00×4.00×1.00 | 676 | wall_window_open_scaffold.bin, dungeon_texture.png | wall / doorway module |

**Validated:** 211 source models, 26 arena models, all referenced buffers and textures present.
