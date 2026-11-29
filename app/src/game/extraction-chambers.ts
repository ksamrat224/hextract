import type { Point } from "./model";

export type ChamberLayout = {
  id: number;
  map: readonly string[];
  entrance: Point;
  encounter: Point;
  accent: number;
  object: string;
  description: string;
};

const layouts = [
  ["################", "#..............#", "#..............#", "#....#....#....#", "#....#....#....#", "#..............#", "#..............#", "#..............#", "#..............#", "################"],
  ["################", "#..............#", "#..............#", "#..#########...#", "#..........#...#", "#..####....#...#", "#.....#........#", "#.....#........#", "#..............#", "################"],
  ["################", "#..............#", "#..............#", "#....##..##....#", "#....##..##....#", "#..............#", "#....##..##....#", "#..............#", "#..............#", "################"],
  ["################", "#..............#", "#..............#", "#..###.........#", "#....#....###..#", "#....#.........#", "#....#####.....#", "#..............#", "#..............#", "################"],
  ["################", "#..............#", "#..............#", "#..###...###...#", "#....#.....#...#", "#....#.....#...#", "#..###...###...#", "#..............#", "#..............#", "################"],
  ["################", "#..............#", "#..............#", "#..#########...#", "#..........#...#", "#..#####...#...#", "#......#.......#", "#......#.......#", "#..............#", "################"],
] as const;
const details = [
  [0xf2c46e, "Relic pedestal", "Copper pillars frame a quiet chamber. Reach the relic pedestal."],
  [0xcbd2d9, "Trap mechanism", "A winding stone passage leads to the silver trap mechanism."],
  [0x83d7c5, "Healing shrine", "Emerald columns surround a shrine. Choose healing or a relic."],
  [0xaaa0b8, "Cursed altar", "Dark walls shelter an altar. Its gift carries a curse."],
  [0xbab0ed, "Sealed reliquary", "Twin galleries guard a sealed reliquary. Its contents are unknown."],
  [0xe39a68, "Dragon seal", "Follow the long approach to the dragon seal and attempt its challenge."],
] as const;
export const CHAMBERS: readonly ChamberLayout[] = layouts.map((map, id) => ({
  id, map, entrance: { x: 1, y: 7 }, encounter: { x: 12, y: 2 },
  accent: details[id][0], object: details[id][1], description: details[id][2],
}));
export const CHAMBER_SPAWN = { x: 2, y: 7 } as const;
export function chamberWalkable(id: number, x: number, y: number) {
  return CHAMBERS[id]?.map[y]?.[x] === ".";
}
