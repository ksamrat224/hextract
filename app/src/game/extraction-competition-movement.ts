import { MAP, type Direction } from "./model";
import { CHAMBERS } from "./extraction-chambers";

export const MAX_COMPETITION_MOVE_BATCH = 4;
const STEP_DELTAS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/** Build only legal, confirmed-path steps; the UI never predicts the new position. */
export function appendCompetitionMove(
  x: number,
  y: number,
  chamber: number,
  pending: readonly Direction[],
  direction: Direction,
): Direction[] {
  if (pending.length >= MAX_COMPETITION_MOVE_BATCH) return [...pending];
  const map = chamber === 255 ? MAP : CHAMBERS[chamber]?.map;
  if (!map) return [...pending];
  let nextX = x, nextY = y;
  for (const step of [...pending, direction]) {
    const [dx, dy] = STEP_DELTAS[step];
    nextX += dx;
    nextY += dy;
    if (map[nextY]?.[nextX] !== ".") return [...pending];
  }
  return [...pending, direction];
}
