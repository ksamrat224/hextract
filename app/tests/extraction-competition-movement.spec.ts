import { expect, test } from "@playwright/test";
import { appendCompetitionMove } from "../src/game/extraction-competition-movement";
import type { Direction } from "../src/game/model";

test("competition movement groups up to four legal arena steps", () => {
  let path: Direction[] = [];
  for (const direction of [1, 1, 1, 1, 1] as const)
    path = appendCompetitionMove(1, 1, 255, path, direction);
  expect(path).toEqual([1, 1, 1, 1]);
  expect(appendCompetitionMove(1, 1, 255, [1], 3)).toEqual([1, 3]);
  expect(appendCompetitionMove(1, 1, 255, [], 3)).toEqual([]);
});

test("competition movement checks chamber walls before batching", () => {
  expect(appendCompetitionMove(2, 7, 1, [], 1)).toEqual([1]);
  expect(appendCompetitionMove(2, 7, 1, [1], 1)).toEqual([1, 1]);
  expect(appendCompetitionMove(2, 7, 99, [], 1)).toEqual([]);
});
