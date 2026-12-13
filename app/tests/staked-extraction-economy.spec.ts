import { expect, test } from "@playwright/test";
import {
  extractionReserve,
  extractionReturn,
  MAX_BANKED_GOLD,
} from "../src/game/staked-extraction-economy";

test("proposed gold brackets and whole-cent flooring", () => {
  for (const [gold, payout] of [
    [0, 0], [1, 125], [49, 125], [50, 250], [119, 250],
    [120, 375], [199, 375], [200, 500], [299, 500],
    [300, 625], [349, 625], [350, 750], [390, 750],
  ]) {
    expect(extractionReturn(500, gold, true)).toBe(payout);
    expect(extractionReturn(500, gold, false)).toBe(0);
  }
  expect(extractionReturn(101, 300, true)).toBe(126);
  expect(extractionReturn(101, 350, true)).toBe(151);
  expect(() => extractionReturn(500, 391, true)).toThrow();
});

test("every valid stake and gold result fits its reserved liability", () => {
  for (let stake = 100; stake <= 10_000; stake++) {
    const reserve = extractionReserve(stake);
    if (reserve !== Math.floor(3 * stake / 2))
      throw new Error(`Incorrect reservation for ${stake}`);
    for (let gold = 0; gold <= MAX_BANKED_GOLD; gold++) {
      if (extractionReturn(stake, gold, true) > reserve)
        throw new Error(`Unreserved payout for ${stake} and ${gold}`);
    }
  }
});
